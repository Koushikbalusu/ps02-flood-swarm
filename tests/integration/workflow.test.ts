import { describe, expect, it } from "vitest";
import { seedFloodScenario, DEMO_CLOSURE } from "@/fixtures/flood-scenario";
import { applyRoadEvent } from "@/domain/dispatch";
import { orchestrator } from "@/domain/orchestrator";

/**
 * Complete seeded workflow through delivery — the same path the demo UI
 * drives: dispatch, run to pickup, pass a waypoint, close Bridge Road,
 * reroute, deliver. No special-cased names: selection is computed.
 */
describe("seeded demo workflow", () => {
  it("dispatches, reroutes on Bridge Road closure, and delivers", () => {
    const state = seedFloodScenario("scn-demo", "Flood relief demo");
    const t = (n: number) => `2026-12-08T02:${String(n).padStart(2, "0")}:00.000Z`;

    const dispatched = orchestrator.dispatch(state, "req-1", "demo-key", t(0));
    expect(dispatched.ok).toBe(true);
    const orderId = dispatched.order!.id;
    expect(dispatched.order!.supplierId).toBe("sup-b"); // 140 >= 100; A skipped
    expect(dispatched.order!.originalRoadIds).toContain("road-bridge");

    orchestrator.tick(state, orderId, t(1));
    orchestrator.tick(state, orderId, t(2)); // pickup at Supplier B
    expect(state.orders[orderId]!.pickedUp).toBe(true);
    expect(state.suppliers["sup-b"]!.stock[0]).toMatchObject({ onHand: 40, reserved: 0 });

    orchestrator.tick(state, orderId, t(3)); // Cross Road -> Supplier A site waypoint
    expect(state.vehicles["veh-1"]!.atLocationId).toBe("loc-sup-a");

    // Weather event carries the explicit closure once past the waypoint.
    applyRoadEvent(
      state,
      { id: "evt-demo", roadId: DEMO_CLOSURE.roadId, closed: true, source: "simulated", note: DEMO_CLOSURE.note },
      t(4),
    );
    const rerouted = state.orders[orderId]!;
    expect(rerouted.id).toBe(orderId);
    expect(rerouted.state).toBe("in_transit");
    expect(rerouted.leg2?.roadIds).not.toContain("road-bridge");
    // ETA text visibly changes vs the original remaining plan.
    expect(rerouted.etaMinutes).toBe(35);

    orchestrator.tick(state, orderId, t(5));
    orchestrator.tick(state, orderId, t(6));
    expect(state.orders[orderId]!.state).toBe("delivered");
    expect(state.requests["req-1"]!.status).toBe("fulfilled");
  });
});
