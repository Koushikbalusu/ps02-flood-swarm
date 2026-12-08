export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { supplierStockSchema, formatIssues } from "@/server/validation";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string; supplierId: string };
}

/** PATCH — set on-hand stock for one supply type (reserved untouched). */
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => null);
    const parsed = supplierStockSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      const sup = s.suppliers[params.supplierId];
      if (!sup) throw new Error("Supplier not found.");
      const line = sup.stock.find((l) => l.supplyType === parsed.data.supplyType);
      if (line) {
        if (parsed.data.onHand < line.reserved) {
          throw new Error(`On-hand cannot drop below reserved (${line.reserved}).`);
        }
        line.onHand = parsed.data.onHand;
      } else {
        sup.stock.push({ supplyType: parsed.data.supplyType, onHand: parsed.data.onHand, reserved: 0 });
      }
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}

/** DELETE — refuse when an active order holds this supplier's stock. */
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      const sup = s.suppliers[params.supplierId];
      if (!sup) throw new Error("Supplier not found.");
      for (const order of Object.values(s.orders)) {
        if (["delivered", "cancelled"].includes(order.state)) continue;
        if (order.supplierId === params.supplierId) {
          throw new Error(`Cannot delete ${sup.name}: active order ${order.id} reserved its stock.`);
        }
      }
      delete s.suppliers[params.supplierId];
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
