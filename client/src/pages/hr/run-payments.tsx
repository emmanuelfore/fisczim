import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney, sumMoney } from "@shared/currency";

export const paymentLabels: Record<string, string> = {
  UNMATCHED: "No bank match",
  PARTIAL: "Partially paid",
  PAID: "Paid",
  NO_PAYMENT: "Nothing due",
  REVIEW: "Check payments",
};

type Reconciliation = {
  expected: Record<string, number>;
  matched: Record<string, number>;
  matches: { id: number; bankStatementLineId: number; currency: string; amount: string }[];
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
      <h3 className="font-semibold">Reconciled bank debits</h3>
      <Input type="search" className="max-w-sm" aria-label="Search bank payments"
        placeholder="Account, description, date or amount" maxLength={100} value={search}
        onChange={event => { setSearch(event.target.value); go(1); }} />
    </div>
    {isError ? <Button variant="outline" onClick={() => refetch()}>Retry loading bank payments</Button>
      : !data ? <p>Loading bank payments…</p>
      : !data.rows.length ? <p>{search ? "No debits match this search." :
        "No eligible debits. Reconcile the bank payment in Accounting, then refresh this list."}</p>
      : <fieldset className="divide-y rounded-md border">
        <legend className="sr-only">Select a bank debit</legend>
        {data.rows.map(row => <label key={row.id}
          className={`flex cursor-pointer flex-wrap items-center gap-3 p-3 ${row.id === selected ? "bg-purple-50 dark:bg-purple-950" : ""}`}>
          <input type="radio" name="bank-debit" className="size-4 accent-purple-800"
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
  const { toast } = useToast();
  const cache = useQueryClient();
  const runs = `/api/companies/${companyId}/payroll/runs`;
  const path = `${runs}/${runId}/payment-reconciliation`;
  const { data, isError, refetch } = useQuery<Reconciliation>({ queryKey: [path], staleTime: 0 });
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
      await Promise.all([path, runs, `${runs}/${runId}/report`, `${runs}/${runId}/payslips`]
        .map(key => cache.invalidateQueries({ queryKey: [key] })));
      setBusy(false);
    }
  }

  if (isError) return <Button variant="outline" onClick={() => refetch()}>Retry loading payments</Button>;
  if (!data) return <p>Loading payments…</p>;
  const outstanding = Object.entries(data.expected).some(([key, due]) => due > (data.matched[key] ?? 0));
  return <div className="space-y-3 pt-3 text-sm">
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
