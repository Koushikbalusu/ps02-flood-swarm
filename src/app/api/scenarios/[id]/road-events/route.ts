export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { applyRoadEvent } from "@/domain/dispatch";
import { roadEventSchema, formatIssues } from "@/server/validation";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/**
 * POST /api/scenarios/[id]/road-events — close or reopen a road.
 * Idempotent via eventId. Closures replan in-flight orders from their
 * current waypoint; reopenings resume blocked orders on the same
 * assignment. Weather readings never call this — only explicit events.
 */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => null);
    const parsed = roadEventSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    const { repo } = await requireOwnedScenario(params.id);
    const now = new Date().toISOString();
    const eventId = parsed.data.eventId ?? `evt-${randomUUID()}`;
    const result = await repo.transact(params.id, (s) =>
      applyRoadEvent(
        s,
        {
          id: eventId,
          roadId: parsed.data.roadId,
          closed: parsed.data.closed,
          source: parsed.data.source,
          note: parsed.data.note || (parsed.data.closed ? "Closed by coordinator." : "Reopened by coordinator."),
        },
        now,
      ),
    );
    const entry = await repo.load(params.id);
    return json({ ok: true, ...result, state: entry?.state ?? null });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
