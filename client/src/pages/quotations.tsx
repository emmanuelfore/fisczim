import { Layout } from "@/components/layout";
import {
  BillingDates,
  BillingPageActions,
  BillingPagination,
  QuickChip,
  StatCard,
} from "@/components/billing-list";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useQuotations, useDeleteQuotation } from "@/hooks/use-quotations";
import { useInvoices } from "@/hooks/use-invoices";
import { useCustomers } from "@/hooks/use-customers";
import type { Customer, Invoice, Quotation } from "@shared/schema";
import { formatCurrencyAmount } from "@shared/currency";
import { Button } from "@/components/ui/button";
import {
  Search,
  FileText,
  Send,
  CheckCircle,
  Receipt,
  Eye,
} from "lucide-react";
import { DeleteButton } from "@/components/delete-button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/status-badge";
import { Link, useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { useMemo, useState } from "react";
import type { DateRange } from "react-day-picker";
import { format, endOfDay, startOfMonth } from "date-fns";

function day(d: Quotation["issueDate"] | undefined, pattern = "dd MMM yyyy") {
  return d ? format(new Date(d), pattern) : "—";
}
function state(q: Quotation) {
  return q.convertedAt || q.status === "invoiced"
    ? "converted"
    : q.status || "draft";
}
const money = (v: Quotation["total"], currency: Quotation["currency"]) =>
  formatCurrencyAmount(Number(v || 0), currency || "USD");
export default function QuotationsPage() {
  const { activeCompanyId } = useActiveCompany();
  const id = activeCompanyId || 0;
  const { data: quotes = [], isLoading, isError, refetch } = useQuotations(id);
  const { data: customers } = useCustomers(id);
  const names = useMemo(
    () => new Map(customers?.map((c) => [c.id, c])),
    [customers],
  );
  const del = useDeleteQuotation();
  const [, go] = useLocation();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [range, setRange] = useState<DateRange>();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [earlierPage, setEarlierPage] = useState(1);
  function reset() {
    setPage(1);
    setEarlierPage(1);
  }
  const until = range?.from ? endOfDay(range.to || range.from) : undefined;
  const { data: earlier } = useInvoices(id, {
    documentScope: "quotation",
    search: search.trim() || undefined,
    page: earlierPage,
    limit: size,
    dateFrom: range?.from,
    dateTo: until,
  });
  const history: (Invoice & { customer?: Customer })[] = earlier?.data ?? [];
  const customer = (q: Quotation) => names.get(q.customerId ?? -1);
  const filtered = quotes.filter((q) => {
    const c = customer(q);
    const issued = q.issueDate ? new Date(q.issueDate) : undefined;
    return (
      (status === "all" || state(q) === status) &&
      (!range?.from ||
        (issued && issued >= range.from && until && issued <= until)) &&
      [q.quotationNumber, c?.name, c?.vatNumber, q.notes]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    );
  });
  const pages = Math.ceil(filtered.length / size);
  const current = Math.min(page, pages || 1);
  const rows = filtered.slice((current - 1) * size, current * size);
  const count = (s: string) =>
    String(quotes.filter((q) => state(q) === s).length);
  function download() {
    const data = [
      [
        "Quotation #",
        "Customer",
        "Date",
        "Valid until",
        "Currency",
        "Amount",
        "Tax",
        "Status",
      ],
      ...filtered.map((q) => [
        q.quotationNumber,
        customer(q)?.name,
        day(q.issueDate, "yyyy-MM-dd"),
        day(q.expiryDate, "yyyy-MM-dd"),
        q.currency || "USD",
        Number(q.total),
        Number(q.taxAmount),
        state(q),
      ]),
    ];
    const csv = data
      .map((row) =>
        row
          .map((v) => {
            const s = String(v ?? "");
            return (
              '"' +
              (typeof v === "string" && /^\s*[=+@-]/.test(s) ? "'" : "") +
              s.replace(/"/g, '""') +
              '"'
            );
          })
          .join(","),
      )
      .join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    link.download = "quotations.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const today = new Date();
  return (
    <Layout>
      <div className="space-y-5">
        <BillingPageActions quotation onExport={download} />
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Quotations"
              value={String(quotes.length)}
              trend="All current quotations"
              icon={FileText}
            />
            <StatCard
              label="Sent"
              value={count("sent")}
              trend="Awaiting response"
              icon={Send}
              iconTone="bg-amber-50 text-amber-700"
            />
            <StatCard
              label="Accepted"
              value={count("accepted")}
              trend="Ready to invoice"
              icon={CheckCircle}
              iconTone="bg-green-50 text-green-700"
            />
            <StatCard
              label="Converted"
              value={count("converted")}
              trend="Converted to invoices"
              icon={Receipt}
              iconTone="bg-violet-50 text-violet-700"
            />
          </div>
          <Card className="overflow-hidden">
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="relative min-w-0 flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                  <Input
                    type="search"
                    aria-label="Search quotations"
                    placeholder="Search quotation, customer, VAT number..."
                    className="h-10 rounded-[10px] bg-white pl-9 font-medium placeholder:text-[#94A3B8]"
                    value={search}
                    onChange={(e) => {
                      reset();
                      setSearch(e.target.value);
                    }}
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex">
                  <Select
                    value={status}
                    onValueChange={(s) => {
                      reset();
                      setStatus(s);
                    }}
                  >
                    <SelectTrigger
                      aria-label="Quotation status"
                      className="h-10 rounded-[10px] lg:w-40"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      {Array.from(
                        new Set([
                          "draft",
                          "sent",
                          "accepted",
                          "declined",
                          "converted",
                          ...quotes.map(state),
                        ]),
                      ).map((s) => (
                        <SelectItem key={s} value={s}>
                          {s[0].toUpperCase() + s.slice(1)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <BillingDates
                    dateRange={range}
                    onChange={(r) => {
                      reset();
                      setRange(r);
                    }}
                  />
                  <Button
                    variant="ghost"
                    onClick={() => {
                      reset();
                      setSearch("");
                      setRange(undefined);
                      setStatus("all");
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <QuickChip
                  label="All"
                  active={!range?.from && status === "all"}
                  onClick={() => {
                    reset();
                    setRange(undefined);
                    setStatus("all");
                  }}
                />
                {[
                  ["Today", today],
                  ["This month", startOfMonth(today)],
                ].map(([label, from]) => (
                  <QuickChip
                    key={String(label)}
                    label={String(label)}
                    active={
                      !!range?.from &&
                      day(range.from) === day(from as Date) &&
                      day(range.to) === day(today)
                    }
                    onClick={() => {
                      reset();
                      setRange({ from: from as Date, to: today });
                    }}
                  />
                ))}
                {["draft", "sent", "accepted", "converted"].map((s) => (
                  <QuickChip
                    key={s}
                    label={s}
                    active={status === s}
                    tone={
                      s === "sent"
                        ? "amber"
                        : s === "accepted"
                          ? "green"
                          : "default"
                    }
                    onClick={() => {
                      reset();
                      setStatus(status === s ? "all" : s);
                    }}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
        <Card className="overflow-hidden">
          <CardContent className="p-0">
            {isError ? (
              <div className="p-6 text-center">
                Could not load quotations.{" "}
                <Button variant="outline" onClick={() => refetch()}>
                  Retry
                </Button>
              </div>
            ) : isLoading || !rows.length ? (
              <div className="flex h-56 flex-col items-center justify-center gap-2 text-slate-500">
                <FileText className="h-9 w-9" />
                {isLoading ? "Loading quotations…" : "No quotations found"}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="block w-full text-left md:table">
                    <thead className="hidden border-b bg-[var(--platform-canvas,#F8FAFC)] md:table-header-group">
                      <tr>
                        {[
                          "Quotation #",
                          "Customer",
                          "Date",
                          "Valid until",
                          "Amount",
                          "Tax",
                          "Status",
                          "Actions",
                        ].map((h) => (
                          <th
                            key={h}
                            className="whitespace-nowrap px-5 py-3 text-xs font-semibold uppercase tracking-wide text-[#64748B]"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="grid gap-4 p-4 md:table-row-group md:divide-y md:p-0">
                      {rows.map((q) => {
                        const href = "/quotations/" + q.id;
                        return (
                          <tr
                            key={q.id}
                            onClick={() => go(href)}
                            className="grid cursor-pointer grid-cols-2 items-center gap-3 rounded-xl border p-4 text-sm hover:bg-slate-50 md:table-row md:border-0 [&>td]:min-w-0 md:[&>td]:px-5 md:[&>td]:py-4"
                          >
                            <td className="break-words font-bold text-blue-700">
                              <Link
                                href={href}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {q.quotationNumber}
                              </Link>
                            </td>
                            <td className="break-words font-semibold">
                              {customer(q)?.name || "—"}
                            </td>
                            <td>
                              <span className="block text-xs text-slate-500 md:hidden">
                                Date
                              </span>
                              {day(q.issueDate)}
                            </td>
                            <td>
                              <span className="block text-xs text-slate-500 md:hidden">
                                Valid until
                              </span>
                              {day(q.expiryDate)}
                            </td>
                            <td className="break-words font-bold">
                              <span className="block text-xs text-slate-500 md:hidden">
                                Amount
                              </span>
                              {money(q.total, q.currency)}
                            </td>
                            <td className="break-words">
                              <span className="block text-xs text-slate-500 md:hidden">
                                Tax
                              </span>
                              {money(q.taxAmount, q.currency)}
                            </td>
                            <td>
                              <StatusBadge status={state(q)} />
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center gap-1">
                                <Button size="icon" variant="ghost" asChild>
                                  <Link
                                    href={href}
                                    aria-label={"Open " + q.quotationNumber}
                                  >
                                    <Eye className="h-4 w-4" />
                                  </Link>
                                </Button>
                                <DeleteButton
                                  title="Delete Quotation"
                                  description={
                                    "Permanently delete " +
                                    q.quotationNumber +
                                    "?"
                                  }
                                  onConfirm={async () => {
                                    await del.mutateAsync(q.id);
                                  }}
                                  isDeleting={del.isPending}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <BillingPagination
                  page={current}
                  setPage={setPage}
                  pageSize={size}
                  setPageSize={(n) => {
                    setSize(n);
                    reset();
                  }}
                  totalPages={pages}
                  isLoading={isLoading}
                  total={filtered.length}
                />
              </>
            )}
          </CardContent>
        </Card>
        {status === "all" && earlier?.total > 0 && (
          <Card>
            <CardContent className="p-0">
              <h2 className="p-4 font-semibold">Earlier quotations</h2>
              <ul className="divide-y">
                {history.map((q) => (
                  <li key={q.id}>
                    <Link
                      href={"/invoices/" + q.id}
                      className="flex flex-wrap justify-between gap-2 p-4 text-sm hover:bg-slate-50"
                    >
                      <strong>{q.invoiceNumber}</strong>
                      {q.customer?.name}
                      {money(q.total, q.currency)}
                    </Link>
                  </li>
                ))}
              </ul>
              <BillingPagination
                page={earlierPage}
                setPage={setEarlierPage}
                pageSize={size}
                setPageSize={(n) => {
                  setSize(n);
                  reset();
                }}
                totalPages={earlier.pages}
                total={earlier.total}
                isLoading={false}
              />
            </CardContent>
          </Card>
        )}
      </div>
    </Layout>
  );
}
