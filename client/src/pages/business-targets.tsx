import { useState, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  History,
  LayoutGrid,
  ListChecks,
  Pencil,
  Plus,
  Repeat2,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  frequencies,
  measures,
  rowsFor,
  history,
  shift,
  span,
  firstDay,
  levelError,
  resolveGoals,
  type Metric,
  type Goal,
  type Result,
  type Frequency,
  type Facts,
} from "@shared/business-targets";
import "./business-targets.css";

const root = "/api/companies/18/business";
const keys = Object.keys(measures) as Metric[];
const periods = Object.keys(frequencies) as Frequency[];
const descriptions: Record<Metric, string> = {
  revenue:
    "Sales and other income recorded in revenue accounts, even before payment. Collecting an invoice does not earn revenue twice.",
  collected:
    "USD cash received from customers, including immediate cash sales and invoice payments. Excludes other deposits.",
  received:
    "All USD money entering tracked cash accounts, including non-sales receipts. An unpaid invoice adds nothing.",
  net: "Money in less money out. Moving funds to reserves does not change this.",
  expenses:
    "Spend at or below your budget. Set a higher maximum and a lower stretch amount for tighter control.",
  reserves:
    "Total cash held in reserves at period end, including the opening balance.",
  saved: "Amounts added to reserves less funds released during the period.",
  customers:
    "Customers with their first issued USD sales invoice in the current books.",
};
function format(m: Metric, v: number) {
  return m === "customers"
    ? Math.round(v).toLocaleString("en-US")
    : v.toLocaleString("en-US", { style: "currency", currency: "USD" });
}
function caption(p: Frequency, on: string) {
  const { start, end } = span(p, on);
  const dt = (v: string, year = true) =>
    new Date(v).toLocaleDateString("en-GB", {
      timeZone: "UTC",
      year: year ? "numeric" : undefined,
      month: "short",
      day: "numeric",
    });
  return p === "year"
    ? start.slice(0, 4)
    : p === "month"
      ? new Date(start).toLocaleDateString("en-GB", {
          timeZone: "UTC",
          month: "long",
          year: "numeric",
        })
      : p === "week"
        ? dt(start, false) + " – " + dt(shift(end, -1))
        : dt(start);
}
function tone(row: Result) {
  return row.rank <= 1 || row.status === "Missed"
    ? "red"
    : row.status === "At risk"
      ? "amber"
      : row.status === "On track"
        ? "blue"
        : row.future
          ? "gray"
          : "green";
}
function Tag({ r }: { r: Result }) {
  return <span className={"tg-status " + tone(r)}>{r.status}</span>;
}
function GoalCard({
  r,
  compact,
  edit,
}: {
  r: Result;
  compact?: boolean;
  edit?: () => void;
}) {
  const { g, actual, cap, projected, ratio, pace, gap, growth } = r;
  const money = (n: number) => format(g.metric, n);
  const levels: [string, number | null][] = [
    [cap ? "Maximum" : "Minimum", g.minimum],
    [cap ? "Budget" : "Main", g.amount],
    ["Stretch", g.stretch],
  ];
  const top = Math.max(g.amount, g.stretch || 0, cap ? g.minimum || 0 : 0);
  const pct = (v: number) => Math.min(100, Math.max(0, (v / top) * 100)) + "%";
  return (
    <article className={"tg-goal " + tone(r) + (compact ? " compact" : "")}>
      <div className="tg-row">
        <div>
          <h3>{measures[g.metric]}</h3>
          <span className="tg-small">
            {caption(g.period, r.start)}{" "}
            {g.recurring && <Repeat2 size={14} aria-label="Repeats" />}
          </span>
        </div>
        <div className="tg-inline">
          <Tag r={r} />
          {edit && (
            <button
              className="tg-icon"
              aria-label={"Edit " + measures[g.metric]}
              onClick={edit}
            >
              <Pencil size={15} />
            </button>
          )}
        </div>
      </div>
      <div className="tg-values">
        <b>{money(actual)}</b>
        <span>of {money(g.amount)}</span>
        <strong>
          {Number(ratio.toFixed(1))}%{cap ? " used" : ""}
        </strong>
      </div>
      <div className="tg-track">
        <i style={{ width: pct(actual) }} />
        {levels.map(([k, n]) =>
          n && n < top ? <em key={k} style={{ left: pct(n) }} /> : null,
        )}
      </div>
      {!compact && (
        <>
          <div className="tg-levels">
            {levels
              .filter(([, n]) => n != null)
              .sort((a, b) => a[1]! - b[1]!)
              .map(([k, n]) => (
                <div key={k}>
                  <span>{k}</span>
                  <b>{money(n!)}</b>
                </div>
              ))}
          </div>
          {!r.future && !r.closed && (
            <>
              <div className="tg-row tg-sub">
                <span>
                  {money(Math.abs(gap))}{" "}
                  {cap
                    ? gap >= 0
                      ? "left to spend"
                      : "over budget"
                    : gap > 0
                      ? "remaining"
                      : "above target"}
                </span>
                <span>
                  {r.left
                    ? r.left + " " + (r.left === 1 ? "day" : "days") + " left"
                    : "Ends today"}
                </span>
              </div>
              <div className="tg-outlook">
                <div>
                  <span>Projected finish</span>
                  <b>{money(projected!)}</b>
                </div>
                <div>
                  <span>{cap ? "Daily allowance" : "Needed per day"}</span>
                  <b>
                    {pace == null
                      ? "—"
                      : g.metric === "customers"
                        ? pace.toFixed(2)
                        : money(pace)}
                  </b>
                </div>
              </div>
            </>
          )}
          {growth != null && (
            <div className="tg-small">
              {growth > 0 ? "+" : ""}
              {growth.toFixed(1)}% vs same point last {g.period}
            </div>
          )}
        </>
      )}
    </article>
  );
}
function Editor({
  f,
  initial,
  done,
  close,
}: {
  f: Facts;
  initial: Goal;
  done: (g: Goal) => void;
  close: () => void;
}) {
  const [g, set] = useState(initial),
    [low, L] = useState(String(g.minimum ?? "")),
    [main, A] = useState(String(g.amount || "")),
    [high, H] = useState(String(g.stretch ?? "")),
    [remove, R] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const period = span(g.period, g.starts || f.today);
  const found = resolveGoals(f.goals, g.period, period.start).find(
    (v) => v.metric === g.metric,
  );
  const entry = {
    ...g,
    starts: period.start,
    minimum: low ? Number(low) : null,
    stretch: high ? Number(high) : null,
    amount: Number(main),
  };
  const invalid =
    !g.starts || period.end <= f.today
      ? "Choose the current or a future period."
      : levelError(entry);
  const cap = g.metric === "expenses",
    locked = initial.amount > 0;
  const save = useMutation({
    mutationFn: () =>
      apiRequest("POST", root + "/plan", {
        ...entry,
        amount: remove ? 0 : entry.amount,
        requestId,
        on: g.starts,
        kind: "target",
        note: remove ? "Removed from scorecard" : "",
      }),
    onSuccess: () => done(entry),
  });
  const input = (
    label: string,
    v: string,
    change: (s: string) => void,
    required = false,
  ) => (
    <label>
      {label}
      <input
        required={required}
        inputMode={g.metric === "customers" ? "numeric" : "decimal"}
        value={v}
        placeholder={required ? "Required" : "Optional"}
        onChange={(e) => {
          const value = e.target.value.replace(",", ".");
          if (/^\d{0,9}(\.\d{0,2})?$/.test(value)) change(value);
        }}
      />
    </label>
  );
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !save.isPending) close();
      }}
    >
      <DialogContent className="tg-dialog max-w-lg max-h-[94dvh] overflow-y-auto">
        <DialogTitle>{locked ? "Edit target" : "Set target"}</DialogTitle>
        <DialogDescription>
          {remove
            ? "Confirm removal"
            : caption(g.period, period.start) +
              " · " +
              (g.metric === "customers" ? "Customer count" : "USD")}
        </DialogDescription>
        <form
          className="tg-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!save.isPending && (remove || !invalid)) save.mutate();
          }}
        >
          {remove ? (
            <p>
              Remove {measures[g.metric]} for this {g.period}
              {found?.recurring ? " and stop its repeat schedule" : ""}? Earlier
              periods will remain in history.
            </p>
          ) : (
            <>
              <label>
                Measure
                <select
                  value={g.metric}
                  disabled={locked}
                  onChange={(e) => {
                    set({ ...g, metric: e.target.value as Metric });
                    L("");
                    A("");
                    H("");
                  }}
                >
                  {keys.map((k) => (
                    <option key={k} value={k}>
                      {measures[k]}
                    </option>
                  ))}
                </select>
              </label>
              <p className="tg-hint">{descriptions[g.metric]}</p>
              <div className="tg-pair">
                <label>
                  Frequency
                  <select
                    disabled={locked}
                    value={g.period}
                    onChange={(e) =>
                      set({ ...g, period: e.target.value as Frequency })
                    }
                  >
                    {periods.map((p) => (
                      <option value={p} key={p}>
                        {frequencies[p]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Period containing
                  <input
                    type="date"
                    required
                    disabled={locked}
                    max="2099-12-31"
                    value={g.starts}
                    onChange={(e) => set({ ...g, starts: e.target.value })}
                  />
                </label>
              </div>
              {input(cap ? "Main budget" : "Main target", main, A, true)}
              <div className="tg-pair">
                {input(cap ? "Maximum" : "Minimum", low, L)}
                {input("Stretch", high, H)}
              </div>
              <label className="tg-repeat">
                <input
                  type="checkbox"
                  checked={g.recurring}
                  onChange={(e) => set({ ...g, recurring: e.target.checked })}
                />
                Repeat every {g.period}
              </label>
              {found && !locked && (
                <p className="tg-hint">
                  An existing target of {format(g.metric, found.amount)} will be
                  replaced for this period.
                </p>
              )}
              {invalid && (main || period.end <= f.today) && (
                <p role="alert">{invalid}</p>
              )}
            </>
          )}
          {save.isError && (
            <p role="alert">{save.error.message.slice(0, 150)}</p>
          )}
          <div className="tg-row">
            {locked && (
              <button
                type="button"
                className="tg-text"
                disabled={save.isPending}
                onClick={() => R(!remove)}
              >
                {remove ? "Cancel" : "Remove"}
              </button>
            )}
            <button
              className="tg-primary"
              disabled={save.isPending || (!remove && !!invalid)}
            >
              {save.isPending
                ? "Saving…"
                : remove
                  ? "Confirm removal"
                  : found
                    ? "Update target"
                    : "Save target"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export default function Scorecard({
  compact,
  manage,
  open,
}: {
  compact: boolean;
  manage: boolean;
  open: () => void;
}) {
  const query = useQuery<Facts>({
    queryKey: [root + "/targets"],
    queryFn: async () => (await apiRequest("GET", root + "/targets")).json(),
    staleTime: 10000,
    refetchOnWindowFocus: true,
    refetchInterval: 60000,
  });
  return (
    <div className={compact ? "tg biz-card" : "tg"}>
      {query.data ? (
        <Board f={query.data} {...{ compact, manage, open }} />
      ) : query.isError ? (
        <button className="tg-text" onClick={() => query.refetch()}>
          Could not load targets. Retry
        </button>
      ) : (
        "Loading targets…"
      )}
    </div>
  );
}
function Board({
  f,
  compact,
  manage,
  open,
}: {
  f: Facts;
  compact: boolean;
  manage: boolean;
  open: () => void;
}) {
  const [tab, T] = useState("Overview"),
    [p, P] = useState<Frequency>("month"),
    [on, D] = useState(f.today),
    [metric, K] = useState<Metric>(
      f.goals.find((g) => g.amount > 0)?.metric || "revenue",
    ),
    [page, N] = useState(0),
    [editor, E] = useState<Goal>();
  const cache = useQueryClient(),
    { toast } = useToast();
  const now = periods
    .flatMap((v) => rowsFor(f, v, f.today))
    .sort((a, b) => a.rank - b.rank);
  const { start, end } = span(p, on);
  const completed = end <= f.today;
  const all = tab === "All targets",
    past = tab === "History";
  const rows = compact ? now.slice(0, 3) : all ? rowsFor(f, p, on) : now;
  const records = useMemo(
    () => (past ? history(f, p, metric) : []),
    [f, p, metric, past],
  );
  const refresh = () =>
    cache.invalidateQueries({ queryKey: [root + "/targets"] });
  const copy = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("POST", root + "/targets/copy", { period: p, on })
      ).json(),
    onSuccess: ({ count }) => {
      refresh();
      toast({
        title: count ? count + " targets copied" : "No missing targets to copy",
      });
    },
  });
  const achieved = now.filter((r) => r.rank === 5 || r.rank === 6).length,
    watch = now.filter((r) => r.rank < 4).length;
  const newGoal = (m: Metric = "revenue") =>
    E({
      metric: m,
      period: all ? p : "month",
      starts: all ? on : f.today,
      amount: 0,
      minimum: null,
      stretch: null,
      recurring: false,
    });
  const create = manage && !(all && completed) && !past;
  const title = (
    <div className="tg-row">
      <h2>{compact ? "Active targets" : "Targets"}</h2>
      {compact ? (
        <button className="biz-link" onClick={open}>
          View all →
        </button>
      ) : (
        create && (
          <button className="tg-primary" onClick={() => newGoal()}>
            <Plus size={17} /> Set target
          </button>
        )
      )}
    </div>
  );
  const prev = span(p, shift(start, -1)).start;
  const canCopy =
    all &&
    create &&
    f.goals.some(
      (g) =>
        g.period === p &&
        g.starts === prev &&
        g.amount > 0 &&
        !g.recurring &&
        !f.goals.some(
          (x) => x.metric === g.metric && x.period === p && x.starts === start,
        ),
    );
  return (
    <>
      {compact ? (
        title
      ) : (
        <>
          <section className="tg-head">
            {title}
            <nav aria-label="Target views">
              {["Overview", "All targets", "History"].map((t, i) => {
                const Icon = [LayoutGrid, ListChecks, History][i];
                return (
                  <button
                    key={t}
                    aria-pressed={tab === t}
                    onClick={() => {
                      T(t);
                      N(0);
                    }}
                  >
                    <Icon size={16} />
                    {t}
                  </button>
                );
              })}
            </nav>
          </section>
          {tab === "Overview" ? (
            <section className="tg-banner">
              <div className="tg-row">
                <span>
                  <Flag size={16} /> Live scorecard
                </span>
                <small>
                  {new Date(f.today).toLocaleDateString("en-GB", {
                    timeZone: "UTC",
                    dateStyle: "medium",
                  })}
                </small>
              </div>
              <div className="tg-counts">
                {[
                  [achieved, "Achieved"],
                  [now.length - achieved - watch, "On track"],
                  [watch, "Need attention"],
                ].map(([value, label]) => (
                  <div key={label}>
                    <b>{value}</b>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
              {now.length > 0 && (
                <div className="tg-strip">
                  {[achieved, now.length - achieved - watch, watch].map(
                    (n, i) => (
                      <i key={i} style={{ flex: n }} />
                    ),
                  )}
                </div>
              )}
            </section>
          ) : (
            <section className="tg-filters">
              <div className="tg-row">
                {all ? (
                  <div className="tg-inline">
                    <button
                      className="tg-icon"
                      aria-label="Previous target period"
                      disabled={start <= firstDay}
                      onClick={() => D(shift(start, -1))}
                    >
                      <ChevronLeft size={17} />
                    </button>
                    <button className="tg-period" onClick={() => D(f.today)}>
                      {caption(p, on)}
                    </button>
                    <button
                      className="tg-icon"
                      aria-label="Next target period"
                      onClick={() => D(end)}
                    >
                      <ChevronRight size={17} />
                    </button>
                  </div>
                ) : (
                  <select
                    aria-label="History measure"
                    value={metric}
                    onChange={(e) => {
                      K(e.target.value as Metric);
                      N(0);
                    }}
                  >
                    {keys.map((k) => (
                      <option value={k} key={k}>
                        {measures[k]}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  aria-label="Target frequency"
                  value={p}
                  onChange={(e) => {
                    P(e.target.value as Frequency);
                    N(0);
                    D(f.today);
                  }}
                >
                  {periods.map((k) => (
                    <option key={k} value={k}>
                      {frequencies[k]}
                    </option>
                  ))}
                </select>
              </div>
              {canCopy && (
                <button
                  className="tg-text"
                  disabled={copy.isPending}
                  onClick={() => copy.mutate()}
                >
                  <Copy size={15} />
                  Copy missing targets from last {p}
                </button>
              )}
              {copy.isError && (
                <p role="alert">Could not copy targets. Please retry.</p>
              )}
            </section>
          )}
        </>
      )}
      {past ? (
        <section className="tg-history">
          <h3>{measures[metric]}</h3>
          <p className="tg-small">
            Completed periods ·{" "}
            {metric === "expenses"
              ? "Percentage of budget used"
              : "Percentage achieved"}
          </p>
          {!records.length ? (
            <div className="tg-empty">
              <History />
              <b>No completed targets yet</b>
              <span>Results appear after the selected period ends.</span>
            </div>
          ) : (
            <>
              <table>
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Target</th>
                    <th>Actual</th>
                    <th>%</th>
                  </tr>
                </thead>
                <tbody>
                  {records.slice(page * 10, page * 10 + 10).map((r) => (
                    <tr key={r.start}>
                      <td>
                        {caption(p, r.start)}
                        <br />
                        <Tag r={r} />
                      </td>
                      <td>{format(metric, r.g.amount)}</td>
                      <td>{format(metric, r.actual)}</td>
                      <td>{Number(r.ratio.toFixed(1))}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {records.length > 10 && (
                <div className="tg-row">
                  <button
                    className="tg-text"
                    disabled={!page}
                    onClick={() => N(page - 1)}
                  >
                    Previous
                  </button>
                  {page + 1} / {Math.ceil(records.length / 10)}
                  <button
                    className="tg-text"
                    disabled={(page + 1) * 10 >= records.length}
                    onClick={() => N(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      ) : rows.length ? (
        <div className={compact ? "tg-list" : "tg-grid"}>
          {rows.map((r) => (
            <GoalCard
              key={r.g.metric + r.g.period}
              r={r}
              compact={compact}
              edit={
                !compact && manage && !r.closed
                  ? () => E({ ...r.g, starts: r.start })
                  : undefined
              }
            />
          ))}
        </div>
      ) : (
        <div className="tg-empty">
          <Target />
          <b>{all ? "No targets for this period" : "No active targets"}</b>
          {create ? (
            <>
              <span>
                Choose a measure and set your main target. Minimum and stretch
                are optional.
              </span>
              <button className="tg-text" onClick={() => newGoal()}>
                <Plus size={16} />
                Set a target
              </button>
            </>
          ) : (
            <span>Targets appear here when management sets them.</span>
          )}
        </div>
      )}
      {!compact && !past && (
        <details className="tg-help">
          <summary>How progress is calculated</summary>
          <p>
            Projections use the average per calendar day including today, in
            Harare time. The daily amount uses the remaining days after today.
            Reserve projections include the opening balance. Comparisons use the
            same number of days in the previous period, capped at its length.
          </p>
          <p>
            A forecast below minimum is behind. Without a minimum, the threshold
            is 75% of the main target. An expense budget is a ceiling. Spending
            less is better, and its result is final at period end.
          </p>
          {keys.map((k) => (
            <p key={k}>
              <b>{measures[k]}.</b> {descriptions[k]}
            </p>
          ))}
        </details>
      )}
      {editor && (
        <Editor
          initial={editor}
          f={f}
          close={() => E(undefined)}
          done={(g) => {
            E(undefined);
            refresh();
            P(g.period);
            D(g.starts);
            K(g.metric);
            if (!compact) T("All targets");
            toast({ title: "Scorecard updated" });
          }}
        />
      )}
    </>
  );
}
