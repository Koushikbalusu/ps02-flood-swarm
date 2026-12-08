import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Credential } from "firebase-admin/app";

/**
 * Google Workload Identity Federation (WIF) credential for Vercel.
 *
 * Production auth path: the Vercel deployment mints a short-lived OIDC
 * token (request header `x-vercel-oidc-token`, or `VERCEL_OIDC_TOKEN` env).
 * We exchange it via Google STS for a short-lived access token that
 * impersonates a scoped service account (roles/datastore.user only).
 * No long-lived keys exist anywhere: nothing to commit, rotate, or leak.
 *
 * google-auth-library only supports file- or URL-sourced subject tokens,
 * so the current OIDC token is staged to a 0600 file on every use —
 * Vercel rotates the token, and a cached file would go stale.
 */

export interface WifSettings {
  projectNumber: string;
  poolId: string;
  providerId: string;
  serviceAccountEmail: string;
}

export function wifSettingsFromEnv(): WifSettings | null {
  const projectNumber = (process.env.GOOGLE_CLOUD_PROJECT_NUMBER ?? "").trim();
  const poolId = (process.env.GOOGLE_WIF_POOL_ID ?? "").trim();
  const providerId = (process.env.GOOGLE_WIF_PROVIDER_ID ?? "").trim();
  const serviceAccountEmail = (process.env.FIRESTORE_SERVICE_ACCOUNT_EMAIL ?? "").trim();
  if (!projectNumber || !poolId || !providerId || !serviceAccountEmail) return null;
  return { projectNumber, poolId, providerId, serviceAccountEmail };
}

/** The GCP audience identifying this pool + OIDC provider. */
export function wifAudience(settings: WifSettings): string {
  return (
    `//iam.googleapis.com/projects/${settings.projectNumber}` +
    `/locations/global/workloadIdentityPools/${settings.poolId}` +
    `/providers/${settings.providerId}`
  );
}

/** IAM Credentials endpoint that mints SA access tokens after STS exchange. */
export function impersonationUrl(serviceAccountEmail: string): string {
  return (
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/` +
    `${serviceAccountEmail}:generateAccessToken`
  );
}

let subjectTokenPath: string | null = null;

/** Stage the current Vercel OIDC token to a private file; returns its path. */
async function stageSubjectToken(): Promise<string> {
  if (!subjectTokenPath) subjectTokenPath = join(tmpdir(), `ps02-vercel-oidc-${process.pid}`);
  const { getVercelOidcToken } = await import("@vercel/oidc");
  let token: string;
  try {
    token = await getVercelOidcToken();
  } catch {
    throw new Error(
      "Vercel OIDC token is unavailable: enable OIDC federation for this project " +
        "(Vercel dashboard: Settings > Security) so Functions receive the token. " +
        "Local runs use the in-memory store instead.",
    );
  }
  await fs.writeFile(subjectTokenPath, token, { mode: 0o600 });
  return subjectTokenPath;
}

/**
 * Build a firebase-admin Credential backed by WIF. Offline until the first
 * getAccessToken() call, which performs the live STS exchange + impersonation.
 */
export async function createWifCredential(settings: WifSettings): Promise<Credential> {
  const { ExternalAccountClient } = await import("google-auth-library");
  const file = await stageSubjectToken();
  const client = ExternalAccountClient.fromJSON({
    type: "external_account",
    audience: wifAudience(settings),
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: impersonationUrl(settings.serviceAccountEmail),
    credential_source: { file },
  });
  if (!client) {
    throw new Error(
      "Could not build the Workload Identity Federation client. " +
        "Check GOOGLE_WIF_POOL_ID and GOOGLE_WIF_PROVIDER_ID.",
    );
  }
  return {
    async getAccessToken() {
      await stageSubjectToken(); // Vercel rotates the token; never reuse a stale one.
      const { token } = await client.getAccessToken();
      if (!token) throw new Error("Google STS exchange returned an empty access token.");
      return { access_token: token, expires_in: 3500 };
    },
  };
}
