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
  saved: "Net savings",
  customers: "New customers",
};
const fmt = (key: string, n: number | string) =>
  key === "customers" ? String(n) : money(n);
const modes = {
  payment: "Receive payment",
  expense: "Record expense",
  reserve: "Set aside",
  release: "Release savings",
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
const box = "min-w-0 rounded-2xl border bg-card p-3 sm:p-5 space-y-3";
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
    "/activity" + range + "&page=" + page + "&q=" + encodeURIComponent(q),
    !!d && ["Home", "Transactions"].includes(tab),
  );
  const sales = useRead<Group[]>("/sales" + range, !!d && tab === "Reports");
  const navigate = (t: string) => {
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
  return (
    <main
      id="business"
      className="mx-auto max-w-5xl min-w-0 space-y-4 pb-12 text-sm tabular-nums [overflow-wrap:anywhere]"
    >
      <nav
        aria-label="Business"
        className="sticky top-0 z-10 flex rounded-xl bg-muted p-1"
      >
        {["Home", "Transactions", "Targets", "Reports"].map((t) => (
          <button
            key={t}
            aria-current={t === tab ? "page" : undefined}
            onClick={() => navigate(t)}
            className={
              "min-h-11 grow px-0.5 text-xs sm:text-sm font-semibold rounded-lg " +
              (tab === t
                ? "bg-card shadow-sm text-foreground"
                : "text-muted-foreground")
            }
          >
            {t}
          </button>
        ))}
      </nav>
      {home && (
        <>
          <section className="rounded-2xl bg-gradient-to-br from-fs-navy to-fs-cobalt p-4 sm:p-6 text-white">
            <div className="flex items-center justify-between">
              <h1 className="font-semibold">Money available · USD</h1>
              <button className="p-3" aria-label="Refresh" onClick={refresh}>
                <RefreshCw size={17} />
              </button>
            </div>
            <p className="text-3xl sm:text-4xl font-bold tracking-tight">
              {money(available)}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/20 pt-3">
              <div>
                Net cash
                <strong className="block text-lg">{money(d.total)}</strong>
              </div>
              <div>
                Set aside
                <strong className="block text-lg">{money(d.reserved)}</strong>
              </div>
            </div>
            <p className="mt-2 text-xs text-white/85">
              Tracking from $0.00 on 1 Jan 2027 · As of {short(d.today)}
            </p>
          </section>
          <div className="grid grid-cols-2 gap-2 md:flex md:[&>*]:flex-1">
            {(receive || other) && (
              <button
                className={
                  primary + " flex items-center justify-center gap-1 text-sm"
                }
                onClick={() => M(receive ? "payment" : "other")}
              >
                <ArrowDownLeft size={17} />
                Money in
              </button>
            )}
            {can("expenses.create") && (
              <button className={btn} onClick={() => M("expense")}>
                <ArrowUpRight size={17} />
                Money out
              </button>
            )}
            {can("nav.invoices") && (
              <Link className={btn} href="/invoices/new">
                <FilePlus2 size={16} />
                New invoice
              </Link>
            )}
            {d.canManage && (
              <button className={btn} onClick={() => M("reserve")}>
                <PiggyBank size={17} />
                Savings
              </button>
            )}
          </div>
          {receive && +d.open.n > 0 && (
            <button
              className={btn + " w-full justify-between px-3"}
              onClick={() => M("payment")}
            >
              <span>{d.open.n} unpaid since Jan 2027</span>
              <span>{money(d.open.due)} →</span>
            </button>
          )}
        </>
      )}
      <section className="space-y-2">
        <div className="grid grid-cols-4 gap-1">
          {["day", "week", "month", "year"].map((v) => (
            <button
              key={v}
              aria-pressed={v === period}
              onClick={() => {
                P(v);
                D("");
                N(0);
              }}
              className={
                btn +
                " capitalize " +
                (period === v ? "bg-fs-tint text-fs-navy border-fs-cobalt" : "")
              }
            >
              {v}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between text-center">
          <button
            aria-label="Previous period"
            className="p-3"
            onClick={() => {
              D(dayBefore(d.start));
              N(0);
            }}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="min-h-11 font-medium text-xs sm:text-sm"
            onClick={() => {
              D("");
              N(0);
            }}
          >
            {dates}
            {on && (
              <small className="block text-fs-cobalt">
                Back to current {period}
              </small>
            )}
          </button>
          <button
            aria-label="Next period"
            className="p-3"
            onClick={() => {
              D(d.end);
              N(0);
            }}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </section>
      {home && (
        <div className="grid gap-2 sm:grid-cols-3">
          {["received", "spent", "net"].map((k) => (
            <div
              key={k}
              className="flex items-center justify-between gap-2 rounded-xl border bg-card p-3 sm:block"
            >
              <span className="text-muted-foreground">{labels[k]}</span>
              <strong
                className={
                  "block text-base " +
                  (k === "received" ? "text-emerald-700" : "")
                }
              >
                {money(d.stats[k])}
              </strong>
            </div>
          ))}
        </div>
      )}

      {(tab === "Targets" || (home && goals.length > 0)) && (
        <section className={box}>
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base">Targets</h2>
            {home ? (
              <button className={btn} onClick={() => navigate("Targets")}>
                Manage →
              </button>
            ) : (
              d.canManage && (
                <button className={btn} onClick={() => M("target")}>
                  Set target
                </button>
              )
            )}
          </div>
          {!goals.length && <p>No targets for this {period}.</p>}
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
                    style={{ width: Math.max(0, Math.min(100, percent)) + "%" }}
                  />
                </div>
                {fmt(k, d.stats[k])} / {fmt(k, amount)}
              </div>
            );
          })}
        </section>
      )}
      {(tab === "Transactions" || home) && (
        <section className={box}>
          <div className="flex items-center justify-between gap-1">
            <h2 className="text-base font-bold">
              {home ? "Recent activity" : "Transactions"}
            </h2>
            {home && (
              <button className={btn} onClick={() => navigate("Transactions")}>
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
          {activity.isError ? (
            <button onClick={() => activity.refetch()}>
              Couldn’t load activity. Retry
            </button>
          ) : !activity.data ? (
            "Loading…"
          ) : !activity.data.length ? (
            "No matching transactions."
          ) : (
            activity.data.slice(0, home ? 5 : 20).map((a) => (
              <div key={a.id} className="border-t pt-3">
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
                    {money(a.amount)}
                  </strong>
                </div>
                <span className="text-xs text-muted-foreground">
                  {short(a.recorded)} · {a.name || "System"}
                  {a.kind === "reserve" ? " · Savings only" : ""}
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
                        toast({ title: "Receipt restricted or unavailable" });
                      }
                    }}
                  >
                    Receipt
                  </button>
                )}
              </div>
            ))
          )}
          {!home && (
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
      {reports && (
        <>
          <section className={box}>
            <div className="flex items-center justify-between">
              <h2 className="font-bold">USD reports</h2>
              <button
                onClick={exportCsv}
                className={btn}
                disabled={!sales.data}
              >
                <Download size={16} />
                CSV
              </button>
            </div>
            <p>
              Money in and out follow cash postings. Revenue and expenses follow
              the ledger. Invoice totals include credits. Line amounts may
              differ due to tax and discounts.
            </p>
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
    </main>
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
                ? "Savings updated"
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
      <DialogContent className="w-[calc(100%-1rem)] max-w-md max-h-[94dvh] overflow-y-auto p-4 gap-3">
        <DialogTitle>{modes[action]}</DialogTitle>
        <DialogDescription>
          {target
            ? dates
            : reserve
              ? "Set aside money within your balance. This does not move funds or create an expense."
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
                <p>
                  Available {money(available)} · Set aside {money(d.reserved)}
                </p>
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
                <button className={primary + " w-full"} type="submit">
                  {save.isPending
                    ? "Saving…"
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
