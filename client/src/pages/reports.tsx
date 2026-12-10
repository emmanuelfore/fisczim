import { Layout } from "@/components/layout";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import { InventoryHealthReport, StockOnHandReport, InventoryMovementsReport, PurchaseHistoryReport } from "@/components/reports/retail-reports";
import { DailyOperationalReport, WeeklyOperationalReport, MonthlyOperationalReport, StockMovementReport, ProductProfitMarginsReport } from "@/components/reports/operational-reports";
import { ArAgingSummaryReport, InvoiceDetailsReport, CustomerBalanceSummaryReport, ReceivableDetailsReport, BadDebtsReport } from "@/components/reports/receivables-reports";
import { PaymentsReceivedReport, TimeToGetPaidReport, WithholdingTaxReport } from "@/components/reports/payments-reports";
import { ExpenseDetailsReport, ExpensesByCategoryReport } from "@/components/reports/expenses-reports";
import { TaxSummaryReport } from "@/components/reports/tax-reports";
import { cn } from "@/lib/utils";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import { useIsMobile } from "@/hooks/use-mobile";
import { useState, useEffect, useMemo, useRef } from "react";
import { Link, useRoute, useLocation } from "wouter";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, BarChart3, FileText, CreditCard, ShoppingCart, ShoppingBag, Receipt, Search, Download, Calendar as CalendarIcon, Calculator, ShieldCheck, LayoutDashboard, Sparkles, ArrowRight, CalendarDays, Package, Star, Printer, RefreshCw } from "lucide-react";
import { startOfMonth, endOfMonth, subMonths, startOfQuarter, endOfQuarter, startOfYear, endOfDay, startOfDay, subDays, format, isValid } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type DateRange } from "react-day-picker";
import { downloadCsv, generateCsv, generateCsvFilename } from "@/lib/report-utils";
import { ReportExportContext, type ReportExportDef } from "@/components/reports/report-export";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { useToast } from "@/hooks/use-toast";

// ── Report definitions ────────────────────────────────────────────────────────

interface ReportDefinition {
  key: string;
  label: string;
  category: string;
  description: string;
  endpoint?: string;
  externalHref?: string;
}

