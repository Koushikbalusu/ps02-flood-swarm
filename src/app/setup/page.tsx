"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { ScenarioMap } from "@/components/ScenarioMap";
import type { ScenarioState } from "@/domain/types";
import { api } from "@/lib/api";

function SetupInner() {
  const search = useSearchParams();
  const scenarioId =
    search.get("scenario") ??
    (typeof window !== "undefined" ? localStorage.getItem("ps02_scenario") : null);

  const [state, setState] = useState<ScenarioState | null>(null);
  const [backend, setBackend] = useState("—");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pickTarget, setPickTarget] = useState<"loc" | null>(null);
  const [loc, setLoc] = useState({ name: "", kind: "camp", x: "20", y: "50", lat: "", lng: "" });
  const [road, setRoad] = useState({ name: "", fromId: "", toId: "", travelMinutes: "10" });
  const [sup, setSup] = useState({ name: "", locationId: "", supplyType: "water_kits", onHand: "100" });
  const [veh, setVeh] = useState({ name: "", locationId: "", capacity: "200" });

  const refresh = useCallback(async () => {
    if (!scenarioId) return;
    try {
      const res = await api.getState(scenarioId);
      setState(res.state);
      setBackend(res.backend);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the workspace.");
    }
  }, [scenarioId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const mutate = async (fn: () => Promise<{ state?: ScenarioState }>, okMsg: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fn();
      if (res.state) setState(res.state);
      setNotice(okMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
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

  return (
    <>
      <TopBar
        workspaceName={state?.name ?? "Loading…"}
        mode={state?.mode ?? "custom"}
        backend={backend}
        scenarioId={scenarioId}
      />
      <main id="main">
        <h1>Scenario setup</h1>
        <p className="status-line">
          Schematic coordinates run 0–100 on each axis (origin top-left). Click “Pick on map”, then click
          the map — or type coordinates. Every map action below also works from these forms.
        </p>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="notice good" role="status">
            {notice}
          </p>
        )}
        {!state && <p className="status-line">Loading workspace…</p>}
        {state && (
          <div className="grid-2">
            <div>
              <section className="card" aria-labelledby="map-h">
                <h2 id="map-h">Road map</h2>
                <ScenarioMap
                  state={state}
                  pickMode={pickTarget === "loc"}
                  onPick={(x, y) => {
                    setLoc((l) => ({ ...l, x: String(x), y: String(y) }));
                    setPickTarget(null);
                    setNotice(`Map pin set to ${x}, ${y}. Finish the location form and save.`);
                  }}
                />
                <button type="button" className="secondary" onClick={() => setPickTarget(pickTarget ? null : "loc")}>
                  {pickTarget ? "Cancel map pick" : "Pick location on map"}
                </button>
              </section>
              <section className="card" aria-labelledby="road-h">
                <h2 id="road-h">Add road</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    mutate(
                      () =>
                        api.addRoad(scenarioId, {
                          name: road.name,
                          fromId: road.fromId,
                          toId: road.toId,
                          travelMinutes: Number(road.travelMinutes),
                        }),
                      "Road added.",
                    );
                  }}
                >
                  <label htmlFor="road-name">Road name</label>
                  <input id="road-name" value={road.name} onChange={(e) => setRoad({ ...road, name: e.target.value })} required maxLength={80} />
                  <label htmlFor="road-from">From</label>
                  <select id="road-from" value={road.fromId} onChange={(e) => setRoad({ ...road, fromId: e.target.value })} required>
                    <option value="">Select…</option>
                    {Object.values(state.locations).map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <label htmlFor="road-to">To</label>
                  <select id="road-to" value={road.toId} onChange={(e) => setRoad({ ...road, toId: e.target.value })} required>
                    <option value="">Select…</option>
                    {Object.values(state.locations).map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <label htmlFor="road-min">Travel time (minutes, positive)</label>
                  <input id="road-min" inputMode="decimal" value={road.travelMinutes} onChange={(e) => setRoad({ ...road, travelMinutes: e.target.value })} required />
                  <button type="submit">Add road</button>
                </form>
                <h3>Existing roads</h3>
                <ul>
                  {Object.values(state.roads).map((r) => (
                    <li key={r.id}>
                      {r.name} ({state.locations[r.fromId]?.name} ↔ {state.locations[r.toId]?.name},{" "}
                      {r.travelMinutes} min{r.closed ? ", CLOSED" : ""}){" "}
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => mutate(() => api.deleteRoad(scenarioId, r.id), "Road deleted.")}
                      >
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <div>
              <section className="card" aria-labelledby="loc-h">
                <h2 id="loc-h">Add location</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    mutate(
                      () =>
                        api.addLocation(scenarioId, {
                          name: loc.name,
                          kind: loc.kind,
                          x: Number(loc.x),
                          y: Number(loc.y),
                          ...(loc.lat !== "" ? { lat: Number(loc.lat) } : {}),
                          ...(loc.lng !== "" ? { lng: Number(loc.lng) } : {}),
                        }),
                      "Location added.",
                    );
                  }}
                >
                  <label htmlFor="loc-name">Name</label>
                  <input id="loc-name" value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} required maxLength={80} />
                  <label htmlFor="loc-kind">Type</label>
                  <select id="loc-kind" value={loc.kind} onChange={(e) => setLoc({ ...loc, kind: e.target.value })}>
                    <option value="camp">Camp</option>
                    <option value="supplier">Supplier site</option>
                    <option value="junction">Junction</option>
                    <option value="base">Vehicle base</option>
                  </select>
                  <label htmlFor="loc-x">X (0–100)</label>
                  <input id="loc-x" inputMode="numeric" value={loc.x} onChange={(e) => setLoc({ ...loc, x: e.target.value })} required />
                  <label htmlFor="loc-y">Y (0–100)</label>
                  <input id="loc-y" inputMode="numeric" value={loc.y} onChange={(e) => setLoc({ ...loc, y: e.target.value })} required />
                  <label htmlFor="loc-lat">Latitude (optional, for live weather, −90–90)</label>
                  <input id="loc-lat" inputMode="decimal" value={loc.lat} onChange={(e) => setLoc({ ...loc, lat: e.target.value })} />
                  <label htmlFor="loc-lng">Longitude (optional, −180–180)</label>
                  <input id="loc-lng" inputMode="decimal" value={loc.lng} onChange={(e) => setLoc({ ...loc, lng: e.target.value })} />
                  <button type="submit">Add location</button>
                </form>
                <h3>Existing locations</h3>
                <ul>
                  {Object.values(state.locations).map((l) => (
                    <li key={l.id}>
                      {l.name} ({l.kind}, {l.x}, {l.y}){" "}
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => mutate(() => api.deleteLocation(scenarioId, l.id), "Location deleted.")}
                      >
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="card" aria-labelledby="sup-h">
                <h2 id="sup-h">Add supplier &amp; stock</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    mutate(
                      () =>
                        api.addSupplier(scenarioId, {
                          name: sup.name,
                          locationId: sup.locationId,
                          stock: [{ supplyType: sup.supplyType, onHand: Number(sup.onHand) }],
                        }),
                      "Supplier added.",
                    );
                  }}
                >
                  <label htmlFor="sup-name">Supplier name</label>
                  <input id="sup-name" value={sup.name} onChange={(e) => setSup({ ...sup, name: e.target.value })} required maxLength={80} />
                  <label htmlFor="sup-loc">Site</label>
                  <select id="sup-loc" value={sup.locationId} onChange={(e) => setSup({ ...sup, locationId: e.target.value })} required>
                    <option value="">Select…</option>
                    {Object.values(state.locations)
                      .filter((l) => l.kind === "supplier")
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                  </select>
                  <label htmlFor="sup-type">Supply type</label>
                  <input id="sup-type" value={sup.supplyType} onChange={(e) => setSup({ ...sup, supplyType: e.target.value })} required maxLength={40} />
                  <label htmlFor="sup-qty">On-hand kits</label>
                  <input id="sup-qty" inputMode="numeric" value={sup.onHand} onChange={(e) => setSup({ ...sup, onHand: e.target.value })} required />
                  <button type="submit">Add supplier</button>
                </form>
                <h3>Inventory (available = on-hand − reserved)</h3>
                <ul>
                  {Object.values(state.suppliers).map((s) => (
                    <li key={s.id}>
                      {s.name} @ {state.locations[s.locationId]?.name}:{" "}
                      {s.stock.map((l) => `${l.supplyType}: ${l.onHand - l.reserved} available (${l.onHand} on-hand, ${l.reserved} reserved)`).join("; ")}{" "}
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => mutate(() => api.deleteSupplier(scenarioId, s.id), "Supplier deleted.")}
                      >
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="card" aria-labelledby="veh-h">
                <h2 id="veh-h">Add vehicle</h2>
                <p className="status-line">Capacity uses the same unit as requests (“kits”).</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    mutate(
                      () =>
                        api.addVehicle(scenarioId, {
                          name: veh.name,
                          locationId: veh.locationId,
                          capacity: Number(veh.capacity),
                        }),
                      "Vehicle added.",
                    );
                  }}
                >
                  <label htmlFor="veh-name">Vehicle name</label>
                  <input id="veh-name" value={veh.name} onChange={(e) => setVeh({ ...veh, name: e.target.value })} required maxLength={80} />
                  <label htmlFor="veh-loc">Based at</label>
                  <select id="veh-loc" value={veh.locationId} onChange={(e) => setVeh({ ...veh, locationId: e.target.value })} required>
                    <option value="">Select…</option>
                    {Object.values(state.locations).map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <label htmlFor="veh-cap">Capacity (kits)</label>
                  <input id="veh-cap" inputMode="numeric" value={veh.capacity} onChange={(e) => setVeh({ ...veh, capacity: e.target.value })} required />
                  <button type="submit">Add vehicle</button>
                </form>
                <h3>Vehicles</h3>
                <ul>
                  {Object.values(state.vehicles).map((v) => (
                    <li key={v.id}>
                      {v.name}: capacity {v.capacity} kits, {v.status}, at {state.locations[v.atLocationId]?.name}{" "}
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => mutate(() => api.deleteVehicle(scenarioId, v.id), "Vehicle deleted.")}
                      >
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="card" aria-labelledby="restock-h">
                <h2 id="restock-h">Restock a supplier</h2>
                <RestockForm
                  scenarioId={scenarioId}
                  state={state}
                  onDone={(s) => {
                    setState(s);
                    setNotice("Stock updated.");
                  }}
                  onError={setError}
                />
              </section>
              <p>
                <a href={`/dispatch?scenario=${scenarioId}`}>Go to Dispatch →</a>
              </p>
            </div>
          </div>
        )}
      </main>
    </>
  );
}

function RestockForm({
  scenarioId,
  state,
  onDone,
  onError,
}: {
  scenarioId: string;
  state: ScenarioState;
  onDone: (s: ScenarioState) => void;
  onError: (msg: string | null) => void;
}) {
  const ids = Object.values(state.suppliers);
  const [supId, setSupId] = useState(ids[0]?.id ?? "");
  const [supplyType, setSupplyType] = useState("water_kits");
  const [qty, setQty] = useState("120");
  const current = supId ? ids.find((s) => s.id === supId) : undefined;
  const chosen = current ?? ids[0];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    if (!chosen) return onError("Add a supplier first.");
    const onHand = Number(qty);
    if (!Number.isInteger(onHand) || onHand < 0) return onError("On-hand kits: enter a whole number, 0 or more.");
    try {
      const res = await api.setStock(scenarioId, chosen.id, { supplyType, onHand });
      if (res.state) onDone(res.state);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Restock failed.");
    }
  };

  if (ids.length === 0) return <p className="status-line">Add a supplier first.</p>;
  return (
    <form onSubmit={submit}>
      <label htmlFor="rs-sup">Supplier</label>
      <select id="rs-sup" value={chosen?.id ?? ""} onChange={(e) => setSupId(e.target.value)}>
        {ids.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <label htmlFor="rs-type">Supply type</label>
      <input id="rs-type" value={supplyType} onChange={(e) => setSupplyType(e.target.value)} required maxLength={40} />
      <label htmlFor="rs-qty">New on-hand kits (reserved stock is kept)</label>
      <input id="rs-qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} required />
      <button type="submit">Set on-hand stock</button>
    </form>
  );
}

export default function SetupPage() {
  return (
    <Suspense fallback={<main id="main"><p className="status-line">Loading…</p></main>}>
      <SetupInner />
    </Suspense>
  );
}
