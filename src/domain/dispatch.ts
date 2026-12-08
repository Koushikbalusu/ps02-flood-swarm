import { computeRoute } from "./routing";
import { availableQty, checkSuppliers } from "./supply";
import type {
  Order,
  OrderState,
  ReliefRequest,
  RoutePlan,
  ScenarioState,
  Supplier,
  Vehicle,
} from "./types";
import { ORDER_TRANSITIONS } from "./types";

/**
 * Dispatch agent: vehicle + supplier selection, atomic order commit,
 * waypoint simulation, closure rerouting, and cancellation rules.
 *
 * Selection: lowest total viable travel time (vehicle -> supplier ->
 * camp). Stable tie-break: lowest total, then supplier id, then vehicle id.
 *
 * Stock lifecycle: reserved at commit -> consumed at pickup -> released
 * only on pre-pickup cancellation. Post-pickup cancellation is refused
 * (stock already left the supplier); that order must be delivered or
 * reviewed.
 */

export interface DispatchSelection {
  supplier: Supplier;
  vehicle: Vehicle;
  leg1: RoutePlan;
  leg2: RoutePlan;
  totalMinutes: number;
}

export interface DispatchOutcome {
  ok: boolean;
  order?: Order;
  /** Per-supplier / per-vehicle reasons shown when nothing is eligible. */
  reasons: string[];
}

function locationIds(state: ScenarioState): Set<string> {
  return new Set(Object.keys(state.locations));
}

function roadList(state: ScenarioState) {
  return Object.values(state.roads);
}

function stockLine(supplier: Supplier, supplyType: string) {
  return supplier.stock.find((s) => s.supplyType === supplyType);
}

/** Find the best supplier+vehicle pairing without mutating state. */
export function selectPlan(
  state: ScenarioState,
  request: ReliefRequest,
): { selection: DispatchSelection | null; reasons: string[] } {
  const reasons: string[] = [];
  const camp = state.locations[request.campLocationId];
  if (!camp) return { selection: null, reasons: ["Unknown destination camp."] };

  const checks = checkSuppliers(Object.values(state.suppliers), request.supplyType, request.quantity);
  for (const c of checks) if (!c.reason) { /* eligible */ } else reasons.push(c.reason);
  const eligible = checks.filter((c) => c.eligible).map((c) => c.supplier);
  if (eligible.length === 0) {
    if (reasons.length === 0) reasons.push("No suppliers carry the requested supply type.");
    return { selection: null, reasons };
  }
  // Deterministic supplier order for a stable tie-break.
  eligible.sort((a, b) => (a.id < b.id ? -1 : 1));

  const vehicles = Object.values(state.vehicles)
    .filter((v) => v.status === "available" && v.capacity >= request.quantity)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const unavailable = Object.values(state.vehicles).filter(
    (v) => !(v.status === "available" && v.capacity >= request.quantity),
  );
  for (const v of unavailable) {
    reasons.push(
      v.status !== "available"
        ? `${v.name} skipped: not available (${v.status}).`
        : `${v.name} skipped: capacity ${v.capacity} below ${request.quantity}.`,
    );
  }
  if (vehicles.length === 0) {
    if (unavailable.length === 0) reasons.push("No vehicles configured.");
    return { selection: null, reasons };
  }

  let best: DispatchSelection | null = null;
  const legReasons: string[] = [];
  for (const supplier of eligible) {
    const supplierLoc = state.locations[supplier.locationId];
    if (!supplierLoc) {
      legReasons.push(`${supplier.name} skipped: supplier site is missing.`);
      continue;
    }
    const leg2 = computeRoute({
      roads: roadList(state),
      fromId: supplier.locationId,
      toId: request.campLocationId,
      locationIds: locationIds(state),
    });
    if (!leg2.ok || !leg2.plan) {
      legReasons.push(`${supplier.name} skipped: supplier cannot reach the camp by open roads.`);
      continue;
    }
    for (const vehicle of vehicles) {
      const leg1 = computeRoute({
        roads: roadList(state),
        fromId: vehicle.atLocationId,
        toId: supplier.locationId,
        locationIds: locationIds(state),
      });
      if (!leg1.ok || !leg1.plan) continue; // pickup leg unreachable for this vehicle
      const total = leg1.plan.totalMinutes + leg2.plan.totalMinutes;
      if (
        !best ||
        total < best.totalMinutes ||
        (total === best.totalMinutes &&
          (supplier.id < best.supplier.id ||
            (supplier.id === best.supplier.id && vehicle.id < best.vehicle.id)))
      ) {
        best = { supplier, vehicle, leg1: leg1.plan, leg2: leg2.plan, totalMinutes: total };
      }
    }
  }
  if (!best) {
    reasons.push(...legReasons);
    if (legReasons.length === 0) reasons.push("No vehicle can reach a stocked supplier by open roads.");
    return { selection: null, reasons };
  }
  return { selection: best, reasons };
}

