"use client";

import Link from "next/link";

export function TopBar({
  workspaceName,
  mode,
  backend,
  scenarioId,
}: {
  workspaceName: string;
  mode: string;
  backend: string;
  scenarioId: string | null;
}) {
  return (
    <header className="topbar">
      <strong>Flood Relief Dispatch</strong>
      <span className="badge" aria-label={`Workspace ${workspaceName}`}>
        {workspaceName}
      </span>
      <span className="badge">{mode === "demo" ? "Demo data" : "Custom scenario"}</span>
      <span className="badge">Backend: {backend}</span>
      <nav aria-label="Primary">
        <ul>
          <li>
            <Link href="/">Home</Link>
          </li>
          <li>
            <Link href={scenarioId ? `/setup?scenario=${scenarioId}` : "/setup"}>Setup</Link>
          </li>
          <li>
            <Link href={scenarioId ? `/dispatch?scenario=${scenarioId}` : "/dispatch"}>Dispatch</Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
