import { describe, it, expect } from "vitest";
import {
  span,
  score,
  levelError,
  rowsFor,
  history,
  type Facts,
  type Goal,
} from "../../shared/business-targets";
const goal: Goal = {
  metric: "revenue",
  period: "month",
  starts: "2027-01-01",
  amount: 8000,
  minimum: 5000,
  stretch: 12000,
  recurring: true,
};
const data: Facts = {
  today: "2027-01-20",
  daily: [
    { day: "2027-01-12", revenue: 6400 },
    { day: "2027-01-25", revenue: 2000 },
  ],
  goals: [goal],
};
describe("internal scorecard", () => {
  it("uses actual elapsed days and ignores future entries", () => {
    expect(score(data, goal, data.today)).toMatchObject({
      actual: 6400,
      ratio: 80,
      projected: 9920,
      left: 11,
      pace: 145.46,
      status: "On track",
    });
  });
  it("distinguishes stretch, achieved, risk and minimum", () => {
    for (const [n, status] of [
      [12000, "Exceeded"],
      [8000, "Achieved"],
      [4000, "At risk"],
      [1000, "Behind"],
    ] as const)
      expect(
        score(
          { ...data, daily: [{ day: data.today, revenue: n }] },
          goal,
          data.today,
        ).status,
      ).toBe(status);
  });
  it("uses a ceiling for spending", () => {
    const budget = {
      ...goal,
      metric: "expenses" as const,
      minimum: 10000,
      stretch: 5000,
    };
    expect(levelError(budget)).toBe("");
    expect(
      score(
        { ...data, daily: [{ day: data.today, expenses: 8300 }] },
        budget,
        data.today,
      ).status,
    ).toBe("Over budget");
    expect(
      score({ ...data, today: "2027-02-01" }, budget, data.today).status,
    ).toBe("Exceeded");
  });
  it("validates order and whole customers", () => {
    expect(levelError({ ...goal, minimum: 9000 })).toBeTruthy();
    expect(
      levelError({ ...goal, metric: "customers", amount: 8000.1 }),
    ).toBeTruthy();
  });
  it("stops repeating without rewriting history", () => {
    const f = {
      ...data,
      today: "2027-04-01",
      goals: [
        { ...goal, starts: "2027-03-01", amount: 0, recurring: false },
        goal,
      ],
    };
    expect(rowsFor(f, "month", f.today)).toHaveLength(0);
    expect(history(f, "month", "revenue").map((r) => r.actual)).toEqual([
      0, 8400,
    ]);
  });
  it("compares equal days and carries the opening balance once", () => {
    const f = {
      ...data,
      today: "2027-02-14",
      daily: [
        { day: "2027-01-02", saved: 200 },
        { day: "2027-01-20", saved: 300 },
        { day: "2027-02-01", saved: 100 },
      ],
    };
    expect(score(f, { ...goal, metric: "reserves" }, f.today)).toMatchObject({
      actual: 600,
      projected: 700,
      prior: 200,
    });
  });
  it("aligns weeks, years and leap days", () => {
    expect(span("week", "2027-01-01")).toEqual({
      start: "2026-12-28",
      end: "2027-01-04",
    });
    expect(span("year", "2028-02-29").end).toBe("2029-01-01");
    expect(span("month", "2028-02-29").end).toBe("2028-03-01");
  });
});
