import type { ScenarioState } from "../domain/types";

/**
 * Seeded flood scenario fixture. The router, supplier selection, and
 * state machine contain NO special cases for these names or ids — the
 * demo runs through the same code paths as a manual scenario.
 *
 * Layout (schematic 0..100 coordinates):
 *   Depot Base (10,50) — vehicle V1 starts here
 *   Supplier A (25,30) — 60 water kits  (cannot fulfill 100 alone)
 *   Supplier B (25,70) — 140 water kits (fulfills 100)
 *   Junction J1 (50,50) — waypoint past the bridge
 *   Camp A   (85,50) — requests 100 water kits
 *
 * Roads:
 *   Depot Link:  Depot Base <-> Supplier B site (8 min)
 *   Cross Road:  Supplier A site <-> Supplier B site (5 min)
 *   Bridge Road: Supplier A site <-> Junction J1 (6 min, primary, closable)
 *   Camp Highway: Junction J1 <-> Camp A (12 min)
 *   South Road:  Supplier B site <-> Camp A via south (30 min, alternate)
 *   Depot Spur:  Depot Base <-> Supplier A site (10 min)
 *
 * Primary committed plan: Depot -> Depot Spur -> Supplier A? No — the
 * selected supplier is B (only one with 140 >= 100). Hmm: to make the
 * demo close Bridge Road *after pickup* with the vehicle past a waypoint
 * from which both paths show, the vehicle must travel B -> ... -> Camp A
 * via Bridge Road. Supplier B is at (25,70); Bridge Road connects
 * Supplier A site <-> J1. For the B -> camp route to use Bridge Road,
 * add: Supplier B site <-> Supplier A site "Cross Road" (5 min). Then
 * B -> Cross -> Bridge -> Camp Highway = 5+6+12 = 23 vs
 * South Road direct = 30. Primary uses Bridge Road; closure reroutes to
 * South Road. Both paths demonstrable from J1 or Supplier A site.
 */
export function seedFloodScenario(scenarioId: string, name: string): ScenarioState {
  const at = (iso: string) => iso;
  const state: ScenarioState = {
    id: scenarioId,
    name,
    mode: "demo",
    locations: {
      "loc-depot": { id: "loc-depot", name: "Depot Base", kind: "base", x: 10, y: 50 },
      "loc-sup-a": { id: "loc-sup-a", name: "Supplier A site", kind: "supplier", x: 25, y: 30 },
      "loc-sup-b": { id: "loc-sup-b", name: "Supplier B site", kind: "supplier", x: 25, y: 70 },
      "loc-j1": { id: "loc-j1", name: "Junction J1", kind: "junction", x: 50, y: 50 },
      "loc-camp-a": { id: "loc-camp-a", name: "Camp A", kind: "camp", x: 85, y: 50, lat: 17.385, lng: 78.4867 },
    },
    roads: {
      "road-depot-spur": {
        id: "road-depot-spur", name: "Depot Spur",
        fromId: "loc-depot", toId: "loc-sup-a", travelMinutes: 10, closed: false,
      },
      "road-depot-link": {
        id: "road-depot-link", name: "Depot Link",
        fromId: "loc-depot", toId: "loc-sup-b", travelMinutes: 8, closed: false,
      },
      "road-cross": {
        id: "road-cross", name: "Cross Road",
        fromId: "loc-sup-a", toId: "loc-sup-b", travelMinutes: 5, closed: false,
      },
      "road-bridge": {
        id: "road-bridge", name: "Bridge Road",
        fromId: "loc-sup-a", toId: "loc-j1", travelMinutes: 6, closed: false,
      },
      "road-camp-hwy": {
        id: "road-camp-hwy", name: "Camp Highway",
        fromId: "loc-j1", toId: "loc-camp-a", travelMinutes: 12, closed: false,
      },
      "road-south": {
        id: "road-south", name: "South Road",
        fromId: "loc-sup-b", toId: "loc-camp-a", travelMinutes: 30, closed: false,
      },
    },
    suppliers: {
      "sup-a": {
        id: "sup-a", name: "Supplier A", locationId: "loc-sup-a",
        stock: [{ supplyType: "water_kits", onHand: 60, reserved: 0 }],
      },
      "sup-b": {
        id: "sup-b", name: "Supplier B", locationId: "loc-sup-b",
        stock: [{ supplyType: "water_kits", onHand: 140, reserved: 0 }],
      },
    },
    vehicles: {
      "veh-1": {
        id: "veh-1", name: "Truck 1", atLocationId: "loc-depot",
        status: "available", capacity: 200, loadQty: 0,
      },
    },
    requests: {
      "req-1": {
        id: "req-1", campLocationId: "loc-camp-a",
        supplyType: "water_kits", quantity: 100,
        status: "open", createdAt: at("2026-12-08T00:00:00.000Z"),
      },
    },
    orders: {},
    weatherEvents: {},
    reading: {
      source: "simulated",
      observedAt: at("2026-12-08T00:00:00.000Z"),
      summary: "Heavy rain upstream; river rising near Bridge Road.",
      alert: "Bridge Road at risk of closure.",
      stale: false,
      unavailable: false,
    },
    timeline: [
      {
        id: "tl-seed",
        at: at("2026-12-08T00:00:00.000Z"),
        message: "Demo scenario loaded: Camp A requests 100 water kits.",
      },
    ],
    seq: 100,
  };
  return state;
}

/** The reproducible demo closure: Bridge Road, fired after pickup. */
export const DEMO_CLOSURE = {
  roadId: "road-bridge",
  note: "Simulated flash flood: Bridge Road closed.",
} as const;
