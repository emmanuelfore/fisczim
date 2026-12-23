import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { HRLayout } from "./layout";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileBarChart2, Search, ArrowRight } from "lucide-react";

const catalog = [
  { title: "Salary register", description: "Basic pay, allowances, deductions and net pay by employee.", href: "/hr/reports/builder?preset=salary", group: "Pay" },
  { title: "Net pay schedule", description: "Employee take-home pay for payment review.", href: "/hr/reports/builder?preset=net", group: "Pay" },
  { title: "Deductions register", description: "PAYE, levies, pension and other withholdings.", href: "/hr/reports/builder?preset=deductions", group: "Compliance" },
  { title: "Tax analysis", description: "Tax and statutory deductions from a pay run.", href: "/hr/reports/builder?preset=tax", group: "Compliance" },
  { title: "Employer cost", description: "Employer contributions and levies alongside gross pay.", href: "/hr/reports/builder?preset=cost", group: "Finance" },
  { title: "Year-to-date summary", description: "Cumulative gross, PAYE and net by employee and currency.", href: "/hr/reports/builder?preset=ytd", group: "Finance" },
  { title: "Statutory returns", description: "Review ITF16, P2, P6 and ZIMDEF before export.", href: "/hr/reports/zimra", group: "Compliance" },
  { title: "Remittance tracker", description: "Review statutory amounts due and payment status.", href: "/hr/reports/remittances", group: "Compliance" },
];
export default function PayrollReportsHub() {
  const { user } = useAuth();
  const { activeCompanyId } = useActiveCompany(!!user, user?.id ?? null);
  const [search, setSearch] = useState("");
  const { data: runs = [] } = useQuery<any[]>({ queryKey: [`/api/companies/${activeCompanyId}/payroll/runs`], enabled: !!activeCompanyId });
  const shown = catalog.filter(report => `${report.title} ${report.description} ${report.group}`.toLowerCase().includes(search.toLowerCase()));
  return <HRLayout><div className="space-y-6">
    <div className="rounded-2xl bg-gradient-to-r from-[#4d1d5d] via-[#702261] to-[#8e4d98] p-6 text-white sm:p-8"><p className="text-xs font-bold uppercase tracking-widest text-white/75">FiscalStack Payroll</p><h1 className="mt-2 flex items-center gap-3 text-3xl font-bold"><FileBarChart2 className="h-7 w-7" /> Reports</h1><p className="mt-2 max-w-2xl text-white/85">Review salary, tax and employer costs on screen. Use the builder for your own column layout and export after checking the figures.</p><Link href="/hr/reports/builder"><Button className="mt-5 bg-white text-[#702261] hover:bg-white/90">Open report builder <ArrowRight className="ml-2 h-4 w-4" /></Button></Link></div>
    <div className="max-w-md"><label htmlFor="report-search" className="mb-1 block text-sm font-medium">Find a report</label><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input id="report-search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search salary, tax, employer cost…" className="pl-9" /></div></div>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shown.map(report => <Link key={report.title} href={report.href} className="group"><Card className="h-full transition-colors group-hover:border-[#a1488f]"><CardHeader><p className="text-xs font-semibold uppercase tracking-wider text-[#702261]">{report.group}</p><CardTitle className="text-lg">{report.title}</CardTitle><CardDescription>{report.description}</CardDescription></CardHeader><CardContent className="text-sm font-semibold text-[#702261]">View report →</CardContent></Card></Link>)}</div>
    {!shown.length && <p className="rounded-xl border p-6 text-sm text-muted-foreground">No reports match your search.</p>}
    <Card><CardHeader><CardTitle>Recent pay run reports</CardTitle><CardDescription>Open the full register for a run, including sign-off and year-to-date figures.</CardDescription></CardHeader><CardContent className="space-y-2">{runs.slice(0, 6).map((run: any) => <Link key={run.id} href={`/hr/payroll/${run.id}/report`} className="flex items-center justify-between rounded-lg border px-4 py-3 text-sm hover:border-[#a1488f]"><span>{String(run.periodStart).slice(0,10)} – {String(run.periodEnd).slice(0,10)} · {run.currency} · {run.status}</span><span className="font-semibold text-[#702261]">View →</span></Link>)}{!runs.length && <p className="text-sm text-muted-foreground">No pay runs yet. Create a run to see its report here.</p>}</CardContent></Card>
  </div></HRLayout>;
}
