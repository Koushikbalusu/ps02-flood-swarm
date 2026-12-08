export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { parseReliefRequest } from "@/server/integrations/gemini";
import { parseRequestSchema, formatIssues } from "@/server/validation";
import { getSession } from "@/server/session";
import { throttle } from "@/server/ratelimit";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/**
 * POST /api/scenarios/[id]/requests/parse — Gemini parses free text into
 * a REVIEWABLE form. Never creates a request or dispatches by itself.
 * Throttled: 10 parses / 10 min per session.
 */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const session = getSession();
    if (!throttle(session.token, "parse", 10, 10 * 60 * 1000)) {
      return clientError("Too many parse requests. Wait a few minutes or use the manual form.", 429);
    }
    const body = await req.json().catch(() => null);
    const parsed = parseRequestSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    const { state } = await requireOwnedScenario(params.id);
    const camps = Object.values(state.locations)
      .filter((l) => l.kind === "camp")
      .map((l) => ({ id: l.id, name: l.name }));
    const result = await parseReliefRequest(parsed.data.text, camps);
    // unknown_camp still carries a review (supply type + quantity), so the
    // client can pre-fill the form; only a null review is a hard failure.
    const ok = result.status === "ok" || result.status === "unknown_camp";
    return json({ ok, ...result, geminiModel: process.env.GEMINI_MODEL || "gemini-2.0-flash" });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
