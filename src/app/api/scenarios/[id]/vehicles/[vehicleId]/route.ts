export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string; vehicleId: string };
}

/** DELETE — refuse when the vehicle is assigned to an active order. */
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      const veh = s.vehicles[params.vehicleId];
      if (!veh) throw new Error("Vehicle not found.");
      if (veh.status === "assigned") {
        throw new Error(`Cannot delete ${veh.name}: it is assigned to an active order.`);
      }
      delete s.vehicles[params.vehicleId];
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
