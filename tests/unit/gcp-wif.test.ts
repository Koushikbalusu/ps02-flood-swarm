import { afterEach, describe, expect, it } from "vitest";
import {
  createWifCredential,
  impersonationUrl,
  wifAudience,
  wifSettingsFromEnv,
} from "@/server/integrations/gcp-wif";
import { backendStatus } from "@/server/repositories";
import { firestoreConfigured } from "@/server/repositories/firestore";

const KEYS = [
  "VERCEL",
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

/** Unsigned dummy JWT with a far-future expiry (offline construction only). */
function dummyJwt(): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: "test", iat: 1, exp: 9999999999 })}.sig`;
}

describe("wif settings", () => {
  it("returns null unless all four WIF variables are set", () => {
    setEnv({});
    expect(wifSettingsFromEnv()).toBeNull();
    setEnv({
      GOOGLE_CLOUD_PROJECT_NUMBER: "123",
      GOOGLE_WIF_POOL_ID: "pool",
      GOOGLE_WIF_PROVIDER_ID: "provider",
    });
    expect(wifSettingsFromEnv()).toBeNull(); // service account email missing
  });

  it("parses complete settings and formats audience + impersonation URL", () => {
    setEnv({
      GOOGLE_CLOUD_PROJECT_NUMBER: "123",
      GOOGLE_WIF_POOL_ID: "vercel-pool",
      GOOGLE_WIF_PROVIDER_ID: "vercel-oidc",
      FIRESTORE_SERVICE_ACCOUNT_EMAIL: "sa@p.iam.gserviceaccount.com",
    });
    const s = wifSettingsFromEnv();
    expect(s).toMatchObject({ projectNumber: "123", poolId: "vercel-pool" });
    expect(wifAudience(s!)).toBe(
      "//iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/vercel-pool/providers/vercel-oidc",
    );
    expect(impersonationUrl(s!.serviceAccountEmail)).toBe(
      "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/sa@p.iam.gserviceaccount.com:generateAccessToken",
    );
  });

  it("fails clearly when no OIDC token is available (nothing leaks)", async () => {
    setEnv({
      GOOGLE_CLOUD_PROJECT_NUMBER: "123",
      GOOGLE_WIF_POOL_ID: "pool",
      GOOGLE_WIF_PROVIDER_ID: "provider",
      FIRESTORE_SERVICE_ACCOUNT_EMAIL: "sa@p.iam.gserviceaccount.com",
    });
    const s = wifSettingsFromEnv()!;
    await expect(createWifCredential(s)).rejects.toThrow(/OIDC federation/i);
  });

  it("builds a credential offline when a token is present (no network yet)", async () => {
    setEnv({
      GOOGLE_CLOUD_PROJECT_NUMBER: "123",
      GOOGLE_WIF_POOL_ID: "pool",
      GOOGLE_WIF_PROVIDER_ID: "provider",
      FIRESTORE_SERVICE_ACCOUNT_EMAIL: "sa@p.iam.gserviceaccount.com",
      VERCEL_OIDC_TOKEN: dummyJwt(),
    });
    const cred = await createWifCredential(wifSettingsFromEnv()!);
    expect(typeof cred.getAccessToken).toBe("function");
  });
});

describe("backend selection", () => {
  it("uses memory locally, misconfigured on Vercel without config, firestore when complete", () => {
    setEnv({});
    expect(backendStatus()).toBe("memory");
    expect(firestoreConfigured()).toBe(false);

    setEnv({ VERCEL: "1" });
    expect(backendStatus()).toBe("misconfigured");

    setEnv({
      VERCEL: "1",
      FIRESTORE_PROJECT_ID: "promptwars-flood-swarm",
      GOOGLE_CLOUD_PROJECT_NUMBER: "123",
      GOOGLE_WIF_POOL_ID: "pool",
      GOOGLE_WIF_PROVIDER_ID: "provider",
      FIRESTORE_SERVICE_ACCOUNT_EMAIL: "sa@p.iam.gserviceaccount.com",
    });
    expect(backendStatus()).toBe("firestore");
    expect(firestoreConfigured()).toBe(true);
  });
});
