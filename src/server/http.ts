import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/server/repositories";
import { getSession } from "@/server/session";
import type { ScenarioState } from "@/domain/types";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

/** Client-safe error: message only, no stack traces. */
export function clientError(message: string, status = 400): NextResponse {
  return NextResponse.json({ ok: false, error: message }, { status });
}

/** Lightweight CSRF check: when Origin is present it must match Host. */
export function originOk(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    const o = new URL(origin);
    const host = req.headers.get("host") ?? req.headers.get("x-forwarded-host");
    return host !== null && o.host === host;
  } catch {
    return false;
  }
}

export interface OwnedScenario {
  state: ScenarioState;
  repo: ReturnType<typeof getRepository>;
}

/** Load a scenario and verify the caller's session owns it. */
export async function requireOwnedScenario(scenarioId: string): Promise<OwnedScenario> {
  const repo = getRepository();
  const entry = await repo.load(scenarioId).catch((err: unknown) => {
    throw new Error(
      err instanceof Error && err.message.includes("not configured")
        ? "CONFIG_ERROR:Firestore is not configured for this deployment."
        : "Scenario not found.",
    );
  });
  if (!entry) throw new Error("Scenario not found.");
  const session = getSession();
  if (entry.ownerToken !== session.token) {
    const err = new Error("This workspace belongs to another session.");
    (err as { status?: number }).status = 403;
    throw err;
  }
  return { state: entry.state, repo };
}

export function toStatus(error: unknown): number {
  const status = (error as { status?: number } | null)?.status;
  if (typeof status === "number") return status;
  const msg = error instanceof Error ? error.message : "";
  if (msg.startsWith("CONFIG_ERROR:")) return 503;
  return 400;
}

export function toMessage(error: unknown): string {
  const msg = error instanceof Error ? error.message : "Request failed.";
  return msg.replace(/^CONFIG_ERROR:/, "");
}
