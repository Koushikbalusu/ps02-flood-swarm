import type { Supplier } from "./types";

/**
 * Supply agent: single-supplier fulfillment only.
 * A supplier is eligible when (onHand - reserved) >= requested quantity.
 * Otherwise it is excluded with a plain-language reason. No partial
 * dispatch across suppliers — the coordinator sees why instead.
 */

export interface SupplierCheck {
  supplier: Supplier;
  eligible: boolean;
  available: number;
  reason: string | null;
}

export function availableQty(supplier: Supplier, supplyType: string): number {
  const line = supplier.stock.find((s) => s.supplyType === supplyType);
  if (!line) return 0;
  return Math.max(0, line.onHand - line.reserved);
}

export function checkSuppliers(
  suppliers: Supplier[],
  supplyType: string,
  quantity: number,
): SupplierCheck[] {
  return suppliers.map((supplier) => {
    const available = availableQty(supplier, supplyType);
    if (available >= quantity) {
      return { supplier, eligible: true, available, reason: null };
    }
    return {
      supplier,
      eligible: false,
      available,
      reason: `${supplier.name} skipped. ${available} of ${quantity} ${supplyType} available.`,
    };
  });
}

export function eligibleSuppliers(
  suppliers: Supplier[],
  supplyType: string,
  quantity: number,
): Supplier[] {
  return checkSuppliers(suppliers, supplyType, quantity)
    .filter((c) => c.eligible)
    .map((c) => c.supplier);
}
