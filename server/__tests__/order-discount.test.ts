import { describe, expect, test } from "vitest";
import { allocateOrderDiscount, linesWithOrderDiscount } from "../../shared/order-discount.js";

const cents = (values: number[]) => values.reduce((sum, value) => sum + Math.round(value * 100), 0);

describe("allocateOrderDiscount", () => {
  test("splits a tax-inclusive discount by value", () => {
    expect(allocateOrderDiscount([{ amount: 75, taxRate: 15.5 }, { amount: 25, taxRate: 0 }], 10, true)).toEqual([7.5, 2.5]);
  });

  test("leaves the customer the exact discounted price when prices include tax", () => {
    let seed = 7;
    const next = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    for (let run = 0; run < 3000; run++) {
      const lines = Array.from({ length: 1 + next(8) }, () => ({ amount: next(20000) / 100, taxRate: next(2) ? 15.5 : 0 }));
      const gross = cents(lines.map((line) => line.amount));
      const discount = next(gross + 1) / 100;
      const parts = allocateOrderDiscount(lines, discount, true);
      expect(cents(parts)).toBe(Math.round(discount * 100));
      parts.forEach((part, i) => {
        expect(part).toBeGreaterThanOrEqual(0);
        expect(part).toBeLessThanOrEqual(lines[i].amount);
      });
    }
  });

  test("takes tax off as well when prices exclude it", () => {
    const [part] = allocateOrderDiscount([{ amount: 100, taxRate: 15.5 }], 11.55, false);
    expect(part).toBe(10); // 10 net + 1.55 tax
  });

  test("never discounts below zero, and ignores adjustment lines", () => {
    expect(allocateOrderDiscount([{ amount: 5, taxRate: 0 }], 9, true)).toEqual([5]);
    expect(allocateOrderDiscount([{ amount: 50, taxRate: 0 }, { amount: -10, taxRate: 0 }], 4, true)).toEqual([4, 0]);
    expect(allocateOrderDiscount([], 4, true)).toEqual([]);
    expect(allocateOrderDiscount([{ amount: 0, taxRate: 0 }], 4, true)).toEqual([0]);
  });
});

describe("linesWithOrderDiscount", () => {
  const items = [{ lineTotal: "115.50", taxRate: "15.50", discountAmount: "0.00" }];

  test("moves a header-only discount onto the lines", () => {
    const [line] = linesWithOrderDiscount(
      { subtotal: "100.00", taxAmount: "15.50", total: "105.50", discountAmount: "10.00", taxInclusive: true }, items);
    expect(line).toMatchObject({ lineTotal: "105.50", discountAmount: "10.00" });
  });

  test("leaves sales alone when the lines already add up", () => {
    const line = { lineTotal: "105.50", taxRate: "15.50", discountAmount: "10.00" };
    expect(linesWithOrderDiscount(
      { subtotal: "91.34", taxAmount: "14.16", total: "105.50", discountAmount: "10.00", taxInclusive: true }, [line])).toEqual([line]);
  });
});
