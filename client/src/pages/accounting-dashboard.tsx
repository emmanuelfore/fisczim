import { useState } from "react";
import { endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import { Banknote, BarChart3, BookOpen, Briefcase, CreditCard, Receipt, Scale, TrendingUp } from "lucide-react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SummaryStatCard } from "@/components/ui/summary-stat-card";
import { useActiveCompany } from "@/hooks/use-active-company";
import { usePermissions } from "@/hooks/use-permissions";
import { accountingKey, fetchAccounting } from "@/lib/accounting-query";
import { financeHref, type FinanceSection } from "@/lib/finance-navigation";
import { formatCurrency } from "@/lib/utils";
import { isFeatureModuleEnabled } from "@shared/feature-modules";
import type { FeatureSettings } from "@shared/feature-modules";

type FinanceDashboard = {
  cashBalance: number;
  receivables: number;
  payables: number;
  vatDue: number;
  unallocatedReceipts: number;
  unallocatedSupplierPayments: number;
  unreconciledBankLines: number;
  currentPeriod?: { name: string; status: string } | null;
  alerts?: Array<{ title: string }>;
};

type ProfitAndLoss = {
  totals: {
    revenue: number;
    otherIncome: number;
    costOfSales: number;
    operatingExpenses: number;
    financeCosts: number;
    otherExpenses: number;
    netProfit: number;
  };
};

export default function AccountingDashboardPage() {
  const { activeCompany, activeCompanyId: companyId } = useActiveCompany();
  const { can, canAccessPath } = usePermissions();
  const [monthOffset, setMonthOffset] = useState(0);
  const month = subMonths(new Date(), monthOffset);
  const from = format(startOfMonth(month), "yyyy-MM-dd");
  const to = format(endOfMonth(month), "yyyy-MM-dd");
  const currency = activeCompany?.currency || "USD";
  const dashboard = useQuery({
    queryKey: accountingKey("dashboard", companyId),
    enabled: !!companyId,
    queryFn: () => fetchAccounting<FinanceDashboard>("/api/accounting/dashboard"),
  });
  const profitAndLoss = useQuery({
    queryKey: ["/api/accounting/reports/profit-and-loss", companyId, from, to],
    enabled: !!companyId,
    queryFn: () => fetchAccounting<ProfitAndLoss>(`/api/accounting/reports/profit-and-loss?from=${from}&to=${to}`),
  });
  const data = dashboard.data;
  const totals = profitAndLoss.data?.totals;
  const money = (value: number | undefined) => value === undefined ? "—" : formatCurrency(value, currency);
  const metricCards = [
    { label: "Total Revenue", value: totals && totals.revenue + totals.otherIncome, icon: TrendingUp },
    { label: "Total Expenses", value: totals && totals.costOfSales + totals.operatingExpenses + totals.financeCosts + totals.otherExpenses, icon: Receipt },
    { label: "Net Profit", value: totals?.netProfit, icon: BarChart3 },
    { label: "Cash & Bank Today", value: data?.cashBalance, icon: Banknote },
  ];
  type Action = { label: string; href: string; allowed?: boolean };
  const operations: Array<{
    id: FinanceSection["id"]; title: string; detail: string; icon: typeof BookOpen; actions: Action[];
  }> = [
    { id: "ledger", title: "General Ledger", icon: BookOpen, detail: "Review postings and journal vouchers.", actions: [
      { label: "New journal", href: "/accounting/journal?new=1", allowed: can("accounting.journal.create") },
      { label: "View ledger", href: "/accounting/reports/ledger" },
    ] },
    { id: "receivable", title: "Accounts Receivable", icon: CreditCard, detail: data ? `${money(data.receivables)} outstanding` : "Customer balances and receipts.", actions: [
      { label: "Receive payment", href: "/accounting/allocations", allowed: can("accounting.receipts") },
      { label: "View accounts", href: "/accounting/accounts-receivable" },
    ] },
    { id: "payable", title: "Accounts Payable", icon: Receipt, detail: data ? `${money(data.payables)} outstanding` : "Supplier balances and bills.", actions: [
      { label: "New bill", href: "/supplier-invoices/new", allowed: can("accounting.bills.post") },
      { label: "View accounts", href: "/accounting/accounts-payable" },
    ] },
    { id: "banking", title: "Cash & Banking", icon: Banknote, detail: data ? `${data.unreconciledBankLines.toLocaleString()} unreconciled bank lines` : "Cashbook and bank reconciliation.", actions: [
      { label: "Cashbook", href: "/accounting/cashbook" },
      { label: "Reconcile", href: "/accounting/reconciliation" },
    ] },
    ...(isFeatureModuleEnabled(activeCompany?.featureSettings as FeatureSettings | undefined, "fixedAssets") ? [{
      id: "assets" as const, title: "Fixed Assets", icon: Briefcase, detail: "Register assets and review depreciation.", actions: [
        { label: "New asset", href: "/accounting/fixed-assets?new=1", allowed: can("accounting.fixedassets") },
        { label: "View register", href: "/accounting/fixed-assets" },
      ],
    }] : []),
    { id: "reports", title: "Financial Reports", icon: BarChart3, detail: data?.currentPeriod?.name || format(month, "MMMM yyyy"), actions: [
      { label: "Profit & Loss", href: "/accounting/reports/financial" },
      { label: "Balance Sheet", href: "/accounting/reports/balance-sheet" },
    ] },
  ];

  return (
    <Layout headerTitle="Finance" headerSubtitle="Financial overview and accounting operations">
      <div className="space-y-6">
        {(dashboard.isError || profitAndLoss.isError) && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p>Some financial information could not be loaded.</p>
            <Button variant="outline" size="sm" onClick={() => {
              if (dashboard.isError) void dashboard.refetch();
              if (profitAndLoss.isError) void profitAndLoss.refetch();
            }}>Retry</Button>
          </div>
        )}
        <section aria-label="Financial position">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-extrabold text-fs-navy">Financial position</h2>
            <label className="flex items-center gap-2 text-sm">
              Period
              <select className="rounded-xl border border-fs-outline bg-white px-3 py-2 text-fs-navy" value={monthOffset} onChange={(event) => setMonthOffset(Number(event.target.value))}>
                <option value={0}>This month</option>
                <option value={1}>Last month</option>
              </select>
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {metricCards.map(({ label, icon, value }) => <SummaryStatCard key={label} label={label} icon={icon} value={money(value)} tone="blue" />)}
          </div>
        </section>
        <section aria-labelledby="finance-operations">
          <h2 id="finance-operations" className="mb-4 text-xl font-extrabold text-fs-navy">Accounting operations</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {operations.map(({ id, title, detail, icon: Icon, actions }) => {
              const links = actions.filter(({ href, allowed }) => allowed !== false && canAccessPath(href));
              if (!links.length) return null;
              return (
                <Card key={id} className="flex flex-col gap-4 p-5">
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-fs-tint text-fs-cobalt"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                    <div><h3 className="font-extrabold text-fs-navy">{title}</h3><p className="mt-1 text-sm text-slate-600">{detail}</p></div>
                  </div>
                  <div className="mt-auto flex flex-wrap gap-2">
                    {links.map(({ href, label }, index) => (
                      <Button asChild key={href} size="sm" variant={index === 0 ? "default" : "outline"}>
                        <Link href={financeHref(id, href)}>{label}</Link>
                      </Button>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Scale className="h-5 w-5" /> Period & balances</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between gap-3"><span>Current period</span><Badge variant="outline">{data?.currentPeriod?.name || "—"}{data?.currentPeriod?.status && ` · ${data.currentPeriod.status}`}</Badge></div>
              <div className="flex justify-between gap-3"><span>VAT due</span><strong>{money(data?.vatDue)}</strong></div>
              <div className="flex justify-between gap-3"><span>Unallocated receipts</span><strong>{money(data?.unallocatedReceipts)}</strong></div>
              <div className="flex justify-between gap-3"><span>Unallocated supplier payments</span><strong>{money(data?.unallocatedSupplierPayments)}</strong></div>
              {canAccessPath("/accounting/reports/vat-return") && <Link href="/accounting/reports/vat-return" className="inline-flex font-bold text-fs-cobalt hover:underline">VAT Returns</Link>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Accounting alerts</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {dashboard.isLoading ? <p>Loading alerts…</p> : !data ? <p>Alerts unavailable.</p> : data.alerts?.length
                ? data.alerts.map(({ title }, index) => <p key={index} className="rounded-lg bg-amber-50 p-3 text-amber-900">{title}</p>)
                : <p className="text-emerald-700">No major accounting alerts.</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
