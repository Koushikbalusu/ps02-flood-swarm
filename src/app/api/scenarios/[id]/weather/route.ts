export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { recordReading } from "@/domain/weather";
import { fetchCurrentConditions, weatherConfigured } from "@/server/integrations/weather-api";
import { clientError, json, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/**
 * GET /api/scenarios/[id]/weather?locationId=… — live conditions at a
 * camp's coordinates via the Google Weather API (optional). Records
 * conditions only; never changes roads. Unavailable without a key.
 */
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const locationId = new URL(req.url).searchParams.get("locationId");
    if (!locationId) return clientError("locationId is required.");
    if (!weatherConfigured()) {
      return json({ ok: false, error: "Live weather is not configured. Simulation controls still work.", configured: false });
    }
    const { repo } = await requireOwnedScenario(params.id);
    const entry = await repo.load(params.id);
    const loc = entry?.state.locations[locationId];
    if (!loc) return clientError("Location not found.");
    if (typeof loc.lat !== "number" || typeof loc.lng !== "number") {
      return clientError("This location has no real-world coordinates (lat/lng).");
    }
    const live = await fetchCurrentConditions(loc.lat, loc.lng);
    const state = await repo.transact(params.id, (s) => {
      recordReading(s, { source: "live", observedAt: live.observedAt, summary: live.summary, alert: live.alert });
      return s;
    });
    return json({ ok: true, configured: true, reading: state.reading, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
