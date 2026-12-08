"use client";

import type { ScenarioState } from "@/domain/types";

/** Thin client for the scenario APIs. All auth rides on the session cookie. */
async function call<T>(url: string, init?: RequestInit): Promise<T & { state?: ScenarioState }> {
  const res = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok || data.ok === false) {
    throw new Error(typeof data.error === "string" ? data.error : `Request failed (${res.status}).`);
  }
  return data;
}

export const api = {
  createScenario: (name?: string) =>
    call<{ scenarioId: string }>("/api/scenarios", {
      method: "POST",
      body: JSON.stringify({ mode: "custom", name }),
    }),
  loadDemo: () => call<{ scenarioId: string }>("/api/scenarios/demo", { method: "POST", body: "{}" }),
  getState: (id: string) =>
    call<{ backend: string; integrations: { gemini: boolean; weather: boolean }; state: ScenarioState }>(
      `/api/scenarios/${id}`,
    ),
  reset: (id: string) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/reset`, { method: "POST", body: "{}" }),

  addLocation: (id: string, v: object) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/locations`, { method: "POST", body: JSON.stringify(v) }),
  updateLocation: (id: string, locId: string, v: object) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/locations/${locId}`, {
      method: "PATCH",
      body: JSON.stringify(v),
    }),
  deleteLocation: (id: string, locId: string) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/locations/${locId}`, { method: "DELETE" }),

  addRoad: (id: string, v: object) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/roads`, { method: "POST", body: JSON.stringify(v) }),
  deleteRoad: (id: string, roadId: string) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/roads/${roadId}`, { method: "DELETE" }),

  addSupplier: (id: string, v: object) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/suppliers`, { method: "POST", body: JSON.stringify(v) }),
  setStock: (id: string, supId: string, v: object) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/suppliers/${supId}`, {
      method: "PATCH",
      body: JSON.stringify(v),
    }),
  deleteSupplier: (id: string, supId: string) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/suppliers/${supId}`, { method: "DELETE" }),

  addVehicle: (id: string, v: object) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/vehicles`, { method: "POST", body: JSON.stringify(v) }),
  deleteVehicle: (id: string, vehId: string) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/vehicles/${vehId}`, { method: "DELETE" }),

  createRequest: (id: string, v: object) =>
    call<{ state: ScenarioState }>(`/api/scenarios/${id}/requests`, { method: "POST", body: JSON.stringify(v) }),
  parseRequest: (id: string, text: string) =>
    call<{
      ok: boolean;
      status: string;
      error: string | null;
      review: { campLocationId: string | null; supplyType: string; quantity: number } | null;
      geminiModel?: string;
    }>(`/api/scenarios/${id}/requests/parse`, { method: "POST", body: JSON.stringify({ text }) }),

  dispatch: (id: string, requestId: string, idempotencyKey?: string) =>
    call(`/api/scenarios/${id}/dispatch`, {
      method: "POST",
      body: JSON.stringify({ requestId, idempotencyKey }),
    }),
  roadEvent: (id: string, v: object) =>
    call(`/api/scenarios/${id}/road-events`, { method: "POST", body: JSON.stringify(v) }),
  simulate: (id: string, orderId?: string) =>
    call(`/api/scenarios/${id}/simulate`, { method: "POST", body: JSON.stringify({ orderId }) }),
  resume: (id: string, orderId: string) =>
    call(`/api/scenarios/${id}/orders/${orderId}/resume`, { method: "POST", body: "{}" }),
  cancel: (id: string, orderId: string) =>
    call(`/api/scenarios/${id}/orders/${orderId}/cancel`, { method: "POST", body: "{}" }),
  liveWeather: (id: string, locationId: string) =>
    call(`/api/scenarios/${id}/weather?locationId=${encodeURIComponent(locationId)}`),
};
