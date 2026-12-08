import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Google Workload Identity Federation (WIF) auth for Vercel, via the
 * SUPPORTED path: Application Default Credentials backed by an
 * external-account JSON file.
 *
 * Why a file and not a Credential object: neither firebase-admin
 * (`admin.credential.*` whitelist rejects custom wrappers at Firestore
 * client init) nor `@google-cloud/firestore` Settings (only accepts
 * `keyFilename` / `{client_email, private_key}` key shapes) accept a
 * programmatic external-account credential. But the ADC file format fully
 * supports external accounts — file-sourced OIDC subject tokens, STS
 * exchange, and service-account impersonation are all stock
 * google-auth-library behavior. So this module stages two 0600 files per
 * instance (the current OIDC token + the external-account JSON pointing
 * at it) and aims GOOGLE_APPLICATION_CREDENTIALS at the config.
 *
 * The token file is rewritten on every repository operation because
 * Vercel rotates the OIDC token (60–90 min TTL); a stale file would break
 * the next STS refresh after a warm instance outlives it.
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

export interface StagedWif {
  configPath: string;
  tokenPath: string;
}

function tokenPath(): string {
  return join(tmpdir(), `ps02-vercel-oidc-${process.pid}`);
}

function configPath(): string {
  return join(tmpdir(), `ps02-wif-config-${process.pid}.json`);
}

/**
 * Stage (or refresh) the ADC files for WIF. Safe to call per operation:
 * two small file writes, no network. Must run inside a request scope on
 * Vercel so getVercelOidcToken() can see the function token header.
 */
export async function ensureWifAuth(settings: WifSettings): Promise<StagedWif> {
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
  const tPath = tokenPath();
  await fs.writeFile(tPath, token, { mode: 0o600 });
  const cPath = configPath();
  const config = {
    type: "external_account",
    audience: wifAudience(settings),
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: impersonationUrl(settings.serviceAccountEmail),
    credential_source: { file: tPath },
  };
  await fs.writeFile(cPath, JSON.stringify(config), { mode: 0o600 });
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS !== cPath) {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = cPath;
  }
  return { configPath: cPath, tokenPath: tPath };
}
