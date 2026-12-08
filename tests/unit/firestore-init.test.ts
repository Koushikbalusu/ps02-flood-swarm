import { afterEach, describe, expect, it } from "vitest";
import { Firestore } from "@google-cloud/firestore";
import { createFirestoreDb } from "@/server/repositories/firestore";

/**
 * Regression test for the Vercel failure:
 * "Failed to initialize Google Cloud Firestore client with the available
 * credentials." firebase-admin rejected our custom Credential wrapper at
 * client-init time, so this test exercises the REAL production client
 * initialization (offline-safe: file staging + constructor, no RPCs).
 */

const KEYS = [
  "FIRESTORE_PROJECT_ID",
  "FIRESTORE_DATABASE_ID",
  "GOOGLE_CLOUD_PROJECT_NUMBER",
  "GOOGLE_WIF_POOL_ID",
  "GOOGLE_WIF_PROVIDER_ID",
  "FIRESTORE_SERVICE_ACCOUNT_EMAIL",
  "FIREBASE_SERVICE_ACCOUNT_JSON",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "VERCEL_OIDC_TOKEN",
];

const saved = new Map<string, string | undefined>();
afterEach(() => {
  for (const [k, v] of saved) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  saved.clear();
});

function setEnv(vars: Record<string, string>): void {
  for (const k of KEYS) {
    if (!(k in vars) && !saved.has(k)) saved.set(k, process.env[k]);
    if (!(k in vars)) delete process.env[k];
  }
  for (const [k, v] of Object.entries(vars)) {
    if (!saved.has(k)) saved.set(k, process.env[k]);
    process.env[k] = v;
  }
}

function dummyJwt(): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: "test", iat: 1, exp: 9999999999 })}.sig`;
}

describe("production repository initialization", () => {
  it("initializes the real Firestore client on the WIF path without network", async () => {
    setEnv({
      FIRESTORE_PROJECT_ID: "promptwars-flood-swarm",
      FIRESTORE_DATABASE_ID: "(default)",
      GOOGLE_CLOUD_PROJECT_NUMBER: "123",
      GOOGLE_WIF_POOL_ID: "vercel-pool",
      GOOGLE_WIF_PROVIDER_ID: "vercel-oidc",
      FIRESTORE_SERVICE_ACCOUNT_EMAIL: "sa@p.iam.gserviceaccount.com",
      VERCEL_OIDC_TOKEN: dummyJwt(),
    });
    const db = await createFirestoreDb();
    expect(db).toBeInstanceOf(Firestore);
    expect(typeof db.runTransaction).toBe("function");
    expect(typeof db.collection).toBe("function");
  });

  it("reports missing project config clearly instead of constructing", async () => {
    setEnv({});
    await expect(createFirestoreDb()).rejects.toThrow(/CONFIG_ERROR.*FIRESTORE_PROJECT_ID/);
  });

  it("rejects malformed service-account JSON clearly", async () => {
    setEnv({
      FIRESTORE_PROJECT_ID: "promptwars-flood-swarm",
      FIREBASE_SERVICE_ACCOUNT_JSON: "{not json",
    });
    await expect(createFirestoreDb()).rejects.toThrow(/CONFIG_ERROR.*valid JSON/);
  });
});
