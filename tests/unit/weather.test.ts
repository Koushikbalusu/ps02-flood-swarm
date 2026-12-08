import { describe, expect, it } from "vitest";
import { seedFloodScenario } from "@/fixtures/flood-scenario";
import { ingestWeatherEvent, recordReading } from "@/domain/weather";

describe("weather agent", () => {
  it("ignores duplicate event ids", () => {
    const state = seedFloodScenario("s", "s");
    const first = ingestWeatherEvent(state, { id: "w1", source: "simulated", note: "rain", observedAt: "2026-12-08T00:00:00.000Z" });
    const second = ingestWeatherEvent(state, { id: "w1", source: "simulated", note: "rain", observedAt: "2026-12-08T00:01:00.000Z" });
    expect(first.applied).toBe(true);
    expect(second.duplicate).toBe(true);
    expect(Object.keys(state.weatherEvents)).toHaveLength(1);
  });

  it("records readings as conditions only — roads untouched", () => {
    const state = seedFloodScenario("s", "s");
    recordReading(state, {
      source: "live",
      observedAt: "2026-12-08T02:00:00.000Z",
      summary: "Heavy rain, 29°C",
      alert: null,
    });
    expect(state.reading?.summary).toMatch(/Heavy rain/);
    expect(Object.values(state.roads).every((r) => !r.closed)).toBe(true);
  });
});
