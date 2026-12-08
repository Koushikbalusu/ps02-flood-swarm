import { describe, expect, it } from "vitest";
import { seedFloodScenario } from "@/fixtures/flood-scenario";
import { applyRoadEvent } from "@/domain/dispatch";
import { orchestrator } from "@/domain/orchestrator";

const T = (n: number) => `2026-12-08T01:${String(n).padStart(2, "0")}:00.000Z`;

/** Drive dispatch -> pickup -> one waypoint past pickup (loc-sup-a). */
function driveToSupA() {
  const state = seedFloodScenario("scn-demo", "demo");
  const out = orchestrator.dispatch(state, "req-1", "k-demo", T(0));
  expect(out.ok).toBe(true);
  const orderId = out.order!.id;
  orchestrator.tick(state, orderId, T(1)); // stock_reserved -> en_route
  orchestrator.tick(state, orderId, T(2)); // traverse Depot Link, pickup -> in_transit
  orchestrator.tick(state, orderId, T(3)); // traverse Cross Road -> at Supplier A site
  const order = state.orders[orderId]!;
  expect(order.pickedUp).toBe(true);
  expect(state.vehicles["veh-1"]!.atLocationId).toBe("loc-sup-a");
  return { state, orderId };
}

describe("closure rerouting during transit", () => {
  it("recalculates from the current waypoint, keeping order + reservation", () => {
    const { state, orderId } = driveToSupA();
    const before = state.orders[orderId]!;
    const originalRoads = [...before.originalRoadIds];
    const res = applyRoadEvent(
      state,
      { id: "evt-1", roadId: "road-bridge", closed: true, source: "simulated", note: "flash flood" },
      T(4),
    );
    expect(res.applied).toBe(true);
    const after = state.orders[orderId]!;
    expect(after.id).toBe(orderId); // same order
    expect(after.state).toBe("in_transit");
    expect(after.originalRoadIds).toEqual(originalRoads);
    // From Supplier A site with Bridge closed: Cross + South.
    expect(after.leg2?.roadIds).toEqual(["road-cross", "road-south"]);
    // Pickup already consumed the stock (140 -> 40 on-hand); the closure
    // must not release anything back. Same order, same vehicle, same stock.
    expect(state.suppliers["sup-b"]!.stock[0]).toMatchObject({ onHand: 40, reserved: 0 });
    expect(state.vehicles["veh-1"]!.status).toBe("assigned"); // assignment kept
    expect(after.etaMinutes).toBeGreaterThan(23 - 5 - 6); // ETA grew vs original remainder
  });

  it("ignores duplicate closure events safely", () => {
    const { state, orderId } = driveToSupA();
    const first = applyRoadEvent(
      state,
      { id: "evt-dup", roadId: "road-bridge", closed: true, source: "simulated", note: "x" },
      T(4),
    );
    const timelineLen = state.timeline.length;
    const second = applyRoadEvent(
      state,
      { id: "evt-dup", roadId: "road-bridge", closed: true, source: "simulated", note: "x" },
      T(5),
    );
    expect(first.applied).toBe(true);
    expect(second.duplicate).toBe(true);
    expect(state.timeline).toHaveLength(timelineLen);
    expect(state.orders[orderId]!.state).toBe("in_transit");
  });

  it("marks needs_review when all remaining roads are blocked", () => {
    const { state, orderId } = driveToSupA();
    for (const [i, roadId] of ["road-bridge", "road-south", "road-camp-hwy"].entries()) {
      applyRoadEvent(state, { id: `evt-b${i}`, roadId, closed: true, source: "manual", note: "blocked" }, T(4 + i));
    }
    const order = state.orders[orderId]!;
    expect(order.state).toBe("needs_review");
    expect(order.blockReason).toMatch(/blocked/i);
    // Vehicle holds position; nothing steps onto a closed road.
    expect(state.vehicles["veh-1"]!.atLocationId).toBe("loc-sup-a");
  });

  it("reopening resumes the same order, then delivery completes", () => {
    const { state, orderId } = driveToSupA();
    applyRoadEvent(state, { id: "e1", roadId: "road-bridge", closed: true, source: "manual", note: "x" }, T(4));
    applyRoadEvent(state, { id: "e2", roadId: "road-south", closed: true, source: "manual", note: "x" }, T(5));
    applyRoadEvent(state, { id: "e3", roadId: "road-camp-hwy", closed: true, source: "manual", note: "x" }, T(6));
    expect(state.orders[orderId]!.state).toBe("needs_review");
    applyRoadEvent(state, { id: "e4", roadId: "road-south", closed: false, source: "manual", note: "reopened" }, T(7));
    const resumed = state.orders[orderId]!;
    expect(resumed.state).toBe("in_transit");
    expect(resumed.supplierId).toBe("sup-b");
    expect(resumed.vehicleId).toBe("veh-1");
    // Finish: Cross (sup-a -> sup-b), South, then delivery.
    orchestrator.tick(state, orderId, T(8));
    orchestrator.tick(state, orderId, T(9));
    orchestrator.tick(state, orderId, T(10));
    expect(state.orders[orderId]!.state).toBe("delivered");
    expect(state.requests["req-1"]!.status).toBe("fulfilled");
    // Consumed at pickup: 140 - 100 = 40 left, nothing reserved.
    expect(state.suppliers["sup-b"]!.stock[0]).toMatchObject({ onHand: 40, reserved: 0 });
    expect(state.vehicles["veh-1"]!.status).toBe("available");
  });
});