function getReportCategories(fa: ReturnType<typeof useFiscalAuthority>): {
  key: string;
  label: string;
  icon: React.ElementType;
  reports: ReportDefinition[];
}[] {
  return [
  {
    key: "operational",
    label: "Operational Reports",
    icon: CalendarDays,
    reports: [
      { key: "operational-daily", label: "Daily Report", category: "operational", description: "Per-day view: opening cash, cash/credit sales, collections, expenses, money banked, production, sales & stock by product.", endpoint: "operational-daily" },
      { key: "operational-weekly", label: "Weekly Report", category: "operational", description: "Weekly rollup of sales, collections, expenses, money banked, and stock movement per product.", endpoint: "operational-weekly" },
      { key: "operational-monthly", label: "Monthly Report", category: "operational", description: "Monthly summary auto-rolled up from daily and weekly operational data.", endpoint: "operational-monthly" },
      { key: "stock-movement", label: "Stock Movement", category: "operational", description: "Opening stock + production + purchases − sales + adjustments = closing stock per product.", endpoint: "stock-movement" },
    ],
  },
  {
    key: "financials",
    label: "Financials & Accounting",
    icon: Calculator,
    reports: [
      { key: "profit-loss", label: "Profit & Loss", category: "financials", description: "Analyze revenue, cost of sales, operating expenses, and net profitability.", externalHref: "/accounting/reports/financial" },
      { key: "balance-sheet", label: "Balance Sheet", category: "financials", description: "Summarize company assets, liabilities, and equity at a specific point in time.", externalHref: "/accounting/reports/balance-sheet" },
      { key: "cash-flow", label: "Cash Flow Statement", category: "financials", description: "Monitor the inflows and outflows of cash from operations, investments, and finance.", externalHref: "/accounting/reports/cash-flow" },
      { key: "trial-balance", label: "Trial Balance", category: "financials", description: "Review closing balances for all accounts to verify double-entry bookkeeping accuracy.", externalHref: "/accounting/reports/trial-balance" },
      { key: "general-ledger", label: "General Ledger", category: "financials", description: "Extract detailed transaction listings for all accounts for deep dive audits.", externalHref: "/accounting/reports/ledger" },
      { key: "cost-centers", label: "Cost Centers", category: "financials", description: "Track performance, income, and expenses across specific branches or cost centers.", externalHref: "/accounting/reports/cost-centers" },
    ],
  },
  {
    key: "receivables",
    label: "Receivables & Payables",
    icon: FileText,
    reports: [
      { key: "ar-aging-summary", label: "AR Aging Summary", category: "receivables", description: "Categorize unpaid customer invoices into aging buckets (current, 1-30, 31-60, 61-90, 90+ days).", endpoint: "ar-aging-summary" },
      { key: "customer-balance-summary", label: "Customer Balances", category: "receivables", description: "Summarize accounts receivable balances, credit, and limits for all clients.", endpoint: "customer-balance-summary" },
      { key: "receivable-details", label: "Receivable Details", category: "receivables", description: "Granular list of all unpaid invoices with due dates and customer contacts.", endpoint: "receivable-details" },
      { key: "invoice-details", label: "Invoice Details", category: "receivables", description: "Every invoice in the period with issue date, due date, totals, and payment status.", endpoint: "invoice-details" },
      { key: "bad-debts", label: "Bad Debts", category: "receivables", description: "Invoices still partly unpaid more than 90 days after their due date.", endpoint: "bad-debts" },
      { key: "ap-aging-summary", label: "AP Aging Summary", category: "receivables", description: "Track outstanding bills to vendors categorized by aging brackets.", externalHref: "/accounting/reports/aging?tab=ap" },
      { key: "customer-statements", label: "Customer Statements", category: "receivables", description: "Generate printable transaction statements for customers showing running balances.", externalHref: "/reports/customer-statements" },
      { key: "supplier-statements", label: "Supplier Statements", category: "receivables", description: "Generate printable AP statements per supplier with bills, debit/credit notes, payments and running balance.", externalHref: "/reports/supplier-statements" },
    ],
  },
  {
    key: "payments-received",
    label: "Payments & Cash",
    icon: CreditCard,
    reports: [
      { key: "payments-received", label: "Payments Received", category: "payments-received", description: "Detailed log of all customer payments received and invoice allocations.", endpoint: "payments-received" },
      { key: "time-to-get-paid", label: "Time to Get Paid", category: "payments-received", description: "Days between each invoice being issued and the payment that settled it.", endpoint: "time-to-get-paid" },
      { key: "withholding-tax", label: "Withholding Tax", category: "payments-received", description: "Invoices carrying withheld tax lines, with the amount withheld and the invoice total.", endpoint: "withholding-tax" },
      { key: "cash-collection", label: "Cash Collection Report", category: "payments-received", description: "Audit cash, card, bank, and mobile collections by cashier or currency.", externalHref: "/reports/cash-collection" },
    ],
  },
  {
    key: "purchases-expenses",
    label: "Expenses",
    icon: ShoppingCart,
    reports: [
      { key: "expense-details", label: "Expense Details", category: "purchases-expenses", description: "List of all recorded business expenses including vendor and tax details.", endpoint: "expense-details" },
      { key: "expenses-by-category", label: "Expenses by Category", category: "purchases-expenses", description: "Visualize where money is spent by grouping expenses into categories.", endpoint: "expenses-by-category" },
    ],
  },
  {
    key: "taxes",
    label: "Taxes & Compliance",
    icon: Receipt,
    reports: [
      { key: "tax-summary", label: "Tax Summary", category: "taxes", description: "Summarize collected and paid sales taxes across categories for reporting.", endpoint: "tax-summary" },
      { key: "tax-zimra", label: `Tax & ${fa.authorityShortName} Report`, category: "taxes", description: `Monitor ${fa.authorityShortName} fiscal submissions, signature statuses, and device reports.`, externalHref: "/reports/tax" },
      { key: "vat-return", label: "VAT Returns", category: "taxes", description: "Generate localized tax calculation returns for revenue authority compliance.", externalHref: "/accounting/reports/vat-return" },
    ],
  },
  {
    key: "stock-management",
    label: "Stock Management",
    icon: Package,
    reports: [
      { key: "stock-alerts", label: "Low Stock Alerts", category: "stock-management", description: "Items at or below minimum threshold — reorder before you run out.", endpoint: "stock-alerts" },
      { key: "purchase-report", label: "Purchases Report", category: "stock-management", description: "Incoming stock purchases with supplier, quantity, unit cost, and total cost.", endpoint: "purchase-report" },
      { key: "profit-margins-product", label: "Profit Margins per Product", category: "stock-management", description: "Gross profit and margin percentage for each product sold in the period.", endpoint: "profit-margins" },
    ],
  },
  {
    key: "retail",
    label: "Retail & Inventory",
    icon: ShoppingBag,
    reports: [
      { key: "stock-on-hand", label: "Stock on Hand (Valuation)", category: "retail", description: "Current inventory levels, unit costs, pricing, and total stock valuation.", endpoint: "stock-on-hand" },
      { key: "inventory-movements", label: "Inventory Movements", category: "retail", description: "Trace full history of stock additions, sales, transfers, and adjustments.", endpoint: "inventory-movements" },
      { key: "stock-adjustments", label: "Stock Adjustments Report", category: "retail", description: "Audit physical stock adjustments, shrinkage, damages, and reasons.", externalHref: "/inventory/adjustments/report" },
      { key: "branch-performance", label: "Branch Performance", category: "retail", description: "Compare stock levels, sales velocity, and gross margins across branches.", externalHref: "/reports/branches" },
    ],
  },
  {
    key: "audit",
    label: "Audit & Safety",
    icon: ShieldCheck,
    reports: [
      { key: "audit-trail", label: "Posting Audit Trail", category: "audit", description: "Audit general ledger postings, trace transactions, and identify system creators.", externalHref: "/accounting/audit-trail" },
      { key: "zimra-logs", label: `${fa.authorityShortName} Logs Audit`, category: "audit", description: `Deep-dive technical logs of messages exchanged with ${fa.authorityShortName} servers.`, externalHref: "/zimra-logs" },
    ],
  },
  ];
}

