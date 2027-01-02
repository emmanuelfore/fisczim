export const frequencies = {
  day: "Daily",
  week: "Weekly",
  month: "Monthly",
  year: "Annual",
};
export type Frequency = keyof typeof frequencies;
export const measures = {
  revenue: "Revenue",
  collected: "Cash collected",
  net: "Net cash movement",
  expenses: "Expense budget",
  reserves: "Cash reserves",
  customers: "New customers",
  received: "Money in",
  saved: "Net reserve transfers",
};
export type Metric = keyof typeof measures;
export type Goal = {
  metric: Metric;
  period: Frequency;
  starts: string;
  minimum: number | null;
  amount: number;
  stretch: number | null;
  recurring: boolean;
};
export type Facts = {
  today: string;
  goals: Goal[];
  daily: ({ day: string } & Partial<Record<Metric, number>>)[];
};
export const firstDay = "2027-01-01";
const iso = (d: Date) => d.toISOString().slice(0, 10);
const days = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const shift = (a: string, n: number) =>
  iso(new Date(Date.parse(a) + 86400000 * n));
export function span(p: Frequency, on: string) {
  const d = new Date(on + "T00:00:00Z");
  if (!Number.isFinite(+d) || iso(d) !== on) throw new Error("Invalid date");
  if (p === "week") d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  if (p === "year") d.setUTCMonth(0, 1);
  if (p === "month") d.setUTCDate(1);
  const start = iso(d);
  if (p === "day" || p === "week")
    d.setUTCDate(d.getUTCDate() + (p === "day" ? 1 : 7));
  else d.setUTCMonth(d.getUTCMonth() + (p === "year" ? 12 : 1));
  return { start, end: iso(d) };
}
export function levelError(
  g: Pick<Goal, "amount" | "minimum" | "metric" | "stretch">,
) {
  const { amount, minimum, metric, stretch } = g;
  const cap = metric === "expenses";
  const values = [amount, minimum, stretch].filter(
    (v): v is number => v != null,
  );
  if (
    values.some(
      (v) =>
        !Number.isFinite(v) ||
        v <= 0 ||
        v > 999999999 ||
        Math.abs(Math.round(v * 100) - v * 100) > 0.00002,
    )
  )
    return "Use positive amounts with up to two decimals.";
  if (metric === "customers" && values.some((v) => !Number.isInteger(v)))
    return "Enter whole customer counts.";
  if (
    (minimum != null && (cap ? minimum <= amount : minimum >= amount)) ||
    (stretch != null && (cap ? stretch >= amount : stretch <= amount))
  )
    return cap
      ? "The maximum must be above the budget and stretch spending below it."
      : "Minimum must be below the main target and stretch above it.";
  return "";
}
// One version per metric and start date, ordered newest first by the API.
// A newer rule, including a zero tombstone, ends the previous recurrence.
export function resolveGoals(goals: Goal[], period: Frequency, start: string) {
  const seen = new Set<string>();
  return goals.filter((g) => {
    if (g.period !== period || g.starts > start || seen.has(g.metric))
      return false;
    seen.add(g.metric);
    return g.amount > 0 && (g.starts === start || g.recurring);
  });
}
export function score(data: Facts, g: Goal, on: string) {
  const { start, end } = span(g.period, on),
    prev = span(g.period, shift(start, -1));
  const effective = start < firstDay ? firstDay : start;
  const future = start > data.today,
    closed = end <= data.today;
  const length = Math.max(1, days(effective, end));
  const elapsed = future
    ? 0
    : closed
      ? length
      : Math.max(1, days(effective, data.today) + 1);
  const left = length - elapsed,
    cap = g.metric === "expenses",
    balance = g.metric === "reserves";
  function sum(a: string, b: string) {
    return (
      data.daily.reduce(
        (total, row) =>
          row.day >= a && row.day < b && row.day <= data.today
            ? total + Math.round((row[balance ? "saved" : g.metric] ?? 0) * 100)
            : total,
        0,
      ) / 100
    );
  }
  const opening = balance ? sum(firstDay, effective) : 0;
  const actual = future ? 0 : sum(balance ? firstDay : effective, end);
  const priorEnd = shift(
    prev.start,
    Math.min(elapsed, days(prev.start, prev.end)),
  );
  const prior =
    prev.start < firstDay || future
      ? null
      : sum(balance ? firstDay : prev.start, priorEnd);
  const growth =
    prior == null || !prior ? null : ((actual - prior) / Math.abs(prior)) * 100;
  const projected = elapsed
    ? Math.round((opening + ((actual - opening) * length) / elapsed) * 100) /
      100
    : null;
  const gap = Math.round((g.amount - actual) * 100) / 100;
  const centsPerDay = Math.round(Math.max(0, gap) * 100) / Math.max(1, left);
  const pace = left
    ? (cap ? Math.floor(centsPerDay) : Math.ceil(centsPerDay)) / 100
    : null;
  const ratio = (actual / g.amount) * 100;
  let status: string;
  if (future) status = "Upcoming";
  else if (cap) {
    if (actual > g.amount) status = "Over budget";
    else if (closed)
      status =
        g.stretch != null && actual <= g.stretch ? "Exceeded" : "Achieved";
    else if (g.minimum != null && projected! > g.minimum) status = "Behind";
    else status = projected! > g.amount ? "At risk" : "On track";
  } else if (g.stretch != null && actual >= g.stretch) status = "Exceeded";
  else if (actual >= g.amount) status = "Achieved";
  else if (closed) status = "Missed";
  else if (projected! >= g.amount) status = "On track";
  else if (projected! < (g.minimum ?? g.amount * 0.75)) status = "Behind";
  else status = "At risk";
  const rank = [
    "Over budget",
    "Behind",
    "At risk",
    "Missed",
    "On track",
    "Achieved",
    "Exceeded",
    "Upcoming",
  ].indexOf(status);
  return {
    g,
    start,
    end,
    actual,
    prior,
    growth,
    projected,
    pace,
    gap,
    ratio,
    status,
    rank,
    left,
    closed,
    future,
    cap,
  };
}
export type Result = ReturnType<typeof score>;
export function rowsFor(f: Facts, p: Frequency, on: string) {
  const { start } = span(p, on);
  return resolveGoals(f.goals, p, start)
    .map((g) => score(f, g, on))
    .sort((a, b) => a.rank - b.rank);
}
export function history(f: Facts, p: Frequency, metric: Metric) {
  const list: Result[] = [];
  const rules = f.goals.filter((g) => g.metric === metric && g.period === p);
  if (!rules.length) return list;
  let on = span(p, f.today).start;
  const earliest = rules[rules.length - 1].starts;
  while (on > earliest) {
    on = span(p, shift(on, -1)).start;
    const g = resolveGoals(rules, p, on)[0];
    if (g) list.push(score(f, g, on));
  }
  return list;
}
