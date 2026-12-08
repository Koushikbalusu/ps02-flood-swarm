import type { ScenarioState } from "@/domain/types";
import type { ScenarioRepository } from "./types";

/**
 * Firestore repository for Cloud Run production.
 * Uses the Cloud Run service identity (Application Default Credentials);
 * no service-account keys are committed or read. Each scenario is one
 * document so a Firestore transaction covers every atomic change.
 * Lazy-initializes firebase-admin so local builds never require credentials.
 */

const COLLECTION = "ps02_scenarios";

interface DocShape {
  ownerToken: string;
  state: ScenarioState;
  updatedAt: string;
}

let adminPromise: Promise<import("firebase-admin/firestore").Firestore> | null = null;

async function db(): Promise<import("firebase-admin/firestore").Firestore> {
  if (!adminPromise) {
    adminPromise = (async () => {
      const admin = await import("firebase-admin/app");
      const { getFirestore } = await import("firebase-admin/firestore");
      const projectId = process.env.FIRESTORE_PROJECT_ID;
      if (!projectId) {
        throw new Error(
          "Firestore is not configured: set FIRESTORE_PROJECT_ID (and FIRESTORE_DATABASE_ID).",
        );
      }
      const existing = admin.getApps();
      const app = existing[0] ?? admin.initializeApp({ projectId });
      const databaseId = process.env.FIRESTORE_DATABASE_ID || "(default)";
      return getFirestore(app, databaseId);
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

/** True when production persistence is configured. */
export function firestoreConfigured(): boolean {
  return Boolean(process.env.FIRESTORE_PROJECT_ID);
}
