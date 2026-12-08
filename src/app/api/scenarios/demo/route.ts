export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { seedFloodScenario } from "@/fixtures/flood-scenario";
import { getRepository } from "@/server/repositories";
import { bindScenario, getSession } from "@/server/session";
import { clientError, json, originOk, toMessage, toStatus } from "@/server/http";

/** POST /api/scenarios/demo — load the seeded flood scenario. */
export async function POST(req: NextRequest) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const repo = getRepository();
    const session = getSession();
    const id = `scn-${randomUUID()}`;
    const state = seedFloodScenario(id, "Flood relief demo — Riverside District");
    try {
      await repo.create(state, session.token);
    } catch (err) {
      return clientError(toMessage(err), toStatus(err));
    }
    bindScenario(id);
    return json({ ok: true, scenarioId: id });
  } catch (err) {
    return clientError(toMessage(err), toStatus(err));
  }
}
