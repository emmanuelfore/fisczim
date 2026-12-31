import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney, sumMoney } from "@shared/currency";
import { CheckCircle2, Send, Landmark, Clock } from "lucide-react";

export const paymentLabels: Record<string, string> = {
  UNMATCHED: "Ready for bank",
  SENT_TO_BANK: "Sent to bank",
  PARTIAL: "Partially paid",
  MANUAL: "Paid manually · unmatched",
  PAID: "Bank matched",
  NO_PAYMENT: "Nothing due",
  REVIEW: "Check payments",
};

export const paymentBadgeClasses: Record<string, string> = {
  UNMATCHED: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300",
  SENT_TO_BANK: "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300",
  PARTIAL: "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300",
  MANUAL: "bg-purple-50 text-purple-800 border-purple-200",
  PAID: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300",
  NO_PAYMENT: "bg-slate-100 text-slate-600 border-slate-200",
  REVIEW: "bg-rose-100 text-rose-800 border-rose-200",
};

type PayoutMeta = {
  stage: "SENT_TO_BANK" | "PAID_OUT";
  bankReference?: string;
  bankName?: string;
  paidDate?: string;
  updatedAt?: string;
  updatedBy?: string;
};

type Reconciliation = {
  expected: Record<string, number>;
  matched: Record<string, number>;
  matches: { id: number; bankStatementLineId: number; currency: string; amount: string }[];
  fullyPaid: boolean;
  payoutMeta?: PayoutMeta | null;
};

type Candidate = {
  id: number;
  date: string;
  description: string;
  account: string;
  currency: string;
  amount: string;
};

function PaymentPicker({ path, busy, onMatch }: {
  path: string; busy: boolean; onMatch: (id: number) => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, select] = useState<number>();
  const query = new URLSearchParams({ search: search.trim(), page: String(page) });
  const url = `${path}/candidates?${query}`;
  const { data, isError, isFetching, refetch } = useQuery<{ rows: Candidate[]; hasNext: boolean }>({
    queryKey: [path, "candidates", search, page],
    queryFn: async () => (await apiRequest("GET", url)).json(),
    staleTime: 0,
    retry: false,
  });
  const chosen = data?.rows.find(row => row.id === selected);
  function go(next: number) {
    select(undefined);
    setPage(next);
  }

  return <div className="space-y-3 border-t pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Or match reconciled bank statement debit (Accounting)</h3>
      <Input type="search" className="max-w-sm" aria-label="Search bank payments"
        placeholder="Account, description, date or amount" maxLength={100} value={search}
        onChange={event => { setSearch(event.target.value); go(1); }} />
    </div>
    {isError ? <Button variant="outline" onClick={() => refetch()}>Retry loading bank payments</Button>
      : !data ? <p>Loading bank payments…</p>
      : !data.rows.length ? <p className="text-muted-foreground">{search ? "No debits match this search." :
        "No reconciled Accounting bank debits yet. You can still mark this run Sent to Bank or Paid Out above."}</p>
      : <fieldset className="divide-y rounded-md border">
        <legend className="sr-only">Select a bank debit</legend>
        {data.rows.map(row => <label key={row.id}
          className={`flex cursor-pointer flex-wrap items-center gap-3 p-3 ${row.id === selected ? "bg-purple-50 dark:bg-purple-950" : ""}`}>
          <input type="radio" name="bank-debit" className="size-4 accent-[#6545df]"
            checked={row.id === selected} onChange={() => select(row.id)} disabled={busy} />
          <span className="min-w-0 flex-1 break-words">
            <strong className="block">{row.description || "Bank debit"}</strong>
            <span className="text-muted-foreground">{row.date.slice(0, 10)} · {row.account}</span>
          </span>
          <strong className="tabular-nums">{formatMoney(row.amount, row.currency)}</strong>
        </label>)}
      </fieldset>}
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" onClick={() => { select(undefined); void refetch(); }}
        disabled={busy || isFetching}>Refresh</Button>
      {(page > 1 || data?.hasNext) && <>
        <Button variant="outline" size="sm" disabled={busy || page === 1} onClick={() => go(page - 1)}>Previous</Button>
        <span>Page {page}</span>
        <Button variant="outline" size="sm" disabled={busy || !data?.hasNext} onClick={() => go(page + 1)}>Next</Button>
      </>}
      <Button className="ml-auto" disabled={!chosen || busy || isFetching || isError}
        onClick={() => { if (chosen) { go(1); onMatch(chosen.id); } }}>
        {busy ? "Matching…" : chosen ? `Match ${formatMoney(chosen.amount, chosen.currency)}` : "Match payment"}
      </Button>
    </div>
  </div>;
}

