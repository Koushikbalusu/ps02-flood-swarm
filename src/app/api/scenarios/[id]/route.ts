export const runtime = "nodejs";
import { backendStatus } from "@/server/repositories";
import { clientError, json, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/** GET /api/scenarios/[id] — full workspace bundle for the dashboard. */
export async function GET(_req: Request, { params }: Params) {
  void _req;
  try {
    const { state } = await requireOwnedScenario(params.id);
    const gemini = Boolean(process.env.GEMINI_API_KEY);
    const weather = Boolean(process.env.GOOGLE_WEATHER_API_KEY);
    return json({
      ok: true,
      backend: backendStatus(),
      integrations: { gemini, weather },
      state,
    });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