// ── Shared types ──────────────────────────────────────────────────────────────

interface DateRangeState {
  from: Date;
  to: Date;
}

interface ReportContentProps {
  reportKey: string;
  companyId: number;
  dateRange: DateRangeState;
  onDateRangeChange: (range: DateRangeState) => void;
  search: string;
  onSearchChange: (s: string) => void;
  hideZeroActivity?: boolean;
  onHideZeroActivityChange: (hide: boolean) => void;
  children?: React.ReactNode;
  // CSV export, driven by whichever report is mounted
  onExport: () => void;
}

// ── ReportSidebar ─────────────────────────────────────────────────────────────

interface ReportSidebarProps {
  activeReport: string;
  onSelect: (key: string) => void;
  openCategories: Set<string>;
  onToggleCategory: (key: string) => void;
}

// ── Pinned reports persistence ────────────────────────────────────────────────

const PINNED_REPORTS_KEY = "fisczim_pinned_reports";

function usePinnedReports() {
  const [pinned, setPinned] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(PINNED_REPORTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const togglePin = (key: string) => {
    setPinned((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        localStorage.setItem(PINNED_REPORTS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  return { pinned, togglePin };
}

// ── ReportsOverview ──────────────────────────────────────────────────────────

interface ReportsOverviewProps {
  onSelectReport: (key: string) => void;
  pinned: string[];
  onTogglePin: (key: string) => void;
}

function ReportsOverview({ onSelectReport, pinned, onTogglePin }: ReportsOverviewProps) {
  const fa = useFiscalAuthority();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const allCategories = getReportCategories(fa);
  const allReportsMap = useMemo(() => {
    const map = new Map<string, { report: ReportDefinition; categoryLabel: string }>();
    for (const cat of allCategories) {
      for (const r of cat.reports) {
        map.set(r.key, { report: r, categoryLabel: cat.label });
      }
    }
    return map;
  }, [allCategories]);

  const pinnedItems = pinned
    .map((key) => allReportsMap.get(key))
    .filter((x): x is { report: ReportDefinition; categoryLabel: string } => !!x);

  const filteredCategories = allCategories
    .filter((cat) => selectedCategory === "all" || cat.key === selectedCategory)
    .map((category) => {
      const matchingReports = category.reports.filter(
        (r) =>
          r.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
          r.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
          category.label.toLowerCase().includes(searchTerm.toLowerCase()),
      );
      return { ...category, reports: matchingReports };
    })
    .filter((category) => category.reports.length > 0);

  return (
    <div className="flex flex-col h-full bg-slate-50/50">
      {/* Hero section */}
      <div className="px-4 py-5 sm:px-8 sm:py-7 border-b border-slate-100 bg-white relative overflow-hidden shrink-0">
        <div className="absolute top-0 right-0 w-64 h-64 bg-violet-50 rounded-full blur-3xl opacity-60 -mr-20 -mt-20 pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 w-96 h-96 bg-indigo-50 rounded-full blur-3xl opacity-40 pointer-events-none" />
        
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-50 border border-violet-100 text-violet-700 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Unified Reports Hub</span>
            </div>
            <h1 className="text-2xl font-black font-display text-slate-800 tracking-tight">
              Reports &amp; Analytics
            </h1>
            <p className="text-sm text-slate-500 font-medium">
              Access financial statements, receivables, payments, inventory audits, and localized {fa.authorityShortName} compliance reports. Sales analytics now live in the dedicated Sales Reports dashboard.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <Link href="/sales-reports">
                <Button variant="outline" size="sm" className="h-9 gap-1.5 rounded-lg border-slate-200 text-sm font-semibold">
                  <BarChart3 className="w-3.5 h-3.5" />
                  Open Sales Reports
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
              <span className="text-xs font-semibold text-slate-400 px-2">
                {allReportsMap.size} reports available
              </span>
            </div>
          </div>

          <div className="relative w-full md:w-80 shrink-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Search all reports by name or keyword..."
              className="pl-9 h-10 text-sm border-slate-200 rounded-xl focus-visible:ring-violet-500 shadow-sm w-full bg-white font-medium"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        {/* Category quick-filter pills */}
        <div className="relative mt-5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-bold transition-colors",
              selectedCategory === "all"
                ? "bg-violet-600 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            All Categories
          </button>
          {allCategories.map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setSelectedCategory(cat.key)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                selectedCategory === cat.key
                  ? "bg-violet-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200",
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grid view */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-6 space-y-8">
        {/* Pinned Reports */}
        {pinnedItems.length > 0 && !searchTerm && selectedCategory === "all" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 border-b border-amber-100 pb-2">
              <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-500 shrink-0">
                <Star className="w-4 h-4 fill-amber-400" />
              </div>
              <h2 className="text-sm font-black text-slate-700 uppercase tracking-wider">
                Pinned Reports
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 ml-auto">
                {pinnedItems.length} pinned
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {pinnedItems.map(({ report, categoryLabel }) => {
                const inner = (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-white px-4 py-3 hover:border-violet-300 hover:shadow-md transition-all group">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-800 group-hover:text-violet-700 truncate">
                        {report.label}
                      </p>
                      <p className="text-[11px] font-medium text-slate-400 truncate">
                        {categoryLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      title="Unpin report"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onTogglePin(report.key);
                      }}
                      className="p-1 rounded-md text-amber-500 hover:bg-amber-50 shrink-0"
                    >
                      <Star className="w-4 h-4 fill-amber-400" />
                    </button>
                  </div>
                );
                return report.externalHref ? (
                  <Link key={report.key} href={report.externalHref} className="block">
                    {inner}
                  </Link>
                ) : (
                  <div key={report.key} onClick={() => onSelectReport(report.key)} className="cursor-pointer">
                    {inner}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {filteredCategories.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Search className="w-12 h-12 text-slate-300 mb-3" />
            <p className="font-bold text-slate-600">No reports found</p>
            <p className="text-xs text-slate-400 mt-1">Try refining your search keyword or browse the categories</p>
          </div>
        ) : (
          <div className="space-y-8">
            {filteredCategories.map((category) => {
              const CategoryIcon = category.icon;
              return (
                <div key={category.key} className="space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                    <div className="w-7 h-7 rounded-lg bg-violet-50 border border-violet-100 flex items-center justify-center text-violet-600 shrink-0">
                      <CategoryIcon className="w-4 h-4" />
                    </div>
                    <h2 className="text-sm font-black text-slate-700 uppercase tracking-wider">
                      {category.label}
                    </h2>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 ml-auto">
                      {category.reports.length} report{category.reports.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {category.reports.map((report) => {
                      const isPinned = pinned.includes(report.key);
                      const cardContent = (
                        <div className="flex flex-col h-full p-4 rounded-xl border border-slate-200/80 bg-white hover:border-violet-300 hover:shadow-md hover:shadow-violet-500/5 transition-all duration-200 group relative">
                          <div className="flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-sm font-bold text-slate-800 group-hover:text-violet-700 transition-colors">
                                {report.label}
                              </h3>
                              <button
                                type="button"
                                title={isPinned ? "Unpin report" : "Pin report"}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onTogglePin(report.key);
                                }}
                                className={cn(
                                  "p-1 rounded-md transition-colors shrink-0",
                                  isPinned
                                    ? "text-amber-500 hover:bg-amber-50"
                                    : "text-slate-300 opacity-0 group-hover:opacity-100 hover:text-amber-500 hover:bg-slate-50",
                                )}
                              >
                                <Star className={cn("w-3.5 h-3.5", isPinned && "fill-amber-400")} />
                              </button>
                            </div>
                            <p className="text-xs text-slate-400 font-medium leading-relaxed">
                              {report.description}
                            </p>
                          </div>
                          <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-50 text-[10px] font-bold text-slate-400 shrink-0">
                            <span className="uppercase tracking-widest text-[9px] px-1.5 py-0.5 bg-slate-50 border border-slate-100 rounded text-slate-505">
                              {category.label.split(" ")[0]}
                            </span>
                            <div className="flex items-center gap-1 text-slate-450 group-hover:text-violet-600 transition-colors">
                              <span>Open</span>
                              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                            </div>
                          </div>
                        </div>
                      );

                      if (report.externalHref) {
                        return (
                          <Link key={report.key} href={report.externalHref} className="h-full block">
                            {cardContent}
                          </Link>
                        );
                      }

                      return (
                        <div
                          key={report.key}
                          onClick={() => onSelectReport(report.key)}
                          className="cursor-pointer h-full"
                        >
                          {cardContent}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── ReportHorizontalMenu ──────────────────────────────────────────────────────

interface ReportHorizontalMenuProps {
  activeReport: string;
  onSelect: (key: string) => void;
}

function ReportHorizontalMenu({ activeReport, onSelect }: ReportHorizontalMenuProps) {
  const fa = useFiscalAuthority();
  const categories = getReportCategories(fa);

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <button
        type="button"
        onClick={() => onSelect("overview")}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold transition-colors whitespace-nowrap",
          activeReport === "overview"
            ? "bg-violet-600 text-white shadow-sm shadow-violet-500/20"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
        )}
      >
        <LayoutDashboard className="h-4 w-4 shrink-0" />
        <span>Overview</span>
      </button>

      <div className="mx-1 h-5 w-px bg-slate-200" />

      {categories.map((category) => {
        const CategoryIcon = category.icon;
        const isCategoryActive = category.reports.some((r) => r.key === activeReport);

        return (
          <DropdownMenu key={category.key}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold transition-colors whitespace-nowrap outline-none",
                  isCategoryActive
                    ? "bg-violet-50 text-violet-700 ring-1 ring-violet-200"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <CategoryIcon className="h-4 w-4 shrink-0" />
                <span>{category.label}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60 rounded-xl p-1.5">
              {category.reports.map((report) => {
                const isActive = report.key === activeReport;
                if (report.externalHref) {
                  return (
                    <DropdownMenuItem key={report.key} asChild className="cursor-pointer rounded-lg px-2.5 py-2">
                      <Link
                        href={report.externalHref}
                        className={cn(
                          "flex w-full items-center justify-between text-sm font-medium",
                          isActive ? "bg-violet-50 font-semibold text-violet-700" : "text-slate-700",
                        )}
                      >
                        <span className="truncate">{report.label}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-40" />
                      </Link>
                    </DropdownMenuItem>
                  );
                }

                return (
                  <DropdownMenuItem
                    key={report.key}
                    onClick={() => onSelect(report.key)}
                    className={cn(
                      "cursor-pointer rounded-lg px-2.5 py-2 text-sm font-medium",
                      isActive ? "bg-violet-600 font-semibold text-white focus:bg-violet-600 focus:text-white" : "text-slate-700",
                    )}
                  >
                    <span className="truncate">{report.label}</span>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      })}
    </div>
  );
}

// ── ReportContent ─────────────────────────────────────────────────────────────

function ReportContent({
  reportKey,
  companyId,
  dateRange,
  onDateRangeChange,
  search,
  onSearchChange,
  hideZeroActivity,
  onHideZeroActivityChange,
  children,
  onExport,
  isPinned,
  onTogglePin,
}: ReportContentProps & { isPinned: boolean; onTogglePin: () => void }) {
  const fa = useFiscalAuthority();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [activePreset, setActivePreset] = useState<string>("this-month");

  const reportMeta = useMemo(() => {
    for (const cat of getReportCategories(fa)) {
      const found = cat.reports.find((r) => r.key === reportKey);
      if (found) return { category: cat, report: found };
    }
    return null;
  }, [fa, reportKey]);

  const handleQuickSelect = (preset: "today" | "7d" | "this-month" | "last-month" | "this-quarter" | "ytd" | "all-time") => {
    const now = new Date();
    setActivePreset(preset);
    switch (preset) {
      case "today":
        onDateRangeChange({ from: startOfDay(now), to: endOfDay(now) });
        break;
      case "7d":
        onDateRangeChange({ from: startOfDay(subDays(now, 6)), to: endOfDay(now) });
        break;
      case "this-month":
        onDateRangeChange({ from: startOfMonth(now), to: endOfMonth(now) });
        break;
      case "last-month": {
        const last = subMonths(now, 1);
        onDateRangeChange({ from: startOfMonth(last), to: endOfMonth(last) });
        break;
      }
      case "this-quarter":
        onDateRangeChange({ from: startOfQuarter(now), to: endOfQuarter(now) });
        break;
      case "ytd":
        onDateRangeChange({ from: startOfYear(now), to: endOfDay(now) });
        break;
      case "all-time":
        onDateRangeChange({ from: new Date("2000-01-01"), to: new Date("2099-12-31") });
        break;
    }
  };

  const handleRefresh = () => {
    queryClient.invalidateQueries({
      predicate: (query) =>
        Array.isArray(query.queryKey) &&
        typeof query.queryKey[0] === "string" &&
        query.queryKey[0].startsWith("reports/"),
    });
  };

  const calendarRange: DateRange = { from: dateRange.from, to: dateRange.to };

  return (
    <div className="flex flex-col h-full">
      {/* Report Header Banner */}
      {reportMeta && (
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 border-b border-slate-100 bg-gradient-to-r from-slate-50/80 via-white to-violet-50/40 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-700">
                <reportMeta.category.icon className="w-3 h-3" />
                {reportMeta.category.label}
              </span>
              {isValid(dateRange.from) && isValid(dateRange.to) && (
                <span className="text-[11px] font-semibold text-slate-400">
                  {format(dateRange.from, "dd MMM yyyy")} – {format(dateRange.to, "dd MMM yyyy")}
                </span>
              )}
            </div>
            <h1 className="text-xl font-black tracking-tight text-slate-900">
              {reportMeta.report.label}
            </h1>
            <p className="text-xs text-slate-500 font-medium max-w-2xl">
              {reportMeta.report.description}
            </p>
          </div>

          <div className="flex items-center gap-2 print:hidden">
            <Button
              variant="outline"
              size="sm"
              className={cn(
                "h-9 px-3 text-xs font-semibold gap-1.5 rounded-lg border-slate-200",
                isPinned && "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100",
              )}
              onClick={onTogglePin}
            >
              <Star className={cn("w-3.5 h-3.5", isPinned && "fill-amber-400 text-amber-500")} />
              {isPinned ? "Pinned" : "Pin"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-semibold gap-1.5 rounded-lg border-slate-200"
              onClick={handleRefresh}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-semibold gap-1.5 rounded-lg border-slate-200"
              onClick={() => window.print()}
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </Button>
          </div>
        </div>
      )}

      {/* Controls bar */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-3 sm:px-6 border-b border-slate-100 bg-white shrink-0 print:hidden">
        {/* Date range picker */}
        <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className={cn(
                "h-11 sm:h-9 px-3 text-sm gap-1.5 border-slate-200 rounded-lg font-medium",
                calendarOpen && "border-violet-300 bg-violet-50 text-violet-700"
              )}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              {isValid(dateRange.from) && isValid(dateRange.to)
                ? `${format(dateRange.from, "dd MMM yyyy")} – ${format(dateRange.to, "dd MMM yyyy")}`
                : "Select date range"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto max-w-[var(--radix-popover-content-available-width)] max-h-[var(--radix-popover-content-available-height)] overflow-auto p-0 rounded-2xl shadow-2xl" align="start">
            <Calendar
              initialFocus
              mode="range"
              defaultMonth={dateRange.from}
              selected={calendarRange}
              onSelect={(r) => {
                setActivePreset("custom");
                if (r?.from && r?.to) {
                  onDateRangeChange({ from: r.from, to: r.to });
                  setCalendarOpen(false);
                } else if (r?.from) {
                  onDateRangeChange({ from: r.from, to: r.from });
                }
              }}
              numberOfMonths={isMobile ? 1 : 2}
              className="p-3"
            />
          </PopoverContent>
        </Popover>

        {/* Quick-select buttons */}
        <div className="flex flex-wrap gap-1">
          {([
            { id: "today", label: "Today" },
            { id: "7d", label: "7D" },
            { id: "this-month", label: "This Month" },
            { id: "last-month", label: "Last Month" },
            { id: "this-quarter", label: "This Quarter" },
            { id: "ytd", label: "YTD" },
            { id: "all-time", label: "All Time" },
          ] as const).map((preset) => (
            <Button
              key={preset.id}
              variant="ghost"
              size="sm"
              className={cn(
                "h-8 px-2.5 text-xs font-semibold rounded-lg",
                activePreset === preset.id
                  ? "bg-violet-50 text-violet-700 ring-1 ring-violet-200"
                  : "text-slate-500 hover:text-violet-700 hover:bg-violet-50",
              )}
              onClick={() => handleQuickSelect(preset.id)}
            >
              {preset.label}
            </Button>
          ))}
        </div>

        {/* Empty records toggle */}
        <div className="flex items-center gap-2 select-none border-l border-slate-200 pl-4 py-1">
          <input
            type="checkbox"
            id="hide-zero"
            checked={hideZeroActivity}
            onChange={(e) => onHideZeroActivityChange(e.target.checked)}
            className="rounded border-slate-300 text-violet-600 focus:ring-violet-500 h-4 w-4 cursor-pointer"
          />
          <label htmlFor="hide-zero" className="text-xs font-semibold text-slate-500 cursor-pointer">
            Hide empty records
          </label>
        </div>

        <div className="flex-1" />

        {/* Search input */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <Input
            placeholder="Search..."
            className="pl-8 h-9 text-sm border-slate-200 rounded-lg w-56"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>

        {/* Export button */}
        <Button
          variant="outline"
          size="sm"
          className="h-9 px-3 text-sm gap-1.5 border-slate-200 rounded-lg"
          onClick={onExport}
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </Button>
      </div>

      {/* Content area */}
      <div className="flex-1 overflow-auto">{children}</div>
    </div>
  );
}

// ── ActiveReportComponent ─────────────────────────────────────────────────────

function ActiveReportComponent({ reportKey, companyId, dateRange, search, hideZeroActivity }: {
  reportKey: string;
  companyId: number;
  dateRange: { from: Date; to: Date };
  search: string;
  hideZeroActivity?: boolean;
}) {
  const props = { companyId, dateRange, search, hideZeroActivity };
  switch (reportKey) {
    case "ar-aging-summary": return <ArAgingSummaryReport {...props} />;
    case "invoice-details": return <InvoiceDetailsReport {...props} />;
    case "customer-balance-summary": return <CustomerBalanceSummaryReport {...props} />;
    case "receivable-details": return <ReceivableDetailsReport {...props} />;
    case "bad-debts": return <BadDebtsReport {...props} />;
    case "payments-received": return <PaymentsReceivedReport {...props} />;
    case "time-to-get-paid": return <TimeToGetPaidReport {...props} />;
    case "withholding-tax": return <WithholdingTaxReport {...props} />;
    case "expense-details": return <ExpenseDetailsReport {...props} />;
    case "expenses-by-category": return <ExpensesByCategoryReport {...props} />;
    case "tax-summary": return <TaxSummaryReport {...props} />;
    case "operational-daily": return <DailyOperationalReport {...props} />;
    case "operational-weekly": return <WeeklyOperationalReport {...props} />;
    case "operational-monthly": return <MonthlyOperationalReport {...props} />;
    case "stock-movement": return <StockMovementReport {...props} />;
    case "purchase-report": return <PurchaseHistoryReport {...props} />;
    case "profit-margins-product": return <ProductProfitMarginsReport {...props} />;
    case "stock-alerts": return <InventoryHealthReport {...props} />;
    case "stock-on-hand": return <StockOnHandReport {...props} />;
    case "inventory-movements": return <InventoryMovementsReport {...props} />;
    default: return (
      <div className="flex items-center justify-center h-64 text-slate-400">
        <p className="text-sm">Select a report from the sidebar</p>
      </div>
    );
  }
}

// ── ReportsPage ───────────────────────────────────────────────────────────────

export default function ReportsPage() {
  const [match, params] = useRoute("/reports/:reportKey");
  const [, setLocation] = useLocation();
  const reportKeyFromRoute = params?.reportKey || "overview";

  const { user } = useAuth();
  const fa = useFiscalAuthority();
  const { toast } = useToast();
  const { activeCompanyId, isLoading } = useActiveCompany(!!user);

  const activeReport = reportKeyFromRoute;

  const [dateRange, setDateRange] = useState<DateRangeState>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });
  const [search, setSearch] = useState("");
  const [hideZeroActivity, setHideZeroActivity] = useState(true);
  const { pinned, togglePin } = usePinnedReports();

  // The mounted report registers a builder for its visible rows; the header
  // Export button calls it on click so the CSV always matches the screen.
  const exportBuilder = useRef<{ reportKey: string; build: () => ReportExportDef } | null>(null);
  const exportContext = useMemo(
    () => ({
      register: (build: () => ReportExportDef) => {
        exportBuilder.current = { reportKey: activeReport, build };
      },
    }),
    [activeReport],
  );

  const handleExport = () => {
    const entry = exportBuilder.current;
    if (!entry || entry.reportKey !== activeReport) {
      toast({ title: "Nothing to export", description: "Wait for the report to finish loading." });
      return;
    }
    const { rows, columns, label } = entry.build();
    if (rows.length === 0) {
      toast({ title: "Nothing to export", description: "There are no rows matching the current filters." });
      return;
    }
    downloadCsv(generateCsvFilename(label, dateRange.from, dateRange.to), generateCsv(rows, columns));
  };

  const handleSelectReport = (key: string) => {
    setLocation(key === "overview" ? "/reports" : `/reports/${key}`);
  };

  if (isLoading) {
    return (
      <Layout>
        <PageSkeleton />
      </Layout>
    );
  }

  if (!activeCompanyId) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64">
          <p className="text-slate-500 font-medium">Please select a company to view reports</p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <style>{`
        .reports-workspace table {
          font-size: 0.875rem;
        }
        .reports-workspace th {
          font-size: 0.75rem !important;
        }
        .reports-workspace td {
          font-size: 0.875rem !important;
        }
        .reports-workspace .text-xs,
        .reports-workspace .text-\\[11px\\],
        .reports-workspace .text-\\[12px\\] {
          font-size: 0.875rem !important;
          line-height: 1.35rem !important;
        }
        .reports-workspace .text-\\[10px\\] {
          font-size: 0.75rem !important;
          line-height: 1rem !important;
        }
        @media print {
          .reports-workspace-nav {
            display: none !important;
          }
        }
      `}</style>
      <div className="reports-workspace flex flex-col gap-4">
        {/* Mobile Select Navigation */}
        <div className="reports-workspace-nav md:hidden w-full bg-white border border-slate-200/80 rounded-xl p-3 shadow-sm shrink-0 z-10 sticky top-4">
          <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 py-1 mb-1.5">Reports Menu</h4>
          <select 
            value={activeReport} 
            onChange={(e) => handleSelectReport(e.target.value)}
            className="w-full h-11 bg-slate-50 border border-slate-200 rounded-lg px-3 font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 text-sm"
          >
            <option value="overview">Overview Dashboard</option>
              {getReportCategories(fa).map((category) => (
              <optgroup key={category.key} label={category.label}>
                {category.reports.map((report) => (
                  <option key={report.key} value={report.key}>
                    {report.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {/* Top Horizontal Reports Menu */}
        <div className="reports-workspace-nav hidden md:block">
          <ReportHorizontalMenu
            activeReport={activeReport}
            onSelect={handleSelectReport}
          />
        </div>

        {/* Report Content (Full Width) */}
        <div className="flex min-w-0 w-full flex-1 flex-col overflow-hidden rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {activeReport === "overview" ? (
            <ReportsOverview
              onSelectReport={handleSelectReport}
              pinned={pinned}
              onTogglePin={togglePin}
            />
          ) : !activeReport ? (
            <div className="flex items-center justify-center h-full min-h-[400px] text-slate-400">
              <div className="text-center">
                <BarChart3 className="w-12 h-12 mx-auto mb-3 text-slate-200" />
                <p className="font-medium text-slate-500">Select a report from the menu above</p>
                <p className="text-sm text-slate-400 mt-1">Choose a category and report to get started</p>
              </div>
            </div>
          ) : (
            <ReportExportContext.Provider value={exportContext}>
              <ReportContent
                reportKey={activeReport}
                companyId={activeCompanyId}
                dateRange={dateRange}
                onDateRangeChange={setDateRange}
                search={search}
                onSearchChange={setSearch}
                hideZeroActivity={hideZeroActivity}
                onHideZeroActivityChange={setHideZeroActivity}
                onExport={handleExport}
                isPinned={pinned.includes(activeReport)}
                onTogglePin={() => togglePin(activeReport)}
              >
                <ActiveReportComponent
                  reportKey={activeReport}
                  companyId={activeCompanyId}
                  dateRange={dateRange}
                  search={search}
                  hideZeroActivity={hideZeroActivity}
                />
              </ReportContent>
            </ReportExportContext.Provider>
          )}
        </div>
      </div>
    </Layout>
  );
}