export function RunPayments({ companyId, runId, canApprove }: {
  companyId: number; runId: number; canApprove: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [stageBusy, setStageBusy] = useState(false);
  const [bankRef, setBankRef] = useState("");
  const { toast } = useToast();
  const cache = useQueryClient();
  const runs = `/api/companies/${companyId}/payroll/runs`;
  const path = `${runs}/${runId}/payment-reconciliation`;
  const { data, isError, refetch } = useQuery<Reconciliation>({ queryKey: [path], staleTime: 0 });

  async function invalidateAll() {
    await Promise.all([path, runs, `${runs}/${runId}/report`, `${runs}/${runId}/payslips`]
      .map(key => cache.invalidateQueries({ queryKey: [key] })));
  }

  async function match(statementLineId: number) {
    if (busy || !canApprove) return;
    setBusy(true);
    try {
      const result = await apiRequest("POST", path, { statementLineId });
      const payment = await result.json();
      toast({ title: payment.fullyPaid ? "Payroll fully matched" : "Bank debit matched" });
    } catch (error) {
      toast({
        title: "Could not match the payment",
        description: error instanceof Error ? error.message : "Check the bank statement line.",
        variant: "destructive",
      });
    } finally {
      await invalidateAll();
      setBusy(false);
    }
  }

  async function updateStage(stage: "READY" | "SENT_TO_BANK" | "PAID_OUT") {
    if (stageBusy || !canApprove) return;
    setStageBusy(true);
    try {
      await apiRequest("POST", `${runs}/${runId}/payment-stage`, {
        stage,
        bankReference: bankRef.trim() || data?.payoutMeta?.bankReference || undefined,
      });
      toast({
        title: stage === "PAID_OUT" ? "Manual confirmation saved" : stage === "SENT_TO_BANK" ? "Marked Sent to Bank" : "Reset to Ready for Bank",
      });
      await invalidateAll();
    } catch (err: any) {
      toast({ title: "Could not update status", description: err?.message, variant: "destructive" });
    } finally {
      setStageBusy(false);
    }
  }

  if (isError) return <Button variant="outline" onClick={() => refetch()}>Retry loading payments</Button>;
  if (!data) return <p>Loading payments…</p>;

  const outstanding = Object.entries(data.expected).some(([key, due]) => due > (data.matched[key] ?? 0));
  const fullyMatchedInAccounting = data.fullyPaid === true;
  const meta = data.payoutMeta;
  const currentStep = fullyMatchedInAccounting || meta?.stage === "PAID_OUT" ? 4 : meta?.stage === "SENT_TO_BANK" ? 3 : 2;

  const stages = [
    { step: 1, label: "Locked", icon: CheckCircle2 },
    { step: 2, label: "Ready for Bank", icon: Clock },
    { step: 3, label: "Sent to Bank", icon: Send },
    { step: 4, label: fullyMatchedInAccounting?"Bank matched":"Paid out", icon: Landmark },
  ];

  return <div className="space-y-4 pt-3 text-sm">
    {meta?.stage==="PAID_OUT" && !fullyMatchedInAccounting && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Manually confirmed. Bank reconciliation is outstanding. The employee link will show payment pending until all currencies clear.</p>}
    {/* 4-Stage Visual Payout Tracker */}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {stages.map(({ step, label, icon: Icon }) => {
        const done = currentStep >= step;
        const active = currentStep === step;
        return (
          <div
            key={step}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
              done
                ? active
                  ? "border-[#6545df] bg-[#f3f0ff] text-[#6545df]"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-slate-200 bg-slate-50 text-slate-400"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{step}. {label}</span>
          </div>
        );
      })}
    </div>

    {meta && (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3.5 py-2.5 text-xs text-blue-900">
        <div>
          <strong>{meta.stage === "PAID_OUT" ? "Manually confirmed" : "Marked Sent to Bank"}</strong>
          {meta.bankReference && <> · Ref: <span className="font-mono">{meta.bankReference}</span></>}
          {meta.paidDate && <> · Date: {meta.paidDate}</>}
        </div>
        {canApprove && !fullyMatchedInAccounting && (
          <button type="button" onClick={() => updateStage("READY")} className="underline hover:opacity-80">
            Reset
          </button>
        )}
      </div>
    )}

    {canApprove && !fullyMatchedInAccounting && (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
        <Input
          value={bankRef}
          onChange={(e) => setBankRef(e.target.value)}
          placeholder="Bank batch / transfer reference (optional)"
          className="h-8 max-w-xs bg-white text-xs"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={stageBusy || meta?.stage === "SENT_TO_BANK"}
          onClick={() => updateStage("SENT_TO_BANK")}
          className="h-8 text-xs border-blue-200 text-blue-700 hover:bg-blue-50"
        >
          <Send className="mr-1.5 h-3.5 w-3.5" /> Mark Sent to Bank
        </Button>
        <Button
          size="sm"
          disabled={stageBusy || meta?.stage === "PAID_OUT"}
          onClick={() => updateStage("PAID_OUT")}
          className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
        >
          <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Confirm manually
        </Button>
      </div>
    )}

    <div className="overflow-x-auto">
      <table className="w-full text-right tabular-nums">
        <thead><tr><th className="text-left">Currency</th><th>Due</th><th>Matched</th><th>Outstanding</th></tr></thead>
        <tbody>{Object.entries(data.expected).map(([currency, due]) => {
          const matched = data.matched[currency] ?? 0;
          return <tr className="border-t" key={currency}>
            <th className="text-left py-2">{currency}</th>
            <td>{formatMoney(due, currency)}</td>
            <td>{formatMoney(matched, currency)}</td>
            <td>{formatMoney(sumMoney([due, -matched]), currency)}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {data.matches.map(item => <p key={item.id}>
      Statement line #{item.bankStatementLineId} · {formatMoney(item.amount, item.currency)}
    </p>)}
    {canApprove && outstanding && <PaymentPicker path={path} busy={busy} onMatch={match} />}
  </div>;
}
