import { describe, expect, it } from "vitest";
import {
  locationSchema,
  requestSchema,
  roadEventSchema,
  roadSchema,
  vehicleSchema,
} from "@/server/validation";

describe("input validation", () => {
  it("rejects coordinates outside 0–100 and bad lat/lng", () => {
    expect(locationSchema.safeParse({ name: "X", kind: "camp", x: 101, y: 50 }).success).toBe(false);
    expect(locationSchema.safeParse({ name: "X", kind: "camp", x: 10, y: 50, lat: 95 }).success).toBe(false);
    expect(locationSchema.safeParse({ name: "X", kind: "camp", x: 10, y: 50, lat: 17, lng: 78 }).success).toBe(true);
  });

  it("rejects non-positive quantities and unbounded strings", () => {
    expect(requestSchema.safeParse({ campLocationId: "c", supplyType: "water_kits", quantity: 0 }).success).toBe(false);
    expect(requestSchema.safeParse({ campLocationId: "c", supplyType: "water_kits", quantity: 1.5 }).success).toBe(false);
    expect(requestSchema.safeParse({ campLocationId: "c", supplyType: "x".repeat(41), quantity: 1 }).success).toBe(false);
  });

  it("rejects zero travel time and oversized events", () => {
    expect(roadSchema.safeParse({ name: "R", fromId: "a", toId: "b", travelMinutes: 0 }).success).toBe(false);
    expect(roadEventSchema.safeParse({ roadId: "r", closed: true, note: "x".repeat(281) }).success).toBe(false);
  });

  it("rejects invalid vehicle capacity", () => {
    expect(vehicleSchema.safeParse({ name: "V", locationId: "l", capacity: 0 }).success).toBe(false);
  });
});
