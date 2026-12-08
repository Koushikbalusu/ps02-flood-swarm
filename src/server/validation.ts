import { z } from "zod";

/**
 * Server-side input validation. Every API handler parses its body and
 * params through these schemas. Bounds keep scenarios small and public
 * inputs safe. Client errors are returned without stack traces.
 */

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(80);
const supplyType = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9_ -]+$/);
const positiveInt = z.number().int().min(1).max(100000);
const coord = z.number().min(0).max(100);
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

export const scenarioCreateSchema = z.object({
  mode: z.enum(["demo", "custom"]),
  name: name.optional(),
});

export const locationSchema = z.object({
  name,
  kind: z.enum(["camp", "supplier", "junction", "base"]),
  x: coord,
  y: coord,
  lat: lat.optional(),
  lng: lng.optional(),
});

export const roadSchema = z.object({
  name,
  fromId: id,
  toId: id,
  travelMinutes: z.number().min(0.5).max(1440),
});

export const supplierSchema = z.object({
  name,
  locationId: id,
  stock: z
    .array(
      z.object({
        supplyType,
        onHand: z.number().int().min(0).max(1000000),
        reserved: z.number().int().min(0).max(1000000).optional().default(0),
      }),
    )
    .min(1)
    .max(20),
});

export const supplierStockSchema = z.object({
  supplyType,
  onHand: z.number().int().min(0).max(1000000),
});

export const vehicleSchema = z.object({
  name,
  locationId: id,
  capacity: positiveInt,
  status: z.enum(["available", "maintenance"]).optional().default("available"),
});

export const requestSchema = z.object({
  campLocationId: id,
  supplyType,
  quantity: positiveInt,
});

export const parseRequestSchema = z.object({
  text: z.string().trim().min(3).max(1000),
});

export const dispatchSchema = z.object({
  requestId: id,
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export const roadEventSchema = z.object({
  roadId: id,
  closed: z.boolean(),
  note: z.string().trim().max(280).optional().default(""),
  eventId: z.string().trim().min(1).max(128).optional(),
  source: z.enum(["simulated", "manual"]).optional().default("manual"),
});

export const idParamSchema = id;

export function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
}
