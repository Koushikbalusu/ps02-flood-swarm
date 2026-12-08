"use client";

import type { MouseEvent } from "react";
import type { Order, ScenarioState } from "@/domain/types";

/**
 * Schematic road map as inline SVG. Coordinates are 0..100 on each axis
 * (origin top-left), stated in the UI. Closed roads use a dashed pattern
 * plus a text label — never color alone. Every map click action has a
 * form/list equivalent.
 */
export function ScenarioMap({
  state,
  onPick,
  pickMode,
}: {
  state: ScenarioState;
  onPick?: (x: number, y: number) => void;
  pickMode?: boolean;
}) {
  const locations = Object.values(state.locations);
  const roads = Object.values(state.roads);
  const orders = Object.values(state.orders).filter(
    (o) => !["delivered", "cancelled"].includes(o.state),
  );
  const active: Order | null = orders.sort((a, b) => (a.id < b.id ? -1 : 1))[0] ?? null;
  const vehicle = active ? state.vehicles[active.vehicleId] : null;
  const vehicleLoc = vehicle ? state.locations[vehicle.atLocationId] : null;

  const roadSet = new Set<string>();
  if (active) {
    for (const r of [...(active.leg1?.roadIds ?? []), ...(active.leg2?.roadIds ?? [])]) roadSet.add(r);
  }
  const travelled = new Set(active?.travelledRoadIds ?? []);
  const original = new Set(active?.originalRoadIds ?? []);

  const colorForKind = (kind: string) =>
    kind === "camp" ? "#7bd88f" : kind === "supplier" ? "#ffd166" : kind === "base" ? "#7bc4ff" : "#b9cdd6";

  const shapeForKind = (kind: string, x: number, y: number, color: string) =>
    kind === "camp" ? (
      <rect x={x - 3} y={y - 3} width={6} height={6} fill={color} stroke="#0e1621" strokeWidth={1} />
    ) : kind === "supplier" ? (
      <circle cx={x} cy={y} r={3.2} fill={color} stroke="#0e1621" strokeWidth={1} />
    ) : (
      <polygon points={`${x},${y - 3.5} ${x + 3.2},${y + 2.5} ${x - 3.2},${y + 2.5}`} fill={color} stroke="#0e1621" strokeWidth={1} />
    );

  const handleClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!pickMode || !onPick) return;
    const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    onPick(Math.max(0, Math.min(100, x)), Math.max(0, Math.min(100, y)));
  };

  return (
    <div className="map-wrap">
      <svg
        viewBox="0 0 100 100"
        role="img"
        aria-label="Schematic road map. Coordinates run 0 to 100 on each axis."
        style={{ width: "100%", height: "auto", background: "#0b141d", borderRadius: 8 }}
        onClick={handleClick}
      >
        <defs>
          <pattern id="closed-hatch" width="3" height="3" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <rect width="3" height="3" fill="#5a2020" />
            <line x1="0" y1="0" x2="0" y2="3" stroke="#ff7b7b" strokeWidth="1" />
          </pattern>
        </defs>
        {roads.map((r) => {
          const a = state.locations[r.fromId];
          const b = state.locations[r.toId];
          if (!a || !b) return null;
          const isActive = roadSet.has(r.id);
          const isTravelled = travelled.has(r.id);
          const wasOriginal = original.has(r.id);
          const stroke = r.closed
            ? "url(#closed-hatch)"
            : isTravelled
              ? "#8a9aa5"
              : isActive
                ? "#ffd166"
                : "#33505f";
          return (
            <g key={r.id}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={stroke}
                strokeWidth={isActive ? 1.6 : 1}
                strokeDasharray={r.closed ? "2 1.2" : isTravelled ? "1.5 1" : undefined}
                vectorEffect="non-scaling-stroke"
              >
                <title>
                  {r.name}: {r.closed ? `CLOSED (${wasOriginal ? "was on original route, " : ""}${r.travelMinutes} min)` : `${r.travelMinutes} min${isActive ? ", on current route" : ""}${isTravelled ? ", already travelled" : ""}`}
                </title>
              </line>
              <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 1.5} fontSize={3.2} fill="#b9cdd6" textAnchor="middle">
                {r.name}
                {r.closed ? " (closed)" : ""}
              </text>
            </g>
          );
        })}
        {locations.map((l) => (
          <g key={l.id}>
            {shapeForKind(l.kind, l.x, l.y, colorForKind(l.kind))}
            <text x={l.x} y={l.y + 6} fontSize={3.4} fill="#f2f6f8" textAnchor="middle">
              {l.name}
            </text>
            <title>{`${l.name} (${l.kind}) at ${l.x}, ${l.y}`}</title>
          </g>
        ))}
        {vehicleLoc && vehicle && (
          <g className="vehicle-dot">
            <circle cx={vehicleLoc.x} cy={vehicleLoc.y - 1} r={2} fill="#ffffff" stroke="#141414" strokeWidth={0.6} />
            <text x={vehicleLoc.x} y={vehicleLoc.y - 4.5} fontSize={3.2} fill="#ffffff" textAnchor="middle">
              {vehicle.name} (here)
            </text>
            <title>
              {vehicle.name} at {vehicleLoc.name}
            </title>
          </g>
        )}
      </svg>
      <div className="map-legend" aria-label="Map legend">
        <ul>
          <li><span className="swatch" style={{ background: "#7bd88f" }} /> Camp (square)</li>
          <li><span className="swatch" style={{ background: "#ffd166" }} /> Supplier (circle)</li>
          <li><span className="swatch" style={{ background: "#7bc4ff" }} /> Vehicle base (triangle)</li>
          <li><span className="swatch" style={{ background: "#ffd166" }} /> Current route</li>
          <li><span className="swatch" style={{ background: "repeating-linear-gradient(45deg,#5a2020,#5a2020 2px,#ff7b7b 2px,#ff7b7b 3px)" }} /> Closed road (dashed + label)</li>
          <li><span className="swatch" style={{ background: "#ffffff" }} /> Vehicle position</li>
        </ul>
      </div>
    </div>
  );
}
