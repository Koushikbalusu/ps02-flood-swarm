export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { roadSchema, formatIssues } from "@/server/validation";
import { clientError, json, originOk, requireOwnedScenario, toMessage, toStatus } from "@/server/http";

interface Params {
  params: { id: string };
}

/** POST /api/scenarios/[id]/roads — add a road between two locations. */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => null);
    const parsed = roadSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    if (parsed.data.fromId === parsed.data.toId) {
      return clientError("A road must connect two different locations.");
    }
    const { repo } = await requireOwnedScenario(params.id);
    const state = await repo.transact(params.id, (s) => {
      if (!s.locations[parsed.data.fromId] || !s.locations[parsed.data.toId]) {
        throw new Error("Both road endpoints must be existing locations.");
      }
      const roadId = `road-${randomUUID()}`;
      s.roads[roadId] = { id: roadId, ...parsed.data, closed: false };
      return s;
    });
    return json({ ok: true, state });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
