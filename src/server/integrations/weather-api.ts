/**
 * Google Weather API adapter (server-side, optional).
 * Returns current conditions for a camp's coordinates. A reading records
 * conditions ONLY — it never closes roads. The simulation and manual
 * road controls work without a key; the UI shows source, observation
 * time, and stale/unavailable status.
 */
export interface LiveConditions {
  summary: string;
  alert: string | null;
  observedAt: string;
}

export function weatherConfigured(): boolean {
  return Boolean(process.env.GOOGLE_WEATHER_API_KEY);
}

/** Fetch current conditions; throws with a safe message on any failure. */
export async function fetchCurrentConditions(lat: number, lng: number): Promise<LiveConditions> {
  const key = process.env.GOOGLE_WEATHER_API_KEY;
  if (!key) throw new Error("Weather API is not configured.");
  const url =
    `https://weather.googleapis.com/v1/currentConditions:lookup` +
    `?key=${encodeURIComponent(key)}&location.latitude=${lat}&location.longitude=${lng}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Weather lookup failed (HTTP ${res.status}).`);
  const data = (await res.json()) as {
    weatherCondition?: { description?: { text?: string } };
    temperature?: { degrees?: number };
  };
  const summary = data.weatherCondition?.description?.text ?? "Conditions unavailable";
  const temp = typeof data.temperature?.degrees === "number" ? `, ${data.temperature.degrees}°C` : "";
  return { summary: `${summary}${temp}`, alert: null, observedAt: new Date().toISOString() };
}
