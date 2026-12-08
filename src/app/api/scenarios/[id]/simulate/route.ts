export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { orchestrator } from "@/domain/orchestrator";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/**
 * POST /api/scenarios/[id]/simulate — advance the simulation.
 * One call = one waypoint step for every active order (or one order).
 * Server-authoritative; duplicate-safe because each step is derived from
 * current state. The dashboard stops polling when nothing is active, and
 * the simulation does NOT progress while the dashboard is closed.
 */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => ({}));
    const orderId = typeof body?.orderId === "string" ? body.orderId : undefined;
    const { repo } = await requireOwnedScenario(params.id);
    const now = new Date().toISOString();
    const orders = await repo.transact(params.id, (s) => {
      if (orderId) return [orchestrator.tick(s, orderId, now)];
      return orchestrator.tickAll(s, now);
    });
    const entry = await repo.load(params.id);
    return json({ ok: true, orders, state: entry?.state ?? null });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
