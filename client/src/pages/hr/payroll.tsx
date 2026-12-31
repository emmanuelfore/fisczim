import {overtimeRows,overtimeEntries,reviewRoster} from "@shared/payroll-inputs";
import {BankExportDialog} from "./bank-export-dialog";
import { ListPagination, useListPagination } from "@/components/hr/pagination";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { paymentLabels, paymentBadgeClasses } from "./run-payments";
import { downloadExcel } from "@/lib/export-utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { 
  FileSpreadsheet, 
  Plus, 
  ChevronRight,
  CheckCircle2,
  LockKeyhole,
  PlayCircle,
  Clock,
  Send,
  MoreHorizontal,
  ChevronDown,
  Undo2,
  BadgeDollarSign,
  Gift,
  XCircle
} from "lucide-react";
import { format } from "date-fns";
import { HRLayout } from "./layout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { Badge } from "@/components/ui/badge";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

import { LoadingRows } from "@/components/ui/page-skeleton";
import { displayCurrency, formatMoney } from "@shared/currency";
import { jurisdictionForCountry } from "@shared/statutory/jurisdictions";
import { currentPayPeriod } from "@shared/payroll-calendar";

// Intl throws on codes it doesn't know (ZWG), so payslips format through the shared table.
const money = (value: unknown, currency = "USD") => formatMoney(Number(value || 0), displayCurrency(currency));

