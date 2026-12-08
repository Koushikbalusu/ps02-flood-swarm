"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { api } from "@/lib/api";

export default function HomePage() {
  const router = useRouter();
  const [busy, setBusy] = useState<"demo" | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("My flood scenario");

  const run = async (kind: "demo" | "new") => {
    setError(null);
    setBusy(kind);
    try {
      const res = kind === "demo" ? await api.loadDemo() : await api.createScenario(name.trim() || undefined);
      try {
        localStorage.setItem("ps02_scenario", res.scenarioId);
      } catch {
        /* storage optional */
      }
      router.push(kind === "demo" ? `/dispatch?scenario=${res.scenarioId}` : `/setup?scenario=${res.scenarioId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start a workspace.");
      setBusy(null);
    }
  };

  return (
    <>
      <TopBar workspaceName="No workspace yet" mode="custom" backend="—" scenarioId={null} />
      <main id="main">
        <h1>Flood relief dispatch</h1>
        <p>
          Coordinate flood relief from one dashboard: create a scenario with your own camps, suppliers,
          inventory, vehicles, and roads, then watch the system allocate stock and simulate delivery. A
          road closure during transit reroutes the vehicle from its current position — same order, same
          vehicle, same reservation.
        </p>
        <p className="status-line">
          Hackathon prototype: weather, vehicle movement, and travel times are simulated estimates. Routes
          are computed inside your road network and are not verified safe for a real emergency. All
          quantities use the same unit (“kits”).
        </p>
        <div className="grid-2">
          <section className="card" aria-labelledby="demo-heading">
            <h2 id="demo-heading">Run flood demo</h2>
            <p>
              Loads Camp A (100 water kits), Supplier A (60 kits), Supplier B (140 kits), one truck, and a
              road network with Bridge Road plus an alternate route. One reproducible closure reroutes the
              delivery mid-transit.
            </p>
            <button type="button" onClick={() => run("demo")} disabled={busy !== null}>
              {busy === "demo" ? "Loading demo…" : "Run flood demo"}
            </button>
          </section>
          <section className="card" aria-labelledby="new-heading">
            <h2 id="new-heading">Create scenario</h2>
            <p>Start with an empty isolated workspace and your own setup.</p>
            <label htmlFor="scn-name">Workspace name</label>
            <input id="scn-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            <button type="button" onClick={() => run("new")} disabled={busy !== null}>
              {busy === "new" ? "Creating…" : "Create scenario"}
            </button>
          </section>
        </div>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
      </main>
    </>
  );
}
