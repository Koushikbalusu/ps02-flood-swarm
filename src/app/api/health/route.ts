import { json } from "@/server/http";

/** GET /api/health — deploy smoke test (no secrets, no state). */
export async function GET() {
  return json({
    ok: true,
    service: "ps02-flood-swarm",
    backend: process.env.FIRESTORE_PROJECT_ID ? "firestore" : "memory",
    integrations: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      weather: Boolean(process.env.GOOGLE_WEATHER_API_KEY),
    },
  });
}