function transition(order: Order, next: OrderState): void {
  const allowed = ORDER_TRANSITIONS[order.state] ?? [];
  if (!allowed.includes(next)) {
    throw new Error(`Order cannot move from ${order.state} to ${next}.`);
  }
  order.state = next;
}

/**
 * Commit an order atomically: reserve stock + assign vehicle + record
 * the request as ordered. Callers MUST run this inside a repository
 * transaction. Duplicate idempotency keys return the existing order.
 */
export function commitOrder(
  state: ScenarioState,
  request: ReliefRequest,
  selection: DispatchSelection,
  idempotencyKey: string,
  now: string,
): Order {
  const existing = Object.values(state.orders).find((o) => o.idempotencyKey === idempotencyKey);
  if (existing) return existing;
  if (request.status !== "open") {
    throw new Error("Request is no longer open for dispatch.");
  }
  const supplier = state.suppliers[selection.supplier.id];
  const vehicle = state.vehicles[selection.vehicle.id];
  if (!supplier || !vehicle) throw new Error("Selected supplier or vehicle no longer exists.");
  if (vehicle.status !== "available") throw new Error(`${vehicle.name} is no longer available.`);
  if (vehicle.capacity < request.quantity) throw new Error(`${vehicle.name} capacity is insufficient.`);
  if (availableQty(supplier, request.supplyType) < request.quantity) {
    throw new Error(`${supplier.name} no longer has enough stock.`);
  }
  const line = stockLine(supplier, request.supplyType);
  if (!line) throw new Error("Supply type missing at supplier.");
  line.reserved += request.quantity;
  vehicle.status = "assigned";
  vehicle.loadQty = 0;
  request.status = "ordered";

  const orderId = `order-${state.seq++}`;
  const order: Order = {
    id: orderId,
    scenarioId: state.id,
    requestId: request.id,
    supplierId: supplier.id,
    vehicleId: vehicle.id,
    supplyType: request.supplyType,
    quantity: request.quantity,
    state: "requested",
    leg1: selection.leg1,
    leg2: selection.leg2,
    travelledRoadIds: [],
    originalRoadIds: [...selection.leg1.roadIds, ...selection.leg2.roadIds],
    pickedUp: false,
    idempotencyKey,
    etaMinutes: selection.totalMinutes,
    blockReason: null,
    updatedAt: now,
  };
  state.orders[orderId] = order;
  transition(order, "stock_reserved");
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: now,
    message: `Order ${orderId}: ${quantityText(order)} reserved at ${supplier.name}; ${vehicle.name} assigned (est. ${selection.totalMinutes} min).`,
  });
  return order;
}

function quantityText(order: Order): string {
  return `${order.quantity} ${order.supplyType}`;
}

/** Start movement toward the supplier (first leg). */
export function startTrip(state: ScenarioState, orderId: string, now: string): Order {
  const order = mustOrder(state, orderId);
  transition(order, "en_route_to_supplier");
  order.updatedAt = now;
  const vehicle = mustVehicle(state, order);
  vehicle.atLocationId = vehicle.atLocationId; // position unchanged until ticks
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: now,
    message: `Order ${order.id}: ${vehicle.name} en route to pickup.`,
  });
  return order;
}

function mustOrder(state: ScenarioState, orderId: string): Order {
  const order = state.orders[orderId];
  if (!order) throw new Error("Order not found.");
  return order;
}

