export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { seedFloodScenario } from "@/fixtures/flood-scenario";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/**
 * POST /api/scenarios/[id]/reset — reset ONLY this workspace.
 * Demo mode reloads the fixture; custom mode clears requests, orders,
 * events, and readings but keeps the coordinator's setup.
 */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      if (s.mode === "demo") {
        const fresh = seedFloodScenario(params.id, s.name);
        // Replace in place so the transaction persists the fixture.
        Object.assign(s, fresh);
      } else {
        s.requests = {};
        s.orders = {};
        s.weatherEvents = {};
        s.reading = null;
        s.timeline = [
          { id: `tl-${s.seq++}`, at: new Date().toISOString(), message: "Workspace reset: setup kept, activity cleared." },
        ];
        for (const v of Object.values(s.vehicles)) {
          v.status = v.status === "maintenance" ? "maintenance" : "available";
          v.loadQty = 0;
        }
        for (const sup of Object.values(s.suppliers)) {
          for (const line of sup.stock) line.reserved = 0;
        }
      }
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
