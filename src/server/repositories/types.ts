import type { ScenarioState } from "@/domain/types";

/**
 * Scenario repository interface. Implementations: in-memory (local dev,
 * tests) and Firestore (Cloud Run). Transactions keep multi-record
 * changes atomic; external calls (Gemini, weather) stay outside them.
 */
export interface ScenarioRepository {
  kind: string;
  create(state: ScenarioState, ownerToken: string): Promise<void>;
  load(scenarioId: string): Promise<{ state: ScenarioState; ownerToken: string } | null>;
  /** Run mutate() atomically; receives the live state, persists after. */
  transact<T>(scenarioId: string, mutate: (state: ScenarioState) => T): Promise<T>;
  replace(scenarioId: string, state: ScenarioState): Promise<void>;
  delete(scenarioId: string): Promise<void>;
}