function mustVehicle(state: ScenarioState, order: Order): Vehicle {
  const vehicle = state.vehicles[order.vehicleId];
  if (!vehicle) throw new Error("Assigned vehicle no longer exists.");
  return vehicle;
}

/**
 * Advance the simulation one waypoint for one order.
 * Server-authoritative: movement, pickup, delivery, reroute-on-closure,
 * and needs_review all happen here. Never steps onto a closed road.
 */
export function tickOrder(state: ScenarioState, orderId: string, now: string): Order {
  const order = mustOrder(state, orderId);
  if (order.state === "delivered" || order.state === "cancelled") return order;
  const vehicle = mustVehicle(state, order);
  const supplier = state.suppliers[order.supplierId];
  if (!supplier) throw new Error("Supplier for this order no longer exists.");

  if (order.state === "stock_reserved") {
    startTrip(state, orderId, now);
    return state.orders[orderId] as Order;
  }

  if (order.state === "en_route_to_supplier") {
    const leg = order.leg1;
    if (!leg || leg.roadIds.length === 0) {
      // Already at supplier — pick up immediately.
      pickup(state, order, supplier, vehicle, now);
      return order;
    }
    const nextRoadId = leg.roadIds[0] as string;
    const road = state.roads[nextRoadId];
    if (!road || road.closed) {
      replanLeg1(state, order, supplier, vehicle, now);
      return order;
    }
    stepAlong(state, order, leg, "leg1", now);
    if ((order.leg1?.roadIds.length ?? 0) === 0) pickup(state, order, supplier, vehicle, now);
    return order;
  }

  if (order.state === "in_transit") {
    const leg = order.leg2;
    if (!leg || leg.roadIds.length === 0) {
      deliver(state, order, vehicle, now);
      return order;
    }
    const nextRoadId = leg.roadIds[0] as string;
    const road = state.roads[nextRoadId];
    if (!road || road.closed) {
      replanLeg2(state, order, vehicle, now);
      return order;
    }
    stepAlong(state, order, leg, "leg2", now);
    if ((order.leg2?.roadIds.length ?? 0) === 0) deliver(state, order, vehicle, now);
    return order;
  }

  // needs_review: hold position until a reopen resumes the order.
  return order;
}

function stepAlong(
  state: ScenarioState,
  order: Order,
  leg: { nodes: string[]; roadIds: string[]; totalMinutes: number },
  which: "leg1" | "leg2",
  now: string,
): void {
  const roadId = leg.roadIds.shift() as string;
  const nextNode = leg.nodes[1] as string;
  leg.nodes.shift();
  const vehicle = mustVehicle(state, order);
  vehicle.atLocationId = nextNode;
  order.travelledRoadIds.push(roadId);
  const road = state.roads[roadId];
  leg.totalMinutes = Math.max(0, leg.totalMinutes - (road?.travelMinutes ?? 0));
  order.etaMinutes = (order.leg1?.totalMinutes ?? 0) + (order.leg2?.totalMinutes ?? 0);
  order.updatedAt = now;
  void which;
}

function pickup(
  state: ScenarioState,
  order: Order,
  supplier: Supplier,
  vehicle: Vehicle,
  now: string,
): void {
  const line = stockLine(supplier, order.supplyType);
  if (!line || line.reserved < order.quantity) {
    throw new Error("Reserved stock is missing at pickup.");
  }
  line.reserved -= order.quantity;
  line.onHand -= order.quantity; // consumed from supplier inventory at pickup
  vehicle.loadQty = order.quantity;
  order.pickedUp = true;
  order.leg1 = null;
  order.etaMinutes = order.leg2?.totalMinutes ?? 0;
  transition(order, "in_transit");
  order.updatedAt = now;
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: now,
    message: `Order ${order.id}: picked up ${quantityText(order)} at ${supplier.name}; in transit.`,
  });
}

function deliver(state: ScenarioState, order: Order, vehicle: Vehicle, now: string): void {
  vehicle.loadQty = 0;
  vehicle.status = "available";
  const request = state.requests[order.requestId];
  if (request) request.status = "fulfilled";
  transition(order, "delivered");
  order.etaMinutes = 0;
  order.updatedAt = now;
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: now,
    message: `Order ${order.id}: delivered ${quantityText(order)}.`,
  });
}

