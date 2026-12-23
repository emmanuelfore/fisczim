import { describe, expect, test } from "vitest";
import { isFestiveSeason } from "./festive";

describe("isFestiveSeason", () => {
  test.each([
    [new Date(2026, 10, 30, 23, 59), false],
    [new Date(2026, 11, 1), true],
    [new Date(2026, 11, 25), true],
    [new Date(2027, 0, 2, 23, 59), true],
    [new Date(2027, 0, 3), false],
    [new Date(2027, 5, 15), false],
  ])("%s -> %s", (date, expected) => {
    expect(isFestiveSeason(date)).toBe(expected);
  });
});
