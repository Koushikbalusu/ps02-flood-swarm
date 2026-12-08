import { describe, expect, it } from "vitest";
import { seedFloodScenario } from "@/fixtures/flood-scenario";
import { selectPlan } from "@/domain/dispatch";

function fresh() {
  return seedFloodScenario("scn-test", "test");
}

describe("dispatch selection", () => {
  it("picks Supplier B (140 >= 100) over Supplier A (60) with the lowest total time", () => {
    const state = fresh();
    const sel = selectPlan(state, state.requests["req-1"]!);
    expect(sel.selection?.supplier.id).toBe("sup-b");
    expect(sel.selection?.vehicle.id).toBe("veh-1");
    // Depot -> Supplier B (8) + Supplier B -> Camp via Cross+Bridge+Hwy (23).
    expect(sel.selection?.totalMinutes).toBe(31);
    expect(sel.selection?.leg2.roadIds).toEqual(["road-cross", "road-bridge", "road-camp-hwy"]);
  });

  it("refuses vehicles with insufficient capacity", () => {
    const state = fresh();
    state.vehicles["veh-1"]!.capacity = 50;
    const sel = selectPlan(state, state.requests["req-1"]!);
    expect(sel.selection).toBeNull();
    expect(sel.reasons.join(" ")).toMatch(/capacity 50 below 100/);
  });

  it("refuses unavailable vehicles", () => {
    const state = fresh();
    state.vehicles["veh-1"]!.status = "maintenance";
    const sel = selectPlan(state, state.requests["req-1"]!);
    expect(sel.selection).toBeNull();
    expect(sel.reasons.join(" ")).toMatch(/not available/);
  });

  it("requires a reachable pickup leg", () => {
    const state = fresh();
    // Isolate: close every road touching the depot.
    state.roads["road-depot-link"]!.closed = true;
    state.roads["road-depot-spur"]!.closed = true;
    const sel = selectPlan(state, state.requests["req-1"]!);
    expect(sel.selection).toBeNull();
  });

  it("documents a stable tie-break (lowest total, supplier id, vehicle id)", () => {
    const state = fresh();
    const first = selectPlan(state, state.requests["req-1"]!);
    const second = selectPlan(state, state.requests["req-1"]!);
    expect(first.selection?.supplier.id).toBe(second.selection?.supplier.id);
    expect(first.selection?.vehicle.id).toBe(second.selection?.vehicle.id);
  });
});
