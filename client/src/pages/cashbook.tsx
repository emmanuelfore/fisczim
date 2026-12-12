import { ListPagination, useListPagination } from "@/components/ui/list-pagination";
import { useState } from "react";
import { Layout } from "@/components/layout";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { usePermissions } from "@/hooks/use-permissions";
import { useActiveCompanyDetails } from "@/hooks/use-active-company";
import { isCashbookAccount } from "@shared/accounting-defaults";
import { baseCurrencyOf } from "@shared/currency";
import type { Account } from "@shared/schema";
import { format } from "date-fns";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRightLeft,
  DollarSign,
  Wallet,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/queryClient";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

type CashbookLine = {
  id: number;
  account: Account;
  date: string;
  description: string;
  referenceId: string | null;
  referenceType: string | null;
  type: "DEBIT" | "CREDIT";
  amount: string;
  baseAmount: string | null;
  currency: string | null;
};

const debitAmount = (entry: CashbookLine) =>
  entry.type === "DEBIT" ? Number(entry.amount) : 0;
const creditAmount = (entry: CashbookLine) =>
  entry.type === "CREDIT" ? Number(entry.amount) : 0;

export default function CashbookPage() {
  const [selectedAccountId, setSelectedAccountId] = useState<string>("all");
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [transferData, setTransferData] = useState({
    fromAccountId: "",
    toAccountId: "",
    amount: "",
    reference: "",
    notes: "",
  });

  const { toast } = useToast();
  const { can } = usePermissions();
  const queryClient = useQueryClient();
  const { activeCompany, activeCompanyId, isLoading: isCompanyLoading } = useActiveCompanyDetails();
  const companyId = activeCompanyId || 0;
  const currency = baseCurrencyOf(activeCompany);
  const isCreditSales = selectedAccountId === "credit-sales";
  const showBalance = !isCreditSales && selectedAccountId !== "all";

  const { data: accounts } = useQuery<Account[]>({
    queryKey: ["/api/accounting/accounts", { companyId }],
    enabled: !!companyId,
    queryFn: async () => {
      const res = await apiFetch(`/api/accounting/accounts`);
      if (!res.ok) throw new Error("Failed to load accounts");
      return res.json();
    },
  });

  const cashAccounts = accounts?.filter((account) => isCashbookAccount(account, activeCompany?.accountingSettings)) || [];

  const { data: ledgerEntries, isLoading, isError, refetch } = useQuery<CashbookLine[]>({
    queryKey: ["/api/accounting/ledger", { accountId: selectedAccountId, companyId }],
    enabled: !!companyId && !!selectedAccountId,
    queryFn: async () => {
      const scope = isCreditSales ? "credit-sales" : "cashbook";
      const accountId = isCreditSales ? "all" : selectedAccountId;
      const res = await apiFetch(`/api/accounting/ledger?scope=${scope}&accountId=${encodeURIComponent(accountId)}`);
      if (!res.ok) throw new Error("Failed to load ledger entries");
      return res.json();
    },
  });

  const transferMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", "/api/accounting/transfer", {
        ...data,
        amount: Number(data.amount),
        currency,
      });
      return res.json();
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Funds transferred successfully.",
      });
      setIsTransferOpen(false);
      setTransferData({
        fromAccountId: "",
        toAccountId: "",
        amount: "",
        reference: "",
        notes: "",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/accounting/ledger"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounting/reconciliation/ledger"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounting/accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounting/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounting/trial-balance"] });
    },
    onError: (err: any) => {
      toast({
        title: "Error",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  let moneyIn = 0;
  let moneyOut = 0;
  let runningBalance = 0;
  const entriesWithBalance = ledgerEntries?.map((entry) => {
    const baseAmount = Number(entry.baseAmount ?? entry.amount);
    if (entry.type === "DEBIT") moneyIn += baseAmount;
    else moneyOut += baseAmount;
    runningBalance = moneyIn - moneyOut;
    return { ...entry, runningBalance };
  });
  const entriesWithBalancePage = useListPagination(entriesWithBalance, [companyId, selectedAccountId]);

  return (
    <Layout hideHeaderTitle>
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 shrink-0 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold font-display text-slate-800">
                Cashbook & Banks
              </h1>
              <p className=" text-slate-500">
                Monitor cash flows and bank accounts
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full md:w-auto">
            <Select
              value={selectedAccountId}
              onValueChange={setSelectedAccountId}
            >
              <SelectTrigger className="w-full sm:w-[200px] h-11 rounded-xl">
                <SelectValue placeholder="Select Account" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Cash &amp; Bank Accounts</SelectItem>
                <SelectItem value="credit-sales">Credit Sales</SelectItem>
                {cashAccounts?.map((acc) => (
                  <SelectItem key={acc.id} value={acc.id.toString()}>
                    {acc.code} - {acc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Dialog open={isTransferOpen} onOpenChange={setIsTransferOpen}>
              <DialogTrigger asChild>
                <Button disabled={!can("accounting.cashbook")} className="w-full sm:w-auto h-11 px-6 rounded-xl font-bold bg-primary hover:bg-primary/90 text-white flex items-center justify-center gap-2">
                  <ArrowRightLeft className="h-4 w-4" />
                  <span>Funds Transfer</span>
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Transfer Funds</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>From Account</Label>
                      <Select
                        value={transferData.fromAccountId}
                        onValueChange={(v) =>
                          setTransferData((p) => ({ ...p, fromAccountId: v }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Source" />
                        </SelectTrigger>
                        <SelectContent>
                          {cashAccounts?.map((acc) => (
                            <SelectItem key={acc.id} value={acc.id.toString()}>
                              {acc.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>To Account</Label>
                      <Select
                        value={transferData.toAccountId}
                        onValueChange={(v) =>
                          setTransferData((p) => ({ ...p, toAccountId: v }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Destination" />
                        </SelectTrigger>
                        <SelectContent>
                          {cashAccounts?.map((acc) => (
                            <SelectItem key={acc.id} value={acc.id.toString()}>
                              {acc.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Amount</Label>
                    <Input
                      type="number"
                      placeholder="0.00"
                      value={transferData.amount}
                      onChange={(e) =>
                        setTransferData((p) => ({
                          ...p,
                          amount: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Reference</Label>
                    <Input
                      placeholder="e.g. TRF-1029"
                      value={transferData.reference}
                      onChange={(e) =>
                        setTransferData((p) => ({
                          ...p,
                          reference: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      variant="outline"
                      onClick={() => setIsTransferOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      onClick={() => transferMutation.mutate(transferData)}
                      disabled={
                        transferMutation.isPending ||
                        !transferData.amount ||
                        !transferData.fromAccountId ||
                        !transferData.toAccountId
                      }
                    >
                      {transferMutation.isPending
                        ? "Processing..."
                        : "Transfer"}
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {!isCreditSales && <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="rounded-2xl border-slate-200">
            <CardContent className="p-6">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center">
                  <ArrowDownLeft className="w-5 h-5 text-emerald-600" />
                </div>
                <p className=" font-bold text-slate-500 uppercase">Money In</p>
              </div>
              <p className="text-3xl font-black text-slate-900 mt-4">
                {formatCurrency(moneyIn, currency)}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-slate-200">
            <CardContent className="p-6">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-full bg-rose-100 flex items-center justify-center">
                  <ArrowUpRight className="w-5 h-5 text-rose-600" />
                </div>
                <p className=" font-bold text-slate-500 uppercase">Money Out</p>
              </div>
              <p className="text-3xl font-black text-slate-900 mt-4">
                {formatCurrency(moneyOut, currency)}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-slate-200 bg-primary text-white">
            <CardContent className="p-6">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                  <DollarSign className="w-5 h-5 text-white" />
                </div>
                <p className=" font-bold text-primary-foreground/80 uppercase">
                  Net Balance
                </p>
              </div>
              <p className="text-3xl font-black text-white mt-4">
                {formatCurrency(runningBalance, currency)}
              </p>
            </CardContent>
          </Card>
        </div>}

        <Card className="rounded-2xl border-slate-200">
          <CardHeader>
            <CardTitle className="text-lg">{isCreditSales ? "Credit Sales" : "Transaction History"}</CardTitle>
            <CardDescription>
              {isCreditSales
                ? "Sales invoices and credit notes posted to customer receivables."
                : "Cash and bank ledger entries, including sales, receipts, payments, and transfers."}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {isError && (
              <div className="flex items-center justify-between gap-4 px-6 py-3 border-b border-rose-100 bg-rose-50">
                <p className="text-sm font-semibold text-rose-700">
                  Could not load transactions.
                </p>
                <Button variant="outline" size="sm" className="shrink-0 rounded-lg" onClick={() => refetch()}>
                  Retry
                </Button>
              </div>
            )}
            <Table>
              <TableHeader className="bg-slate-50/50">
                <TableRow>
                  <TableHead className="pl-6 w-[140px]">Date</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right text-emerald-600">
                    {isCreditSales ? "Receivables (Dr)" : "Money In (Dr)"}
                  </TableHead>
                  <TableHead className="text-right text-rose-600">
                    {isCreditSales ? "Receivables (Cr)" : "Money Out (Cr)"}
                  </TableHead>
                  {showBalance && (
                    <TableHead className="text-right pr-6">Balance</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {isCompanyLoading || isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i} className="animate-pulse">
                      <TableCell
                        colSpan={showBalance ? 7 : 6}
                        className="h-16 bg-slate-50/20"
                      />
                    </TableRow>
                  ))
                ) : entriesWithBalance?.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={showBalance ? 7 : 6}
                      className="h-32 text-center text-slate-400"
                    >
                      No transactions found.
                    </TableCell>
                  </TableRow>
                ) : (
                  entriesWithBalancePage.rows.map((entry, index) => (
                    <TableRow
                      key={index}
                      className="hover:bg-slate-50 border-slate-100"
                    >
                      <TableCell className="pl-6  font-medium text-slate-600">
                        {format(new Date(entry.date), "dd MMM yyyy")}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {entry.referenceId || entry.referenceType || "-"}
                      </TableCell>
                      <TableCell>{entry.account.code} - {entry.account.name}</TableCell>
                      <TableCell className=" text-slate-700">
                        {entry.description}
                      </TableCell>
                      <TableCell className="text-right font-bold text-emerald-600">
                        {debitAmount(entry) > 0
                          ? formatCurrency(debitAmount(entry), entry.currency || currency)
                          : "-"}
                      </TableCell>
                      <TableCell className="text-right font-bold text-rose-600">
                        {creditAmount(entry) > 0
                          ? formatCurrency(creditAmount(entry), entry.currency || currency)
                          : "-"}
                      </TableCell>
                      {showBalance && (
                        <TableCell className="text-right pr-6 font-bold text-slate-900">
                          {formatCurrency(entry.runningBalance, currency)}
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            <ListPagination {...entriesWithBalancePage.controls} />
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
