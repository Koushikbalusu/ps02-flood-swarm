"use client";

import { useState } from "react";
import type { ScenarioState } from "@/domain/types";
import { api } from "@/lib/api";

/**
 * Relief-request creation: manual structured form (always works) plus an
 * optional Gemini assist that fills the same form for review. Gemini
 * output never dispatches directly.
 */
export function RequestForm({
  scenarioId,
  state,
  geminiAvailable,
  onUpdate,
}: {
  scenarioId: string;
  state: ScenarioState;
  geminiAvailable: boolean;
  onUpdate: (s: ScenarioState) => void;
}) {
  const camps = Object.values(state.locations).filter((l) => l.kind === "camp");
  const [campId, setCampId] = useState("");
  const [supplyType, setSupplyType] = useState("water_kits");
  const [quantity, setQuantity] = useState("100");
  const [freeText, setFreeText] = useState("");
  const [parseInfo, setParseInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const qty = Number(quantity);
    if (!campId) return setError("Destination camp: pick a camp from the list.");
    if (!Number.isInteger(qty) || qty < 1) return setError("Quantity: enter a positive whole number of kits.");
    setBusy(true);
    try {
      const res = await api.createRequest(scenarioId, { campLocationId: campId, supplyType, quantity: qty });
      if (res.state) onUpdate(res.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the request.");
    } finally {
      setBusy(false);
    }
  };

  const assist = async () => {
    setError(null);
    setParseInfo(null);
    if (freeText.trim().length < 3) return setError("Describe the need in a few words first.");
    setBusy(true);
    try {
      const res = await api.parseRequest(scenarioId, freeText.trim());
      if (res.review) {
        if (res.review.campLocationId) setCampId(res.review.campLocationId);
        setSupplyType(res.review.supplyType);
        setQuantity(String(res.review.quantity));
        setParseInfo(
          res.status === "ok"
            ? `Gemini (${res.geminiModel ?? "model"}): form filled — review and submit.`
            : `Gemini: ${res.error ?? "needs review"} Form filled with what could be parsed — review and submit.`,
        );
      } else {
        setError(res.error ?? "Gemini could not parse that. Use the manual fields.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gemini assist failed. Use the manual fields.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="req-heading">
      <h2 id="req-heading">New relief request</h2>
      {geminiAvailable ? (
        <>
          <label htmlFor="free-text">Describe the need (Gemini assist, optional)</label>
          <textarea
            id="free-text"
            rows={2}
            value={freeText}
            onChange={(e) => setFreeText(e.target.value)}
            placeholder='e.g. "Camp A urgently needs 100 water kits"'
          />
          <button type="button" className="secondary" onClick={assist} disabled={busy}>
            Parse with Gemini
          </button>
        </>
      ) : (
        <p className="status-line">Gemini assist is not configured — the manual form below works on its own.</p>
      )}
      {parseInfo && (
        <p className="notice" role="status">
          {parseInfo}
        </p>
      )}
      <form onSubmit={submit}>
        <label htmlFor="camp">Destination camp</label>
        <select id="camp" value={campId} onChange={(e) => setCampId(e.target.value)} required>
          <option value="">Select a camp…</option>
          {camps.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <label htmlFor="supply">Supply type</label>
        <input id="supply" value={supplyType} onChange={(e) => setSupplyType(e.target.value)} maxLength={40} required />
        <label htmlFor="qty">Quantity (kits, whole number)</label>
        <input
          id="qty"
          inputMode="numeric"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          required
        />
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || camps.length === 0}>
          Create request
        </button>
        {camps.length === 0 && <p className="status-line">Add a camp location in Setup first.</p>}
      </form>
    </section>
  );
}
