import { describe, expect, it } from "vitest";
import { createIsolatedMemoryRepository } from "@/server/repositories/memory";
import { seedFloodScenario } from "@/fixtures/flood-scenario";
import { requestSchema } from "@/server/validation";
import { checkSuppliers } from "@/domain/supply";

/**
 * Workspace isolation: two sessions with separate repositories (separate
 * owner tokens) cannot see or change each other's scenarios. The manual
 * request path works end to end through validation + the supply check.
 */
describe("workspace isolation + manual setup path", () => {
  it("keeps two workspaces fully separate", async () => {
    const repoA = createIsolatedMemoryRepository();
    const repoB = createIsolatedMemoryRepository();
    const a = seedFloodScenario("scn-a", "A");
    const b = seedFloodScenario("scn-b", "B");
    await repoA.create(a, "token-a");
    await repoB.create(b, "token-b");

    // Mutate A's scenario: close a road and deplete a supplier.
    await repoA.transact("scn-a", (s) => {
      s.roads["road-bridge"]!.closed = true;
      s.suppliers["sup-b"]!.stock[0]!.onHand = 5;
      return true;
    });

    const afterA = await repoA.load("scn-a");
    const afterB = await repoB.load("scn-b");
    expect(afterA?.state.roads["road-bridge"]!.closed).toBe(true);
    expect(afterB?.state.roads["road-bridge"]!.closed).toBe(false);
    expect(afterB?.state.suppliers["sup-b"]!.stock[0]!.onHand).toBe(140);
    expect(afterA?.ownerToken).toBe("token-a");
    expect(afterB?.ownerToken).toBe("token-b");
  });

  it("manual request validates, then the supply check explains the outcome", () => {
    const parsed = requestSchema.safeParse({ campLocationId: "loc-camp-a", supplyType: "water_kits", quantity: 100 });
    expect(parsed.success).toBe(true);
    const bad = requestSchema.safeParse({ campLocationId: "nope", supplyType: "water_kits", quantity: -2 });
    expect(bad.success).toBe(false);

    const state = seedFloodScenario("scn-m", "M");
    const checks = checkSuppliers(Object.values(state.suppliers), "water_kits", 100);
    expect(checks.filter((c) => c.eligible).map((c) => c.supplier.id)).toEqual(["sup-b"]);
  });

  it("reset only affects the current workspace", async () => {
    const repo = createIsolatedMemoryRepository();
    const a = seedFloodScenario("scn-a", "A");
    const b = seedFloodScenario("scn-b", "B");
    await repo.create(a, "token-x");
    await repo.create(b, "token-x");
    await repo.replace("scn-a", seedFloodScenario("scn-a", "A"));
    const afterB = await repo.load("scn-b");
    // B untouched by A's reset.
    expect(afterB?.state.suppliers["sup-b"]!.stock[0]!.onHand).toBe(140);
  });
});
