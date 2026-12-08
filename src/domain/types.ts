/**
 * Domain types for PS 02 flood-relief dispatch.
 * Pure TypeScript — no Next.js, Firestore, or Gemini imports allowed here.
 *
 * Units: this scoped prototype treats supply quantities, vehicle capacity,
 * and stock in the SAME unit ("kits"). The UI and README state this.
 */

/** Schematic-map coordinate: 0..100 on each axis, origin top-left. */
export interface Point {
  x: number;
  y: number;
}

export type LocationKind = "camp" | "supplier" | "junction" | "base";

export interface Location {
  id: string;
  name: string;
  kind: LocationKind;
  x: number;
  y: number;
  /** Optional real-world coordinates for the weather adapter. */
  lat?: number;
  lng?: number;
}

export interface Road {
  id: string;
  name: string;
  fromId: string;
  toId: string;
  /** Estimated travel time in minutes. Must be > 0. */
  travelMinutes: number;
  closed: boolean;
}

/** Stock of one supply type at a supplier site. Same unit ("kits") as requests. */
export interface StockLine {
  supplyType: string;
  onHand: number;
  reserved: number;
}

export interface Supplier {
  id: string;
  name: string;
  locationId: string;
  stock: StockLine[];
}

export type VehicleStatus = "available" | "assigned" | "maintenance";

export interface Vehicle {
  id: string;
  name: string;
  /** Current confirmed simulated waypoint (a location id). */
  atLocationId: string;
  status: VehicleStatus;
  /** Load capacity in the same unit ("kits") as requests. */
  capacity: number;
  /** Kits currently on board (0 until pickup). */
  loadQty: number;
}

export interface ReliefRequest {
  id: string;
  campLocationId: string;
  supplyType: string;
  quantity: number;
  status: "open" | "ordered" | "fulfilled" | "cancelled";
  createdAt: string;
}

export type OrderState =
  | "requested"
  | "stock_reserved"
  | "en_route_to_supplier"
  | "in_transit"
  | "delivered"
  | "needs_review"
  | "cancelled";

export const ORDER_TRANSITIONS: Record<OrderState, OrderState[]> = {
  requested: ["stock_reserved", "cancelled"],
  stock_reserved: ["en_route_to_supplier", "cancelled"],
  en_route_to_supplier: ["in_transit", "needs_review", "cancelled"],
  in_transit: ["delivered", "needs_review", "cancelled"],
  // Post-pickup cancellation is NOT allowed: stock already left the supplier.
  // needs_review can resume after a reopen, or be cancelled before pickup.
  needs_review: ["en_route_to_supplier", "in_transit", "cancelled"],
  delivered: [],
  cancelled: [],
};

export interface RoutePlan {
  /** Ordered location ids, inclusive of start and destination. */
  nodes: string[];
  /** Ordered road ids traversed. */
  roadIds: string[];
  /** Sum of travel minutes over roadIds. */
  totalMinutes: number;
}

export interface Order {
  id: string;
  scenarioId: string;
  requestId: string;
  supplierId: string;
  vehicleId: string;
  supplyType: string;
  quantity: number;
  state: OrderState;
  /** Full remaining plan supplier -> camp (recomputed on reroute). */
  leg2: RoutePlan | null;
  /** Remaining plan vehicle -> supplier (only before pickup). */
  leg1: RoutePlan | null;
  /** Roads already traversed (for map display of original vs new route). */
  travelledRoadIds: string[];
  /** Roads of the first committed plan (to highlight changes). */
  originalRoadIds: string[];
  pickedUp: boolean;
  /** Idempotency key for duplicate dispatch protection. */
  idempotencyKey: string;
  etaMinutes: number;
  blockReason: string | null;
  updatedAt: string;
}

export type WeatherSource = "simulated" | "observed" | "manual";

export interface WeatherEvent {
  id: string;
  source: WeatherSource;
  /** Explicit road closure carried by this event, if any. */
  roadId: string | null;
  closeRoad: boolean;
  note: string;
  observedAt: string;
}

export interface WeatherReading {
  source: "simulated" | "live";
  observedAt: string;
  summary: string;
  alert: string | null;
  stale: boolean;
  unavailable: boolean;
}

export interface TimelineEvent {
  id: string;
  at: string;
  message: string;
}

/** Full mutable scenario state (one isolated workspace). */
export interface ScenarioState {
  id: string;
  name: string;
  mode: "demo" | "custom";
  locations: Record<string, Location>;
  roads: Record<string, Road>;
  suppliers: Record<string, Supplier>;
  vehicles: Record<string, Vehicle>;
  requests: Record<string, ReliefRequest>;
  orders: Record<string, Order>;
  weatherEvents: Record<string, WeatherEvent>;
  reading: WeatherReading | null;
  timeline: TimelineEvent[];
  seq: number;
}
