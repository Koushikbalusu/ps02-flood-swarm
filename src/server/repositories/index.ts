import {
  createFirestoreRepository,
  firestoreConfigured,
  isVercelProduction,
} from "./firestore";
import { createMemoryRepository } from "./memory";
import type { ScenarioRepository } from "./types";

/**
 * Repository selector. Firestore when fully configured; otherwise the
 * in-memory repository for local dev and tests. On Vercel, a missing
 * Firestore configuration is a loud startup error, never a silent
 * in-memory fallback (production data must never live in an instance).
 */
let singleton: ScenarioRepository | null = null;

export type BackendStatus = "firestore" | "memory" | "misconfigured";

/** Reportable backend state for health checks and the dashboard (no throw). */
export function backendStatus(): BackendStatus {
  if (firestoreConfigured()) return "firestore";
  return isVercelProduction() ? "misconfigured" : "memory";
}

export function getRepository(): ScenarioRepository {
  if (singleton) return singleton;
  if (firestoreConfigured()) {
    singleton = createFirestoreRepository();
    return singleton;
  }
  if (isVercelProduction()) {
    throw new Error(
      "CONFIG_ERROR:Firestore is not configured for this deployment: set " +
        "FIRESTORE_PROJECT_ID plus Workload Identity Federation variables " +
        "(or FIREBASE_SERVICE_ACCOUNT_JSON) in Vercel. " +
        "Refusing to use in-memory storage in production.",
    );
  }
  singleton = createMemoryRepository();
  return singleton;
}

/** Test seam: reset the singleton between test files. */
export function resetRepository(): void {
  singleton = null;
}
