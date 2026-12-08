import type { ScenarioState } from "@/domain/types";
import type { ScenarioRepository } from "./types";

/**
 * In-memory repository for local development and tests.
 * Single-process: transact() runs the callback synchronously, which is
 * atomic for Node's event loop. Production uses Firestore transactions.
 */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const scenarios = new Map<string, { state: ScenarioState; ownerToken: string }>();

export function createMemoryRepository(): ScenarioRepository {
  return {
    kind: "memory",
    async create(state, ownerToken) {
      scenarios.set(state.id, { state: clone(state), ownerToken });
    },
    async load(scenarioId) {
      const entry = scenarios.get(scenarioId);
      return entry ? { state: clone(entry.state), ownerToken: entry.ownerToken } : null;
    },
    async transact<T>(scenarioId: string, mutate: (state: ScenarioState) => T): Promise<T> {
      const entry = scenarios.get(scenarioId);
      if (!entry) throw new Error("Scenario not found.");
      const working = clone(entry.state);
      const result = mutate(working);
      entry.state = working;
      scenarios.set(scenarioId, entry);
      return result;
    },
    async replace(scenarioId, state) {
      const entry = scenarios.get(scenarioId);
      if (!entry) throw new Error("Scenario not found.");
      entry.state = clone(state);
    },
    async delete(scenarioId) {
      scenarios.delete(scenarioId);
    },
  };
}

/** Test helper: isolated repository per test. */
export function createIsolatedMemoryRepository(): ScenarioRepository {
  const store = new Map<string, { state: ScenarioState; ownerToken: string }>();
  return {
    kind: "memory",
    async create(state, ownerToken) {
      store.set(state.id, { state: clone(state), ownerToken });
    },
    async load(scenarioId) {
      const entry = store.get(scenarioId);
      return entry ? { state: clone(entry.state), ownerToken: entry.ownerToken } : null;
    },
    async transact<T>(scenarioId: string, mutate: (state: ScenarioState) => T): Promise<T> {
      const entry = store.get(scenarioId);
      if (!entry) throw new Error("Scenario not found.");
      const working = clone(entry.state);
      const result = mutate(working);
      entry.state = working;
      store.set(scenarioId, entry);
      return result;
    },
    async replace(scenarioId, state) {
      const entry = store.get(scenarioId);
      if (!entry) throw new Error("Scenario not found.");
      entry.state = clone(state);
    },
    async delete(scenarioId) {
      store.delete(scenarioId);
    },
  };
}
