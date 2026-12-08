import { describe, expect, it } from "vitest";
import { availableQty, checkSuppliers } from "@/domain/supply";
import type { Supplier } from "@/domain/types";

const suppliers: Supplier[] = [
  {
    id: "sup-a",
    name: "Supplier A",
    locationId: "loc-a",
    stock: [{ supplyType: "water_kits", onHand: 60, reserved: 0 }],
  },
  {
    id: "sup-b",
    name: "Supplier B",
    locationId: "loc-b",
    stock: [{ supplyType: "water_kits", onHand: 140, reserved: 0 }],
  },
];

describe("supply agent", () => {
  it("skips Supplier A at 60 units for a 100-unit request", () => {
    const checks = checkSuppliers(suppliers, "water_kits", 100);
    const a = checks.find((c) => c.supplier.id === "sup-a");
    const b = checks.find((c) => c.supplier.id === "sup-b");
    expect(a?.eligible).toBe(false);
    expect(a?.reason).toMatch(/Supplier A skipped\. 60 of 100/);
    expect(b?.eligible).toBe(true);
  });

  it("makes Supplier A eligible after its stock increases", () => {
    const grown: Supplier[] = [
      { ...suppliers[0] as Supplier, stock: [{ supplyType: "water_kits", onHand: 120, reserved: 0 }] },
      suppliers[1] as Supplier,
    ];
    const checks = checkSuppliers(grown, "water_kits", 100);
    expect(checks.every((c) => c.eligible)).toBe(true);
  });

  it("counts reserved stock as unavailable", () => {
    expect(availableQty(suppliers[1] as Supplier, "water_kits")).toBe(140);
    const reserved: Supplier = {
      ...(suppliers[1] as Supplier),
      stock: [{ supplyType: "water_kits", onHand: 140, reserved: 60 }],
    };
    expect(availableQty(reserved, "water_kits")).toBe(80);
  });

  it("reports unknown supply types with zero available", () => {
    const checks = checkSuppliers(suppliers, "blankets", 10);
    expect(checks.every((c) => !c.eligible && c.available === 0)).toBe(true);
  });
});
