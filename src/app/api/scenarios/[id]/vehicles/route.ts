export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { vehicleSchema, formatIssues } from "@/server/validation";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/** POST /api/scenarios/[id]/vehicles — add a vehicle at a location. */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => null);
    const parsed = vehicleSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      if (!s.locations[parsed.data.locationId]) throw new Error("Vehicle base must be an existing location.");
      const vehId = `veh-${randomUUID()}`;
      s.vehicles[vehId] = {
        id: vehId,
        name: parsed.data.name,
        atLocationId: parsed.data.locationId,
        status: parsed.data.status,
        capacity: parsed.data.capacity,
        loadQty: 0,
      };
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
