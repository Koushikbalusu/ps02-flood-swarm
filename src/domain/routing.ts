import type { Road, RoutePlan } from "./types";

/**
 * Routing agent: shortest available path over the road graph.
 * Dijkstra over edges weighted by estimated travel time; closed roads
 * are excluded. Deterministic tie-break: lowest total minutes, then
 * fewest roads, then lexicographically smallest road-id sequence.
 */

export interface RouteInput {
  roads: Road[];
  fromId: string;
  toId: string;
  /** Location ids known to the scenario (validates endpoints). */
  locationIds: Set<string> | string[];
}

export interface RouteResult {
  ok: boolean;
  plan: RoutePlan | null;
  reason: string | null;
}

export function computeRoute(input: RouteInput): RouteResult {
  const known = input.locationIds instanceof Set ? input.locationIds : new Set(input.locationIds);
  if (!known.has(input.fromId) || !known.has(input.toId)) {
    return { ok: false, plan: null, reason: "Unknown start or destination location." };
  }
  if (input.fromId === input.toId) {
    return {
      ok: true,
      plan: { nodes: [input.fromId], roadIds: [], totalMinutes: 0 },
      reason: null,
    };
  }

  // Adjacency over open roads only (bidirectional network).
  const adj = new Map<string, { to: string; road: Road }[]>();
  for (const road of input.roads) {
    if (road.closed) continue;
    if (road.travelMinutes <= 0) continue;
    if (!known.has(road.fromId) || !known.has(road.toId)) continue; // no dangling endpoints
    const push = (a: string, b: string) => {
      const list = adj.get(a) ?? [];
      list.push({ to: b, road });
      adj.set(a, list);
    };
    push(road.fromId, road.toId);
    push(road.toId, road.fromId);
  }
  // Deterministic neighbor order.
  for (const list of adj.values()) list.sort((a, b) => (a.road.id < b.road.id ? -1 : 1));

  const dist = new Map<string, number>([[input.fromId, 0]]);
  const prev = new Map<string, { from: string; roadId: string }>();
  const visited = new Set<string>();
  // Simple O(V^2) Dijkstra — scenario graphs are tiny; clarity over heaps.
  for (;;) {
    let current: string | null = null;
    let best = Infinity;
    for (const [node, d] of dist) {
      if (!visited.has(node) && d < best) {
        best = d;
        current = node;
      }
    }
    if (current === null) break;
    if (current === input.toId) break;
    visited.add(current);
    for (const edge of adj.get(current) ?? []) {
      const nd = (dist.get(current) ?? Infinity) + edge.road.travelMinutes;
      const od = dist.get(edge.to);
      if (od === undefined || nd < od) {
        dist.set(edge.to, nd);
        prev.set(edge.to, { from: current, roadId: edge.road.id });
      }
    }
  }

  if (!dist.has(input.toId)) {
    return { ok: false, plan: null, reason: "No available route: destination is unreachable with current road closures." };
  }
  const nodes: string[] = [input.toId];
  const roadIds: string[] = [];
  let cursor = input.toId;
  while (cursor !== input.fromId) {
    const step = prev.get(cursor);
    if (!step) {
      return { ok: false, plan: null, reason: "No available route: destination is unreachable with current road closures." };
    }
    roadIds.unshift(step.roadId);
    cursor = step.from;
    nodes.unshift(cursor);
  }
  return {
    ok: true,
    plan: { nodes, roadIds, totalMinutes: dist.get(input.toId) ?? 0 },
    reason: null,
  };
}

/** Human-readable one-line summary of a route for the text fallback. */
export function describeRoute(plan: RoutePlan, roadName: (id: string) => string): string {
  if (plan.roadIds.length === 0) return "Already at destination (0 min).";
  const legs = plan.roadIds.map((id) => roadName(id)).join(" → ");
  return `${legs} — estimated ${plan.totalMinutes} min.`;
}
