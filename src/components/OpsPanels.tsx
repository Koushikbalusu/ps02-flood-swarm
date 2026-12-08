"use client";

import { useState } from "react";
import type { Order, ScenarioState } from "@/domain/types";
import { api } from "@/lib/api";

function roadName(state: ScenarioState, id: string): string {
  return state.roads[id]?.name ?? id;
}

/** Text fallback for the current route: roads + ETA, no color needed. */
export function routeSummary(state: ScenarioState, order: Order): string {
  const roads = [...(order.leg1?.roadIds ?? []), ...(order.leg2?.roadIds ?? [])];
  if (roads.length === 0) return order.pickedUp ? "At destination area." : "At pickup site.";
  return `${roads.map((r) => roadName(state, r)).join(" → ")} — estimated ${order.etaMinutes} min.`;
}

export function OrderPanel({
  scenarioId,
  state,
  onUpdate,
}: {
  scenarioId: string;
  state: ScenarioState;
  onUpdate: (s: ScenarioState) => void;
}) {
  const orders = Object.values(state.orders).sort((a, b) => (a.id < b.id ? -1 : 1));
  const [dispatching, setDispatching] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const openRequests = Object.values(state.requests).filter((r) => r.status === "open");

  const dispatch = async (requestId: string) => {
    setError(null);
    setInfo(null);
    setDispatching(requestId);
    try {
      const res = await api.dispatch(scenarioId, requestId, `key-${requestId}`);
      if (res.state) onUpdate(res.state);
      setInfo("Order committed: stock reserved and vehicle assigned.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dispatch failed.");
    } finally {
      setDispatching(null);
    }
  };

  const act = async (orderId: string, kind: "resume" | "cancel") => {
    setError(null);
    setInfo(null);
    try {
      const res = kind === "resume" ? await api.resume(scenarioId, orderId) : await api.cancel(scenarioId, orderId);
      if (res.state) onUpdate(res.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  };

  return (
    <section className="card" aria-labelledby="orders-heading">
      <h2 id="orders-heading">Orders</h2>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <p className="notice good" role="status">
          {info}
        </p>
      )}
      {openRequests.length > 0 && (
        <>
          <h3>Open requests</h3>
          <ul>
            {openRequests.map((r) => (
              <li key={r.id}>
                {r.quantity} {r.supplyType} for {state.locations[r.campLocationId]?.name ?? "?"} ({r.id}){" "}
                <button type="button" onClick={() => dispatch(r.id)} disabled={dispatching === r.id}>
                  {dispatching === r.id ? "Dispatching…" : "Dispatch"}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {orders.length === 0 && openRequests.length === 0 && (
        <p className="status-line">No requests yet. Create one above to dispatch an order.</p>
      )}
      {orders.map((o) => {
        const supplier = state.suppliers[o.supplierId];
        const vehicle = state.vehicles[o.vehicleId];
        const atLoc = vehicle ? state.locations[vehicle.atLocationId] : undefined;
        const nextRoadId = !o.pickedUp ? o.leg1?.roadIds[0] : o.leg2?.roadIds[0];
        return (
          <article key={o.id} className="card" aria-label={`Order ${o.id}`}>
            <h3>
              Order {o.id} — {o.state.replace(/_/g, " ")}
            </h3>
            <dl className="kv">
              <dt>Supply</dt>
              <dd>
                {o.quantity} {o.supplyType}
              </dd>
              <dt>Supplier</dt>
              <dd>{supplier?.name ?? "?"}</dd>
              <dt>Vehicle</dt>
              <dd>
                {vehicle?.name ?? "?"} (capacity {vehicle?.capacity ?? "?"} kits)
              </dd>
              <dt>Vehicle now</dt>
              <dd>{atLoc?.name ?? "?"}</dd>
              <dt>Next road</dt>
              <dd>{nextRoadId ? roadName(state, nextRoadId) : o.state === "delivered" ? "Delivered" : "—"}</dd>
              <dt>ETA</dt>
              <dd>estimated {o.etaMinutes} min (compressed simulation time)</dd>
            </dl>
            <p className="status-line">Route: {routeSummary(state, o)}</p>
            {o.state === "needs_review" && o.blockReason && (
              <p className="notice warn" role="alert">
                Needs review: {o.blockReason}
              </p>
            )}
            {o.state === "needs_review" && (
              <button type="button" onClick={() => act(o.id, "resume")}>
                Resume on open route
              </button>
            )}
            {!["delivered", "cancelled"].includes(o.state) && !o.pickedUp && (
              <button type="button" className="secondary" onClick={() => act(o.id, "cancel")}>
                Cancel order
              </button>
            )}
          </article>
        );
      })}
    </section>
  );
}

export function RoadControls({
  scenarioId,
  state,
  onUpdate,
}: {
  scenarioId: string;
  state: ScenarioState;
  onUpdate: (s: ScenarioState) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [eventNote, setEventNote] = useState("Closed by coordinator.");

  const toggle = async (roadId: string, closed: boolean) => {
    setError(null);
    try {
      const res = await api.roadEvent(scenarioId, {
        roadId,
        closed,
        note: eventNote,
        eventId: `evt-${roadId}-${closed ? "close" : "open"}-${Date.now()}`,
        source: "manual",
      });
      if (res.state) onUpdate(res.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Road update failed.");
    }
  };

  return (
    <section className="card" aria-labelledby="roads-heading">
      <h2 id="roads-heading">Road network</h2>
      <label htmlFor="event-note">Note attached to the next closure/reopen event</label>
      <input id="event-note" value={eventNote} onChange={(e) => setEventNote(e.target.value)} maxLength={280} />
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <ul>
        {Object.values(state.roads).map((r) => (
          <li key={r.id}>
            {r.name}: {state.locations[r.fromId]?.name} ↔ {state.locations[r.toId]?.name}, {r.travelMinutes} min,{" "}
            <strong>{r.closed ? "CLOSED" : "open"}</strong>{" "}
            <button type="button" className="secondary" onClick={() => toggle(r.id, !r.closed)}>
              {r.closed ? `Reopen ${r.name}` : `Close ${r.name}`}
            </button>
          </li>
        ))}
      </ul>
      {Object.values(state.roads).length === 0 && <p className="status-line">No roads yet. Add two locations, then connect them in Setup.</p>}
      {Object.values(state.locations).filter(
        (l) => !Object.values(state.roads).some((r) => r.fromId === l.id || r.toId === l.id),
      ).length > 0 && (
        <p className="notice warn" role="status">
          Some pins have no road connection and cannot be reached until connected.
        </p>
      )}
    </section>
  );
}

export function WeatherCard({
  scenarioId,
  state,
  onUpdate,
  liveAvailable,
}: {
  scenarioId: string;
  state: ScenarioState;
  onUpdate: (s: ScenarioState) => void;
  liveAvailable: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [campId, setCampId] = useState("");
  const reading = state.reading;
  const camps = Object.values(state.locations).filter((l) => l.kind === "camp");

  const fetchLive = async () => {
    setError(null);
    if (!campId) return setError("Pick a camp with coordinates first.");
    setBusy(true);
    try {
      const res = await api.liveWeather(scenarioId, campId);
      if (res.state) onUpdate(res.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live weather failed. Simulation still works.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="weather-heading">
      <h2 id="weather-heading">Weather</h2>
      {!reading && <p className="status-line">No weather information yet.</p>}
      {reading && (
        <dl className="kv">
          <dt>Source</dt>
          <dd>{reading.source === "live" ? "Live (Google Weather API)" : "Simulated (labels the demo clearly)"}</dd>
          <dt>Observed</dt>
          <dd>{reading.observedAt}</dd>
          <dt>Conditions</dt>
          <dd>{reading.summary}</dd>
          <dt>Alert</dt>
          <dd>{reading.alert ?? "None"}</dd>
        </dl>
      )}
      <p className="status-line">
        A reading only informs the coordinator — only an explicit road closure event changes routing.
      </p>
      {liveAvailable ? (
        <>
          <label htmlFor="wx-camp">Live conditions at camp</label>
          <select id="wx-camp" value={campId} onChange={(e) => setCampId(e.target.value)}>
            <option value="">Select a camp…</option>
            {camps.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {typeof c.lat !== "number" ? " (no coordinates)" : ""}
              </option>
            ))}
          </select>
          <button type="button" className="secondary" onClick={fetchLive} disabled={busy}>
            {busy ? "Fetching…" : "Fetch live weather"}
          </button>
        </>
      ) : (
        <p className="status-line">Live weather is not configured — simulated status above still works.</p>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function Timeline({ state }: { state: ScenarioState }) {
  const events = [...state.timeline].reverse().slice(0, 50);
  return (
    <section className="card" aria-labelledby="timeline-heading">
      <h2 id="timeline-heading">Activity timeline</h2>
      {events.length === 0 && <p className="status-line">Nothing happened yet.</p>}
      <ol className="timeline">
        {events.map((e) => (
          <li key={e.id}>
            <time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time> — {e.message}
          </li>
        ))}
      </ol>
    </section>
  );
}
