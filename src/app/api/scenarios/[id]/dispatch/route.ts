export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { orchestrator } from "@/domain/orchestrator";
import { dispatchSchema, formatIssues } from "@/server/validation";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/** POST /api/scenarios/[id]/dispatch — select plan + commit atomically. */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => null);
    const parsed = dispatchSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    const { repo } = await requireOwnedScenario(params.id);
    const key = parsed.data.idempotencyKey ?? `key-${randomUUID()}`;
    const now = new Date().toISOString();
    const result = await repo.transact(params.id, (s) =>
      orchestrator.dispatch(s, parsed.data.requestId, key, now),
    );
    if (!result.ok) {
      const entry = await repo.load(params.id);
      return json({ ok: false, error: result.reasons.join(" "), reasons: result.reasons, state: entry?.state ?? null }, 422);
    }
    const entry = await repo.load(params.id);
    return json({ ok: true, order: result.order, state: entry?.state ?? null });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
