import type { Firestore } from "@google-cloud/firestore";
import type { ScenarioState } from "@/domain/types";
import type { ScenarioRepository } from "./types";
import { ensureWifAuth, wifSettingsFromEnv } from "@/server/integrations/gcp-wif";

/**
 * Firestore repository for Vercel production, authenticated through
 * WIF-backed Application Default Credentials (see gcp-wif.ts for why the
 * ADC file — not a Credential object — is the supported path: both
 * firebase-admin and @google-cloud/firestore Settings reject custom or
 * external-account credentials passed programmatically).
 *
 * Credential priority: WIF (Vercel) -> service-account JSON env var ->
 * local ADC (gcloud application-default login). No keys are committed,
 * stored, or logged. Lazy-initializes the client so builds and local runs
 * never require credentials. Each scenario is one document, so one
 * Firestore transaction covers every atomic change.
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

let dbPromise: Promise<Firestore> | null = null;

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

/** Raw service-account JSON fallback (sensitive; prefer WIF on Vercel). */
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

/**
 * Build the production Firestore client. Offline-safe: performs no network
 * I/O (ADC file + client construction only), so unit tests can exercise
 * this exact initialization path. Exported as a regression seam: the
 * previous firebase-admin wrapper threw HERE on Vercel.
 */
export async function createFirestoreDb(): Promise<Firestore> {
  const { Firestore } = await import("@google-cloud/firestore");
  const pid = projectId();
  const did = databaseId();
  const wif = wifSettingsFromEnv();
  if (wif) {
    await ensureWifAuth(wif);
    return new Firestore({ projectId: pid, databaseId: did });
  }
  const saJson = serviceAccountJson();
  if (saJson) {
    const parsed = JSON.parse(saJson) as { client_email?: string; private_key?: string };
    if (!parsed.client_email || !parsed.private_key) {
      throw new Error("CONFIG_ERROR:FIREBASE_SERVICE_ACCOUNT_JSON must contain client_email and private_key.");
    }
    return new Firestore({
      projectId: pid,
      databaseId: did,
      credentials: { client_email: parsed.client_email, private_key: parsed.private_key },
    });
  }
  return new Firestore({ projectId: pid, databaseId: did });
}

async function db(): Promise<Firestore> {
  if (!dbPromise) dbPromise = createFirestoreDb();
  return dbPromise;
}

/** Fresh client for one repository operation (refreshes the OIDC staging first). */
async function freshDb(): Promise<Firestore> {
  const wif = wifSettingsFromEnv();
  if (wif) await ensureWifAuth(wif);
  return db();
}

export function createFirestoreRepository(): ScenarioRepository {
  return {
    kind: "firestore",
    async create(state, ownerToken) {
      const firestoreDb = await freshDb();
      const doc: DocShape = { ownerToken, state, updatedAt: new Date().toISOString() };
      await firestoreDb.collection(COLLECTION).doc(state.id).create(doc);
    },
    async load(scenarioId) {
      const firestoreDb = await freshDb();
      const snap = await firestoreDb.collection(COLLECTION).doc(scenarioId).get();
      if (!snap.exists) return null;
      const doc = snap.data() as DocShape;
      return { state: doc.state, ownerToken: doc.ownerToken };
    },
    async transact<T>(scenarioId: string, mutate: (state: ScenarioState) => T): Promise<T> {
      const firestoreDb = await freshDb();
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
      const firestoreDb = await freshDb();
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
      const firestoreDb = await freshDb();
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
