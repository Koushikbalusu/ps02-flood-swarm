import { backendStatus } from "@/server/repositories";
import { wifSettingsFromEnv } from "@/server/integrations/gcp-wif";
import { json } from "@/server/http";

/** GET /api/health — deploy smoke test (no secrets, no state). */
export async function GET() {
  return json({
    ok: true,
    service: "ps02-flood-swarm",
    backend: backendStatus(),
    integrations: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      weather: Boolean(process.env.GOOGLE_WEATHER_API_KEY),
      wif: wifSettingsFromEnv() !== null,
    },
  });
}