export default function HRPayrollRuns() {
  const { user } = useAuth();
  const { activeCompanyId, activeCompany } = useActiveCompany(!!user, user?.id ?? null);
  const companyId = activeCompanyId ?? null;
  const [bankRun,setBankRun]=useState<number|null>(null);
  // Which currencies a run can be paid in is the company's jurisdiction, not a
  // list baked into this page - the server rejects anything else.
  const jurisdiction = jurisdictionForCountry(activeCompany?.country);
  const runCurrencies = jurisdiction.currencies;
  const { toast } = useToast();
  // The run route answers 403 for these anyway; hiding the buttons keeps a viewer
  // from clicking their way to an error they cannot act on.
  const { can } = usePermissions();
  const canRunPayroll = can("payroll.write");
  const {data:access}=useQuery<{bank:boolean;approve:boolean;export:boolean}>({
    queryKey:["/api/companies/"+companyId+"/payroll/controls/access"],enabled:!!companyId,staleTime:0
  });
  const canApprovePayroll = can("payroll.approve");

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    periodStart: format(new Date(), "yyyy-MM-01"),
    periodEnd: format(new Date(), "yyyy-MM-28"),
    payFrequency: "MONTHLY",
    currency: jurisdiction.currencies[0] ?? "USD",
    exchangeRate: "", splitUsdPercent: "",
    runType: "REGULAR" as "REGULAR" | "BONUS",
    prorate: true,
    prorationBasis: "CALENDAR_DAYS" as "CALENDAR_DAYS" | "WORKING_DAYS" | "PAYABLE_DAYS" | "HOURS_WORKED",
    bonuses: {} as Record<number, number>,
  });

  // New runs start from the company's payroll calendar; the user can still edit
  // the dates/frequency in the dialog for off-cycle or bonus runs.
  const { data: payrollSettings } = useQuery<any>({
    queryKey: [`/api/companies/${companyId}/payroll/settings`],
    enabled: !!companyId,
  });

  useEffect(() => {
    if (!isAddModalOpen || !payrollSettings) return;
    const period = currentPayPeriod(payrollSettings);
    setFormData((f) => ({
      ...f,
      payFrequency: payrollSettings.defaultPayFrequency || f.payFrequency,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
    }));
  }, [isAddModalOpen, payrollSettings]);

  const { data: runs = [] as any[], isLoading } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/payroll/runs`],
    enabled: !!companyId,
  });
  const [, navigate] = useLocation();
  const [paymentFilter, setPaymentFilter] = useState("all");
  const filteredRuns = runs.filter(run => paymentFilter === "all" || run.paymentStatus === paymentFilter);
  const runsPage = useListPagination(filteredRuns, [companyId, paymentFilter]);

  const { data: activeEmployees = [] as any[] } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/payroll/employees`],
    enabled: !!companyId && isAddModalOpen,
  });

  const { data: pendingSalaryChanges = [] as any[] } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/payroll/salary-changes/pending`],
    enabled: !!companyId,
  });

  const createRunMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/runs`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/runs`] });
      queryClient.invalidateQueries({ queryKey: ["pending-payroll-runs", companyId] });
      queryClient.invalidateQueries({ queryKey: ["payroll-notifications", companyId] });
      setIsAddModalOpen(false);
      toast({ title: "Payroll run created successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to create payroll run", description: error.message, variant: "destructive" });
    }
  });

  const submitRunMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/runs/${id}/submit-for-approval`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/runs`] });
      queryClient.invalidateQueries({ queryKey: ["pending-payroll-runs", companyId] });
      queryClient.invalidateQueries({ queryKey: ["payroll-notifications", companyId] });
      toast({ title: "Run Submitted", description: "Payroll run submitted for approval." });
    },
    onError: (error: any) => {
      toast({ title: "Submission Failed", description: error.message, variant: "destructive" });
    }
  });

  const approveRunMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/runs/${id}/approve`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/runs`] });
      queryClient.invalidateQueries({ queryKey: ["pending-payroll-runs", companyId] });
      queryClient.invalidateQueries({ queryKey: ["payroll-notifications", companyId] });
      toast({ title: "Run Approved", description: "Payroll run approved successfully." });
    },
    onError: (error: any) => {
      toast({ title: "Approval Failed", description: error.message, variant: "destructive" });
    }
  });

  const lockRunMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/runs/${id}/lock`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/runs`] });
      queryClient.invalidateQueries({ queryKey: ["pending-payroll-runs", companyId] });
      queryClient.invalidateQueries({ queryKey: ["payroll-notifications", companyId] });
      toast({ title: "Lock requested", description: "Post the draft in Accounting to finish locking payroll." });
    },
    onError: (error: any) => {
      toast({ title: "Locking Failed", description: error.message, variant: "destructive" });
    }
  });

  const reverseRunMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/runs/${id}/reverse`);
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/runs`] });
      queryClient.invalidateQueries({ queryKey: ["pending-payroll-runs", companyId] });
      queryClient.invalidateQueries({ queryKey: ["payroll-notifications", companyId] });
      toast({ title: "Reversal requested", description: data.message || "Check Accounting for the reversal journal." });
    },
    onError: (error: any) => {
      toast({ title: "Reversal Failed", description: error.message, variant: "destructive" });
    }
  });

  const salaryApproveMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/salary-changes/${id}/approve`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/salary-changes/pending`] });
      toast({ title: "Salary change approved and applied to contract" });
    },
    onError: (error: any) => {
      toast({ title: "Approval Failed", description: error.message, variant: "destructive" });
    }
  });

  const salaryRejectMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/salary-changes/${id}/reject`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/companies/${companyId}/payroll/salary-changes/pending`] });
      toast({ title: "Salary change rejected" });
    },
    onError: (error: any) => {
      toast({ title: "Rejection Failed", description: error.message, variant: "destructive" });
    }
  });

  const [raw,setRaw]=useState("");
  useEffect(()=>{if(!isAddModalOpen)setRaw("")},[isAddModalOpen,companyId]);
  const review=reviewRoster(activeEmployees,formData);
  const included=review.filter(e=>!e.reason);
  const regular=formData.runType==="REGULAR";
  const entered=raw.trim().split(/\r?\n/).filter(Boolean).map(line=>{
    const [number,date,hours,rate,factor,...extra]=line.split(/[,\t]/).map(v=>v.trim());
    return {number,date,hours:Number(hours),rate:Number(rate),factor:extra.length?0:Number(factor)}
  });
  const checked=overtimeRows.safeParse(entered);
  let problem="",preview:ReturnType<typeof overtimeEntries>=[];
  if(regular&&raw.trim()){
    if(!checked.success)problem="Check overtime row "+(Number(checked.error.issues[0].path[0])+1)+". Enter all five values.";
    else try{preview=overtimeEntries(checked.data,formData.periodStart,formData.periodEnd);
      if(preview.some(r=>!included.some(e=>r.number===e.number)))problem="Some staff numbers are not in this roster.";
    }catch(err:any){problem=err.message}
  }
  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: any = {
      ...formData,
      exchangeRate: ["ZiG","ZIG","SPLIT"].includes(formData.currency) ? formData.exchangeRate : undefined,
      splitUsdPercent: formData.currency==="SPLIT" && formData.splitUsdPercent ? Number(formData.splitUsdPercent) : undefined,
      bonuses: formData.runType === "BONUS"
        ? Object.entries(formData.bonuses).filter(([, v]) => v > 0).map(([employeeId, amount]) => ({ employeeId: Number(employeeId), amount }))
        : undefined,
    };
    if (regular) {
      if(problem||!included.length)return;
      delete payload.bonuses;
      payload.employeeIds=included.map(e=>e.id);
      if(checked.success&&checked.data.length)payload.overtime=checked.data;
    }
    createRunMutation.mutate(payload);
  };

  return (
    <HRLayout>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Payroll Processing
            </h1>
            <p className="text-muted-foreground mt-1">
              Process monthly cycles, review worksheets, and disburse payments.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/hr/reports"><Button variant="outline" size="sm">Salary register</Button></Link>
              <Link href="/hr/reports/zimra"><Button variant="outline" size="sm">Statutory reports</Button></Link>
              <Link href="/hr/reports/remittances"><Button variant="outline" size="sm">Remittances</Button></Link>
            </div>
          </div>
          
          {canRunPayroll && (
          <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
            <DialogTrigger asChild>
              <Button className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-md transition-all gap-2">
                <Plus className="h-4 w-4" />
                New Payroll Run
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[530px]">
              <DialogHeader>
                <DialogTitle>New Payroll Run</DialogTitle>
                <DialogDescription>
                  Start a new payroll cycle for the specified period.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreate} className="space-y-4 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Period Start</Label>
                    <Input type="date" required value={formData.periodStart} onChange={(e) => setFormData({...formData, periodStart: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <Label>Period End</Label>
                    <Input type="date" required value={formData.periodEnd} onChange={(e) => setFormData({...formData, periodEnd: e.target.value})} />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Frequency</Label>
                    <Select value={formData.payFrequency} onValueChange={(v) => setFormData({...formData, payFrequency: v})}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MONTHLY">Monthly</SelectItem>
                        <SelectItem value="WEEKLY">Weekly</SelectItem>
                        <SelectItem value="FORTNIGHTLY">Fortnightly</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Currency</Label>
                    <Select value={formData.currency} onValueChange={(v) => {
                      const lastFx = (runs || []).find((r: any) => Number(r.exchangeRate) > 0)?.exchangeRate;
                      const prefillFx = ["ZiG", "ZIG", "SPLIT"].includes(v) && lastFx ? String(lastFx) : "";
                      setFormData({...formData, currency: v, exchangeRate: prefillFx, splitUsdPercent: ""});
                    }}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {runCurrencies.map((code) => (
                          <SelectItem key={code} value={code}>
                            {code === "SPLIT" ? "SPLIT (USD/ZiG)" : code}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {["ZiG","ZIG","SPLIT"].includes(formData.currency) && <div className="grid gap-3 rounded-xl border p-4">
                  <label className="text-sm font-medium">ZiG per 1 USD
                    <Input required type="number" step="0.000001" min="0.000001" max="9999.999999" placeholder="Enter the rate for this run" value={formData.exchangeRate} onChange={e=>setFormData({...formData,exchangeRate:e.target.value})}/>
                  </label>
                  {formData.currency==="SPLIT" && <label className="text-sm font-medium">USD share for this run (%)
                    <Input type="number" min="0.01" max="99.99" step="0.01" placeholder="Use split contracts only" value={formData.splitUsdPercent} onChange={e=>setFormData({...formData,splitUsdPercent:e.target.value})}/>
                    <span className="text-xs text-muted-foreground">{formData.splitUsdPercent ? "Includes USD and split contracts. ZiG share "+(100-Number(formData.splitUsdPercent)).toFixed(2)+"%. Contracts stay unchanged." : "Leave blank for contract percentages. Enter a share to include USD contracts too."}</span>
                  </label>}
                </div>}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Run Type</Label>
                    <Select value={formData.runType} onValueChange={(v) => setFormData({...formData, runType: v as any, bonuses: {}})}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="REGULAR">Regular Salary</SelectItem>
                        <SelectItem value="BONUS">Bonus / 13th Cheque</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {formData.runType === "REGULAR" && (
                    <div className="space-y-2">
                      <Label>Proration</Label>
                      <label className="flex items-center gap-2 rounded-md border border-slate-200 dark:border-slate-800 px-3 py-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.prorate}
                          onChange={(e) => setFormData({ ...formData, prorate: e.target.checked })}
                          className="h-4 w-4 accent-blue-600"
                        />
                        <span className="text-sm text-slate-600 dark:text-slate-300">Prorate mid-period joins / leavers</span>
                      </label>
                      {formData.prorate && (
                        <Select value={formData.prorationBasis} onValueChange={(v) => setFormData({ ...formData, prorationBasis: v as any })}>
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="CALENDAR_DAYS">Calendar days</SelectItem>
                            <SelectItem value="WORKING_DAYS">Working days (Mon–Fri)</SelectItem>
                            <SelectItem value="PAYABLE_DAYS">Payable days</SelectItem>
                            <SelectItem value="HOURS_WORKED">Hours worked</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  )}
                </div>

                {formData.runType === "BONUS" && (
                  <div className="space-y-2 max-h-56 overflow-y-auto rounded-md border border-slate-200 dark:border-slate-800 p-3">
                    <div className="text-xs font-semibold text-slate-500 uppercase">
                      {jurisdiction.countryCode === "ZW"
                        ? "13th Cheque / Bonus Amounts (tax-free up to $400/yr per Finance Act)"
                        : "13th Cheque / Bonus Amounts"}
                    </div>
                    {activeEmployees.filter((emp: any) => emp.contracts?.[0]).map((emp: any) => (
                      <div key={emp.id} className="flex items-center gap-2">
                        <span className="flex-1 truncate text-sm text-slate-700 dark:text-slate-300">
                          {emp.firstName} {emp.lastName}
                        </span>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          className="h-8 w-28"
                          value={formData.bonuses[emp.id] ?? ""}
                          onChange={(e) => setFormData({
                            ...formData,
                            bonuses: { ...formData.bonuses, [emp.id]: parseFloat(e.target.value) || 0 },
                          })}
                        />
                      </div>
                    ))}
                    {activeEmployees.length === 0 && (
                      <p className="text-xs text-slate-400">No employees with active contracts found.</p>
                    )}
                  </div>
                )}
                {regular&&<>
                  <details className="rounded-lg border p-3 text-sm"><summary className="cursor-pointer font-medium">Review roster · {included.length} included · {review.length-included.length} excluded</summary>
                  <div className="max-h-48 overflow-auto">{review.map(e=><div className="flex justify-between border-b py-2" key={e.id}><span>{e.number} · {e.name}</span><span>{e.reason||"Included"}</span></div>)}</div></details>
                  <details className="rounded-lg border p-3 text-sm"><summary className="cursor-pointer font-medium">Overtime · {preview.length} rows · {preview.reduce((n,r)=>n+r.amount,0).toFixed(2)} {formData.currency==="SPLIT"?"USD":formData.currency}</summary>
                  <p className="my-2">Paste spreadsheet rows without headings. Employee number, date, hours, hourly rate, multiplier. One taxable entry per employee per day.</p>
                  <textarea aria-label="Overtime rows" className="w-full rounded border p-2" placeholder={"DEMO-001,"+formData.periodStart+",4,6.25,1.5"} value={raw} onChange={e=>setRaw(e.target.value)}/>
                  {preview.slice(0,10).map(r=><p key={r.number+r.date}>{r.number} · {r.date} · {r.hours}h × {r.rate} × {r.factor} = {r.amount.toFixed(2)}</p>)}</details>
                  {problem&&<p role="alert" className="text-red-700">{problem}</p>}</>}
                <Button type="submit" className="w-full bg-[#702261] hover:bg-purple-950" disabled={createRunMutation.isPending||(regular&&(!!problem||!included.length))}>
                  {createRunMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Create Payroll Run"}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
          )}
        </div>

        {pendingSalaryChanges.length > 0 && (
          <Card className="border-amber-200/70 dark:border-amber-900/40 shadow-sm bg-amber-50/40 dark:bg-amber-950/20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <BadgeDollarSign className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                  Pending Salary Changes ({pendingSalaryChanges.length})
                </h2>
              </div>
              <div className="space-y-2">
                {pendingSalaryChanges.map((change: any) => (
                  <div key={change.id} className="flex items-center gap-3 rounded-md border border-amber-200/70 dark:border-amber-900/40 bg-white/60 dark:bg-slate-900/40 px-3 py-2">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {change.employee?.firstName} {change.employee?.lastName}
                        <span className="text-slate-400 font-normal"> · {change.employee?.employeeNumber}</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {money(change.previousBaseSalary, change.currency)} → <span className="font-semibold text-emerald-600 dark:text-emerald-400">{money(change.newBaseSalary, change.currency)}</span>
                        {" "}{change.payFrequency} · effective {change.effectiveDate} · {change.reason}
                      </div>
                    </div>
                    {canApprovePayroll && (
                      <>
                        <Button size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white gap-1" onClick={() => salaryApproveMutation.mutate(change.id)}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button size="sm" variant="outline" className="h-8 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900 gap-1" onClick={() => salaryRejectMutation.mutate(change.id)}>
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </Button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="border-slate-200/60 shadow-sm bg-white/50 dark:bg-slate-950/50 backdrop-blur-sm">
          <CardContent className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <h2 className="font-semibold">Payroll runs</h2>
              <label className="flex items-center gap-2 text-sm">
                Bank status
                <select className="rounded-md border bg-background p-2" value={paymentFilter}
                  onChange={event => setPaymentFilter(event.target.value)}>
                  <option value="all">All runs</option>
                  {Object.entries(paymentLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            </div>
            <div className="relative w-full overflow-auto">
              <Table>
                <TableHeader className="bg-slate-50 dark:bg-slate-900/50">
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Period</TableHead>
<TableHead className="hidden md:table-cell">Currency</TableHead>
                    <TableHead className="text-right">Total Net</TableHead>
                    <TableHead className="hidden md:table-cell text-right">Deductions</TableHead>
                    <TableHead>Run status</TableHead>
                    <TableHead>Bank status</TableHead>
<TableHead className="sticky right-0 bg-background text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-48 text-center">
                        <LoadingRows rows={4} />
                      </TableCell>
                    </TableRow>
                  ) : filteredRuns.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-48 text-center text-slate-500">
                        <FileSpreadsheet className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                        {runs.length ? "No runs match this bank status." : "No payroll runs found. Start a new processing cycle."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    runsPage.rows.map((run: any) => (
                      <TableRow key={run.id}
                        onClick={event => {
                          if (event.target instanceof Element && event.target.closest("a,button,[role=menuitem],[data-run-actions]")) return;
                          navigate(`/hr/payroll/${run.id}/report`);
                        }}
                        className="cursor-pointer group hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                        <TableCell className="font-medium text-slate-900 dark:text-slate-100">
                          <Link className="hover:underline focus-visible:underline" href={`/hr/payroll/${run.id}/report`}>
                            {format(new Date(run.periodStart), "MMM d")} – {format(new Date(run.periodEnd), "MMM d, yyyy")}
                            <span className="block text-xs text-muted-foreground">Run #{run.id}</span>
                          </Link>
                        </TableCell>
<TableCell className="hidden md:table-cell">
                          <Badge variant="outline" className="text-xs font-mono">
                            {run.currency}
                          </Badge>
                          {run.runType === "BONUS" && (
                            <Badge className="ml-1 bg-purple-100 text-purple-700 hover:bg-purple-100 dark:bg-purple-900/40 dark:text-purple-400">
                              <Gift className="h-3 w-3 mr-1" /> 13th Cheque
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-medium text-emerald-600 dark:text-emerald-400">
                          {money(run.totalNet, run.currency)}
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-right text-rose-600 dark:text-rose-400 text-sm">
                          {money(run.totalDeductions, run.currency)}
                        </TableCell>
                        <TableCell>
                          <Badge 
                            variant="secondary"
                            className={
                              run.status === "LOCKED" ? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400"
                              : run.status === "APPROVED" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                              : run.status === "PENDING_APPROVAL" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                              : run.status === "REVERSED" ? "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400"
                              : "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
                            }
                          >
                            {run.status === "LOCKED" && <LockKeyhole className="h-3 w-3 mr-1" />}
                            {run.status === "APPROVED" && <CheckCircle2 className="h-3 w-3 mr-1" />}
                            {run.status === "PENDING_APPROVAL" && <Clock className="h-3 w-3 mr-1" />}
                            {run.status === "DRAFT" && <PlayCircle className="h-3 w-3 mr-1" />}
                            {run.status === "REVERSED" && <XCircle className="h-3 w-3 mr-1" />}
{run.status==="PENDING_APPROVAL"?"Awaiting approval":run.status==="PENDING_GL"?"Awaiting GL posting":run.status==="PENDING_GL_REVERSAL"?"Awaiting reversal":run.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {run.paymentStatus ? (
                            <div className="flex flex-col items-start gap-0.5">
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${paymentBadgeClasses[run.paymentStatus] ?? "bg-slate-100 text-slate-700 border-slate-200"}`}
                              >
                                {paymentLabels[run.paymentStatus] ?? "Check payments"}
                              </span>
                              {run.payoutMeta?.bankReference && (
                                <span className="font-mono text-[10px] text-slate-500">
                                  Ref: {run.payoutMeta.bankReference}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-500">
                              {run.status === "REVERSED" ? "Reversed" : "Pending lock"}
                            </span>
                          )}
                        </TableCell>
