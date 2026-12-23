import { useState } from "react";
import { useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { HRLayout } from "./layout";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import { ListPagination, useListPagination } from "@/components/ui/list-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { displayCurrency, formatMoney } from "@shared/currency";

type Column = { key: string; title: string; value: (line: any) => unknown; money?: boolean };
const columns: Column[] = [
  { key: "number", title: "Employee number", value: l => l.employee?.employeeNumber },
  { key: "name", title: "Employee", value: l => `${l.employee?.firstName ?? ""} ${l.employee?.lastName ?? ""}`.trim() },
  { key: "basic", title: "Basic salary", value: l => l.runData?.basicSalary, money: true },
  { key: "allowances", title: "Allowances", value: l => l.runData?.totalAllowances, money: true },
  { key: "gross", title: "Gross pay", value: l => l.runData?.grossSalary, money: true },
  { key: "paye", title: "PAYE", value: l => l.runData?.paye, money: true },
  { key: "aids", title: "AIDS levy", value: l => l.runData?.aidsLevy, money: true },
  { key: "nssa", title: "NSSA employee", value: l => l.runData?.nssaEmployee, money: true },
  { key: "deductions", title: "Total deductions", value: l => l.runData?.totalDeductions, money: true },
  { key: "net", title: "Net pay", value: l => l.runData?.netSalary, money: true },
  { key: "nec", title: "NEC employee", value: l => l.runData?.necEmployee, money: true },
  { key: "pension", title: "Pension employee", value: l => l.runData?.pensionEmployee, money: true },
  { key: "employerNssa", title: "NSSA employer", value: l => l.runData?.nssaEmployer, money: true },
  { key: "employerNec", title: "NEC employer", value: l => l.runData?.necEmployer, money: true },
  { key: "employerPension", title: "Pension employer", value: l => l.runData?.pensionEmployer, money: true },
  { key: "zimdef", title: "ZIMDEF", value: l => l.employerCosts?.zimdef, money: true },
  { key: "standards", title: "Standards levy", value: l => l.employerCosts?.standardsLevy, money: true },
  { key: "ytdGross", title: "YTD gross", value: l => l.ytd?.gross, money: true },
  { key: "ytdPaye", title: "YTD PAYE", value: l => l.ytd?.paye, money: true },
  { key: "ytdNet", title: "YTD net", value: l => l.ytd?.net, money: true },
  { key: "employerCost", title: "Employer cost", value: l => l.employerCosts?.total, money: true },
];
const presets: Record<string, string[]> = {
  salary: ["number", "name", "basic", "allowances", "gross", "deductions", "net"],
  tax: ["number", "name", "gross", "paye", "aids", "nssa", "net"],
  cost: ["number", "name", "gross", "employerNssa", "employerNec", "employerPension", "zimdef", "standards", "employerCost"],
  deductions: ["number", "name", "gross", "paye", "aids", "nssa", "nec", "pension", "deductions", "net"],
  net: ["number", "name", "gross", "deductions", "net"],
  ytd: ["number", "name", "ytdGross", "ytdPaye", "ytdNet"],
};
const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
export default function PayrollReportBuilder() {
  const { user } = useAuth();
  const { activeCompanyId } = useActiveCompany(!!user, user?.id ?? null);
  const companyId = activeCompanyId ?? null;
  const searchParams = useSearch();
  const requestedPreset = new URLSearchParams(searchParams).get("preset") ?? "salary";
  const initialPreset = presets[requestedPreset] ? requestedPreset : "salary";
  const [runId, setRunId] = useState("");
  const [preset, setPreset] = useState(initialPreset);
  const [selected, setSelected] = useState<string[]>(presets[initialPreset]);
  const [search, setSearch] = useState("");
  const { data: runs = [] } = useQuery<any[]>({ queryKey: [`/api/companies/${companyId}/payroll/runs`], enabled: !!companyId });
  const { data, isLoading, isError } = useQuery<any>({ queryKey: [`/api/companies/${companyId}/payroll/runs/${runId}/report`], enabled: !!companyId && !!runId });
  const visible = columns.filter(c => selected.includes(c.key));
  const lines = (data?.lines ?? []).filter((l: any) => `${l.employee?.employeeNumber ?? ""} ${l.employee?.firstName ?? ""} ${l.employee?.lastName ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  const page = useListPagination<any>(lines, [companyId, runId, search, selected.join(",")]);
  const currency = displayCurrency(data?.run?.currency ?? "USD");
  const exportCsv = () => {
    const csv = [visible.map(c => csvCell(c.title)).join(","), ...lines.map((l: any) => visible.map(c => csvCell(c.value(l))).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `payroll_${preset}_run_${runId}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  return <HRLayout><div className="space-y-6">
    <div><h1 className="text-2xl font-bold">Payroll report builder</h1><p className="text-sm text-muted-foreground">Review pay run figures, choose columns, then export the rows shown.</p></div>
    <Card><CardHeader><CardTitle>Build report</CardTitle></CardHeader><CardContent className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <div><label className="mb-1 block text-sm font-medium">Pay run</label><Select value={runId} onValueChange={setRunId}><SelectTrigger><SelectValue placeholder="Choose a pay run" /></SelectTrigger><SelectContent>{runs.map((r: any) => <SelectItem key={r.id} value={String(r.id)}>{String(r.periodStart).slice(0,10)} – {String(r.periodEnd).slice(0,10)} · {r.currency} · {r.status}</SelectItem>)}</SelectContent></Select></div>
        <div><label className="mb-1 block text-sm font-medium">Report</label><Select value={preset} onValueChange={v => { setPreset(v); setSelected(presets[v] ?? selected); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="salary">Salary register</SelectItem><SelectItem value="tax">Tax and deductions</SelectItem><SelectItem value="cost">Employer cost and levies</SelectItem><SelectItem value="deductions">Deductions register</SelectItem><SelectItem value="net">Net pay schedule</SelectItem><SelectItem value="ytd">Year-to-date summary</SelectItem><SelectItem value="custom">Custom</SelectItem></SelectContent></Select></div>
        <div><label className="mb-1 block text-sm font-medium">Find employee</label><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Name or employee number" /></div>
      </div>
      <div><p className="mb-2 text-sm font-medium">Columns</p><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{columns.map(c => <label key={c.key} className="flex items-center gap-2 text-sm"><Checkbox checked={selected.includes(c.key)} onCheckedChange={yes => { setPreset("custom"); setSelected(current => yes ? [...current, c.key] : current.filter(k => k !== c.key)); }} />{c.title}</label>)}</div></div>
    </CardContent></Card>
    {isError && <p role="alert" className="text-sm text-red-600">Could not load the report.</p>}
    {isLoading && <p className="text-sm text-muted-foreground">Loading report…</p>}
    {data?.run && <Card><CardHeader className="flex flex-row items-center justify-between gap-3"><div><CardTitle>Report preview</CardTitle><p className="text-sm text-muted-foreground">{lines.length} employees · {currency} · {data.run.status}</p></div><Button variant="outline" onClick={exportCsv} disabled={!lines.length || !visible.length}>Export CSV</Button></CardHeader><CardContent>
      <div className="overflow-x-auto rounded-md border" role="region" aria-label="Payroll report table" tabIndex={0}><table className="w-full min-w-max text-sm"><thead className="bg-slate-100 dark:bg-slate-900"><tr>{visible.map(c => <th key={c.key} scope="col" className="border-b px-3 py-2 text-left">{c.title}</th>)}</tr></thead><tbody>{page.rows.map((l: any, i: number) => <tr key={l.runData?.id ?? i} className="even:bg-slate-50 dark:even:bg-slate-900/40">{visible.map(c => <td key={c.key} className="border-b px-3 py-2">{c.money ? formatMoney(c.value(l), currency) : String(c.value(l) ?? "")}</td>)}</tr>)}</tbody></table></div>
      {!lines.length && <p className="py-5 text-center text-sm text-muted-foreground">No employees match this report.</p>}<ListPagination {...page.controls} />
    </CardContent></Card>}
  </div></HRLayout>;
}
