import { Layout } from "@/components/layout";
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
  ArrowUp,
  CheckCircle2,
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

const PAYMENT_COLORS: Record<string, string> = {
  CASH: "#2563EB",
  CARD: "#0EA5B7",
  MOBILE_PAYMENT: "#F59E0B",
  BANK_TRANSFER: "#84CC16",
  OTHER: "#8B5CF6",
};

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
  const { selectedBranchId, selectedBranch, branches } = useBranchContext();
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

  const { data: paymentDataRaw = [] } = useQuery<any[]>({
    queryKey: ["sales-by-payment-method-dashboard", companyId, selectedBranchId],
    queryFn: async () => {
      const now = new Date();
      const start = new Date();
      start.setDate(now.getDate() - 6);
      const params = new URLSearchParams({
        startDate: start.toISOString().slice(0, 10),
        endDate: now.toISOString().slice(0, 10),
      });
      const res = await apiFetch(
        `/api/reports/charts/sales-by-payment-method/${companyId}?${params.toString()}`,
      );
      if (!res.ok) return [];
      return await res.json();
    },
    enabled: !!companyId && chartsDeferred,
  });

  const { data: abcAnalysis = [] } = useQuery<any[]>({
    queryKey: ["abc-analysis-dashboard", companyId, selectedBranchId],
    queryFn: async () => {
      const res = await apiFetch(
        `/api/companies/${companyId}/reports/abc-analysis`,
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
  const paymentData = paymentDataRaw.map((row: any) => {
    const rawName = String(row.method || "OTHER").toUpperCase();
    return {
      name: rawName.replace(/\s+/g, "_"),
      label: rawName.replace(/_/g, " "),
      value: Number(row.count || 0),
      byCurrency: row.byCurrency || {},
    };
  });
  const paymentTotal = paymentData.reduce((acc, p) => acc + p.value, 0);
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
  const vatCollectedByCurrency = invoices.reduce(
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
      <div className="space-y-5">
        {branches.length > 1 && (
          <div className="flex items-center gap-2 text-sm text-[#475569]">
            <span className="font-semibold text-[var(--platform-navy,#0F172A)]">{t("Dashboard")}</span>
            <span aria-hidden="true">·</span>
            <span>
              {selectedBranch
                ? t("{branch} branch", { branch: selectedBranch.name })
                : t("All branches")}
            </span>
          </div>
        )}
        <div className="-mt-1 space-y-4">
          <section className="mt-0 mb-0 flex justify-end">
            <div className="flex flex-wrap justify-end gap-2">
              <Link href="/invoices/new">
                <Button className="h-10 w-[148px] rounded-[10px] bg-[var(--platform-cobalt,#2563EB)] hover:bg-[var(--platform-hover,#1D4ED8)] text-white font-semibold ">
                  {t("Create Invoice")}
                </Button>
              </Link>
            </div>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <div className="flex items-start justify-between">
                <p className=" font-semibold text-[#64748B]">{t("Total Sales")}</p>
                <div className="flex items-center gap-2">
                  <svg
                    width="56"
                    height="20"
                    viewBox="0 0 56 20"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M1 14L10 10L19 12L28 7L37 9L46 4L55 6"
                      stroke="#F59E0B"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <div className="h-9 w-9 rounded-[10px] bg-[var(--platform-tint,#EFF6FF)] border border-[var(--platform-outline,#DBEAFE)] flex items-center justify-center text-[var(--platform-hover,#1D4ED8)]  font-extrabold">
                    $
                  </div>
                </div>
              </div>
              <p className="mt-3 text-[23px] leading-tight font-bold tracking-[-0.015em] text-[var(--platform-navy,#0F172A)]">
                {amountLines(totalSalesByCurrency, t("No sales yet"), visibleCurrencyCodes)}
              </p>
              <p className="mt-3  text-[#16A34A] font-semibold inline-flex items-center gap-1">
                <ArrowUp className="w-3 h-3" /> {t("{pct} vs last week", { pct: "18.7%" })}
              </p>
            </div>

            <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <div className="flex items-start justify-between">
                <p className=" font-semibold text-[#64748B]">{t("Invoices Issued")}</p>
                <div className="flex items-center gap-2">
                  <svg
                    width="56"
                    height="20"
                    viewBox="0 0 56 20"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M1 13L10 11L19 8L28 10L37 7L46 5L55 3"
                      stroke="#F59E0B"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <div className="h-9 w-9 rounded-[10px] bg-[var(--platform-tint,#EFF6FF)] border border-[var(--platform-outline,#DBEAFE)] flex items-center justify-center text-[var(--platform-hover,#1D4ED8)]  font-extrabold">
                    #
                  </div>
                </div>
              </div>
              <p className="mt-3 text-[26px] leading-none font-bold tracking-[-0.015em] text-[var(--platform-navy,#0F172A)]">
                {invoicesTotal.toLocaleString()}
              </p>
              <p className="mt-3  text-[#16A34A] font-semibold inline-flex items-center gap-1">
                <ArrowUp className="w-3 h-3" /> {t("{pct} vs last week", { pct: "15.3%" })}
              </p>
            </div>

            <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <div className="flex items-start justify-between">
                <p className=" font-semibold text-[#64748B]">{t("VAT Collected")}</p>
                <div className="h-9 w-9 rounded-[10px] bg-[var(--platform-tint,#EFF6FF)] border border-[var(--platform-outline,#DBEAFE)] flex items-center justify-center text-[var(--platform-hover,#1D4ED8)]  font-extrabold">
                  %
                </div>
              </div>
              <p className="mt-3 text-[23px] leading-tight font-bold tracking-[-0.015em] text-[var(--platform-navy,#0F172A)]">
                {amountLines(vatCollectedByCurrency, t("No VAT yet"), visibleCurrencyCodes)}
              </p>
              <p className="mt-3  text-[#16A34A] font-semibold inline-flex items-center gap-1">
                <ArrowUp className="w-3 h-3" /> {t("{pct} vs last week", { pct: "12.5%" })}
              </p>
            </div>

            <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <div className="flex items-start justify-between">
                <p className=" font-semibold text-[#64748B]">{t("FDMS Status")}</p>
                <Cloud className="w-5 h-5 text-[var(--platform-cobalt,#2563EB)]" />
              </div>
              <p className="mt-3 text-[26px] leading-none font-bold tracking-[-0.015em] text-[var(--platform-navy,#0F172A)]">
                {connected ? t("Connected") : t("Offline")}
              </p>
              <p
                className={`mt-3  font-semibold inline-flex items-center gap-1 ${connected ? "text-[#16A34A]" : "text-[#DC2626]"}`}
              >
                <CheckCircle2 className="w-3 h-3" />
                {t("Last sync:")}{" "}
                {deviceStatus?.lastSync ? t("2 mins ago") : t("Not available")}
              </p>
            </div>
          </section>
        </div>

        <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-2 rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-[16px] font-bold text-[var(--platform-navy,#0F172A)]">
                {t("Sales Overview")}
              </h3>
              <Button
                variant="outline"
                className="h-9 rounded-[10px] border-[var(--platform-outline,#E5E7EB)] text-[#334155]"
              >
                {t("This Week")}
              </Button>
            </div>
            <div className="h-[280px]">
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
                      fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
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

          <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3  font-bold text-[var(--platform-navy,#0F172A)]">
              {t("Sales by Payment Method")}
            </h3>
            <div className="grid grid-cols-[minmax(128px,0.9fr)_minmax(0,1.1fr)] items-center gap-3">
              <div className="h-[190px] min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={42}
                      outerRadius={70}
                      paddingAngle={2}
                    >
                      {paymentData.map((entry, idx) => (
                        <Cell
                          key={`${entry.name}-${idx}`}
                          fill={PAYMENT_COLORS[entry.name] || "#94A3B8"}
                        />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="min-w-0 space-y-1.5">
                {paymentData.map((p) => (
                  <div
                    key={p.name}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-1.5 text-[#334155]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor: PAYMENT_COLORS[p.name] || "#94A3B8",
                        }}
                      />
                      <span className="truncate font-medium">{p.label}</span>
                    </div>
                    <div className="text-right leading-tight">
                      <p className="whitespace-nowrap text-[11px] font-semibold text-[var(--platform-navy,#071437)]">
                        {amountLines(p.byCurrency)}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {paymentTotal > 0
                          ? t("{pct} of receipts", { pct: `${((p.value / paymentTotal) * 100).toFixed(1)}%` })
                          : "0.0%"}
                      </p>
                    </div>
                  </div>
                ))}
                <div className="mt-2 flex items-center justify-between border-t border-[var(--platform-outline,#E5E7EB)] pt-2">
                  <span className="text-xs font-semibold text-[#111827]">
                    {t("Total")}
                  </span>
                  <span className=" font-semibold text-[#111827]">
                    {paymentTotal.toLocaleString()} {t("receipts")}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--platform-outline,#E5E7EB)] flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[var(--platform-navy,#0F172A)]">
                {t("Recent Invoices")}
              </h3>
              <Link href="/invoices" className=" font-semibold text-[var(--platform-cobalt,#2563EB)]">
                {t("View all")}
              </Link>
            </div>
            <div>
              <table className="w-full table-fixed">
                <colgroup>
                  <col className="w-[19%]" />
                  <col className="w-[27%]" />
                  <col className="w-[11%]" />
                  <col className="w-[17%]" />
                  <col className="w-[26%]" />
                </colgroup>
                <thead>
                  <tr className="bg-[var(--platform-canvas,#F8FAFC)] text-left text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                    <th className="px-3 py-2.5">{t("Invoice #")}</th>
                    <th className="px-3 py-2.5">{t("Customer")}</th>
                    <th className="px-2 py-2.5">{t("Date")}</th>
                    <th className="px-3 py-2.5 text-right">{t("Amount")}</th>
                    <th className="px-3 py-2.5 pr-5">{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8  text-[#64748B]">
                        {t("No invoices yet. Create your first invoice to get started.")}
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => {
                      const status = formatStatus(inv, useFiscalWorkflow);
                      return (
                        <tr
                          key={inv.id}
                          className="border-t border-[var(--platform-tint,#F1F5F9)] text-xs transition-colors hover:bg-[var(--platform-tint,#F8FAFC)]"
                        >
                          <td className="px-3 py-2.5">
                            <Link
                              href={`/invoices/${inv.id}`}
                              className="block truncate font-mono font-semibold text-[var(--platform-cobalt,#2563EB)]"
                            >
                              {inv.invoiceNumber || `INV-${inv.id}`}
                            </Link>
                          </td>
                          <td className="truncate px-3 py-2.5 font-medium text-[#334155]">
                            {inv.customer?.name || t("Walk In Customer")}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2.5 text-[#64748B]">
                            {inv.issueDate
                              ? new Date(inv.issueDate).toLocaleDateString(
                                  undefined,
                                  { month: "short", day: "numeric" },
                                )
                              : "-"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-[var(--platform-navy,#0F172A)]">
                            {currency(Number(inv.total || 0), inv.currency || "USD")}
                          </td>
                          <td className="px-3 py-2.5 pr-5">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${status === "FISCALIZED" ? "bg-[#DCFCE7] text-[#166534] border-emerald-100" : status === "PENDING" ? "bg-[#FEF3C7] text-[#92400E] border-amber-100" : status === "FAILED" ? "bg-[#FEE2E2] text-[#991B1B] border-red-100" : "bg-[#EFF6FF] text-[#1D4ED8] border-blue-100"}`}
                            >
                              {t(status)}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--platform-outline,#E5E7EB)] flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-[var(--platform-navy,#0F172A)]">
                {t("Top Selling Products")}
              </h3>
              <Link href="/products" className=" font-semibold text-[var(--platform-cobalt,#2563EB)]">
                {t("View all")}
              </Link>
            </div>
            <div>
              <table className="w-full table-fixed">
                <thead>
                  <tr className="text-left text-[12px] font-semibold uppercase tracking-wide text-[#64748B] bg-[var(--platform-canvas,#F8FAFC)]">
                    <th className="px-5 py-3">{t("Product")}</th>
                    <th className="px-5 py-3">{t("Sold")}</th>
                    <th className="px-5 py-3">{t("Revenue")}</th>
                  </tr>
                </thead>
                <tbody>
                  {abcAnalysis.slice(0, 6).map((product: any) => (
                    <tr
                      key={product.productId}
                      className="border-t border-[var(--platform-tint,#F1F5F9)]  transition-colors hover:bg-[var(--platform-tint,#F8FAFC)]"
                    >
                      <td className="px-5 py-3 text-[#334155]">
                        <div className="flex items-center gap-2">
                          <span className="h-7 w-7 rounded-md bg-[var(--platform-tint,#EEF4FF)] text-[var(--platform-hover,#1D4ED8)] inline-flex items-center justify-center text-xs font-bold">
                            P
                          </span>
                          <span className="font-medium">{product.name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-[#334155]">
                        {Math.round(Number(product.share || 0))}
                      </td>
                      <td className="px-5 py-3 font-semibold text-[var(--platform-navy,#0F172A)]">
                        {amountLines(product.byCurrency || { USD: Number(product.revenue || 0) })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="h-9 w-9 rounded-[10px] bg-[var(--platform-tint,#EEF4FF)] text-[var(--platform-hover,#1D4ED8)] flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
            <p className="mt-4  text-[#64748B] font-semibold">
              {t("Inventory Summary")}
            </p>
            <p className="mt-1 text-[30px] leading-none font-bold tracking-[-0.015em] text-[var(--platform-navy,#0F172A)]">
              {products.length.toLocaleString()}
            </p>
            <p className="mt-2  text-[#64748B]">{t("Total items")}</p>
            <Link
              href="/products"
              className="mt-4 inline-flex items-center gap-1  font-semibold text-[var(--platform-cobalt,#2563EB)]"
            >
              {t("View inventory")} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="h-9 w-9 rounded-[10px] bg-[#FFEDD5] text-[#F97316] flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <p className="mt-4  text-[#64748B] font-semibold">
              {t("Low Stock Items")}
            </p>
            <p className="mt-1 text-[30px] leading-none font-bold tracking-[-0.015em] text-[var(--platform-navy,#0F172A)]">
              {lowStockCount}
            </p>
            <p className="mt-2  text-[#64748B]">{t("Items running low")}</p>
            <Link
              href="/reports/inventory"
              className="mt-4 inline-flex items-center gap-1  font-semibold text-[var(--platform-cobalt,#2563EB)]"
            >
              {t("View low stock")} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="h-9 w-9 rounded-[10px] bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center">
              <TriangleAlert className="w-4 h-4" />
            </div>
            <p className="mt-4  text-[#64748B] font-semibold">
              {t("Out of Stock Items")}
            </p>
            <p className="mt-1 text-[30px] leading-none font-bold tracking-[-0.015em] text-[var(--platform-navy,#0F172A)]">
              {outOfStockCount}
            </p>
            <p className="mt-2  text-[#64748B]">{t("Items out of stock")}</p>
            <Link
              href="/reports/inventory"
              className="mt-4 inline-flex items-center gap-1  font-semibold text-[var(--platform-cobalt,#2563EB)]"
            >
              {t("View out of stock")} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="h-9 w-9 rounded-[10px] bg-[#DCFCE7] text-[#16A34A] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <p className="mt-4  text-[#64748B] font-semibold">
              {t("Active Customers")}
            </p>
            <p className="mt-1 text-[30px] leading-none font-bold tracking-[-0.015em] text-[var(--platform-navy,#0F172A)]">
              {customers.length.toLocaleString()}
            </p>
            <p className="mt-2  text-[#64748B]">{t("Total customers")}</p>
            <Link
              href="/customers"
              className="mt-4 inline-flex items-center gap-1  font-semibold text-[var(--platform-cobalt,#2563EB)]"
            >
              {t("View customers")} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
      </div>
    </Layout>
  );
}
