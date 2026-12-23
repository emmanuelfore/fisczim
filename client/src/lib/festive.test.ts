import { describe, expect, test } from "vitest";
import { isFestiveSeason, msUntilMidnight } from "./festive";

describe("isFestiveSeason", () => {
  test.each([
    [new Date(2026, 10, 30, 23, 59), false],
    [new Date(2026, 11, 1), true],
    [new Date(2026, 11, 25), true],
    [new Date(2026, 11, 27, 23, 59, 59), true],
    [new Date(2026, 11, 28), false],
    [new Date(2027, 0, 1), false],
    [new Date(2027, 11, 24), true],
  ])("%s -> %s", (date, expected) => {
    expect(isFestiveSeason(date)).toBe(expected);
  });

  test("a screen left open is checked again just after midnight", () => {
    const evening = new Date(2026, 11, 27, 23, 0);
    const next = new Date(evening.getTime() + msUntilMidnight(evening));
    expect(isFestiveSeason(evening)).toBe(true);
    expect(isFestiveSeason(next)).toBe(false);
  });
});
