import "./business.css";
import { useState, useEffect } from "react";
import { Link } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { useActiveCompany } from "@/hooks/use-active-company";
import { usePermissions } from "@/hooks/use-permissions";
import { useToast } from "@/hooks/use-toast";
import {
  Wallet,
  LayoutGrid,
  ArrowLeftRight,
  Target,
  ChartColumn,
  ChevronDown,
  ReceiptText,
  ArrowDownLeft,
  ArrowUpRight,
  FilePlus2,
  PiggyBank,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Download,
} from "lucide-react";
const root = "/api/companies/18/business";
const money = (value: number | string) =>
  Number(value).toLocaleString("en-US", { style: "currency", currency: "USD" });
const labels: Record<string, string> = {
  received: "Money in",
  spent: "Money out",
  net: "Net movement",
  revenue: "Revenue",
  expenses: "Expense budget",
  saved: "Net change in reserves",
  customers: "New customers",
};
const fmt = (key: string, n: number | string) =>
  key === "customers" ? String(n) : money(n);
const modes = {
  payment: "Receive payment",
  expense: "Record expense",
  reserve: "Add to reserves",
  release: "Release funds",
  target: "Set target",
  other: "Other income",
};
type Mode = keyof typeof modes;
type Group = { name: string; type: string; amount: string };
type Overview = {
  today: string;
  start: string;
  end: string;
  total: string;
  reserved: string;
  stats: Record<string, string>;
  goals: { metric: string; amount: string }[];
  categories: { id: number; name: string }[];
  open: { n: string; due: string };
  groups: Group[];
  canManage: boolean;
};
type Invoice = {
  id: number;
  invoice_number: string;
  customer: string;
  due: string;
};
type Item = {
  id: string;
  label: string;
  recorded: string;
  stamp: string;
  name: string;
  kind: string;
  amount: string;
  file?: string;
};
const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
const short = (day: string) =>
  new Date(day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const box = "biz-card space-y-3";
const btn =
  "inline-flex min-h-11 items-center justify-center gap-1 rounded-xl px-2 text-sm font-semibold border hover:bg-muted disabled:opacity-45";
const primary =
  "rounded-xl bg-fs-cobalt text-white font-bold min-h-12 px-3 disabled:opacity-50";
const field =
  "block w-full min-w-0 min-h-12 rounded-xl border bg-background p-2 text-base font-normal mt-1";
function useRead<T>(path: string, enabled = true) {
  return useQuery<T>({
    queryKey: [root + path],
    queryFn: async () => (await apiRequest("GET", root + path)).json(),
    enabled,
    staleTime: 15000,
    retry: 1,
    refetchOnWindowFocus: true,
  });
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function useSearch(value: string) {
  const [q, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value), 250);
    return () => clearTimeout(t);
  }, [value]);
  return q;
}
export default function Business() {
  const { activeCompanyId } = useActiveCompany();
  return (
    <Layout>
      {activeCompanyId === 18 ? (
        <OverviewPage />
      ) : (
        <p>Choose FiscalStack Solutions to use this workspace.</p>
      )}
    </Layout>
  );
}
function PriorBooks() {
  const [view, setView] = useState("invoices"),
    [page, N] = useState(0),
    [search, S] = useState("");
  const q = useSearch(search);
  const list = useRead<
    {
      id: number;
      label: string;
      dt: string | null;
      amount: string;
      currency: string;
      detail: string;
    }[]
  >("/history?view=" + view + "&page=" + page + "&q=" + encodeURIComponent(q));
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Read only · Excluded from the opening balances on 1 January 2027. The 2
        January expense is also retained here. Invoice amounts are original
        document totals.
      </p>
      <select
        className={field}
        aria-label="Historical records"
        value={view}
        onChange={(e) => {
          setView(e.target.value);
          N(0);
          S("");
        }}
      >
        <option value="invoices">Invoices and fiscal documents</option>
        <option value="balances">Ledger balances</option>
        <option value="journal_entries">Journals</option>
        <option value="payments">Payments</option>
        <option value="expenses">Expenses</option>
      </select>
      <input
        aria-label="Search history"
        type="search"
        placeholder="Search history"
        value={search}
        className={field}
        maxLength={100}
        onChange={(e) => {
          S(e.target.value);
          N(0);
        }}
      />
      {list.isError ? (
        <button onClick={() => list.refetch()}>
          History unavailable. Retry
        </button>
      ) : !list.data ? (
        "Loading…"
      ) : !list.data.length ? (
        "No matching records."
      ) : (
        list.data.slice(0, 20).map((row) => (
          <div className="pt-2 border-t" key={row.id}>
            <div className="flex items-start justify-between gap-2">
              <strong className="min-w-0">{row.label || "#" + row.id}</strong>
              <span>
                {row.currency}{" "}
                {Number(row.amount).toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
            <small className="text-muted-foreground">
              {row.dt && short(row.dt.slice(0, 10)) + " · "}
              {row.detail}
            </small>
          </div>
        ))
      )}
      <div className="flex items-center justify-between">
        <button className={btn} disabled={!page} onClick={() => N(page - 1)}>
          Previous
        </button>
        {page + 1}
        <button
          className={btn}
          disabled={(list.data?.length || 0) <= 20}
          onClick={() => N(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
function OverviewPage() {
  const [direction, filterDirection] = useState("all");
  const [historyOpen, showHistory] = useState(false);
  const { can } = usePermissions();
  const { toast } = useToast();
  const [tab, T] = useState("Home"),
    [period, P] = useState("month"),
    [on, D] = useState(""),
    [page, N] = useState(0),
    [search, S] = useState(""),
    [mode, M] = useState<Mode>();
  const q = useSearch(search);
  const overview = useRead<Overview>(
    "?period=" + period + (on ? "&on=" + on : ""),
  );
  const d = overview.data,
    range = "?period=" + period + "&on=" + (d?.start || "");
  const activity = useRead<Item[]>(
    "/activity" +
      range +
      "&page=" +
      page +
      "&q=" +
      encodeURIComponent(q) +
      "&direction=" +
      (tab === "Transactions" ? direction : "all"),
    !!d && ["Home", "Transactions"].includes(tab),
  );
  const sales = useRead<Group[]>("/sales" + range, !!d && tab === "Reports");
  const navigate = (t: string) => {
    filterDirection("all");
    T(t);
    S("");
    N(0);
  };
  const refresh = () => {
    overview.refetch();
    if (tab === "Reports") sales.refetch();
    if (tab === "Home" || tab === "Transactions") activity.refetch();
  };
  if (!d)
    return (
      <section className={box}>
        {overview.isError ? (
          <button onClick={() => overview.refetch()}>
            Couldn’t load business overview. Retry
          </button>
        ) : (
          "Loading overview…"
        )}
      </section>
    );
  const available =
    Math.round((Number(d.total) - Number(d.reserved)) * 100) / 100;
  const home = tab === "Home",
    reports = tab === "Reports";
  const receive = can("accounting.receipts"),
    other = can("accounting.journal.post");
  const goals = d.goals.filter((g) => +g.amount > 0);
  const dates =
    short(d.start) + (period === "day" ? "" : " – " + short(dayBefore(d.end)));
  const report: Group[] = [
    ...["received", "spent", "net", "revenue", "expenses", "saved"].map(
      (k) => ({
        type: "Summary",
        name: k === "expenses" ? "Expenses" : labels[k],
        amount: d.stats[k],
      }),
    ),
    {
      type: "Cash reserves",
      name: "To reserves",
      amount: d.stats.to_reserves ?? "0",
    },
    {
      type: "Cash reserves",
      name: "From reserves",
      amount: d.stats.from_reserves ?? "0",
    },
    ...d.groups,
    ...(sales.data || []),
  ];
  const exportCsv = () =>
    download(
      new Blob(
        [
          [
            "Report,Name,USD",
            ...report.map(
              (g) =>
                [g.type, g.name]
                  .map(
                    (v) =>
                      '"' +
                      String(v)
                        .replace(/^[\s]*[=+@-]/, "'$&")
                        .replace(/"/g, '""') +
                      '"',
                  )
                  .join(",") +
                "," +
                Number(g.amount).toFixed(2),
            ),
          ].join("\r\n"),
        ],
        { type: "text/csv" },
      ),
      "business-" + period + "-" + d.start + ".csv",
    );
  const actions = (
    <div className="biz-actions">
      {(receive || other) && (
        <button onClick={() => M(receive ? "payment" : "other")}>
          <span className="biz-green">
            <ArrowDownLeft />
          </span>
          Money in
        </button>
      )}
      {can("expenses.create") && (
        <button onClick={() => M("expense")}>
          <span className="biz-red">
            <ArrowUpRight />
          </span>
          Money out
        </button>
      )}
      {can("nav.invoices") && (
        <Link href="/invoices/new">
          <span className="biz-blue">
            <FilePlus2 />
          </span>
          New invoice
        </Link>
      )}
      {d.canManage && (
        <button onClick={() => M("reserve")}>
          <span className="biz-violet">
            <PiggyBank />
          </span>
          Add to reserves
        </button>
      )}
    </div>
  );
  return (
    <div
      id="business"
      className="mx-auto max-w-[1150px] min-w-0 space-y-4 pb-12 text-sm tabular-nums [overflow-wrap:anywhere]"
    >
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <h1 className="text-[22px] leading-tight font-bold tracking-tight">
          Business overview
        </h1>
        <span className="text-[12px] font-semibold text-slate-500">
          {short(d.today)}
        </span>
      </div>
      <nav aria-label="Business" className="biz-nav">
        {["Home", "Transactions", "Targets", "Reports"].map((t, i) => {
          const Icon = [LayoutGrid, ArrowLeftRight, Target, ChartColumn][i];
          return (
            <button
              key={t}
              aria-current={t === tab ? "page" : undefined}
              onClick={() => navigate(t)}
            >
              <Icon size={17} aria-hidden="true" />
              {t}
            </button>
          );
        })}
      </nav>
      {home && (
        <>
          <div className="biz-intro">
            <section className="biz-wallet" aria-label="Current cash balance">
              <svg
                aria-hidden="true"
                className="biz-waves"
                viewBox="0 0 430 210"
                preserveAspectRatio="none"
              >
                {Array.from({ length: 26 }, (_, i) => (
                  <path
                    key={i}
                    fill="none"
                    d={`M 90 ${238 + i * 5} C 245 ${80 + i * 6}, 280 ${230 - i * 9}, 333 ${72 - i * 4} S 432 ${32 + i * 4}, 474 ${-44 + i * 4}`}
                    stroke="white"
                    strokeWidth=".85"
                    opacity={0.095 + i * 0.008}
                  />
                ))}
              </svg>
              <div className="relative flex items-center gap-2 font-medium">
                <Wallet size={18} />
                Money available<span className="biz-unit">USD</span>
                <button
                  aria-label="Refresh"
                  className="ml-auto -mr-2 -my-2.5 grid h-11 w-11 place-items-center rounded-full hover:bg-white/10"
                  onClick={refresh}
                >
                  <RefreshCw
                    size={16}
                    className={overview.isFetching ? "animate-spin" : ""}
                  />
                </button>
              </div>
              <div className="relative mt-2 mb-4 text-[clamp(1.875rem,8.5vw,2.65rem)] font-bold leading-tight tracking-tight">
                {money(available)}
              </div>
              <dl className="relative grid grid-cols-2 gap-2 border-t border-white/20 pt-3">
                <div>
                  <dt>Net cash</dt>
                  <dd>{money(d.total)}</dd>
                </div>
                <div className="border-l border-white/20 pl-4">
                  <dt>Cash reserves</dt>
                  <dd>{money(d.reserved)}</dd>
                </div>
              </dl>
            </section>
            {actions}
          </div>
          {receive && +d.open.n > 0 && (
            <button
              className={btn + " w-full justify-between px-4 bg-white"}
              onClick={() => M("payment")}
            >
              <span>
                {d.open.n} unpaid {+d.open.n === 1 ? "invoice" : "invoices"}
              </span>
              <span>{money(d.open.due)} →</span>
            </button>
          )}
        </>
      )}
      {tab === "Transactions" && actions}
      <section className="biz-period" aria-label="Reporting period">
        <div className="biz-dates">
          <div className="flex items-center gap-1">
            <button
              aria-label="Previous period"
              onClick={() => {
                D(dayBefore(d.start));
                N(0);
              }}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              title={"Return to current " + period}
              onClick={() => {
                D("");
                N(0);
              }}
              className="font-bold"
            >
              <span>
                {period === "month"
                  ? new Date(d.start).toLocaleDateString("en-GB", {
                      month: "long",
                      year: "numeric",
                      timeZone: "UTC",
                    })
                  : period === "year"
                    ? d.start.slice(0, 4)
                    : dates}
                {on && (d.today < d.start || d.today >= d.end) && (
                  <small className="block text-fs-cobalt">
                    Back to current {period}
                  </small>
                )}
              </span>
            </button>
            <button
              aria-label="Next period"
              onClick={() => {
                D(d.end);
                N(0);
              }}
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <label className="relative">
            <select
              aria-label="Period length"
              className="appearance-none cursor-pointer"
              value={period}
              onChange={(e) => {
                P(e.target.value);
                D("");
                N(0);
              }}
            >
              {["day", "week", "month", "year"].map((v) => (
                <option key={v} value={v}>
                  {v[0].toUpperCase() + v.slice(1)}
                </option>
              ))}
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"
            />
          </label>
        </div>
        {home && (
          <div className="biz-flow">
            {["received", "spent", "net"].map((k, i) => {
              const Icon = [ArrowDownLeft, ArrowUpRight, ArrowLeftRight][i];
              return (
                <div key={k}>
                  <span>
                    <Icon size={16} aria-hidden="true" />
                    {i === 2 ? "Net flow" : labels[k]}
                  </span>
                  <strong>{money(d.stats[k])}</strong>
                </div>
              );
            })}
          </div>
        )}
      </section>
      <div className={home ? "biz-lower" : "contents"}>
        {(tab === "Targets" || home) && (
          <section className={box}>
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">Targets</h2>
              {home ? (
                <button
                  className="biz-link"
                  onClick={() => navigate("Targets")}
                >
                  View all →
                </button>
              ) : (
                d.canManage && (
                  <button className={btn} onClick={() => M("target")}>
                    Set target
                  </button>
                )
              )}
            </div>
            {!goals.length && (
              <div className="biz-empty">
                <Target />
                <b>No targets this {period}</b>
                {d.canManage ? (
                  <button className="biz-link" onClick={() => M("target")}>
                    + Set a target
                  </button>
                ) : (
                  <span>Progress will appear here when a target is set.</span>
                )}
              </div>
            )}
            {goals.map(({ metric: k, amount }) => {
              const percent = Math.round((+d.stats[k] / +amount) * 100);
              return (
                <div key={k}>
                  <div className="flex justify-between gap-2">
                    <b>{labels[k]}</b>
                    <span>
                      {percent}%{k === "expenses" ? " used" : ""}
                    </span>
                  </div>
                  <div className="my-2 h-2 rounded-full overflow-hidden bg-muted">
                    <div
                      className={
                        "h-full rounded-full " +
                        (k === "expenses" && percent > 100
                          ? "bg-red-500"
                          : "bg-fs-cobalt")
                      }
                      style={{
                        width: Math.max(0, Math.min(100, percent)) + "%",
                      }}
                    />
                  </div>
                  {fmt(k, d.stats[k])} / {fmt(k, amount)}
                </div>
              );
            })}
          </section>
        )}
        {(tab === "Transactions" || home) && (
          <section className={box + " biz-activity"}>
            <div className="flex items-center justify-between gap-1">
              <h2 className="text-base font-bold">
                {home ? "Recent activity" : "Transactions"}
              </h2>
              {home && (
                <button
                  className="biz-link"
                  onClick={() => navigate("Transactions")}
                >
                  View all →
                </button>
              )}
            </div>
            {!home && (
              <input
                className={field}
                type="search"
                aria-label="Search transactions"
                placeholder="Search descriptions"
                value={search}
                maxLength={100}
                onChange={(e) => {
                  S(e.target.value);
                  N(0);
                }}
              />
            )}
            {!home && (
              <select
                className={field}
                value={direction}
                aria-label="Transaction type"
                onChange={(e) => {
                  filterDirection(e.target.value);
                  N(0);
                }}
              >
                <option value="all">All transactions</option>
                <option value="cash">Cash movements</option>
                <option value="to">To reserves</option>
                <option value="from">From reserves</option>
              </select>
            )}
            {activity.isError ? (
              <button onClick={() => activity.refetch()}>
                Couldn’t load activity. Retry
              </button>
            ) : !activity.data ? (
              "Loading…"
            ) : !activity.data.length ? (
              <div className="biz-empty">
                <ReceiptText />
                <b>{search ? "No matches" : "No activity this " + period}</b>
                {search ? (
                  <button onClick={() => S("")} className="biz-link">
                    Clear search
                  </button>
                ) : (
                  <span>
                    Cash movements and reserve transfers will appear here.
                  </span>
                )}
              </div>
            ) : (
              activity.data.slice(0, home ? 5 : 20).map((a) => (
                <div
                  key={a.id}
                  className="flex items-start gap-3 border-t pt-3"
                >
                  <span
                    className={
                      "biz-marker " +
                      (a.kind === "reserve"
                        ? "biz-violet"
                        : +a.amount > 0
                          ? "biz-green"
                          : "biz-red")
                    }
                  >
                    {a.kind === "reserve" ? (
                      <PiggyBank size={18} />
                    ) : +a.amount > 0 ? (
                      <ArrowDownLeft size={18} />
                    ) : (
                      <ArrowUpRight size={18} />
                    )}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <b className="min-w-0">{a.label || "Cash movement"}</b>
                      <strong
                        className={
                          a.kind === "reserve"
                            ? "text-fs-cobalt"
                            : +a.amount > 0
                              ? "text-emerald-700"
                              : ""
                        }
                      >
                        {a.kind === "reserve"
                          ? money(Math.abs(+a.amount))
                          : money(a.amount)}
                      </strong>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {short(a.recorded)} · {a.name || "System"}
                      {a.kind === "reserve" ? " · Reserve transfer" : ""}
                    </span>
                    {a.file?.startsWith(root + "/evidence/") && (
                      <button
                        className={btn}
                        onClick={async () => {
                          try {
                            const b = await (
                              await apiRequest("GET", a.file!)
                            ).blob();
                            download(b, "receipt." + b.type.split("/")[1]);
                          } catch {
                            toast({
                              title: "Receipt restricted or unavailable",
                            });
                          }
                        }}
                      >
                        Receipt
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
            {!home && (page > 0 || (activity.data?.length || 0) > 20) && (
              <div className="flex items-center justify-between">
                <button
                  className={btn}
                  disabled={!page}
                  onClick={() => N(page - 1)}
                >
                  Previous
                </button>
                {page + 1}
                <button
                  className={btn}
                  disabled={(activity.data?.length || 0) <= 20}
                  onClick={() => N(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        )}
      </div>
      {reports && (
        <>
          <section className={box}>
            <div className="flex items-center justify-between">
              <h2 className="font-bold">Financial reports · USD</h2>
              <button
                onClick={exportCsv}
                className={btn}
                disabled={!sales.data}
              >
                <Download size={16} />
                CSV
              </button>
            </div>
            <details className="text-sm text-slate-600">
              <summary className="cursor-pointer font-semibold py-2">
                How these figures are calculated
              </summary>
              Money in and out follow cash postings. Revenue and expenses follow
              the ledger. Invoice totals include credits. Line amounts may
              differ due to tax and discounts.
            </details>
            {sales.isError && (
              <button onClick={() => sales.refetch()}>
                Sales unavailable. Retry
              </button>
            )}
            {sales.isLoading && "Loading sales…"}
            {d.canManage && can("accounting.view") && (
              <div>
                <button
                  aria-expanded={historyOpen}
                  className={btn + " w-full mb-2"}
                  onClick={() => showHistory(!historyOpen)}
                >
                  {historyOpen ? "Close historical books" : "Historical books"}
                </button>
                {historyOpen && <PriorBooks />}
              </div>
            )}
          </section>
          {Array.from(new Set(report.map((g) => g.type))).map((type) => (
            <section className={box} key={type}>
              <h2 className="text-base font-bold">
                {type === "REVENUE"
                  ? "Revenue by account"
                  : type === "EXPENSE"
                    ? "Expenses by category"
                    : type}
              </h2>
              <table className="w-full table-fixed">
                <tbody>
                  {report
                    .filter((g) => g.type === type)
                    .map((g, i) => (
                      <tr key={i} className="border-t">
                        <th
                          scope="row"
                          className="w-3/5 py-3 text-left font-normal"
                        >
                          {g.name}
                        </th>
                        <td className="text-right font-semibold">
                          {money(g.amount)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </section>
          ))}
        </>
      )}
      {mode && (
        <Entry
          {...{ mode, d, period, dates, available }}
          close={() => M(undefined)}
        />
      )}
    </div>
  );
}
function Entry({
  mode,
  d,
  period,
  dates,
  available,
  close,
}: {
  mode: Mode;
  d: Overview;
  period: string;
  dates: string;
  available: number;
  close: () => void;
}) {
  const [action, set] = useState(mode),
    [search, S] = useState(""),
    [invoice, I] = useState<Invoice>(),
    [amount, A] = useState(""),
    [metric, K] = useState("received"),
    [note, B] = useState(""),
    [category, C] = useState(""),
    [file, F] = useState<File>();
  const [requestId] = useState(() => crypto.randomUUID());
  const { can } = usePermissions(),
    { toast } = useToast(),
    cache = useQueryClient();
  const payment = action === "payment",
    expense = action === "expense",
    target = action === "target",
    reserve = action === "reserve" || action === "release";
  const releasing = action === "release";
  const source = releasing ? Number(d.reserved) : available;
  const nCents = Math.round(Number(amount) * 100);
  const valid =
    /^\d+(\.\d{1,2})?$/.test(amount) &&
    nCents > 0 &&
    nCents <= Math.round(source * 100) &&
    nCents <= 9999999999;
  const delta = valid ? (releasing ? -nCents : nCents) : 0;
  const q = useSearch(search);
  const invoices = useRead<Invoice[]>(
    "/invoices?q=" + encodeURIComponent(q),
    payment && !invoice,
  );
  const save = useMutation({
    mutationFn: async () => {
      const n = Number(amount),
        description = note.trim(),
        currency = "USD";
      if (
        !/^\d+(\.\d{1,2})?$/.test(amount) ||
        n > 99999999.99 ||
        (n <= 0 && !target)
      )
        throw Error("Enter a valid amount with up to two decimals.");
      if (reserve && !valid)
        throw Error("Enter an amount within the available balance.");
      if (target || reserve)
        return apiRequest("POST", root + "/plan", {
          kind: target ? "target" : "reserve",
          period,
          on: d.start,
          note: description,
          requestId,
          metric,
          amount: action === "release" ? -n : n,
        });
      const paymentMethod = "Cash",
        companyId = 18;
      if (payment) {
        if (!invoice || n > +invoice.due)
          throw Error("Choose an invoice and check the balance.");
        return apiRequest("POST", "/api/invoices/" + invoice.id + "/payments", {
          currency,
          amount: n.toFixed(2),
          paymentMethod,
          reference: description || requestId,
        });
      }
      if (!description) throw Error("Enter a description.");
      if (expense) {
        const selected = d.categories.find((x) => String(x.id) === category);
        if (!selected) throw Error("Select a category.");
        let attachmentUrl;
        if (file) {
          if (file.size > 4194304) throw Error("Choose a file under 4 MB.");
          const data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = () => reject(Error("Cannot open file."));
            reader.readAsDataURL(file);
          });
          attachmentUrl = (
            await (
              await apiRequest("POST", root + "/evidence", { data })
            ).json()
          ).url;
        }
        return apiRequest("POST", "/api/companies/18/expenses", {
          companyId,
          currency,
          paymentMethod,
          category: selected.name,
          debitAccountId: selected.id,
          description,
          amount: n.toFixed(2),
          status: "paid",
          reference: requestId,
          attachmentUrl,
        });
      }
      return apiRequest("POST", "/api/accounting/journal?companyId=18", {
        companyId,
        description,
        entryDate: new Date().toISOString(),
        currency,
        exchangeRate: 1,
        idempotencyKey: requestId,
        referenceId: requestId,
        lines: [
          {
            accountCode: "1001",
            type: "DEBIT",
            amount: n,
            currency,
            exchangeRate: 1,
          },
          {
            accountCode: "4100",
            type: "CREDIT",
            amount: n,
            currency,
            exchangeRate: 1,
          },
        ],
      });
    },
    onSuccess: (r) => {
      toast({
        title:
          r.status === 202
            ? "Submitted for approval"
            : target
              ? "Target updated"
              : reserve
                ? action === "release"
                  ? "Returned to available cash"
                  : "Added to cash reserves"
                : "Transaction recorded",
      });
      cache.invalidateQueries();
      close();
    },
  });
  const toggle = (m: Mode) => {
    set(m);
    A("");
    I(undefined);
    save.reset();
  };
  const choose = (m: Mode) => (
    <button
      type="button"
      key={m}
      aria-pressed={action === m}
      className={
        btn +
        " grow " +
        (action === m ? "bg-fs-tint text-fs-navy border-fs-cobalt" : "")
      }
      onClick={() => toggle(m)}
    >
      {modes[m]}
    </button>
  );
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !save.isPending) close();
      }}
    >
      <DialogContent className="w-[calc(100%-1rem)] max-w-md max-h-[94dvh] overflow-y-auto rounded-2xl sm:rounded-2xl p-5 gap-3">
        <DialogTitle>{reserve ? "Cash reserves" : modes[action]}</DialogTitle>
        <DialogDescription>
          {target
            ? dates
            : reserve
              ? "Move money between available cash and reserves. Total cash stays the same. No bank transfer is made."
              : "USD cash · Today · FiscalStack Solutions"}
        </DialogDescription>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!save.isPending) save.mutate();
          }}
        >
          <fieldset
            disabled={save.isPending}
            className="min-w-0 space-y-3 text-sm [&_label]:block [&_label]:font-semibold"
          >
            {reserve && (
              <>
                <div className="flex gap-1">
                  {choose("reserve")}
                  {choose("release")}
                </div>
                <div className="rounded-xl border bg-slate-50 p-3 space-y-2">
                  <div className="flex justify-between text-xs text-slate-600 font-medium">
                    <span>
                      {releasing
                        ? "From reserves to available cash"
                        : "From available cash to reserves"}
                    </span>
                  </div>
                  <dl className="space-y-2 tabular-nums" aria-live="polite">
                    {[
                      ["Available cash", available, -delta],
                      ["Cash reserves", Number(d.reserved), delta],
                    ].map(([label, value, change]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between gap-1 flex-wrap"
                      >
                        <dt>{label}</dt>
                        <dd className="font-bold">
                          {valid && (
                            <span className="font-normal text-slate-500">
                              {money(value)} →{" "}
                            </span>
                          )}
                          {money(
                            (Math.round(Number(value) * 100) + Number(change)) /
                              100,
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
                {source <= 0 && (
                  <p
                    role="status"
                    className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900"
                  >
                    {releasing
                      ? "No funds are in reserves. Choose Add to reserves to set some aside."
                      : "No cash available. Record a receipt under Money in first."}
                  </p>
                )}
              </>
            )}
            {(payment || action === "other") && (
              <>
                <div className="flex gap-1">
                  {can("accounting.receipts") && choose("payment")}
                  {can("accounting.journal.post") && choose("other")}
                </div>
                {can("nav.invoices") && (
                  <Link
                    className="inline-block py-2 font-semibold text-fs-cobalt"
                    href="/invoices/new"
                  >
                    New sale? Create an invoice →
                  </Link>
                )}
              </>
            )}
            {action === "other" && (
              <p>
                For non-sales cash income only. Posts to petty cash and other
                income.
              </p>
            )}
            {payment &&
              (invoice ? (
                <button
                  type="button"
                  className={btn}
                  onClick={() => {
                    I(undefined);
                    A("");
                  }}
                >
                  {invoice.invoice_number} · {money(invoice.due)} due · Change
                </button>
              ) : (
                <>
                  <input
                    className={field}
                    aria-label="Find invoice"
                    placeholder="Customer or invoice number"
                    maxLength={100}
                    value={search}
                    onChange={(e) => S(e.target.value)}
                  />
                  <div className="max-h-[42dvh] overflow-y-auto">
                    {invoices.isError
                      ? "Couldn’t load invoices."
                      : !invoices.data
                        ? "Loading…"
                        : !invoices.data.length
                          ? "No outstanding invoices found."
                          : invoices.data.map((i) => (
                              <button
                                key={i.id}
                                type="button"
                                className="flex w-full justify-between gap-2 py-3 border-b text-left"
                                onClick={() => {
                                  I(i);
                                  A(Number(i.due).toFixed(2));
                                }}
                              >
                                <span>
                                  {i.invoice_number}
                                  <small className="block">{i.customer}</small>
                                </span>
                                <b>{money(i.due)}</b>
                              </button>
                            ))}
                  </div>
                </>
              ))}
            {target && (
              <label>
                Measure
                <select
                  className={field}
                  value={metric}
                  onChange={(e) => {
                    K(e.target.value);
                    A("");
                  }}
                >
                  {Object.keys(labels)
                    .filter((k) => k !== "spent")
                    .map((k) => (
                      <option key={k} value={k}>
                        {labels[k]}
                      </option>
                    ))}
                </select>
                Current{" "}
                {fmt(
                  metric,
                  d.goals.find((g) => g.metric === metric)?.amount || 0,
                )}{" "}
                · Enter 0 to remove
              </label>
            )}
            {(!payment || invoice) && (
              <>
                <label>
                  {target && metric === "customers"
                    ? "Customer count"
                    : "Amount (USD)"}
                  <input
                    className={field}
                    required
                    inputMode="decimal"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => A(e.target.value.replace(",", "."))}
                  />
                </label>
                {reserve && source > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-600">
                      Maximum {money(source)}
                    </span>
                    <button
                      type="button"
                      className="min-h-10 text-fs-cobalt font-semibold"
                      onClick={() =>
                        A(Math.min(source, 99999999.99).toFixed(2))
                      }
                    >
                      Use maximum
                    </button>
                  </div>
                )}
                {reserve && source > 0 && amount && !valid && (
                  <p role="alert" className="text-red-600">
                    Enter a positive amount up to {money(source)} with no more
                    than two decimals.
                  </p>
                )}
                {expense && (
                  <label>
                    Category
                    <select
                      required
                      value={category}
                      onChange={(e) => C(e.target.value)}
                      className={field}
                    >
                      <option value="">Select category</option>
                      {d.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!target && (
                  <label>
                    {payment
                      ? "Reference (optional)"
                      : reserve
                        ? "Note (optional)"
                        : "Description"}
                    <input
                      className={field}
                      required={expense || action === "other"}
                      value={note}
                      onChange={(e) => B(e.target.value)}
                      maxLength={160}
                    />
                  </label>
                )}
                {expense && (
                  <>
                    <label>
                      Receipt (optional, up to 4 MB)
                      <input
                        type="file"
                        className={field}
                        accept="image/png,image/jpeg,application/pdf"
                        onChange={(e) => F(e.target.files?.[0])}
                      />
                    </label>
                    <div className="flex flex-wrap justify-between gap-2 font-medium text-fs-cobalt">
                      <Link href="/supplier-invoices/new">
                        Inventory or assets →
                      </Link>
                      {can("accounting.journal.post") && (
                        <Link href="/accounting/journal">
                          Owner withdrawals →
                        </Link>
                      )}
                    </div>
                  </>
                )}
                {save.isError && (
                  <p role="alert" className="text-red-600">
                    {save.error.message.slice(0, 240)}
                  </p>
                )}
                <button
                  disabled={reserve && !valid}
                  className={primary + " w-full"}
                  type="submit"
                >
                  {save.isPending
                    ? "Processing…"
                    : target
                      ? "Save target"
                      : modes[action]}
                </button>
              </>
            )}
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
