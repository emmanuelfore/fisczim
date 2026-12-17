import { describe, expect, test } from "vitest";
import { averageUnitCost } from "../lib/costing.js";

describe("averageUnitCost", () => {
  test("uses the receipt cost when the prior stock is empty", () => {
    expect(averageUnitCost(12, 175.5)).toBe(14.625);
  });

  test("weights old stock and a receipt including allocated landed cost", () => {
    // 10 units at $8 plus 5 units received at $14 ($12 base + $2 landed).
    expect(averageUnitCost(10 + 5, 10 * 8 + 5 * 14)).toBe(10);
  });

  test("keeps fractional average cost for accurate stock valuation", () => {
    // 3 units at $10 and 2 received at $11 produce $10.40, not $10.00.
    expect(averageUnitCost(5, 3 * 10 + 2 * 11)).toBe(10.4);
  });

  test("returns zero when no positive cost layer quantity remains", () => {
    expect(averageUnitCost(0, 500)).toBe(0);
  });

  test("averages stock correction value over the corrected on-hand quantity", () => {
    // A 1-unit receipt at $37.50 plus a 0.5-unit correction at $75 leaves 1.5 units at $50.
    expect(averageUnitCost(1.5, 37.5 + 37.5)).toBe(50);
  });
});
