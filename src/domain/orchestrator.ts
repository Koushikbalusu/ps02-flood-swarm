import { cancelOrder, commitOrder, resumeOrder, selectPlan, tickOrder } from "./dispatch";
import type { Order, ScenarioState } from "./types";

/**
 * Orchestrator: coordinates the four agents and records their actions.
 * - Supply + routing advising inside selectPlan (supply, routing agents)
 * - Dispatch agent commits and moves orders
 * - Weather agent records events; closures flow through applyRoadEvent
 * All decisions land in state.timeline with timestamps.
 */
export const orchestrator = {
  /** Full dispatch: select a plan and commit it atomically. */
  dispatch(
    state: ScenarioState,
    requestId: string,
    idempotencyKey: string,
    now: string,
  ): { ok: boolean; order: Order | null; reasons: string[] } {
    const request = state.requests[requestId];
    if (!request) return { ok: false, order: null, reasons: ["Request not found."] };
    if (request.status !== "open") {
      const existing = Object.values(state.orders).find((o) => o.idempotencyKey === idempotencyKey);
      if (existing) return { ok: true, order: existing, reasons: [] };
      return { ok: false, order: null, reasons: ["Request is no longer open for dispatch."] };
    }
    const { selection, reasons } = selectPlan(state, request);
    if (!selection) return { ok: false, order: null, reasons };
    const order = commitOrder(state, request, selection, idempotencyKey, now);
    return { ok: true, order, reasons };
  },

  tick(state: ScenarioState, orderId: string, now: string): Order {
    return tickOrder(state, orderId, now);
  },

  /** Tick every active order once (one simulation step). */
  tickAll(state: ScenarioState, now: string): Order[] {
    return Object.values(state.orders)
      .filter((o) => !["delivered", "cancelled"].includes(o.state))
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((o) => tickOrder(state, o.id, now));
  },

  resume(state: ScenarioState, orderId: string, now: string): Order {
    return resumeOrder(state, orderId, now);
  },

  cancel(state: ScenarioState, orderId: string, now: string): Order {
    return cancelOrder(state, orderId, now);
  },
};
