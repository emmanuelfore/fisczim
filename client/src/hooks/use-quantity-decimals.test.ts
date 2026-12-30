import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-companies", () => ({
  useCompany: () => ({ data: undefined }),
}));

import {
  clampDecimalPlaces,
  resolveQuantityDecimalPlaces,
  sanitizeDecimalInput,
} from "./use-quantity-decimals";

describe("sanitizeDecimalInput", () => {
  it("strips redundant leading zeros while keeping decimals intact", () => {
    expect(sanitizeDecimalInput("00")).toBe("0");
    expect(sanitizeDecimalInput("007")).toBe("7");
    expect(sanitizeDecimalInput("05")).toBe("5");
    expect(sanitizeDecimalInput("0.")).toBe("0.");
    expect(sanitizeDecimalInput("0.5")).toBe("0.5");
    expect(sanitizeDecimalInput(".5")).toBe("0.5");
    expect(sanitizeDecimalInput("00.25")).toBe("0.25");
  });

  it("enforces configured decimal places and strips invalid chars", () => {
    expect(sanitizeDecimalInput("12.3456", { decimalPlaces: 2 })).toBe("12.34");
    expect(sanitizeDecimalInput("12.3456", { decimalPlaces: 3 })).toBe("12.345");
    expect(sanitizeDecimalInput("12.9", { decimalPlaces: 0 })).toBe("129");
    expect(sanitizeDecimalInput("1,234.50", { decimalPlaces: 2 })).toBe("1234.50");
    expect(sanitizeDecimalInput("abc")).toBe("");
    expect(sanitizeDecimalInput("")).toBe("");
  });

  it("handles negative values only when allowed", () => {
    expect(sanitizeDecimalInput("-10.5", { allowNegative: false })).toBe("10.5");
    expect(sanitizeDecimalInput("-10.5", { allowNegative: true })).toBe("-10.5");
  });
});

describe("resolveQuantityDecimalPlaces", () => {
  it("defaults to 2 and clamps to 0..4", () => {
    expect(resolveQuantityDecimalPlaces(undefined)).toBe(2);
    expect(resolveQuantityDecimalPlaces({ posSettings: { quantityDecimalPlaces: 3 } })).toBe(3);
    expect(resolveQuantityDecimalPlaces({ featureSettings: { quantityDecimalPlaces: 1 }, posSettings: { quantityDecimalPlaces: 3 } })).toBe(1);
    expect(clampDecimalPlaces(-2)).toBe(0);
    expect(clampDecimalPlaces(9)).toBe(4);
    expect(clampDecimalPlaces("bad")).toBe(2);
  });
});
