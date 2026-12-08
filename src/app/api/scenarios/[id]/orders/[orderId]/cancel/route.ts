export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { orchestrator } from "@/domain/orchestrator";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string; orderId: string };
}

/** POST — cancel an order (pre-pickup only; reservation released). */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const { repo } = await requireOwnedScenario(params.id);
    const now = new Date().toISOString();
    const order = await repo.transact(params.id, (s) => orchestrator.cancel(s, params.orderId, now));
    const entry = await repo.load(params.id);
    return json({ ok: true, order, state: entry?.state ?? null });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
