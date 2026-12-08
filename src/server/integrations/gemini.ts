import { z } from "zod";

/**
 * Gemini integration (server-side only). Parses a coordinator's free-text
 * relief request into structured fields. The API key comes from the
 * GEMINI_API_KEY environment variable (Secret Manager in Cloud Run) and
 * never reaches the browser, logs, or Git.
 *
 * Model output is validated with zod and camp names are resolved against
 * the current scenario. Model output NEVER dispatches directly — the UI
 * shows a reviewable form first, and the manual form works without Gemini.
 */

export const parsedRequestSchema = z.object({
  destinationName: z.string().trim().min(1).max(80),
  supplyType: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(1).max(100000),
});

export type ParsedRequest = z.infer<typeof parsedRequestSchema>;

export type ParseStatus = "ok" | "invalid" | "unknown_camp" | "unavailable" | "timeout";

export interface ParseResult {
  status: ParseStatus;
  parsed: ParsedRequest | null;
  /** Reviewable, corrected values (camp id resolved when known). */
  review: { campLocationId: string | null; supplyType: string; quantity: number } | null;
  error: string | null;
}

const MODEL_TIMEOUT_MS = 15000;

export function geminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

/** Configured model, defaulting to the current flash-lite model. */
export function geminiModelName(): string {
  return (process.env.GEMINI_MODEL ?? "").trim() || "gemini-3.5-flash-lite";
}

/** Normalize free-text supply mentions to scenario supply-type tokens. */
export function normalizeSupplyType(raw: string): string {
  const t = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const aliases: Record<string, string> = {
    water: "water_kits",
    water_kit: "water_kits",
    waters: "water_kits",
    food: "food_kits",
    food_pack: "food_kits",
    medicine: "medical_kits",
    medicines: "medical_kits",
    medical: "medical_kits",
  };
  return aliases[t] ?? t;
}

export async function parseReliefRequest(
  text: string,
  camps: { id: string; name: string }[],
): Promise<ParseResult> {
  if (!geminiConfigured()) {
    return { status: "unavailable", parsed: null, review: null, error: "Gemini is not configured. Use the manual form." };
  }
  const campList = camps.map((c) => c.name).join(", ") || "(no camps yet)";
  const prompt = [
    "Extract a flood-relief request as JSON with keys destinationName (string),",
    "supplyType (string), quantity (positive integer). Reply with JSON only.",
    `Known camps: ${campList}.`,
    `Request: ${text}`,
  ].join(" ");

  let raw: string;
  try {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY as string);
    const model = client.getGenerativeModel({ model: geminiModelName() });
    const timer = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), MODEL_TIMEOUT_MS),
    );
    const response = await Promise.race([model.generateContent(prompt), timer]);
    raw = response.response.text();
  } catch (err) {
    const timedOut = err instanceof Error && err.message === "timeout";
    return {
      status: timedOut ? "timeout" : "unavailable",
      parsed: null,
      review: null,
      error: timedOut
        ? "Gemini timed out. Use the manual form."
        : "Gemini request failed. Use the manual form.",
    };
  }

  return interpretModelOutput(raw, camps);
}

/**
 * Pure interpretation of model text: JSON extraction, schema validation,
 * supply-type normalization, and camp resolution. Unit-tested directly;
 * the live path above only supplies `raw`.
 */
export function interpretModelOutput(
  raw: string,
  camps: { id: string; name: string }[],
): ParseResult {
  let json: unknown;
  try {
    const match = raw.match(/\{[\s\S]*\}/);
    json = JSON.parse(match ? match[0] : raw);
  } catch {
    return { status: "invalid", parsed: null, review: null, error: "Gemini returned malformed output. Use the manual form." };
  }
  const checked = parsedRequestSchema.safeParse(json);
  if (!checked.success) {
    return { status: "invalid", parsed: null, review: null, error: "Gemini output failed validation. Use the manual form." };
  }
  const parsed = checked.data;
  const supplyType = normalizeSupplyType(parsed.supplyType);
  const camp = camps.find((c) => c.name.toLowerCase() === parsed.destinationName.trim().toLowerCase());
  if (!camp) {
    return {
      status: "unknown_camp",
      parsed: { ...parsed, supplyType },
      review: { campLocationId: null, supplyType, quantity: parsed.quantity },
      error: `Unknown destination "${parsed.destinationName}". Pick a camp from the list.`,
    };
  }
  return {
    status: "ok",
    parsed: { ...parsed, supplyType },
    review: { campLocationId: camp.id, supplyType, quantity: parsed.quantity },
    error: null,
  };
}
