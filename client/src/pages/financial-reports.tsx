import { useState } from "react";
import { useLocation } from "wouter";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { Layout } from "@/components/layout";
import { currencySign } from "@shared/currency";
import { useCurrencies } from "@/hooks/use-currencies";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useBranches } from "@/hooks/use-branches";
import { Button } from "@/components/ui/button";
import {
  Calendar as CalendarIcon,
  Printer,
  FileDown,
  GitBranch,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { isLesothoInstance } from "@/lib/country-detect";
import { ProfitAndLossView } from "@/components/reports/profit-and-loss-view";
import { BalanceSheetView } from "@/components/reports/balance-sheet-view";
import { CashFlowView } from "@/components/reports/cash-flow-view";
import { ALL_COST_CENTERS, CostCenterFilter } from "@/components/reports/cost-center-filter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadExcel } from "@/lib/export-utils";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export default function FinancialReportsPage() {
  const { activeCompany, isLoading: isLoadingActive } = useActiveCompany();
  const companyId = activeCompany?.id || 0;
  const [location] = useLocation();

  const { data: currencies } = useCurrencies(companyId);
  const { data: branches } = useBranches(companyId);

  // State
  const [dateRange, setDateRange] = useState<{ from: Date; to: Date }>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });
  const [consolidatedCode, setConsolidatedCode] = useState<string>("");
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [selectedCostCenterId, setSelectedCostCenterId] = useState<string>(ALL_COST_CENTERS);

  const defaultStatementTab = location.includes("balance-sheet")
    ? "bs"
    : location.includes("cash-flow")
      ? "cf"
      : "pl";

  const branchIdNum = selectedBranchId !== "all" ? Number(selectedBranchId) : undefined;
  const selectedBranch = branches?.find((branch) => branch.id === branchIdNum);
  const reportCurrencyCode = selectedBranch?.baseCurrency || consolidatedCode || activeCompany?.currency || "USD";
  const consolidatedCurrency = currencies?.find(
    (c) => c.code === reportCurrencyCode,
  );
  const consolidatedRate = Number(consolidatedCurrency?.exchangeRate || 1);
  const consolidatedSymbol = consolidatedCurrency?.symbol || currencySign(reportCurrencyCode);
  const costCenterIdNum =
    selectedCostCenterId !== ALL_COST_CENTERS ? Number(selectedCostCenterId) : undefined;

  const handleExportExcel = () => {
    const params = new URLSearchParams({
      startDate: format(dateRange.from, "yyyy-MM-dd"),
      endDate: format(dateRange.to, "yyyy-MM-dd"),
    });
    if (costCenterIdNum) params.set("costCenterId", String(costCenterIdNum));
    downloadExcel(
      `/api/reports/export/financial/${companyId}?${params.toString()}`,
      `Financial_Report_${format(new Date(), "yyyyMMdd")}.xlsx`,
    );
  };

  if (isLoadingActive) {
    return (
      <Layout>
        <PageSkeleton />
      </Layout>
    );
  }

  return (
    <Layout hideHeaderTitle>
      <div className="mb-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex-1">
          <h1 className="text-xl font-bold font-display text-slate-800">
            Financial Statements
          </h1>
          <p className=" text-slate-500">
            Comprehensive overview of company financials
            {branchIdNum && branches && (
              <span className="ml-2 text-indigo-600 font-semibold">
                · {branches.find((b) => b.id === branchIdNum)?.name}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 bg-white/50 backdrop-blur-md p-2 rounded-[1.5rem] border border-slate-100 shadow-sm">
          {/* Currency selector */}
          <div className="flex items-center gap-2 pl-2">
            <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest">
              Base:
            </span>
            <Select
              value={reportCurrencyCode}
              onValueChange={setConsolidatedCode}
              disabled={Boolean(selectedBranch?.baseCurrency)}
            >
              <SelectTrigger className="w-[90px] h-8 text-xs font-bold border-none bg-slate-100/50 rounded-xl focus:ring-0">
                <SelectValue placeholder="USD" />
              </SelectTrigger>
              <SelectContent className="rounded-xl border-slate-100 shadow-xl">
                {!isLesothoInstance() && (
                  <SelectItem value="USD" className="text-xs font-bold">
                    USD
                  </SelectItem>
                )}
                {currencies
                  ?.filter((c) => c.code !== "USD")
                  .map((c) => (
                    <SelectItem
                      key={c.id}
                      value={c.code}
                      className="text-xs font-bold"
                    >
                      {c.code}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          <div className="h-6 w-px bg-slate-200" />

          {/* Branch filter */}
          {branches && branches.length > 0 && (
            <>
              <div className="flex items-center gap-2">
                <GitBranch className="h-3.5 w-3.5 text-slate-400" />
                <Select
                  value={selectedBranchId}
                  onValueChange={setSelectedBranchId}
                >
                  <SelectTrigger className="h-8 text-xs font-bold border-none bg-slate-100/50 rounded-xl focus:ring-0 min-w-[110px]">
                    <SelectValue placeholder="All Branches" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-slate-100 shadow-xl">
                    <SelectItem value="all" className="text-xs font-bold">
                      All Branches
                    </SelectItem>
                    {branches.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)} className="text-xs font-bold">
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="h-6 w-px bg-slate-200" />
            </>
          )}

          {/* Cost center filter */}
          <CostCenterFilter
            companyId={companyId}
            value={selectedCostCenterId}
            onChange={setSelectedCostCenterId}
            compact
          />
          <div className="h-6 w-px bg-slate-200" />

          {/* Date range picker */}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                className={cn(
                  "h-8 px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl",
                )}
              >
                <CalendarIcon className="mr-2 h-3.5 w-3.5 text-indigo-500" />
                {format(dateRange.from, "MMM dd")} -{" "}
                {format(dateRange.to, "MMM dd, yyyy")}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="w-auto p-0 rounded-3xl border-none shadow-2xl"
              align="end"
            >
              <Calendar
                initialFocus
                mode="range"
                defaultMonth={dateRange.from}
                selected={{ from: dateRange.from, to: dateRange.to }}
                onSelect={(range: any) => {
                  if (range?.from) {
                    setDateRange({
                      from: range.from,
                      to: range.to || range.from,
                    });
                  }
                }}
                numberOfMonths={2}
                className="rounded-3xl"
              />
            </PopoverContent>
          </Popover>

          <div className="h-6 w-px bg-slate-200" />

          <div className="flex gap-1">
            <Button
              variant="ghost"
              className="h-8 px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl gap-2"
              onClick={handleExportExcel}
              disabled={Boolean(branchIdNum)}
              title={branchIdNum ? "Branch Excel export is not available yet" : undefined}
            >
              <FileDown className="h-3.5 w-3.5 text-indigo-500" />
              Excel
            </Button>
            <Button
              variant="ghost"
              className="h-8 px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl gap-2"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5 text-indigo-500" />
              Print
            </Button>
          </div>
        </div>
      </div>
      <Tabs defaultValue={defaultStatementTab} className="w-full">
        <TabsList className="mb-6 h-12 bg-slate-100 rounded-xl p-1">
          <TabsTrigger
            value="pl"
            className="px-6 rounded-lg font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm"
          >
            Profit &amp; Loss
          </TabsTrigger>
          <TabsTrigger
            value="bs"
            className="px-6 rounded-lg font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm"
          >
            Balance Sheet
          </TabsTrigger>
          <TabsTrigger
            value="cf"
            className="px-6 rounded-lg font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm"
          >
            Cash Flow
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pl" className="m-0 outline-none focus:ring-0">
          <ProfitAndLossView
            companyId={companyId}
            dateRange={dateRange}
            consolidatedSymbol={consolidatedSymbol}
            consolidatedRate={consolidatedRate}
            branchId={branchIdNum}
            costCenterId={costCenterIdNum}
          />
        </TabsContent>

        <TabsContent value="bs" className="m-0 outline-none focus:ring-0">
          <BalanceSheetView
            companyId={companyId}
            dateRange={dateRange}
            consolidatedSymbol={consolidatedSymbol}
            consolidatedRate={consolidatedRate}
            branchId={branchIdNum}
            costCenterId={costCenterIdNum}
          />
        </TabsContent>

        <TabsContent value="cf" className="m-0 outline-none focus:ring-0">
          <CashFlowView
            companyId={companyId}
            dateRange={dateRange}
            consolidatedSymbol={consolidatedSymbol}
            consolidatedRate={consolidatedRate}
            branchId={branchIdNum}
            costCenterId={costCenterIdNum}
          />
        </TabsContent>
      </Tabs>
    </Layout>
  );
}
