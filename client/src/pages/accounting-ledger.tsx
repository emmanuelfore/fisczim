import { ListPagination, useListPagination } from "@/components/ui/list-pagination";
import { Layout } from "@/components/layout";
import { useQuery } from "@tanstack/react-query";
import { type Account } from "@shared/schema";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Landmark,
  ArrowUpRight,
  ArrowDownLeft,
  ExternalLink,
} from "lucide-react";
import { useState } from "react";
import { format } from "date-fns";
import { useLocation } from "wouter";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";
import { useActiveCompany } from "@/hooks/use-active-company";
import { accountingKey, fetchAccounting } from "@/lib/accounting-query";
import { ALL_COST_CENTERS, CostCenterFilter } from "@/components/reports/cost-center-filter";

type FullLedgerEntry = {
  id: number;
  date: string;
  description: string;
  type: "DEBIT" | "CREDIT";
  amount: string;
  referenceType?: string;
  referenceId?: string;
  account: Account;
};

export default function GeneralLedgerPage() {
  const [, setLocation] = useLocation();
  const { activeCompany, activeCompanyId: companyId } = useActiveCompany();
  const currency = activeCompany?.currency || "USD";
  const [selectedAccountId, setSelectedAccountId] = useState<string>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedCostCenterId, setSelectedCostCenterId] = useState<string>(ALL_COST_CENTERS);
  const costCenterId = selectedCostCenterId !== ALL_COST_CENTERS ? Number(selectedCostCenterId) : undefined;

  const { data: accounts } = useQuery<Account[]>({
    queryKey: accountingKey("accounts", companyId),
    enabled: !!companyId,
    queryFn: () => fetchAccounting<Account[]>("/api/accounting/accounts"),
  });

  const { data: ledgerEntries, isLoading, isError, refetch } = useQuery<FullLedgerEntry[]>({
    queryKey: accountingKey("ledger", companyId, selectedAccountId, fromDate, toDate, selectedCostCenterId),
    enabled: !!companyId && !!selectedAccountId,
    queryFn: () =>
      fetchAccounting<FullLedgerEntry[]>("/api/accounting/ledger", {
        accountId: selectedAccountId,
        from: fromDate,
        to: toDate,
        ...(costCenterId ? { costCenterId } : {}),
      }),
  });
  const ledgerEntriesPage = useListPagination(ledgerEntries, [companyId, selectedAccountId, fromDate, toDate, selectedCostCenterId]);

  const totalDebit =
    ledgerEntries
      ?.filter((e) => e.type === "DEBIT")
      .reduce((sum, e) => sum + Number(e.amount), 0) || 0;
  const totalCredit =
    ledgerEntries
      ?.filter((e) => e.type === "CREDIT")
      .reduce((sum, e) => sum + Number(e.amount), 0) || 0;

  const openAccount = (accountId: number) =>
    setLocation(`/accounting/ledger/${accountId}`);

  return (
    <Layout hideHeaderTitle>
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shadow-sm">
              <Landmark className="h-6 w-6" />
            </div>
            <div className="flex flex-col">
              <h2 className="text-2xl font-bold text-slate-800 font-display tracking-tight">
                General Ledger
              </h2>
              <p className=" text-slate-500">
                Examine detailed transaction history for specific accounts.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
            <div className="w-full md:w-[300px]">
              <Select
                value={selectedAccountId}
                onValueChange={setSelectedAccountId}
              >
                <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200">
                  <SelectValue placeholder="Filter by Account..." />
                </SelectTrigger>
                <SelectContent className="rounded-xl border-slate-200 shadow-xl">
                  <SelectItem value="all" className="font-bold">
                    All Accounts
                  </SelectItem>
                  {accounts?.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id.toString()}>
                      {acc.code} - {acc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Cost Center
              </Label>
              <CostCenterFilter
                companyId={companyId}
                value={selectedCostCenterId}
                onChange={setSelectedCostCenterId}
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="ledger-from" className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  From
                </Label>
                <Input
                  id="ledger-from"
                  type="date"
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                  className="h-11 rounded-xl bg-white border-slate-200"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ledger-to" className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  To
                </Label>
                <Input
                  id="ledger-to"
                  type="date"
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                  className="h-11 rounded-xl bg-white border-slate-200"
                />
              </div>
              {(fromDate || toDate) && (
                <Button
                  variant="outline"
                  className="h-11 rounded-xl"
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="border-slate-200/60 shadow-sm rounded-2xl overflow-hidden bg-white">
            <CardContent className="p-6 flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
                <ArrowUpRight className="h-6 w-6" />
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Total Debits
                </span>
                <span className="text-2xl font-black text-slate-800 font-display">
                  {formatCurrency(totalDebit, currency)}
                </span>
              </div>
            </CardContent>
          </Card>
          <Card className="border-slate-200/60 shadow-sm rounded-2xl overflow-hidden bg-white">
            <CardContent className="p-6 flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100">
                <ArrowDownLeft className="h-6 w-6" />
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Total Credits
                </span>
                <span className="text-2xl font-black text-slate-800 font-display">
                  {formatCurrency(totalCredit, currency)}
                </span>
              </div>
            </CardContent>
          </Card>
          <Card className="border-slate-200/60 shadow-sm rounded-2xl overflow-hidden bg-white">
            <CardContent className="p-6 flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                <Landmark className="h-6 w-6" />
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Net Movement
                </span>
                <span className="text-2xl font-black text-slate-800 font-display">
                  {formatCurrency(totalDebit - totalCredit, currency)}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="border-slate-200/60 shadow-sm overflow-hidden rounded-2xl">
          <CardHeader className="bg-white border-b border-slate-100 px-6 py-5">
            <CardTitle className="text-lg font-bold text-slate-800 font-display">
              Ledger Movements
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto min-w-0">
            {isError && (
              <div className="flex items-center justify-between gap-4 px-6 py-3 border-b border-rose-100 bg-rose-50">
                <p className="text-sm font-semibold text-rose-700">
                  Could not load ledger movements.
                </p>
                <Button variant="outline" size="sm" className="shrink-0 rounded-lg" onClick={() => refetch()}>
                  Retry
                </Button>
              </div>
            )}
            <Table>
              <TableHeader className="bg-slate-50/50">
                <TableRow className="hover:bg-transparent border-slate-100">
                  <TableHead className="w-[120px] font-bold text-slate-500 uppercase text-[10px] tracking-widest pl-8">
                    Date
                  </TableHead>
                  <TableHead className="font-bold text-slate-500 uppercase text-[10px] tracking-widest">
                    Account
                  </TableHead>
                  <TableHead className="font-bold text-slate-500 uppercase text-[10px] tracking-widest">
                    Description / Narrative
                  </TableHead>
                  <TableHead className="text-right font-bold text-slate-500 uppercase text-[10px] tracking-widest">
                    Debit
                  </TableHead>
                  <TableHead className="text-right pr-8 font-bold text-slate-500 uppercase text-[10px] tracking-widest">
                    Credit
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i} className="animate-pulse border-slate-50">
                      <TableCell colSpan={5} className="h-16 bg-slate-50/20" />
                    </TableRow>
                  ))
                ) : !isError && ledgerEntries?.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="h-32 text-center text-slate-400 font-medium"
                    >
                      No ledger entries found for this selection.
                    </TableCell>
                  </TableRow>
                ) : (
                  ledgerEntriesPage.rows.map((entry) => (
                    <TableRow
                      key={entry.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Open ledger for account ${entry.account.code}`}
                      className="hover:bg-slate-50/50 border-slate-50 transition-colors cursor-pointer group"
                      onClick={() => openAccount(entry.account.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openAccount(entry.account.id);
                        }
                      }}
                    >
                      <TableCell className="text-slate-500 font-medium pl-8 ">
                        {format(new Date(entry.date), "dd MMM yyyy")}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 ">
                              {entry.account.code}
                            </span>
                            <ExternalLink className="h-3 w-3 text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                          <span className="text-[11px] text-slate-400 font-bold uppercase">
                            {entry.account.name}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-700 ">
                            {entry.description}
                          </span>
                          <span className="text-[11px] text-slate-400 font-medium">
                            Ref: {entry.referenceType || "-"}{" "}
                            {entry.referenceId || ""}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-bold text-slate-800 text-[14px]">
                        {entry.type === "DEBIT"
                          ? formatCurrency(Number(entry.amount), currency)
                          : "-"}
                      </TableCell>
                      <TableCell className="text-right pr-8 font-bold text-slate-800 text-[14px]">
                        {entry.type === "CREDIT"
                          ? formatCurrency(Number(entry.amount), currency)
                          : "-"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            <ListPagination {...ledgerEntriesPage.controls} />
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
