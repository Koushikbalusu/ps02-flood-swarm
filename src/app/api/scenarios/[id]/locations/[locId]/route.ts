export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { locationSchema, formatIssues } from "@/server/validation";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string; locId: string };
}

/** PATCH — rename / move a location. */
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => null);
    const parsed = locationSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      const loc = s.locations[params.locId];
      if (!loc) throw new Error("Location not found.");
      s.locations[params.locId] = { ...loc, ...parsed.data, id: params.locId };
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}

/** DELETE — refuse when an active order depends on the location. */
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      const loc = s.locations[params.locId];
      if (!loc) throw new Error("Location not found.");
      for (const road of Object.values(s.roads)) {
        if (road.fromId === params.locId || road.toId === params.locId) {
          throw new Error(`Cannot delete ${loc.name}: road "${road.name}" connects to it. Delete the road first.`);
        }
      }
      for (const sup of Object.values(s.suppliers)) {
        if (sup.locationId === params.locId) {
          throw new Error(`Cannot delete ${loc.name}: supplier ${sup.name} is based there.`);
        }
      }
      for (const v of Object.values(s.vehicles)) {
        if (v.atLocationId === params.locId && v.status === "assigned") {
          throw new Error(`Cannot delete ${loc.name}: ${v.name} is there on an active order.`);
        }
      }
      for (const order of Object.values(s.orders)) {
        if (["delivered", "cancelled"].includes(order.state)) continue;
        const nodes = [...(order.leg1?.nodes ?? []), ...(order.leg2?.nodes ?? [])];
        if (nodes.includes(params.locId)) {
          throw new Error(`Cannot delete ${loc.name}: active order ${order.id} routes through it.`);
        }
      }
      delete s.locations[params.locId];
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
