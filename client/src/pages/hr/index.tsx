import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useState } from "react";
import {PagedRows} from "@/components/hr/pagination";
import { isHrOnly } from "@/lib/product-scope";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { HRLayout } from "@/pages/hr/layout";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import { Users, FileSpreadsheet, CalendarCheck, Banknote, Building2, AlertCircle, ChevronRight, CalendarClock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadingRows } from "@/components/ui/page-skeleton";
import { displayCurrency, formatMoney } from "@shared/currency";
import { usePendingPayrollRuns } from "@/hooks/use-payroll-notifications";

const RUN_STATUS: Record<string, { label: string; className: string }> = {
  DRAFT: { label: "Draft", className: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  REVIEW: { label: "Review", className: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400" },
  APPROVED: { label: "Approved", className: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400" },
  LOCKED: { label: "Locked", className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400" },
  REVERSED: { label: "Reversed", className: "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-400" },
};

export default function HRDashboard() {
  const { user } = useAuth();
  const { activeCompanyId: companyId, activeCompany } = useActiveCompany(!!user, user?.id ?? null);

  const { data, isLoading } = useQuery<any>({
    queryKey: [`/api/companies/${companyId}/payroll/dashboard`],
    enabled: !!companyId,
  });

  const { data: pendingRuns, isLoading: pendingRunsLoading, isError: pendingRunsError } = usePendingPayrollRuns();
  const [offboardOpen, setOffboardOpen] = useState(false);
  const [obName, setObName] = useState("");
  const [obMonthlySalary, setObMonthlySalary] = useState("1000");
  const [obDaysWorked, setObDaysWorked] = useState("15");
  const [obMonthDays, setObMonthDays] = useState("22");
  const [obLeaveDays, setObLeaveDays] = useState("10");
  const [obNoticeMonths, setObNoticeMonths] = useState("1");
  const [obLoanBalance, setObLoanBalance] = useState("0");
  const obSal = Math.max(0, Number(obMonthlySalary) || 0);
  const obProRata = (obSal / Math.max(1, Number(obMonthDays) || 22)) * Math.max(0, Number(obDaysWorked) || 0);
  const obLeavePay = (obSal / 22) * Math.max(0, Number(obLeaveDays) || 0);
  const obNoticePay = obSal * Math.max(0, Number(obNoticeMonths) || 0);
  const obGrossFinal = obProRata + obLeavePay + obNoticePay;
  const obNetBeforeTax = Math.max(0, obGrossFinal - Math.max(0, Number(obLoanBalance) || 0));


  // Year totals are reported per currency; the headline is the one the company books.
  const companyCurrency = displayCurrency(activeCompany?.currency);
  const yearCurrency = data?.yearTotals?.currency ?? companyCurrency;
  const fmt = (v: any) => formatMoney(v, yearCurrency);
  const runFmt = (v: any, currency: any) => formatMoney(v, displayCurrency(currency || companyCurrency));
  const otherYearCurrencies: any[] = (data?.yearTotalsByCurrency ?? []).filter(
    (t: any) => t.currency !== yearCurrency,
  );

  const latest = data?.latestRun;
  const statusMeta = latest ? RUN_STATUS[latest.status] || { label: latest.status, className: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" } : null;

  return (
    <HRLayout>
      <div className="space-y-6">
        {!isHrOnly && (
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">HR Dashboard</h1>
            <p className="text-muted-foreground">See your people, latest pay run and actions that need attention.</p>
          </div>
        )}
        {/* Overview Action Center: Next Payday + Zimbabwe Statutory Deadlines */}
        <div className="flex flex-col gap-3 rounded-xl border border-purple-200/80 bg-gradient-to-r from-[#f8f6ff] to-white p-4 shadow-xs dark:border-purple-900/40 dark:from-[#6545df]/10 dark:to-slate-950 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-semibold text-sm text-slate-900 dark:text-white mr-1">
              Statutory Deadlines:
            </span>
            <Link href="/hr/reports/p2" className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800 hover:bg-emerald-100">
              ZIMRA P2 &amp; NSSA · Due 10th →
            </Link>
            <Link href="/hr/reports/zimdef" className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-100">
              ZIMDEF (1%) · Due 15th →
            </Link>
            <Link href="/hr/reports/p6" className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50">
              P6 Certificates
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setOffboardOpen(true)}>
              Final Pay Calculator
            </Button>
            <Link href="/hr/payroll">
              <Button size="sm" className="bg-[#6545df] hover:bg-[#5436c8] text-white">
                {latest && ["DRAFT", "REVIEW"].includes(latest.status) ? "Continue Pay Run →" : "Run Payroll →"}
              </Button>
            </Link>
          </div>
        </div>
        {!isLoading && !data?.latestRun && (() => {
          const hasEmployees = Number(data?.totalEmployees ?? 0) > 0;
          const hasRun = Boolean(data?.latestRun);
          const steps = [
            { title: "1. Employer & Statutory Rates", href: "/hr/setup?tab=calendar", desc: "Confirm pay dates, USD/ZiG currency, PAYE, NSSA, ZIMDEF & APWCS.", done: Boolean(activeCompany?.currency) },
            { title: "2. Import or Add Employees", href: "/hr/employees", desc: "Add staff contracts, pay grades, bank accounts & EcoCash numbers.", done: hasEmployees },
            { title: "3. Check NSSA / TIN Gaps", href: "/hr/reports/registrations", desc: "Verify every employee has valid ID, TIN, NSSA and bank details.", done: false },
            { title: "4. Run & Lock First Payroll", href: "/hr/payroll", desc: "Prepare draft, review FDS/PAYE, approve, lock & send payslips.", done: hasRun },
          ];
          const doneCount = steps.filter((s) => s.done).length;
          return (
            <Card className="border-purple-200 bg-purple-50/40">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>First Pay Run Checklist (Zimbabwe Payroll)</CardTitle>
                    <p className="text-sm text-slate-600 mt-0.5">Complete these 4 steps to run your first compliant USD / ZiG payroll.</p>
                  </div>
                  <Badge variant="outline" className="bg-white text-[#6545df] border-purple-200 font-mono">
                    {doneCount} / 4 complete
                  </Badge>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-purple-100">
                  <div className="h-full rounded-full bg-[#6545df] transition-all" style={{ width: `${(doneCount / 4) * 100}%` }} />
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {steps.map((s) => (
                  <Link key={s.href} href={s.href} className="rounded-xl border border-purple-100 bg-white p-4 hover:border-purple-400 transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm text-[#6545df]">{s.title}</p>
                      {s.done && <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 text-[10px]">Done</Badge>}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{s.desc}</p>
                  </Link>
                ))}
              </CardContent>
            </Card>
          );
        })()}

        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-xl border border-slate-200/60 bg-white"
                style={{ animationDelay: `${i * 90}ms` }}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Link href="/hr/employees" className="dashboard-overview-card flex min-w-0 items-start gap-4 p-4 sm:p-5 transition-colors hover:border-[#6545df]/50">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#f3f0ff] text-[#6545df] dark:bg-[#6545df]/20 dark:text-[#b4a0ff]">
                  <Users className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-fs-navy dark:text-slate-200">Total Employees</p>
                  <div className="mt-1 text-2xl font-extrabold leading-tight tracking-tight tabular-nums text-fs-navy dark:text-white">
                    {data?.totalEmployees ?? 0}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Across {data?.totalDepartments ?? 0} departments</p>
                </div>
              </Link>

              <Link href="/hr/payroll" className="dashboard-overview-card flex min-w-0 items-start gap-4 p-4 sm:p-5 transition-colors hover:border-[#6545df]/50">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-fs-navy dark:text-slate-200">Last Payroll Run</p>
                  <div className="mt-1 text-xl font-extrabold leading-tight tracking-tight tabular-nums text-fs-navy dark:text-white">
                    {latest?.payments ? (
                      <div className="text-base space-y-0.5">
                        <div>USD {Number(latest.payments.usd).toFixed(2)}</div>
                        <div>ZiG {Number(latest.payments.zig).toFixed(2)}</div>
                      </div>
                    ) : latest ? runFmt(latest.totalNet, latest.currency) : formatMoney(0, companyCurrency)}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <span>{latest ? `${latest.periodStart} – ${latest.periodEnd}` : "No runs yet"}</span>
                    {latest && statusMeta && (
                      <Badge className={`text-[10px] ${statusMeta.className}`}>{statusMeta.label}</Badge>
                    )}
                  </div>
                </div>
              </Link>

              <Link href="/hr/leave" className="dashboard-overview-card flex min-w-0 items-start gap-4 p-4 sm:p-5 transition-colors hover:border-[#6545df]/50">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                  <CalendarCheck className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-fs-navy dark:text-slate-200">Pending Leave</p>
                  <div className="mt-1 text-2xl font-extrabold leading-tight tracking-tight tabular-nums text-fs-navy dark:text-white">
                    {data?.pendingLeaveRequests ?? 0}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Requests awaiting approval</p>
                </div>
              </Link>

              <Link href="/hr/loans" className="dashboard-overview-card flex min-w-0 items-start gap-4 p-4 sm:p-5 transition-colors hover:border-[#6545df]/50">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
                  <Banknote className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-fs-navy dark:text-slate-200">Pending Loans</p>
                  <div className="mt-1 text-2xl font-extrabold leading-tight tracking-tight tabular-nums text-fs-navy dark:text-white">
                    {data?.pendingLoans ?? 0}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Applications awaiting review</p>
                </div>
              </Link>
            </div>

            {(pendingRunsLoading || pendingRunsError || !!pendingRuns?.runs?.length) && <Card className="border-blue-200 bg-blue-50/40 shadow-sm dark:border-blue-900/50 dark:bg-blue-900/10">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2 flex-wrap">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-fs-cobalt" />
                  Pending payroll runs
                  {(pendingRuns?.count ?? 0) > 0 && (
                    <Badge className="bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                      {pendingRuns?.count}
                    </Badge>
                  )}
                </CardTitle>
                <Link href="/hr/payroll" className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
                  Open Payroll →
                </Link>
              </CardHeader>
              <CardContent>
                {pendingRunsLoading ? (
                  <LoadingRows rows={3} />
                ) : pendingRunsError ? (
                  <p role="alert" className="py-2 text-sm text-red-700">Payroll runs could not be loaded. Please retry.</p>
                ) : (
                  <div className="space-y-2">
                    {(pendingRuns?.runs ?? []).map((run) => (
                      <Link
                        key={run.id}
                        href={`/hr/payroll/${run.id}/report`}
                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900/60"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 dark:text-slate-100">
                            {run.periodStart} – {run.periodEnd}
                            <span className="ml-2 text-xs font-normal text-slate-500">
                              {String(run.payFrequency).toLowerCase()}
                            </span>
                          </p>
                          <p className="text-xs text-slate-500">
                            Pay date {run.dueDate} · alerts from {run.reminderDate}
                          </p>
                        </div>
                        <Badge className={RUN_STATUS[run.status]?.className || "bg-slate-100 text-slate-700"}>
                          {RUN_STATUS[run.status]?.label || run.status.replace("_", " ")}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>}

            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-slate-400" />
                  Payroll Summary — {new Date().getFullYear()}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-3">
                <div>
                  <div className="text-xs text-slate-500 uppercase tracking-wider">Total Gross</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-white">{fmt(data?.yearTotals?.totalGross)}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 uppercase tracking-wider">Total Taxes & Deductions</div>
                  <div className="text-xl font-bold text-rose-600 dark:text-rose-400">{fmt(data?.yearTotals?.totalTax)}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 uppercase tracking-wider">Total Net Pay</div>
                  <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">{fmt(data?.yearTotals?.totalNet)}</div>
                </div>
              </CardContent>
              {data?.yearNetPayments && data.yearNetPayments.ZiG>0 && <div className="border-t px-6 py-3 text-sm">
                <strong>Year-to-date net payments</strong> · USD {Number(data.yearNetPayments.USD).toFixed(2)} · ZiG {Number(data.yearNetPayments.ZiG).toFixed(2)}
                <div className="text-xs text-muted-foreground">Split runs are shown at USD equivalent in the gross, deductions and net totals above.</div>
              </div>}
              {otherYearCurrencies.length > 0 && (
                <div className="border-t border-slate-100 dark:border-slate-800 px-6 py-3 text-xs text-slate-500">
                  {otherYearCurrencies.map((t: any) => (
                    <span key={t.currency} className="mr-3">
                      {t.currency} runs this year: {formatMoney(t.totalGross, t.currency)} gross, {formatMoney(t.totalNet, t.currency)} net
                    </span>
                  ))}
                </div>
              )}
            </Card>

            <div className="grid gap-3 sm:grid-cols-3">
              <Link href="/hr/payroll" className="rounded-xl border bg-white p-4 hover:border-purple-400 dark:bg-slate-950"><p className="font-semibold">Process payroll →</p><p className="text-sm text-muted-foreground">Prepare and review pay runs</p></Link>
              <Link href="/hr/reports" className="rounded-xl border bg-white p-4 hover:border-purple-400 dark:bg-slate-950"><p className="font-semibold">Explore reports →</p><p className="text-sm text-muted-foreground">Salary, tax and employer costs</p></Link>
              <Link href="/hr/setup" className="rounded-xl border bg-white p-4 hover:border-purple-400 dark:bg-slate-950"><p className="font-semibold">Payroll setup →</p><p className="text-sm text-muted-foreground">Calendar, rules and delivery</p></Link>
            </div>

            <Card className="border-slate-200 shadow-sm overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Recent Payroll Runs</CardTitle>
                <Link href="/hr/payroll">
                  <Button variant="ghost" size="sm" className="text-blue-600 dark:text-blue-400">
                    View all <ChevronRight className="h-4 w-4" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="p-0">
                {!data?.recentRuns?.length ? (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400 gap-2">
                    <AlertCircle className="h-8 w-8 opacity-20" />
                    <p className="text-sm">No payroll runs yet. Create your first run to see it here.</p>
                  </div>
                ) : (
                  <PagedRows items={data.recentRuns}>{shown=>(
<Table>
                    <TableHeader className="bg-slate-50 dark:bg-slate-900/50">
                      <TableRow>
                        <TableHead>Period</TableHead>
                        <TableHead className="text-right">Gross</TableHead>
                        <TableHead className="text-right">Deductions</TableHead>
                        <TableHead className="text-right">Net Pay</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right pr-6">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shown.map((r: any) => {
                        const meta = RUN_STATUS[r.status] || { label: r.status, className: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" };
                        return (
                          <TableRow key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                            <TableCell className="font-medium">
                              {new Date(r.periodStart).toLocaleDateString()} — {new Date(r.periodEnd).toLocaleDateString()}
                            </TableCell>
                            <TableCell className="text-right">{runFmt(r.totalGross, r.currency)}</TableCell>
                            <TableCell className="text-right text-rose-600 dark:text-rose-400">{runFmt(r.totalDeductions, r.currency)}</TableCell>
                            <TableCell className="text-right font-bold text-emerald-600 dark:text-emerald-400">{r.payments ? <><div>USD {Number(r.payments.usd).toFixed(2)}</div><div>ZiG {Number(r.payments.zig).toFixed(2)}</div></> : runFmt(r.totalNet, r.currency)}</TableCell>
                            <TableCell>
                              <Badge className={meta.className}>{meta.label}</Badge>
                            </TableCell>
                            <TableCell className="text-right pr-6">
                              <Link href={`/hr/payroll/${r.id}/payslips`}>
                                <Button variant="outline" size="sm" className="h-8">Payslips</Button>
                              </Link>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
          )}</PagedRows>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    
      <Dialog open={offboardOpen} onOpenChange={setOffboardOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Termination &amp; Final Pay Calculator (Zimbabwe)</DialogTitle>
            <DialogDescription>
              Estimate pro-rata salary, accrued leave encashment (22 working days), notice pay &amp; loan recovery before issuing the final pay run and P6 certificate.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2 text-sm">
            <div className="sm:col-span-2">
              <Label>Employee Name</Label>
              <Input value={obName} onChange={(e) => setObName(e.target.value)} placeholder="e.g. Tatenda Moyo" />
            </div>
            <div>
              <Label>Monthly Basic Salary ({yearCurrency})</Label>
              <Input type="number" min="0" value={obMonthlySalary} onChange={(e) => setObMonthlySalary(e.target.value)} />
            </div>
            <div>
              <Label>Working Days in Final Month</Label>
              <Input type="number" min="1" value={obMonthDays} onChange={(e) => setObMonthDays(e.target.value)} />
            </div>
            <div>
              <Label>Days Worked in Final Month</Label>
              <Input type="number" min="0" value={obDaysWorked} onChange={(e) => setObDaysWorked(e.target.value)} />
            </div>
            <div>
              <Label>Accrued Leave Days to Encash</Label>
              <Input type="number" min="0" step="0.5" value={obLeaveDays} onChange={(e) => setObLeaveDays(e.target.value)} />
            </div>
            <div>
              <Label>Notice Pay (Months)</Label>
              <Input type="number" min="0" step="0.5" value={obNoticeMonths} onChange={(e) => setObNoticeMonths(e.target.value)} />
            </div>
            <div>
              <Label>Outstanding Loan / Advance</Label>
              <Input type="number" min="0" value={obLoanBalance} onChange={(e) => setObLoanBalance(e.target.value)} />
            </div>
          </div>
          <div className="rounded-lg border bg-slate-50 p-3.5 space-y-1.5 text-sm">
            <div className="flex justify-between"><span>Pro-Rata Salary</span><span className="font-mono">{fmt(obProRata)}</span></div>
            <div className="flex justify-between"><span>Leave Encashment ({obLeaveDays}d)</span><span className="font-mono">{fmt(obLeavePay)}</span></div>
            <div className="flex justify-between"><span>Notice Pay ({obNoticeMonths}m)</span><span className="font-mono">{fmt(obNoticePay)}</span></div>
            <div className="flex justify-between border-t pt-1.5 font-semibold"><span>Gross Final Entitlement</span><span className="font-mono">{fmt(obGrossFinal)}</span></div>
            <div className="flex justify-between text-rose-700"><span>Less Loan / Advance Recovery</span><span className="font-mono">-{fmt(Number(obLoanBalance) || 0)}</span></div>
            <div className="flex justify-between border-t pt-1.5 text-base font-bold text-emerald-700"><span>Pre-Tax Net Settlement</span><span className="font-mono">{fmt(obNetBeforeTax)}</span></div>
          </div>
          <div className="flex justify-end gap-2">
            <Link href="/hr/reports/p6">
              <Button variant="outline" size="sm" onClick={() => setOffboardOpen(false)}>Open P6 Certificates</Button>
            </Link>
            <Button size="sm" onClick={() => setOffboardOpen(false)}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>
</HRLayout>
  );
}
