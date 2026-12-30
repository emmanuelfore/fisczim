import {PagedRows} from "@/components/hr/pagination";
import {FdsDemo} from "./fds-demo";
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

  // Year totals are reported per currency; the headline is the one the company books.
  const companyCurrency = displayCurrency(activeCompany?.currency);
  const yearCurrency = data?.yearTotals?.currency ?? companyCurrency;
  const fmt = (v: any) => formatMoney(v, yearCurrency);
  const runFmt = (v: any, currency: any) => formatMoney(v, displayCurrency(currency || companyCurrency));
  const otherYearCurrencies: any[] = (data?.yearTotalsByCurrency ?? []).filter(
    (t: any) => t.currency !== yearCurrency,
  );

  const {data:alerts}=useQuery<any>({queryKey:["/api/companies/"+companyId+"/payroll/controls/alerts"],enabled:isHrOnly&&!!companyId,staleTime:0});
  const attention=alerts?[
    ["contracts","Contracts expiring or overdue","/hr/people?tab=contracts"],
    ["documents","Documents expiring or overdue","/hr/people?tab=documents"],
    ["leave","Leave requests","/hr/leave"],["loans","Loans to review","/hr/loans"],
    ["registration","Missing NSSA or TIN","/hr/reports/registrations"]
  ].filter(([key])=>alerts[key]>0):[];
  const latest = data?.latestRun;
  const statusMeta = latest ? RUN_STATUS[latest.status] || { label: latest.status, className: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" } : null;

  return (
    <HRLayout>
      <div className="space-y-6">
        <div className={isHrOnly ? "product-dashboard-hero payroll-dashboard-hero" : undefined}>
          {isHrOnly && <p className="mb-2 text-sm font-semibold uppercase tracking-widest">FiscalStack Payroll</p>}
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{isHrOnly ? "Payroll overview" : "HR Dashboard"}</h1>
          <p className="text-muted-foreground">See your people, latest pay run and actions that need attention.</p>
        </div>

        {isHrOnly&&companyId&&<FdsDemo key={companyId} companyId={companyId}/>}
        {attention.length>0&&<section className="flex flex-wrap items-center gap-2 text-sm"><Link href="/hr/settings?tab=alerts" className="font-semibold">Needs attention · {alerts.days}-day expiry notice</Link>
          {attention.map(([key,label,url])=><Link key={key} className="rounded-lg bg-purple-50 px-3 py-2 text-[#702261] hover:underline" href={url}><strong>{alerts[key]}</strong> {label}</Link>)}</section>}
        {!isLoading && !data?.latestRun && <Card className="border-purple-200 bg-purple-50/40">
          <CardHeader><CardTitle>Set up your first payroll</CardTitle><p className="text-sm text-slate-600">No payroll run has been created for this company. Complete your setup before preparing a draft.</p></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            {[
              ["Set payroll dates", "/hr/setup?tab=calendar", "Confirm the pay frequency, cut-off and pay date."],
              ["Add employees", "/hr/employees", "Complete employee details and payment information."],
              ["Prepare the first run", "/hr/payroll", "Review the worksheet before approval and payslips."],
            ].map(([title, href, description]) => <Link key={href + title} href={href} className="rounded-xl border border-purple-100 bg-white p-4 hover:border-purple-400"><p className="font-semibold text-[#6545df]">{title}</p><p className="mt-1 text-sm text-slate-600">{description}</p></Link>)}
          </CardContent>
        </Card>}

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
              <Card className="dashboard-overview-card border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-fs-navy dark:text-white">Total Employees</CardTitle>
                  <Users className="h-4 w-4 text-fs-cobalt" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-slate-900 dark:text-white">{data?.totalEmployees ?? 0}</div>
                  <p className="text-xs text-slate-500">Active staff members across {data?.totalDepartments ?? 0} departments</p>
                </CardContent>
              </Card>

              <Card className="dashboard-overview-card border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-fs-navy dark:text-white">Last Payroll Run</CardTitle>
                  <FileSpreadsheet className="h-4 w-4 text-fs-cobalt" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-slate-900 dark:text-white">
                    {latest?.payments ? <div className="text-lg"><div>USD {Number(latest.payments.usd).toFixed(2)}</div><div>ZiG {Number(latest.payments.zig).toFixed(2)}</div></div> : latest ? runFmt(latest.totalNet, latest.currency) : formatMoney(0, companyCurrency)}
                  </div>
                  <p className="text-xs text-slate-500">
                    {latest ? `${latest.periodStart} to ${latest.periodEnd}` : "No payroll runs yet"}
                    {latest && statusMeta && (
                      <Badge className={`ml-2 ${statusMeta.className}`}>{statusMeta.label}</Badge>
                    )}
                  </p>
                </CardContent>
              </Card>

              <Card className="dashboard-overview-card border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-fs-navy dark:text-white">Pending Leave</CardTitle>
                  <CalendarCheck className="h-4 w-4 text-fs-cobalt" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-slate-900 dark:text-white">{data?.pendingLeaveRequests ?? 0}</div>
                  <p className="text-xs text-slate-500">Leave requests awaiting approval</p>
                </CardContent>
              </Card>

              <Card className="dashboard-overview-card border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-fs-navy dark:text-white">Pending Loans</CardTitle>
                  <Banknote className="h-4 w-4 text-fs-cobalt" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-slate-900 dark:text-white">{data?.pendingLoans ?? 0}</div>
                  <p className="text-xs text-slate-500">Loan applications awaiting approval</p>
                </CardContent>
              </Card>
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
                        href={`/hr/payroll?run=${run.id}`}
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
    </HRLayout>
  );
}
