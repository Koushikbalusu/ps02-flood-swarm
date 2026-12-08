export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { supplierSchema, formatIssues } from "@/server/validation";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/** POST /api/scenarios/[id]/suppliers — add a supplier at a location. */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => null);
    const parsed = supplierSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      if (!s.locations[parsed.data.locationId]) throw new Error("Supplier site must be an existing location.");
      const supId = `sup-${randomUUID()}`;
      s.suppliers[supId] = {
        id: supId,
        name: parsed.data.name,
        locationId: parsed.data.locationId,
        stock: parsed.data.stock.map((l) => ({ supplyType: l.supplyType, onHand: l.onHand, reserved: l.reserved })),
      };
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
