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

export function RunPayments({ companyId, runId, canApprove }: {
  companyId: number; runId: number; canApprove: boolean;
}) {
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const cache = useQueryClient();
  const runs = `/api/companies/${companyId}/payroll/runs`;
  const path = `${runs}/${runId}/payment-reconciliation`;
  const { data, isError, refetch } = useQuery<Reconciliation>({ queryKey: [path], staleTime: 0 });
  const valid = /^[1-9]\d*$/.test(line) && Number(line) <= 2147483647;

  async function match() {
    if (!valid || busy || !canApprove) return;
    setBusy(true);
    try {
      const result = await apiRequest("POST", path, { statementLineId: Number(line) });
      const payment = await result.json();
      setLine("");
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
    {canApprove && outstanding && <form className="space-y-2" onSubmit={event => { event.preventDefault(); void match(); }}>
      <label htmlFor="bank-line">Bank statement line ID for a debit reconciled in Accounting</label>
      <div className="flex flex-wrap gap-2">
        <Input id="bank-line" className="max-w-56" inputMode="numeric" value={line}
          onChange={event => setLine(event.target.value.trim())} />
        <Button disabled={!valid || busy}>{busy ? "Matching…" : "Match payment"}</Button>
      </div>
    </form>}
  </div>;
}
