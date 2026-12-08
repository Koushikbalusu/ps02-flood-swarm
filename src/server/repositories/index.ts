import { createFirestoreRepository, firestoreConfigured } from "./firestore";
import { createMemoryRepository } from "./memory";
import type { ScenarioRepository } from "./types";

/**
 * Repository selector: Firestore on Cloud Run when configured,
 * otherwise the in-memory repository. A Cloud Run deployment without
 * Firestore config reports a clear configuration failure on writes.
 */
let singleton: ScenarioRepository | null = null;

export function getRepository(): ScenarioRepository {
  if (singleton) return singleton;
  singleton = firestoreConfigured() ? createFirestoreRepository() : createMemoryRepository();
  return singleton;
}

/** Test seam: reset the singleton between test files. */
export function resetRepository(): void {
  singleton = null;
}
