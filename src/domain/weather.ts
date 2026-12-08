import type { ScenarioState, WeatherEvent, WeatherSource } from "./types";

/**
 * Weather agent: ingests simulated events, optional observed readings,
 * or coordinator-entered road-status updates. Tracks source, timestamp,
 * and event id; duplicate event ids are ignored safely.
 *
 * A weather observation records conditions ONLY — only an explicit
 * closure flag changes road availability (via the road-events path).
 */

export interface IngestResult {
  applied: boolean;
  duplicate: boolean;
  message: string;
}

export function ingestWeatherEvent(
  state: ScenarioState,
  event: { id: string; source: WeatherSource; note: string; observedAt: string },
): IngestResult {
  if (state.weatherEvents[event.id]) {
    return { applied: false, duplicate: true, message: `Duplicate weather event ignored (${event.id}).` };
  }
  const record: WeatherEvent = {
    id: event.id,
    source: event.source,
    roadId: null,
    closeRoad: false,
    note: event.note,
    observedAt: event.observedAt,
  };
  state.weatherEvents[event.id] = record;
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: event.observedAt,
    message: `Weather update (${event.source}): ${event.note}`,
  });
  return { applied: true, duplicate: false, message: "Weather update recorded. Road availability unchanged." };
}

/** Store an observed/live reading; conditions only, never closes roads. */
export function recordReading(
  state: ScenarioState,
  reading: { source: "simulated" | "live"; observedAt: string; summary: string; alert: string | null },
): void {
  state.reading = { ...reading, stale: false, unavailable: false };
  state.timeline.push({
    id: `tl-${state.seq++}`,
    at: reading.observedAt,
    message: `Weather reading (${reading.source}): ${reading.summary}`,
  });
}
