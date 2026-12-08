import { cookies } from "next/headers";
import { randomUUID } from "crypto";

/**
 * Workspace isolation: each browser session owns its scenario via an
 * unguessable token in a secure, HTTP-only, SameSite cookie. The token
 * is resolved server-side on every request and must match the scenario's
 * recorded owner. Workspace ids from request bodies are never trusted.
 */

const COOKIE_NAME = "ps02_session";

export interface Session {
  token: string;
  scenarioId: string | null;
}

/** Read the session; create a token if none exists (response sets it). */
export function getSession(): Session {
  const store = cookies();
  const token = store.get(COOKIE_NAME)?.value ?? randomUUID() + "-" + randomUUID();
  const scenarioId = store.get(COOKIE_NAME + "_sid")?.value ?? null;
  const isNew = !store.get(COOKIE_NAME);
  if (isNew) {
    store.set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return { token, scenarioId };
}

/** Bind the session to a scenario after creation (ownership claim). */
export function bindScenario(scenarioId: string): void {
  const store = cookies();
  store.set(COOKIE_NAME + "_sid", scenarioId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearBinding(): void {
  const store = cookies();
  store.delete(COOKIE_NAME + "_sid");
}
