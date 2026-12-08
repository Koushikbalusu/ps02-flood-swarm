import { describe, expect, it } from "vitest";
import { seedFloodScenario } from "@/fixtures/flood-scenario";
import { commitOrder, selectPlan } from "@/domain/dispatch";
import { orchestrator } from "@/domain/orchestrator";

describe("atomic reservation + duplicate dispatch", () => {
  it("reserves stock and assigns the vehicle atomically", () => {
    const state = seedFloodScenario("scn-x", "x");
    const request = state.requests["req-1"]!;
    const { selection } = selectPlan(state, request);
    expect(selection).not.toBeNull();
    const order = commitOrder(state, request, selection!, "key-1", "2026-12-08T01:00:00.000Z");
    expect(order.state).toBe("stock_reserved");
    expect(state.suppliers["sup-b"]!.stock[0]!.reserved).toBe(100);
    expect(state.vehicles["veh-1"]!.status).toBe("assigned");
    expect(request.status).toBe("ordered");
  });

  it("returns the same order for a duplicate idempotency key without double-reserving", () => {
    const state = seedFloodScenario("scn-x", "x");
    const request = state.requests["req-1"]!;
    const { selection } = selectPlan(state, request);
    const first = commitOrder(state, request, selection!, "dup-key", "2026-12-08T01:00:00.000Z");
    const second = commitOrder(state, request, selection!, "dup-key", "2026-12-08T01:01:00.000Z");
    expect(second.id).toBe(first.id);
    expect(state.suppliers["sup-b"]!.stock[0]!.reserved).toBe(100);
  });

  it("orchestrator refuses a second dispatch of a non-open request", () => {
    const state = seedFloodScenario("scn-x", "x");
    const first = orchestrator.dispatch(state, "req-1", "k1", "2026-12-08T01:00:00.000Z");
    expect(first.ok).toBe(true);
    // Same request, different key: must not create a second order.
    const second = orchestrator.dispatch(state, "req-1", "k2", "2026-12-08T01:01:00.000Z");
    expect(second.ok).toBe(false);
    expect(Object.keys(state.orders)).toHaveLength(1);
    expect(state.suppliers["sup-b"]!.stock[0]!.reserved).toBe(100);
  });

  it("blocks invalid state transitions", () => {
    const state = seedFloodScenario("scn-x", "x");
    const out = orchestrator.dispatch(state, "req-1", "k1", "2026-12-08T01:00:00.000Z");
    expect(out.ok).toBe(true);
    const order = out.order!;
    // Pre-pickup cancel is legal and releases the reservation.
    orchestrator.cancel(state, order.id, "2026-12-08T01:02:00.000Z");
    expect(state.suppliers["sup-b"]!.stock[0]!.reserved).toBe(0);
    expect(state.vehicles["veh-1"]!.status).toBe("available");
    // A second cancel of a finished order must fail.
    expect(() => orchestrator.cancel(state, order.id, "2026-12-08T01:03:00.000Z")).toThrow(/finished/);
  });

  it("refuses post-pickup cancellation (stock already left the supplier)", () => {
    const state = seedFloodScenario("scn-x", "x");
    const out = orchestrator.dispatch(state, "req-1", "k1", "2026-12-08T01:00:00.000Z");
    const order = out.order!;
    orchestrator.tick(state, order.id, "2026-12-08T01:01:00.000Z"); // -> en_route
    orchestrator.tick(state, order.id, "2026-12-08T01:02:00.000Z"); // arrive supplier, pickup
    expect(state.orders[order.id]!.pickedUp).toBe(true);
    expect(() => orchestrator.cancel(state, order.id, "2026-12-08T01:03:00.000Z")).toThrow(/after pickup/i);
  });
});