/** Replan vehicle -> supplier after a closure. Keeps order + reservation. */
function replanLeg1(
  state: ScenarioState,
  order: Order,
  supplier: Supplier,
  vehicle: Vehicle,
  now: string,
): void {
  const reroute = computeRoute({
    roads: roadList(state),
    fromId: vehicle.atLocationId,
    toId: supplier.locationId,
    locationIds: locationIds(state),
  });
  if (reroute.ok && reroute.plan) {
    order.leg1 = reroute.plan;
    order.etaMinutes = reroute.plan.totalMinutes + (order.leg2?.totalMinutes ?? 0);
    order.updatedAt = now;
    state.timeline.push({
      id: `tl-${state.seq++}`,
      at: now,
      message: `Order ${order.id}: pickup route changed from ${vehiclePosition(state, vehicle)}; same order and reservation kept (est. ${order.etaMinutes} min).`,
    });
    return;
  }
  order.blockReason = "Pickup route blocked: no open road reaches the supplier.";
  transition(order, "needs_review");
  order.updatedAt = now;
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: now,
    message: `Order ${order.id}: Needs review — ${order.blockReason}`,
  });
}

/** Replan supplier -> camp from the vehicle's current waypoint. */
function replanLeg2(state: ScenarioState, order: Order, vehicle: Vehicle, now: string): void {
  const request = state.requests[order.requestId];
  const destId = request?.campLocationId;
  if (!destId) {
    order.blockReason = "Destination camp is missing.";
    transition(order, "needs_review");
    return;
  }
  const reroute = computeRoute({
    roads: roadList(state),
    fromId: vehicle.atLocationId, // latest confirmed simulated waypoint
    toId: destId,
    locationIds: locationIds(state),
  });
  if (reroute.ok && reroute.plan) {
    order.leg2 = reroute.plan;
    order.etaMinutes = reroute.plan.totalMinutes;
    order.updatedAt = now;
    state.timeline.push({
      id: `tl-${state.seq++}`,
      at: now,
      message: `Order ${order.id}: rerouted from current position around the closure; same order, vehicle, and stock (est. ${order.etaMinutes} min).`,
    });
    return;
  }
  order.blockReason = "All remaining roads blocked: no open route to the camp.";
  transition(order, "needs_review");
  order.updatedAt = now;
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: now,
    message: `Order ${order.id}: Needs review — ${order.blockReason}`,
  });
}

function vehiclePosition(state: ScenarioState, vehicle: Vehicle): string {
  const loc = state.locations[vehicle.atLocationId];
  return `${vehicle.name} (at ${loc ? loc.name : "unknown location"})`;
}

/**
 * Apply a road closure/reopening. Duplicate event ids are ignored.
 * A relevant closure replans in-flight orders from their current
 * waypoint without new orders or new reservations. A reopening resumes
 * blocked orders on a valid path with the same assignment.
 */
export function applyRoadEvent(
  state: ScenarioState,
  event: { id: string; roadId: string; closed: boolean; source: "simulated" | "observed" | "manual"; note: string },
  now: string,
): { applied: boolean; duplicate: boolean; affected: string[] } {
  if (state.weatherEvents[event.id]) {
    return { applied: false, duplicate: true, affected: [] };
  }
  const road = state.roads[event.roadId];
  if (!road) throw new Error("Road not found.");
  state.weatherEvents[event.id] = {
    id: event.id,
    source: event.source,
    roadId: event.roadId,
    closeRoad: event.closed,
    note: event.note,
    observedAt: now,
  };
  if (road.closed === event.closed) {
    state.timeline.push({
      id: `tl-${state.seq++}`,
      at: now,
      message: `Road update (${event.source}): ${road.name} already ${event.closed ? "closed" : "open"}. No change.`,
    });
    return { applied: true, duplicate: false, affected: [] };
  }
  road.closed = event.closed;
  const affected: string[] = [];
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: now,
    message: `Road ${event.closed ? "closed" : "reopened"} (${event.source}): ${road.name}. ${event.note}`,
  });

  for (const order of Object.values(state.orders)) {
    if (order.state === "delivered" || order.state === "cancelled") continue;
    if (event.closed) {
      const usesRoad =
        (order.state === "en_route_to_supplier" && order.leg1?.roadIds.includes(road.id)) ||
        (order.state === "in_transit" && order.leg2?.roadIds.includes(road.id)) ||
        // A blocked order waiting on this exact closure stays blocked.
        (order.state === "needs_review" && order.blockReason !== null);
      if (usesRoad && order.state !== "needs_review") {
        if (order.state === "en_route_to_supplier") {
          replanLeg1(state, order, state.suppliers[order.supplierId] as Supplier, mustVehicle(state, order), now);
        } else {
          replanLeg2(state, order, mustVehicle(state, order), now);
        }
        affected.push(order.id);
      } else if (order.state === "needs_review") {
        affected.push(order.id);
      }
    } else {
      // Reopening: resume blocked orders whose path is viable again.
      if (order.state === "needs_review") {
        resumeOrder(state, order.id, now);
        affected.push(order.id);
      }
    }
  }
  return { applied: true, duplicate: false, affected };
}

