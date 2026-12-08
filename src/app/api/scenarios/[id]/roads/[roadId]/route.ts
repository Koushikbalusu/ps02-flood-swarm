export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string; roadId: string };
}

/** DELETE — refuse when an active (non-blocked) order still plans to use it. */
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      const road = s.roads[params.roadId];
      if (!road) throw new Error("Road not found.");
      for (const order of Object.values(s.orders)) {
        if (["delivered", "cancelled", "needs_review"].includes(order.state)) continue;
        const planned = [...(order.leg1?.roadIds ?? []), ...(order.leg2?.roadIds ?? [])];
        if (planned.includes(params.roadId)) {
          throw new Error(
            `Cannot delete ${road.name}: active order ${order.id} plans to use it. Use road closure/reopening to change active deliveries.`,
          );
        }
      }
      delete s.roads[params.roadId];
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