<TableCell data-run-actions className="sticky right-0 bg-background text-right">
<DropdownMenu><DropdownMenuTrigger asChild>
<Button variant="outline" size="sm" aria-label={"Actions for run "+run.id}>Actions <ChevronDown className="ml-1 h-3 w-3"/></Button>
</DropdownMenuTrigger><DropdownMenuContent align="end" className="min-w-52">
<DropdownMenuItem asChild><Link href={`/hr/payroll/${run.id}/report`}>Open payroll</Link></DropdownMenuItem>
{access?.bank && run.status === "LOCKED" && <DropdownMenuItem asChild>
  <Link href={`/hr/payroll/${run.id}/report?tab=payments`}>Payments</Link>
</DropdownMenuItem>}
<DropdownMenuItem asChild><Link href={`/hr/payroll/${run.id}/payslips`}>View & print payslips</Link></DropdownMenuItem>
<DropdownMenuItem disabled={!access?.bank||!["APPROVED","PENDING_GL","LOCKED"].includes(run.status)} onSelect={()=>setBankRun(run.id)}>Bank file…</DropdownMenuItem>
<div className="my-1 border-t"/>
                                {run.status === "DRAFT" && canRunPayroll && (
                                  <DropdownMenuItem onClick={() => submitRunMutation.mutate(run.id)}>
                                    <Send className="mr-2 h-4 w-4 text-amber-500" />
                                    Submit for Approval
                                  </DropdownMenuItem>
                                )}
                                {run.status === "PENDING_APPROVAL" && canApprovePayroll && (
                                  <DropdownMenuItem disabled={run.preparedByMe&&!payrollSettings?.allowRunSelfApproval} onClick={() => {if(!run.preparedByMe||confirm("Approve your own payroll run? This exception will be recorded."))approveRunMutation.mutate(run.id)}}>
                                    <CheckCircle2 className="mr-2 h-4 w-4 text-emerald-500" />
                                    {run.preparedByMe?(payrollSettings?.allowRunSelfApproval?"Approve own run":"Different approver required"):"Approve run"}
                                  </DropdownMenuItem>
                                )}
                                {run.status === "APPROVED" && canApprovePayroll && (
                                  <DropdownMenuItem onClick={() => {if(confirm("Request a lock for this run? Accounting must post the draft journal to complete the lock."))lockRunMutation.mutate(run.id)}}>
                                    <LockKeyhole className="mr-2 h-4 w-4 text-slate-500" />
                                    Request payroll lock
                                  </DropdownMenuItem>
                                )}
                                {run.status === "LOCKED" && canApprovePayroll && (
                                  <DropdownMenuItem
                                    onClick={() => {
                                      if (window.confirm(`Reverse run #${run.id}? This requests a reversing journal for Accounting review.`)) {
                                        reverseRunMutation.mutate(run.id);
                                      }
                                    }}
                                    className="text-rose-600 dark:text-rose-400"
                                  >
                                    <Undo2 className="mr-2 h-4 w-4" />
                                    Reverse Run
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>


                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            <ListPagination {...runsPage.controls} />
          </CardContent>
{bankRun && companyId && <BankExportDialog run={bankRun} currency={runs?.find((r: any) => r.id === bankRun)?.currency} companyId={companyId} onClose={()=>setBankRun(null)}/>}
        </Card>
      </div>
    </HRLayout>
  );
}
