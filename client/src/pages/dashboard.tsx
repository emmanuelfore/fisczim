import { Table } from "@/components/ui/table";
import { Layout } from "@/components/layout";
import { FestiveBanner } from "@/components/festive";
import { Button } from "@/components/ui/button";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useBranchContext } from "@/lib/branch-context";
import { useInvoices } from "@/hooks/use-invoices";
import { useProducts } from "@/hooks/use-products";
import { useCustomers } from "@/hooks/use-customers";
import { useCurrencies } from "@/hooks/use-currencies";
import { useDeviceStatus } from "@/hooks/use-device-status";
import { apiFetch } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { buildUrl, api } from "@shared/routes";
import { useToast } from "@/hooks/use-toast";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Coins,
  FileText,
  ShieldCheck,
  Cloud,
  Package,
  AlertTriangle,
  TriangleAlert,
  Users,
  ArrowRight,
} from "lucide-react";
import { Link } from "wouter";
import { useI18n } from "@/lib/i18n";
import { isLesothoDomain } from "@/lib/country-detect";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";

type CurrencyAmounts = Record<string, number>;

const SERIES_COLORS = ["#2563EB", "#0EA5B7", "#F59E0B", "#84CC16", "#8B5CF6", "#EF4444"];

function currency(v: number, code = "USD") {
  const currencyCode = String(code || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currencyCode,
      currencyDisplay: "code",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(v || 0);
  } catch {
    return `${currencyCode} ${Number(v || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}

function addCurrencyAmount(totals: CurrencyAmounts, code: unknown, amount: unknown) {
  const currencyCode = String(code || "USD").toUpperCase();
  totals[currencyCode] = (totals[currencyCode] || 0) + Number(amount || 0);
  return totals;
}

function amountLines(amounts: CurrencyAmounts, empty = "No sales yet", includeCodes: string[] = []) {
  const normalizedAmounts = Object.entries(amounts || {}).reduce((acc, [code, amount]) => {
    acc[String(code || "USD").toUpperCase()] = Number(amount || 0);
    return acc;
  }, {} as CurrencyAmounts);
  includeCodes.forEach((code) => {
    const currencyCode = String(code || "").toUpperCase();
    if (currencyCode && normalizedAmounts[currencyCode] == null) normalizedAmounts[currencyCode] = 0;
  });
  const entries = Object.entries(normalizedAmounts).filter(([, amount]) => includeCodes.length > 0 || Math.abs(Number(amount || 0)) > 0.004);
  if (entries.length === 0) return <span>{empty}</span>;
  return (
    <span className="flex flex-col gap-1">
      {entries.map(([code, amount]) => (
        <span key={code} className="whitespace-nowrap">{currency(Number(amount), code)}</span>
      ))}
    </span>
  );
}

function formatStatus(
  invoice: any,
  useFiscalWorkflow = true,
): "FISCALIZED" | "PENDING" | "FAILED" | "ISSUED" | "DRAFT" {
  if (!useFiscalWorkflow) {
    if (invoice?.status === "draft") return "DRAFT";
    if (invoice?.syncedWithFdms || invoice?.fiscalCode) return "FISCALIZED";
    return "ISSUED";
  }

  const fdms = String(invoice?.fdmsStatus || "").toLowerCase();
  if (invoice?.syncedWithFdms || fdms === "fiscalized") return "FISCALIZED";
  if (fdms === "failed") return "FAILED";
  return "PENDING";
}

export default function Dashboard() {
  const { activeCompany } = useActiveCompany();
  const { t } = useI18n();
  const { selectedBranchId } = useBranchContext();
  const companyId = activeCompany?.id || 0;

  const { data: invoicesResult } = useInvoices(companyId, {
    limit: 6,
    branchId: selectedBranchId || undefined,
  });
  const invoices = (
    Array.isArray((invoicesResult as any)?.data)
      ? (invoicesResult as any).data
      : []
  ) as any[];
  const invoicesTotal = Number(
    (invoicesResult as any)?.total || invoices.length || 0,
  );

  const { data: products = [] } = useProducts(
    companyId,
    selectedBranchId || undefined,
  );
  const { data: customers = [] } = useCustomers(companyId);
  const { data: currencies = [] } = useCurrencies(companyId);
  const { data: deviceStatus } = useDeviceStatus(companyId);
  // Dashboards fire ~10 heavy endpoints at once; each is seconds on a
  // high-latency link and the burst starves the DB pool. Below-fold charts
  // wait for an idle slot after first paint so KPIs/lists load first.
  const [chartsDeferred, setChartsDeferred] = useState(false);
  useEffect(() => {
    const ric = (window as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number)
      | undefined;
    if (ric) {
      const id = ric(() => setChartsDeferred(true), { timeout: 2000 });
      return () => (window as any).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(() => setChartsDeferred(true), 1200);
    return () => window.clearTimeout(t);
  }, []);
  const useFiscalWorkflow = Boolean(
    deviceStatus?.isConfigured && activeCompany?.vatRegistered !== false,
  );
  const invoiceStatusData = ([
    ["FISCALIZED", "#0047ff"],
    ["PENDING", "#75baff"],
    ["FAILED", "#dc2626"],
    ["ISSUED", "#1d7492"],
    ["DRAFT", "#94a3b8"],
  ] as const).map(([status, color]) => ({
    name: t(status),
    color,
    value: invoices.filter((invoice) => formatStatus(invoice, useFiscalWorkflow) === status).length,
  })).filter(({ value }) => value > 0);

  const { data: operationalMetrics } = useQuery<any>({
    queryKey: [api.reports.operationalMetrics.path, companyId, selectedBranchId],
    queryFn: async () => {
      const res = await apiFetch(
        buildUrl(api.reports.operationalMetrics.path, { companyId }),
      );
      if (!res.ok) return null;
      return await res.json();
    },
    enabled: !!companyId && chartsDeferred,
  });

  const { data: revenueData = [] } = useQuery<any[]>({
    queryKey: [api.reports.revenueChart.path, companyId, selectedBranchId],
    queryFn: async () => {
      const res = await apiFetch(
        buildUrl(api.reports.revenueChart.path, { id: companyId }),
      );
      if (!res.ok) return [];
      return await res.json();
    },
    enabled: !!companyId && chartsDeferred,
  });

  const { data: stockAlerts = [] } = useQuery<any[]>({
    queryKey: [api.reports.stockAlerts.path, companyId, selectedBranchId],
    queryFn: async () => {
      const res = await apiFetch(
        buildUrl(api.reports.stockAlerts.path, { companyId }),
      );
      if (!res.ok) return [];
      return await res.json();
    },
    enabled: !!companyId,
  });
  const configuredCurrencyCodes = (currencies || [])
    .filter((c: any) => c.isActive !== false)
    .map((c: any) => String(c.code || "").toUpperCase())
    .filter(Boolean);
  const visibleCurrencyCodes = Array.from(new Set([
    isLesothoDomain() ? "LSL" : "USD",
    ...configuredCurrencyCodes,
    isLesothoDomain() ? null : (configuredCurrencyCodes.includes("ZIG") ? "ZIG" : "ZWG")
  ].filter((c): c is string => Boolean(c))));

  const totalSalesByCurrency = (operationalMetrics?.totalRevenueByCurrency || {}) as CurrencyAmounts;
  const excludedDashboardStatuses = new Set(["cancelled", "canceled", "void", "voided", "draft", "quote", "pending_approval", "rejected"]);
  const activeDashboardInvoices = invoices.filter(
    (inv) => !excludedDashboardStatuses.has(String(inv.status || "").toLowerCase()),
  );
  const vatCollectedByCurrency = activeDashboardInvoices.reduce(
    (acc, inv) => addCurrencyAmount(acc, inv.currency, (inv.transactionType === "CreditNote" ? -1 : 1) * Number(inv.taxAmount || 0)),
    {} as CurrencyAmounts,
  );
  const connected = Boolean(
    deviceStatus?.isConfigured && deviceStatus?.isOnline,
  );
  const lowStockCount = stockAlerts.filter(
    (x: any) => Number(x?.stockLevel || 0) > 0,
  ).length;
  const outOfStockCount = stockAlerts.filter(
    (x: any) => Number(x?.stockLevel || 0) <= 0,
  ).length;
  const revenueCurrencies = Array.from(new Set(
    revenueData.flatMap((row: any) => Object.keys(row.byCurrency || {}))
  ));
  const revenueChartData = revenueData.map((row: any) => ({
    name: row.name,
    ...(row.byCurrency || {}),
  }));

  const { toast } = useToast();
  const alertShownRef = useRef(false);

  useEffect(() => {
    if (!activeCompany || stockAlerts.length === 0 || alertShownRef.current) return;
    
    if (outOfStockCount > 0 || lowStockCount > 0) {
      alertShownRef.current = true;
      toast({
        title: t("Inventory Alert"),
        description: t("You have {out} out of stock and {low} low stock items.", {
          out: outOfStockCount,
          low: lowStockCount,
        }),
        variant: "destructive",
      });
    }
  }, [activeCompany, stockAlerts, outOfStockCount, lowStockCount, toast]);

  if (!activeCompany) {
    return (
      <Layout>
        <div className="min-h-[420px] rounded-2xl border border-[var(--platform-outline,#E5E7EB)] bg-white p-10 flex flex-col items-center justify-center text-center">
          <h2 className="text-xl font-bold text-[var(--platform-navy,#071437)]">
            {t("No company selected")}
          </h2>
          <p className=" text-[#64748B] mt-2">
            {t("Select or create a business to load dashboard metrics.")}
          </p>
          <Link href="/onboarding">
            <Button className="mt-6 h-11 rounded-[10px] bg-[var(--platform-cobalt,#155EEF)] hover:bg-[var(--platform-hover,#1D4ED8)]">
              {t("Setup Business")}
            </Button>
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="mx-auto max-w-[1600px] space-y-5 sm:space-y-6">
        {activeCompany?.id === 18 && <Link href="/dashboard" className="flex items-center justify-between gap-2 rounded-xl bg-fs-navy px-4 py-3 font-bold text-white">Business overview <span className="text-sm">USD →</span></Link>}
        <FestiveBanner title={t("Merry Christmas!")}>
          {t("Thank you for a wonderful year. Wishing you and your team a joyful season.")}
        </FestiveBanner>
        <section aria-label={t("Key metrics")} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: t("Invoices Issued"), icon: FileText, value: invoicesTotal.toLocaleString() },
            { label: t("Total Sales"), icon: Coins, value: amountLines(totalSalesByCurrency, t("No sales yet"), visibleCurrencyCodes) },
            { label: t("VAT Collected"), icon: ShieldCheck, value: amountLines(vatCollectedByCurrency, t("No VAT yet"), visibleCurrencyCodes) },
            { label: t("FDMS Status"), icon: Cloud, value: (
              <span className={connected ? "rounded-lg bg-emerald-100 px-2.5 py-1 text-sm font-bold text-emerald-800" : "rounded-lg bg-amber-100 px-2.5 py-1 text-sm font-bold text-amber-900"}>
                {connected ? t("Connected") : t("Offline")}
              </span>
            ) },
          ].map(({ label, icon: Icon, value }) => (
            <div key={label} className="dashboard-overview-card flex min-w-0 items-start gap-4 p-4 sm:p-5">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-fs-tint text-fs-cobalt">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-fs-navy">{label}</p>
                <div className="mt-1 break-words text-xl font-extrabold leading-tight tracking-tight text-fs-navy">{value}</div>
              </div>
            </div>
          ))}
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="dashboard-overview-card min-w-0 p-5 sm:p-7">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-xl font-extrabold tracking-tight text-[var(--platform-navy,#0F172A)]">
                {t("Sales Trend")}
              </h3>
            </div>
            <div className="h-56 xl:h-40">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueChartData}>
                  <defs>
                    <linearGradient
                      id="salesAreaBlue"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor="#2563EB"
                        stopOpacity={0.25}
                      />
                      <stop
                        offset="95%"
                        stopColor="#2563EB"
                        stopOpacity={0.03}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#E5E7EB"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "#64748B", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "#64748B", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "#071437",
                      border: "none",
                      borderRadius: 12,
                      color: "#fff",
                    }}
                    labelFormatter={(label: any) =>
                      `Date: ${String(label ?? "-")}`
                    }
                    formatter={(value: any, name: any) => [
                      currency(Number(value), String(name || "USD")),
                      "Sales",
                    ]}
                  />
                  {revenueCurrencies.map((code, idx) => (
                    <Area
                      key={code}
                      type="linear"
                      dataKey={code}
                      name={code}
                      stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                      strokeWidth={2.5}
                      fillOpacity={0.12}
                      fill={idx === 0 ? "url(#salesAreaBlue)" : SERIES_COLORS[idx % SERIES_COLORS.length]}
                      dot={{
                        r: 4,
                        fill: SERIES_COLORS[idx % SERIES_COLORS.length],
                        stroke: "#FFFFFF",
                        strokeWidth: 2,
                      }}
                      activeDot={{
                        r: 6,
                        fill: SERIES_COLORS[idx % SERIES_COLORS.length],
                        stroke: "#FFFFFF",
                        strokeWidth: 2,
                      }}
                      isAnimationActive={false}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="dashboard-overview-card flex flex-col p-5 sm:p-7">
            <h2 className="text-xl font-extrabold tracking-tight text-fs-navy">{t("Quick Actions")}</h2>
            <div className="mt-5 grid flex-1 grid-cols-2 place-content-center place-items-center gap-3 sm:grid-cols-4">
              {([
                ["/invoices/new", "New Invoice", FileText],
                ["/customers", "Customers", Users],
                ["/products", "Products", Package],
                ["/reports", "View Reports", BarChart3],
              ] as const).map(([href, label, Icon], index) => (
                <Link key={href} href={href} className={`flex aspect-square w-full max-w-32 flex-col items-center justify-center gap-2 rounded-2xl px-2 text-center text-sm font-bold leading-tight transition hover:shadow-md motion-safe:hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt ${index === 0 ? "bg-gradient-to-b from-fs-cobalt to-fs-hover text-white" : "bg-fs-tint text-fs-navy hover:bg-blue-100"}`}>
                  <Icon className={`h-7 w-7 ${index === 0 ? "text-white" : "text-fs-cobalt"}`} aria-hidden="true" />
                  {t(label)}
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-[1.2fr_1fr]">
          <div className="dashboard-overview-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-fs-outline px-5 py-5">
              <h2 className="text-xl font-extrabold tracking-tight text-fs-navy">{t("Recent Invoices")}</h2>
              <Link href="/invoices" className="font-semibold text-fs-cobalt hover:underline">{t("View all")}</Link>
            </div>
            <div className="overflow-x-auto">
              <Table className="w-full text-left text-sm">
                <thead className="bg-fs-tint text-fs-navy"><tr>{["Invoice #", "Customer", "Date", "Amount", "Status"].map((label) => <th key={label} scope="col" className="whitespace-nowrap px-4 py-3">{t(label)}</th>)}</tr></thead>
                <tbody>
                  {invoices.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-slate-600">{t("No invoices yet. Create your first invoice to get started.")}</td></tr>}
                  {invoices.map((invoice) => {
                    const status = formatStatus(invoice, useFiscalWorkflow);
                    return (
                      <tr key={invoice.id} className="border-t border-fs-outline hover:bg-fs-canvas">
                        <td className="whitespace-nowrap px-4 py-3"><Link href={`/invoices/${invoice.id}`} className="font-bold text-fs-cobalt hover:underline">{invoice.invoiceNumber || `INV-${invoice.id}`}</Link></td>
                        <td className="px-4 py-3">{invoice.customer?.name || t("Walk In Customer")}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">{invoice.issueDate ? new Date(invoice.issueDate).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "–"}</td>
                        <td className="whitespace-nowrap px-4 py-3 font-semibold">{currency(Number(invoice.total || 0), invoice.currency || "USD")}</td>
                        <td className="whitespace-nowrap px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${status === "FISCALIZED" ? "bg-emerald-100 text-emerald-800" : status === "PENDING" ? "bg-amber-100 text-amber-900" : status === "FAILED" ? "bg-red-100 text-red-800" : "bg-fs-tint text-fs-cobalt"}`}>{t(status)}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          </div>
          <div className="dashboard-overview-card min-w-0 p-5 sm:p-6">
            <h2 className="text-xl font-extrabold tracking-tight text-fs-navy">{t("Recent Invoice Status")}</h2>
            {invoiceStatusData.length === 0 ? (
              <p className="mt-5 text-sm text-slate-600">{t("No invoices yet.")}</p>
            ) : (
              <div className="mt-4 grid items-center gap-4 sm:grid-cols-2">
                <div className="relative h-44 min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={invoiceStatusData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="none" isAnimationActive={false}>
                        {invoiceStatusData.map(({ name, color }) => <Cell key={name} fill={color} />)}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                  <span className="pointer-events-none absolute inset-0 grid place-items-center text-3xl font-extrabold text-fs-navy">{invoices.length}</span>
                </div>
                <ul className="space-y-2.5 text-sm">
                  {invoiceStatusData.map(({ name, value, color }) => (
                    <li key={name} className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} aria-hidden="true" />
                      <span className="flex-1">{name}</span><span className="font-bold">{value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        <section aria-label={t("Inventory and customer summary")} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {([
            { label: "Inventory Summary", value: products.length, icon: Package, tone: "bg-fs-tint text-fs-cobalt", href: "/products", action: "View inventory" },
            { label: "Low Stock Items", value: lowStockCount, icon: AlertTriangle, tone: "bg-amber-100 text-amber-800", href: "/reports/inventory", action: "View inventory report" },
            { label: "Out of Stock Items", value: outOfStockCount, icon: TriangleAlert, tone: "bg-rose-100 text-rose-700", href: "/reports/inventory", action: "View inventory report" },
            { label: "Active Customers", value: customers.filter((customer) => customer.isActive !== false).length, icon: Users, tone: "bg-emerald-100 text-emerald-800", href: "/customers", action: "View customers" },
          ] as const).map(({ label, value, icon: Icon, tone, href, action }) => (
            <div key={label} className="dashboard-overview-card flex min-w-0 flex-col p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tone}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold leading-snug text-fs-navy">{t(label)}</h2>
                  <p className="mt-1 text-2xl font-extrabold leading-none tracking-tight text-fs-navy">{value.toLocaleString()}</p>
                </div>
              </div>
              <Link href={href} aria-label={`${t(action)} · ${t(label)}`} className="group mt-4 inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-bold text-fs-cobalt hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt">
                {t(action)} <ArrowRight className="h-4 w-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </div>
          ))}
        </section>
      </div>
    </Layout>
  );
}
