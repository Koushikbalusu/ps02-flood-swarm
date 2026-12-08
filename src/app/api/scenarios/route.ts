export const runtime = "nodejs";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { getRepository } from "@/server/repositories";
import { bindScenario, clearBinding, getSession } from "@/server/session";
import { scenarioCreateSchema, formatIssues } from "@/server/validation";
import { clientError, json, originOk, toMessage, toStatus } from "@/server/http";
import type { ScenarioState } from "@/domain/types";

/** POST /api/scenarios — create an empty custom workspace. */
export async function POST(req: NextRequest) {
  try {
    if (!originOk(req)) return clientError("Invalid request origin.", 403);
    const body = await req.json().catch(() => null);
    const parsed = scenarioCreateSchema.safeParse(body);
    if (!parsed.success) return clientError(formatIssues(parsed.error));
    if (parsed.data.mode === "demo") {
      return clientError("Use /api/scenarios/demo to load the demo.", 400);
    }
    const repo = getRepository();
    const session = getSession();
    const id = `scn-${randomUUID()}`;
    const now = new Date().toISOString();
    const state: ScenarioState = {
      id,
      name: parsed.data.name ?? "Untitled flood scenario",
      mode: "custom",
      locations: {},
      roads: {},
      suppliers: {},
      vehicles: {},
      requests: {},
      orders: {},
      weatherEvents: {},
      reading: null,
      timeline: [{ id: "tl-0", at: now, message: "Workspace created. Add locations, roads, suppliers, and vehicles." }],
      seq: 1,
    };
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

/** DELETE /api/scenarios — unbind this session (data stays until reset). */
export async function DELETE(req: NextRequest) {
  if (!originOk(req)) return clientError("Invalid request origin.", 403);
  clearBinding();
  return json({ ok: true });
}
