import { describe, expect, it } from "vitest";
import {
  geminiModelName,
  interpretModelOutput,
  normalizeSupplyType,
  parseReliefRequest,
} from "@/server/integrations/gemini";

const CAMPS = [{ id: "loc-camp-a", name: "Camp A" }];

describe("gemini parsing", () => {
  it("accepts valid model output and resolves the camp", () => {
    const res = interpretModelOutput(
      'Sure! {"destinationName": "Camp A", "supplyType": "water kits", "quantity": 100} let me know.',
      CAMPS,
    );
    expect(res.status).toBe("ok");
    expect(res.review).toEqual({ campLocationId: "loc-camp-a", supplyType: "water_kits", quantity: 100 });
  });

  it("rejects malformed output with a manual-form fallback", () => {
    const res = interpretModelOutput("no json here at all", CAMPS);
    expect(res.status).toBe("invalid");
    expect(res.error).toMatch(/manual form/);
  });

  it("rejects schema violations (negative quantity)", () => {
    const res = interpretModelOutput(
      '{"destinationName": "Camp A", "supplyType": "water_kits", "quantity": -5}',
      CAMPS,
    );
    expect(res.status).toBe("invalid");
  });

  it("flags unknown camps without creating anything", () => {
    const res = interpretModelOutput(
      '{"destinationName": "Camp Z", "supplyType": "water_kits", "quantity": 10}',
      CAMPS,
    );
    expect(res.status).toBe("unknown_camp");
    expect(res.review?.campLocationId).toBeNull();
    expect(res.error).toMatch(/Camp Z/);
  });

  it("defaults to gemini-3.5-flash-lite unless overridden", () => {
    delete process.env.GEMINI_MODEL;
    expect(geminiModelName()).toBe("gemini-3.5-flash-lite");
    process.env.GEMINI_MODEL = "custom-model";
    expect(geminiModelName()).toBe("custom-model");
    delete process.env.GEMINI_MODEL;
  });

  it("normalizes supply-type phrasing", () => {
    expect(normalizeSupplyType("Water Kits")).toBe("water_kits");
    expect(normalizeSupplyType("medical")).toBe("medical_kits");
    expect(normalizeSupplyType("blankets")).toBe("blankets");
  });

  it("reports unavailable when no key is configured (manual form path)", async () => {
    const saved = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const res = await parseReliefRequest("Camp A needs 10 water kits", CAMPS);
      expect(res.status).toBe("unavailable");
      expect(res.error).toMatch(/manual form/);
    } finally {
      if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
    }
  });
});
