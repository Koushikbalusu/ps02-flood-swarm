export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { requestSchema, formatIssues } from "@/server/validation";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/** POST /api/scenarios/[id]/requests — create a relief request (manual form). */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => null);
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      const camp = s.locations[parsed.data.campLocationId];
      if (!camp) throw new Error("Unknown destination: pick a camp from the list.");
      if (camp.kind !== "camp") throw new Error("Destination must be a camp location.");
      const reqId = `req-${randomUUID()}`;
      s.requests[reqId] = {
        id: reqId,
        campLocationId: parsed.data.campLocationId,
        supplyType: parsed.data.supplyType,
        quantity: parsed.data.quantity,
        status: "open",
        createdAt: new Date().toISOString(),
      };
      s.timeline.push({
        id: `tl-${s.seq++}`,
        at: new Date().toISOString(),
        message: `Request ${reqId}: ${parsed.data.quantity} ${parsed.data.supplyType} for ${camp.name}.`,
      });
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