/** Resume a blocked order after a reopen, keeping assignment + reservation. */
export function resumeOrder(state: ScenarioState, orderId: string, now: string): Order {
  const order = mustOrder(state, orderId);
  if (order.state !== "needs_review") throw new Error("Only orders needing review can resume.");
  const vehicle = mustVehicle(state, order);
  if (!order.pickedUp) {
    const supplier = state.suppliers[order.supplierId];
    if (!supplier) throw new Error("Supplier for this order no longer exists.");
    const leg1 = computeRoute({
      roads: roadList(state),
      fromId: vehicle.atLocationId,
      toId: supplier.locationId,
      locationIds: locationIds(state),
    });
    if (!leg1.ok || !leg1.plan) {
      order.blockReason = "Still blocked: no open road reaches the supplier.";
      order.updatedAt = now;
      return order;
    }
    order.leg1 = leg1.plan;
    order.blockReason = null;
    transition(order, "en_route_to_supplier");
  } else {
    const request = state.requests[order.requestId];
    if (!request) throw new Error("Request for this order no longer exists.");
    const leg2 = computeRoute({
      roads: roadList(state),
      fromId: vehicle.atLocationId,
      toId: request.campLocationId,
      locationIds: locationIds(state),
    });
    if (!leg2.ok || !leg2.plan) {
      order.blockReason = "Still blocked: no open route to the camp.";
      order.updatedAt = now;
      return order;
    }
    order.leg2 = leg2.plan;
    order.blockReason = null;
    transition(order, "in_transit");
  }
  order.etaMinutes = (order.leg1?.totalMinutes ?? 0) + (order.leg2?.totalMinutes ?? 0);
  order.updatedAt = now;
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: now,
    message: `Order ${order.id}: resumed on a reopened route with the same vehicle and reservation.`,
  });
  return order;
}

/**
 * Cancel an order. Pre-pickup: reserved stock is released and the
 * vehicle freed. Post-pickup cancellation is refused — the stock has
 * left the supplier, so the order must be delivered or reviewed.
 */
export function cancelOrder(state: ScenarioState, orderId: string, now: string): Order {
  const order = mustOrder(state, orderId);
  if (order.state === "delivered" || order.state === "cancelled") {
    throw new Error("Order is already finished.");
  }
  if (order.pickedUp) {
    throw new Error(
      "Cannot cancel after pickup: stock already left the supplier. Deliver the order or mark it for review.",
    );
  }
  const supplier = state.suppliers[order.supplierId];
  const vehicle = mustVehicle(state, order);
  const line = supplier ? stockLine(supplier, order.supplyType) : undefined;
  if (line) line.reserved = Math.max(0, line.reserved - order.quantity);
  vehicle.status = "available";
  vehicle.loadQty = 0;
  const request = state.requests[order.requestId];
  if (request && request.status === "ordered") request.status = "open";
  transition(order, "cancelled");
  order.updatedAt = now;
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: now,
    message: `Order ${order.id}: cancelled before pickup; reservation released.`,
  });
  return order;
}
