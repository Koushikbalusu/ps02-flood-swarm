import type { Credential } from "firebase-admin/app";
import type { ScenarioState } from "@/domain/types";
import type { ScenarioRepository } from "./types";
import { createWifCredential, wifSettingsFromEnv } from "@/server/integrations/gcp-wif";

/**
 * Firestore repository for Vercel production.
 * Uses short-lived Workload Identity Federation credentials (Vercel OIDC ->
 * Google STS -> service-account impersonation); no keys are committed,
 * stored, or logged. Falls back to a service-account JSON env var or local
 * Application Default Credentials for non-Vercel use.
 *
 * Lazy-initializes firebase-admin so builds and local runs never require
 * credentials. Each scenario is one document, so one Firestore transaction
 * covers every atomic change.
 */

/** True only on real Vercel infrastructure (builds and functions). */
export function isVercelProduction(): boolean {
  return process.env.VERCEL === "1";
}

const COLLECTION = "ps02_scenarios";

interface DocShape {
  ownerToken: string;
  state: ScenarioState;
  updatedAt: string;
}

let adminPromise: Promise<import("firebase-admin/firestore").Firestore> | null = null;

function projectId(): string {
  const id = (process.env.FIRESTORE_PROJECT_ID ?? "").trim();
  if (!id) {
    throw new Error(
      "CONFIG_ERROR:Firestore is not configured: set FIRESTORE_PROJECT_ID " +
        "(and FIRESTORE_DATABASE_ID) as Vercel environment variables. See .env.example.",
    );
  }
  return id;
}

function databaseId(): string {
  return (process.env.FIRESTORE_DATABASE_ID ?? "").trim() || "(default)";
}

/** Optional service-account JSON fallback (sensitive; prefer WIF on Vercel). */
function serviceAccountJson(): string | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    JSON.parse(raw);
    return raw;
  } catch {
    throw new Error("CONFIG_ERROR:FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.");
  }
}

async function buildCredential(): Promise<Credential> {
  const wif = wifSettingsFromEnv();
  if (wif) return createWifCredential(wif);
  const saJson = serviceAccountJson();
  if (saJson) {
    const { cert } = await import("firebase-admin/app");
    return cert(JSON.parse(saJson) as Parameters<typeof cert>[0]);
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const { applicationDefault } = await import("firebase-admin/app");
    return applicationDefault();
  }
  throw new Error(
    "CONFIG_ERROR:Firestore credentials are missing: configure Workload Identity " +
      "Federation (GOOGLE_CLOUD_PROJECT_NUMBER, GOOGLE_WIF_POOL_ID, " +
      "GOOGLE_WIF_PROVIDER_ID, FIRESTORE_SERVICE_ACCOUNT_EMAIL) or " +
      "FIREBASE_SERVICE_ACCOUNT_JSON. See .env.example.",
  );
}

async function db(): Promise<import("firebase-admin/firestore").Firestore> {
  if (!adminPromise) {
    adminPromise = (async () => {
      // NOTE: use the module namespace, not `.default` — under Next's
      // server bundling the synthetic default export is undefined.
      const admin = await import("firebase-admin/app");
      const { getFirestore } = await import("firebase-admin/firestore");
      const credential = await buildCredential();
      const existing = admin.getApps();
      const app = existing[0] ?? admin.initializeApp({ projectId: projectId(), credential });
      return getFirestore(app, databaseId());
    })();
  }
  return adminPromise;
}

export function createFirestoreRepository(): ScenarioRepository {
  return {
    kind: "firestore",
    async create(state, ownerToken) {
      const firestoreDb = await db();
      const doc: DocShape = { ownerToken, state, updatedAt: new Date().toISOString() };
      await firestoreDb.collection(COLLECTION).doc(state.id).create(doc);
    },
    async load(scenarioId) {
      const firestoreDb = await db();
      const snap = await firestoreDb.collection(COLLECTION).doc(scenarioId).get();
      if (!snap.exists) return null;
      const doc = snap.data() as DocShape;
      return { state: doc.state, ownerToken: doc.ownerToken };
    },
    async transact<T>(scenarioId: string, mutate: (state: ScenarioState) => T): Promise<T> {
      const firestoreDb = await db();
      const ref = firestoreDb.collection(COLLECTION).doc(scenarioId);
      return firestoreDb.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new Error("Scenario not found.");
        const doc = snap.data() as DocShape;
        // Deep-clone out of the snapshot, mutate, write back — short txn,
        // no external calls inside (callers compute Gemini/weather first).
        const working: ScenarioState = JSON.parse(JSON.stringify(doc.state));
        const result = mutate(working);
        tx.set(ref, {
          ownerToken: doc.ownerToken,
          state: working,
          updatedAt: new Date().toISOString(),
        });
        return result;
      });
    },
    async replace(scenarioId, state) {
      const firestoreDb = await db();
      const ref = firestoreDb.collection(COLLECTION).doc(scenarioId);
      await firestoreDb.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new Error("Scenario not found.");
        const doc = snap.data() as DocShape;
        tx.set(ref, {
          ownerToken: doc.ownerToken,
          state,
          updatedAt: new Date().toISOString(),
        });
      });
    },
    async delete(scenarioId) {
      const firestoreDb = await db();
      await firestoreDb.collection(COLLECTION).doc(scenarioId).delete();
    },
  };
}

/** True when production Firestore has a project plus a credential path. */
export function firestoreConfigured(): boolean {
  if (!(process.env.FIRESTORE_PROJECT_ID ?? "").trim()) return false;
  return (
    wifSettingsFromEnv() !== null ||
    Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) ||
    Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS)
  );
}
