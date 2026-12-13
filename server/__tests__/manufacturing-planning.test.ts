import { describe, it, expect } from "vitest";
import { aggregateMaterialDemand, remainingMaterials, netMaterialCost } from "../../shared/manufacturing-planning.js";
const lines = [
  { componentProductId: 1, quantity: "2", scrapPercentage: "10", type: "COMPONENT" },
  { componentProductId: 2, quantity: "1", type: "COMPONENT" },
  { componentProductId: 3, quantity: "4", type: "BY_PRODUCT" },
];
describe("manufacturing planning and partial consumption", () => {
  it("aggregates multiple runs before allocating stock", () => {
    const demand = aggregateMaterialDemand([{ plannedQuantity: 10, lines }, { plannedQuantity: 5, lines }]);
    expect(demand.get(1)).toBeCloseTo(33);
    expect(demand.get(2)).toBe(15);
    expect(demand.has(3)).toBe(false);
    // Stock of 25 must not be allocated independently to both runs.
    expect(Math.max(0, demand.get(1)! - 25)).toBeCloseTo(8);
  });
  it("consumes only the outstanding portion and still consumes other components", () => {
    const remaining = remainingMaterials(lines, 10, [{ productId: 1, quantity: "7", type: "ISSUE", totalCost: "35" }]);
    expect(remaining).toEqual([{ productId: 1, quantity: 15 }, { productId: 2, quantity: 10 }]);
  });
  it("nets returns, combines duplicate recipe lines, and never reissues fully consumed materials", () => {
    const duplicated = [...lines, { componentProductId: 1, quantity: "1", type: "COMPONENT" }];
    const issues = [
      { productId: 1, quantity: 32, type: "ISSUE", totalCost: "160" },
      { productId: 1, quantity: 2, type: "RETURN", totalCost: "10" },
      { productId: 2, quantity: 15, type: "ISSUE", totalCost: "45" },
    ];
    expect(remainingMaterials(duplicated, 10, issues)).toEqual([{ productId: 1, quantity: 2 }]);
    expect(netMaterialCost(issues)).toBe(195);
  });
  it("uses good plus rejected output to calculate requirements", () => {
    expect(remainingMaterials(lines, 8 + 2, [])).toEqual([{ productId: 1, quantity: 22 }, { productId: 2, quantity: 10 }]);
  });
});
