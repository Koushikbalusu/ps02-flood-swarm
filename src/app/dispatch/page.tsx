"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { ScenarioMap } from "@/components/ScenarioMap";
import { RequestForm } from "@/components/RequestForm";
import { OrderPanel, RoadControls, Timeline, WeatherCard } from "@/components/OpsPanels";
import { DEMO_CLOSURE } from "@/fixtures/flood-scenario";
import type { ScenarioState } from "@/domain/types";
import { api } from "@/lib/api";

const POLL_MS = 1500;

function DispatchInner() {
  const search = useSearchParams();
  const scenarioId =
    search.get("scenario") ??
    (typeof window !== "undefined" ? localStorage.getItem("ps02_scenario") : null);

  const [state, setState] = useState<ScenarioState | null>(null);
  const [backend, setBackend] = useState("—");
  const [integrations, setIntegrations] = useState({ gemini: false, weather: false });
  const [error, setError] = useState<string | null>(null);
  const [simRunning, setSimRunning] = useState(false);
  const [closureFired, setClosureFired] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    if (!scenarioId) return;
    try {
      const res = await api.getState(scenarioId);
      setState(res.state);
      setBackend(res.backend);
      setIntegrations(res.integrations);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the workspace.");
    }
  }, [scenarioId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const activeOrders = state
    ? Object.values(state.orders).filter((o) => !["delivered", "cancelled"].includes(o.state))
    : [];

  // Lightweight polling while the scenario is active. Stops when nothing is
  // active or the tab is hidden; the simulation only progresses while open.
  useEffect(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (!simRunning || !scenarioId || typeof document === "undefined") return;
    if (document.hidden) return;
    pollRef.current = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await api.simulate(scenarioId);
        if (res.state) {
          setState(res.state);
          const stillActive = Object.values(res.state.orders).some(
            (o) => !["delivered", "cancelled"].includes(o.state),
          );
          if (!stillActive) setSimRunning(false);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Simulation step failed.");
        setSimRunning(false);
      }
    }, POLL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [simRunning, scenarioId, activeOrders.length]);

  const stepOnce = async () => {
    if (!scenarioId) return;
    setError(null);
    try {
      const res = await api.simulate(scenarioId);
      if (res.state) setState(res.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation step failed.");
    }
  };

  const fireDemoClosure = async () => {
    if (!scenarioId) return;
    setError(null);
    try {
      const res = await api.roadEvent(scenarioId, {
        roadId: DEMO_CLOSURE.roadId,
        closed: true,
        note: DEMO_CLOSURE.note,
        eventId: `evt-demo-bridge-${Date.now()}`,
        source: "simulated",
      });
      if (res.state) setState(res.state);
      setClosureFired(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Closure failed.");
    }
  };

  const resetDemo = async () => {
    if (!scenarioId) return;
    setError(null);
    try {
      const res = await api.reset(scenarioId);
      if (res.state) setState(res.state);
      setClosureFired(false);
      setSimRunning(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed.");
    }
  };

  if (!scenarioId) {
    return (
      <main id="main">
        <p className="notice warn">
          No workspace selected. <Link href="/">Go home</Link> and run the demo or create a scenario.
        </p>
      </main>
    );
  }

  const lastOrderChange = state ? JSON.stringify(Object.values(state.orders).map((o) => [o.id, o.state, o.etaMinutes])) : "";

  return (
    <>
      <TopBar
        workspaceName={state?.name ?? "Loading…"}
        mode={state?.mode ?? "demo"}
        backend={backend}
        scenarioId={scenarioId}
      />
      <main id="main">
        <h1>Dispatch dashboard</h1>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {!state && <p className="status-line">Loading workspace…</p>}
        {state && (
          <>
            {/* Polite live region: announces order/route changes, not every tick. */}
            <div aria-live="polite" className="status-line" data-testid="order-status" data-change={lastOrderChange}>
              {activeOrders.length === 0
                ? "No active orders."
                : `${activeOrders.length} active order(s): ${activeOrders.map((o) => `${o.id} ${o.state.replace(/_/g, " ")}`).join("; ")}.`}
            </div>
            <div className="grid-2">
              <div>
                <section className="card" aria-labelledby="dispatch-map-h">
                  <h2 id="dispatch-map-h">Live map</h2>
                  <ScenarioMap state={state} />
                  <p className="status-line">
                    Schematic only — coordinates 0–100 per axis. Travel times are compressed simulation
                    estimates, not verified safe routes.
                  </p>
                </section>
                <section className="card" aria-labelledby="sim-h">
                  <h2 id="sim-h">Simulation</h2>
                  <p className="status-line">
                    Each step moves every active order one waypoint. Progress happens only while this
                    dashboard is open; closing it pauses the run.
                  </p>
                  <button type="button" onClick={() => setSimRunning((v) => !v)} disabled={activeOrders.length === 0}>
                    {simRunning ? "Pause simulation" : "Run simulation"}
                  </button>{" "}
                  <button type="button" className="secondary" onClick={stepOnce} disabled={activeOrders.length === 0}>
                    Step once
                  </button>{" "}
                  {state.mode === "demo" && (
                    <>
                      <button type="button" className="secondary" onClick={fireDemoClosure} disabled={closureFired}>
                        {closureFired ? "Demo closure fired" : "Trigger demo closure (Bridge Road)"}
                      </button>{" "}
                      <button type="button" className="secondary" onClick={resetDemo}>
                        Reset demo
                      </button>
                    </>
                  )}
                </section>
                <RoadControls scenarioId={scenarioId} state={state} onUpdate={setState} />
              </div>
              <div>
                <RequestForm
                  scenarioId={scenarioId}
                  state={state}
                  geminiAvailable={integrations.gemini}
                  onUpdate={setState}
                />
                <OrderPanel scenarioId={scenarioId} state={state} onUpdate={setState} />
                <WeatherCard
                  scenarioId={scenarioId}
                  state={state}
                  onUpdate={setState}
                  liveAvailable={integrations.weather}
                />
                <Timeline state={state} />
              </div>
            </div>
          </>
        )}
      </main>
    </>
  );
}

export default function DispatchPage() {
  return (
    <Suspense fallback={<main id="main"><p className="status-line">Loading…</p></main>}>
      <DispatchInner />
    </Suspense>
  );
}
