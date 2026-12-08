import { describe, expect, it } from "vitest";
import { computeRoute } from "@/domain/routing";
import type { Road } from "@/domain/types";

const LOCS = ["depot", "supA", "supB", "j1", "camp"];

function road(id: string, fromId: string, toId: string, travelMinutes: number, closed = false): Road {
  return { id, name: id, fromId, toId, travelMinutes, closed };
}

describe("routing agent", () => {
  it("finds the shortest path by travel minutes", () => {
    const roads = [
      road("direct", "supB", "camp", 30),
      road("cross", "supB", "supA", 5),
      road("bridge", "supA", "j1", 6),
      road("hwy", "j1", "camp", 12),
    ];
    const res = computeRoute({ roads, fromId: "supB", toId: "camp", locationIds: LOCS });
    expect(res.ok).toBe(true);
    expect(res.plan?.roadIds).toEqual(["cross", "bridge", "hwy"]);
    expect(res.plan?.totalMinutes).toBe(23);
    expect(res.plan?.nodes).toEqual(["supB", "supA", "j1", "camp"]);
  });

  it("excludes closed edges", () => {
    const roads = [
      road("direct", "supB", "camp", 30),
      road("cross", "supB", "supA", 5),
      road("bridge", "supA", "j1", 6, true),
      road("hwy", "j1", "camp", 12),
    ];
    const res = computeRoute({ roads, fromId: "supB", toId: "camp", locationIds: LOCS });
    expect(res.ok).toBe(true);
    expect(res.plan?.roadIds).toEqual(["direct"]);
    expect(res.plan?.totalMinutes).toBe(30);
  });

  it("reports unreachable destinations", () => {
    const roads = [road("bridge", "supA", "j1", 6, true)];
    const res = computeRoute({ roads, fromId: "supA", toId: "camp", locationIds: LOCS });
    expect(res.ok).toBe(false);
    expect(res.plan).toBeNull();
    expect(res.reason).toMatch(/unreachable/i);
  });

  it("rejects unknown endpoints and dangling roads", () => {
    const roads = [road("ghost", "nowhere", "camp", 5)];
    const res = computeRoute({ roads, fromId: "nowhere", toId: "camp", locationIds: LOCS });
    expect(res.ok).toBe(false);
    const res2 = computeRoute({ roads, fromId: "supB", toId: "camp", locationIds: LOCS });
    expect(res2.ok).toBe(false);
  });

  it("handles start already at destination", () => {
    const res = computeRoute({ roads: [], fromId: "camp", toId: "camp", locationIds: LOCS });
    expect(res.ok).toBe(true);
    expect(res.plan?.roadIds).toEqual([]);
    expect(res.plan?.totalMinutes).toBe(0);
  });
});
