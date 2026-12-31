import JSZip from "jszip";
import {PagedRows} from "@/components/hr/pagination";
import {useEmployer, EmployerHeader} from "./employer"
import {employerLines} from "@shared/payroll-employer"
import {BankExportDialog} from "./bank-export-dialog";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useParams, Link } from "wouter";
import { HRLayout } from "@/pages/hr/layout";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import { Loader2, ArrowLeft, Download, FileText, ChevronDown, ChevronRight, Banknote, Landmark, FileBarChart2, Printer, Mail, MessageCircle, Archive, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useState } from "react";
import { format } from "date-fns";
import { downloadExcel } from "@/lib/export-utils";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { displayCurrency, formatMoney, sumMoney } from "@shared/currency";
import { jurisdictionForCountry, jurisdictionLevies, STATUTORY_RULE_CODES } from "@shared/statutory/jurisdictions";

/** Payslip text reaches a print window as HTML, so quotes and tags must not survive. */
function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Amounts arrive as decimal strings, so differences are taken in integer cents to
// keep a payslip's listed lines adding up to the cent the run header reports.
const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const cents = (value: unknown): number => Math.round(num(value) * 100);
const fromCents = (value: number): number => value / 100;

// The server says this out loud when a line was calculated without a band table
// being recorded on it - never guess a table the run did not use.
const TAX_TABLE_UNRECORDED = "Tax table not recorded on this run";

export default function HRPayslips() {
  const [, navigate] = useLocation();
  const { runId } = useParams();
  const { activeCompany: company } = useActiveCompany();
  const companyId = company?.id;
  const {data:access}=useQuery<{bank:boolean;approve:boolean;export:boolean}>({
    queryKey:["/api/companies/"+companyId+"/payroll/controls/access"],enabled:!!companyId,staleTime:0
  });
  const [bankOpen,setBankOpen]=useState(false);
  const [slipSearch,findSlip]=useState("");
  const [selected,select]=useState<number[]>([]);
  const employer=useEmployer(companyId).data?.employer;
  const fa = useFiscalAuthority();

  const { data, isLoading } = useQuery<any>({
    queryKey: [`/api/companies/${companyId}/payroll/runs/${runId}/payslips`],
    enabled: !!companyId && !!runId,
  });

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [emailBusy, setEmailBusy] = useState<number[] | "all" | null>(null);

  const [zipBusy, setZipBusy] = useState(false);
  const [waBusyId, setWaBusyId] = useState<number | null>(null);

  const downloadAllZip = async () => {
    if (!payslips?.length || !companyId || !runId) return;
    setZipBusy(true);
    try {
      const zip = new JSZip();
      let added = 0;
      for (const p of payslips) {
        const res = await apiRequest("GET", `/api/companies/${companyId}/payroll/report/payslip/${p.employee.id}?runId=${runId}`);
        if (res.ok) {
          const blob = await res.blob();
          const fname = `payslip_${p.employee.employeeNumber || p.employee.id}_${run.periodStart.slice(0, 7)}.pdf`;
          zip.file(fname, blob);
          added++;
        }
      }
      if (!added) throw new Error("No payslip PDFs could be generated");
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement("a");
      a.href = url;
      a.download = `payslips_run_${runId}_${run.periodStart.slice(0, 7)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast({ title: "Payslips ZIP ready", description: `Bundled ${added} payslip PDF${added === 1 ? "" : "s"}.` });
    } catch (e: any) {
      toast({ title: "ZIP download failed", description: e?.message || "Could not bundle payslips", variant: "destructive" });
    } finally {
      setZipBusy(false);
    }
  };

  const shareViaWhatsApp = async (p: any) => {
    if (!companyId || !runId) return;
    setWaBusyId(p.employee.id);
    try {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/runs/${runId}/payslip-links`, {
        employeeId: p.employee.id,
      });
      const data = await res.json();
      const item = data?.links?.[0];
      if (!item?.url) throw new Error("Could not generate secure payslip link");
      const rawPhone = String(item.phone || p.employee.phone || "").replace(/\D/g, "");
      const waPhone = rawPhone.startsWith("0") && rawPhone.length === 10 ? "263" + rawPhone.slice(1) : rawPhone;
      const period = run?.periodStart ? format(new Date(run.periodStart), "MMMM yyyy") : "";
      const text = `Hello ${item.name}, your ${period} payslip is ready.\n\nView & download (valid 7 days):\n${item.url}`;
      const waUrl = waPhone
        ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
        : `https://wa.me/?text=${encodeURIComponent(text)}`;
      window.open(waUrl, "_blank", "noopener,noreferrer");
      toast({ title: "WhatsApp link ready", description: `Opened secure 7-day payslip link for ${item.name}.` });
    } catch (e: any) {
      toast({ title: "WhatsApp share failed", description: e?.message || "Unable to create link", variant: "destructive" });
    } finally {
      setWaBusyId(null);
    }
  };
  const { toast } = useToast();

  if (isLoading) {
    return (
      <HRLayout>
        <PageSkeleton />
      </HRLayout>
    );
  }

  if (!data?.run) {
    return (
      <HRLayout>
        <div className="p-8 text-center text-muted-foreground">Run not found.</div>
      </HRLayout>
    );
  }

  const { run, payslips } = data;
  const matched=payslips.filter((r:any)=>[r.employee.employeeNumber,r.employee.firstName,r.employee.lastName].join(" ").toLowerCase().includes(slipSearch.trim().toLowerCase()));
  const selectedSet=new Set(selected);
  const batch=payslips.filter((p:any)=>selectedSet.has(p.runData.id));

  const jurisdiction = jurisdictionForCountry(company?.country);
  const levies = (ruleCode: string) => jurisdictionLevies(jurisdiction, ruleCode);
  // A SPLIT run pays each line in two currencies but still stores its columns in
  // the USD base, so the payslip prints dollars and names the ZiG share below.
  const runMoney = (value: any) => formatMoney(value, displayCurrency(run.currency));

  // The year-to-date arrives already summed in the run's own currency - ZiG and USD
  // are different money and are never added together - so the screen labels it with
  // that currency instead of converting anything.
  const taxYear = String(run.periodEnd).slice(0, 4);
  const ytdCurrency = displayCurrency(run.currency);
  const ytdTitle = `Year to date · ${taxYear} · ${ytdCurrency}`;

  const statutoryRows = (p: any) => {
    const d = p.runData;
    const rows: Array<{ label: string; value: any }> = [
      { label: `PAYE (${fa.authorityShortName})`, value: d.paye },
    ];
    if (levies(STATUTORY_RULE_CODES.nssaPobs)) rows.push({ label: "NSSA", value: d.nssaEmployee });
    if (levies(STATUTORY_RULE_CODES.aidsLevy)) rows.push({ label: "AIDS Levy", value: d.aidsLevy });
    if (levies(STATUTORY_RULE_CODES.nec)) rows.push({ label: "NEC (Employee)", value: d.necEmployee });
    if (levies(STATUTORY_RULE_CODES.pension)) rows.push({ label: "Pension (Employee)", value: d.pensionEmployee });
    return rows;
  };

  // totalDeductions is what the engine charged; the statutory rows alone leave out
  // loans and garnishees, so the difference is shown as its own line instead of
  // silently dropping - otherwise gross minus the listed deductions != net pay.
  const otherDeductions = (p: any) => {
    const listed = statutoryRows(p).reduce((acc: number, row) => acc + cents(row.value), 0);
    return fromCents(cents(p.runData.totalDeductions) - listed);
  };

  // Use the frozen calculation, including when a rule has since changed.
  const itemRows = (p:any, earning:boolean):Array<{label:string;value:number}> => {
    const snapshot = p.runData.snapshotData;
    const items = earning ? snapshot?.processedEarnings : snapshot?.processedDeductions;
    const total = earning ? cents(p.runData.grossSalary)-cents(p.runData.basicSalary) : cents(otherDeductions(p));
    const fallback = earning ? "Additional earnings" : "Other deductions";
    const rows = (Array.isArray(items)?items:[]).filter(item=>cents(item.amount)>0).map(item=>({
      label: item.name+" · "+(earning?(item.isTaxable?"Taxable":"Non-taxable"):(item.isTaxDeductible?"Pre-tax":"Post-tax")),
      value: fromCents(cents(item.amount))
    }));
    const left = total-rows.reduce((sum,row)=>sum+cents(row.value),0);
    if(left<0) return total?[{label:fallback,value:fromCents(total)}]:[];
    if(left>0) rows.push({label:fallback,value:fromCents(left)});
    return rows;
  };

  // "Taxes" is what leaves the payslip for the revenue authority, so it follows the
  // levies this country charges instead of assuming PAYE plus the AIDS levy.
  const taxesOf = (p: any) => fromCents(
    cents(p.runData.paye) + (levies(STATUTORY_RULE_CODES.aidsLevy) ? cents(p.runData.aidsLevy) : 0),
  );
  const totalTaxes = fromCents(payslips.reduce((acc: number, p: any) => acc + cents(taxesOf(p)), 0));

  // The server refuses a bank file for anything else; the button says so first.
  const isPayable = ["APPROVED", "LOCKED","PENDING_GL"].includes(run.status);

  const buildPayslipHtml = (p: any) => {
    const money = (value: unknown) => escapeHtml(runMoney(value));
    const rows = statutoryRows(p);
    const itemHtml = (earning:boolean) => itemRows(p,earning).map(row=>
      `<tr><td>${escapeHtml(row.label)}</td><td class="amount">${money(row.value)}</td></tr>`).join("");
    const netZig = num(p.runData.netSalaryZig);


    return `
      <div class="payslip">
        <div class="header">
          ${employer?.logoUrl ? '<img style="max-width:140px;max-height:54px" alt="" src="'+escapeHtml(employer.logoUrl)+'">' : ""}
          <h1 class="title">PAYSLIP</h1>
          <p class="company">${escapeHtml(employer?.name || company?.name || "Company Name")}</p>
          ${employer?employerLines(employer).map(line=>'<div style="font-size:11px;margin-top:3px">'+escapeHtml(line)+'</div>').join(""):""}
          <p class="company">${escapeHtml(run.periodStart)} – ${escapeHtml(run.periodEnd)}</p>
        </div>

        <div class="grid">
          <div class="col">
            <div class="label">Employee Name</div>
            <div class="value">${escapeHtml(`${p.employee.firstName} ${p.employee.lastName}`)}</div>
            <div class="label">Employee ID</div>
            <div class="value">${escapeHtml(p.employee.employeeNumber)}</div>
          </div>
          <div class="col">
            <div class="label">National ID</div>
            <div class="value">${escapeHtml(p.employee.nationalId || "-")}</div>
            <div class="label">Bank Account</div>
            <div class="value">${escapeHtml(`${p.employee.bankName || "-"} (${p.employee.bankAccountNumber || "-"})`)}</div>
          </div>
        </div>

        <div style="font-size:11px;margin-bottom:8px">${escapeHtml([p.employee.employeeBpNumber&&"Employee BP "+p.employee.employeeBpNumber,p.employee.zimraTaxNumber&&"Employee TIN "+p.employee.zimraTaxNumber,p.employee.nssaNumber&&"Employee NSSA "+p.employee.nssaNumber].filter(Boolean).join(" | "))}</div>
        <table>
          <thead>
            <tr>
              <th>Earnings</th>
              <th class="amount">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Basic Salary</td>
              <td class="amount">${money(p.runData.basicSalary)}</td>
            </tr>
            ${itemHtml(true)}
            <tr class="total-row">
              <td>Gross Earnings</td>
              <td class="amount">${money(p.runData.grossSalary)}</td>
            </tr>
          </tbody>
        </table>

        <table>
          <thead>
            <tr>
              <th>Deductions</th>
              <th class="amount">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((row) => `
            <tr>
              <td>${escapeHtml(row.label)}</td>
              <td class="amount">${money(row.value)}</td>
            </tr>`).join("")}
            ${itemHtml(false)}
            <tr class="total-row">
              <td>Total Deductions</td>
              <td class="amount">${money(p.runData.totalDeductions)}</td>
            </tr>
          </tbody>
        </table>

        <div class="net-pay">
          ${run.currency==="SPLIT"?"Net pay (USD equivalent)":"Net pay"} ${money(p.runData.netSalary)}
        </div>
        ${run.currency === "SPLIT" ? `
        <div class="split">
          USD ${num(p.runData.netSalaryUsd).toFixed(2)} · ZiG ${netZig.toFixed(2)} · 1 USD = ${num(run.exchangeRate)} ZiG
        </div>` : ""}

        <div class="ytd">
          <div class="ytd-title">${escapeHtml(ytdTitle)}${p.ytd ? ` — ${p.ytd.runs} run${p.ytd.runs === 1 ? "" : "s"}` : ""}</div>
          ${p.ytd ? `
          <div class="grid">
            <div class="col">
              <div class="label">Gross</div>
              <div class="value">${money(p.ytd.gross)}</div>
            </div>
            <div class="col">
              <div class="label">PAYE</div>
              <div class="value">${money(p.ytd.paye)}</div>
            </div>
            <div class="col">
              <div class="label">NSSA</div>
              <div class="value">${money(p.ytd.nssa)}</div>
            </div>
            <div class="col">
              <div class="label">AIDS levy</div>
              <div class="value">${money(p.ytd.aids)}</div>
            </div>
            <div class="col">
              <div class="label">Net</div>
              <div class="value">${money(p.ytd.net)}</div>
            </div>
          </div>` : `
          <div class="ytd-empty">There is no year-to-date history in ${escapeHtml(ytdCurrency)} for the ${escapeHtml(taxYear)} tax year yet - this is the earliest run of the year on record.</div>`}
        </div>

        <div class="tax-table${p.taxTableLabel === TAX_TABLE_UNRECORDED ? " tax-table-unrecorded" : ""}">
          Tax table used for this month's PAYE: ${escapeHtml(p.taxTableLabel)}
        </div>

        <div class="signoff">
          <div class="sig">
            <div class="sig-line"></div>
            <div class="sig-label">Received by (name and signature)</div>
          </div>
          <div class="sig">
            <div class="sig-line"></div>
            <div class="sig-label">Date</div>
          </div>
        </div>
      </div>
    `;
  };

  const printHtml = (innerHtml: string, title: string) => {
    if(!employer)return toast({title:"Employer details unavailable. Reload and try again.",variant:"destructive"});
    const printWindow = window.open('', '_blank');
if (!printWindow) {toast({title:"Allow pop-ups to print payslips",variant:"destructive"});return;}

    const html = `
      <html>
        <head>
          <title>${escapeHtml(title)}</title>
          <style>
            body { font-family: system-ui, sans-serif; line-height: 1.5; padding: 40px; color: #1e293b; }
            .payslip { margin: 0 0 40px 0; }
            .payslip + .payslip { page-break-before: always; }
            .header { text-align: center; margin-bottom: 40px; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; }
            .title { font-size: 24px; font-weight: bold; margin: 0 0 10px 0; }
            .company { font-size: 18px; color: #64748b; margin: 0; }
            .grid { display: flex; justify-content: space-between; margin-bottom: 40px; }
            .col { flex: 1; }
            .label { font-size: 12px; color: #64748b; text-transform: uppercase; font-weight: 600; letter-spacing: 0.05em; }
            .value { font-size: 16px; font-weight: 500; margin-bottom: 15px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
            th, td { padding: 12px; text-align: left; border-bottom: 1px solid #e2e8f0; }
            th { font-size: 13px; text-transform: uppercase; color: #64748b; font-weight: 600; background: #f8fafc; }
            .amount { text-align: right; }
            .total-row { font-weight: bold; font-size: 16px; background: #f8fafc; }
            .net-pay { font-size: 20px; font-weight: bold; color: #0f172a; text-align: right; margin-top: 20px; padding: 20px; background: #f1f5f9; border-radius: 8px; }
            .split { font-size: 14px; color: #475569; text-align: right; margin-top: 8px; }
            .ytd { margin-top: 30px; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; }
            .ytd-title { font-size: 12px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 16px; }
            .ytd .grid { margin-bottom: 0; }
            .ytd .value { margin-bottom: 0; font-size: 14px; }
            .ytd-empty { font-size: 13px; color: #64748b; }
            .tax-table { font-size: 12px; color: #64748b; margin-top: 16px; }
            .tax-table-unrecorded { color: #b45309; font-weight: 600; }
            .signoff { display: flex; justify-content: space-between; gap: 60px; margin-top: 56px; }
            .sig { flex: 1; }
            .sig-line { border-bottom: 1px solid #475569; height: 32px; }
            .sig-label { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 6px; }
@page{size:A4 portrait;margin:10mm}
body{margin:0;padding:0;width:189mm;font-size:10pt;line-height:1.2;overflow-wrap:anywhere}
.payslip{margin:0;break-inside:avoid;display:flow-root}
.header,.grid,table{margin-bottom:12px}
.header{padding-bottom:8px}.title{font-size:18px;margin-bottom:4px}.company{font-size:15px}
.label,.sig-label,th{font-size:10px}
.value,.total-row,.ytd .value{font-size:13px;margin-bottom:6px}
td,th{padding:4px 6px}.net-pay{font-size:16px;padding:8px;margin:6px 0}
.ytd,.tax-table,.signoff{margin-top:10px}.ytd{padding:8px}.sig-line{height:22px}

          </style>
        </head>
        <body>
          ${innerHtml}
        </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    Promise.all(Array.from(printWindow.document.images,img=>img.decode().catch(()=>null))).then(() => {
      printWindow.document.querySelectorAll<HTMLElement>(".payslip").forEach(slip=>{
        if(slip.offsetHeight>1010) slip.style.zoom=String(1010/slip.offsetHeight)
      })
      printWindow.print();
    });
  };

  const handlePrint = (p: any) => {
    printHtml(buildPayslipHtml(p), `Payslip - ${p.employee.firstName} ${p.employee.lastName}`);
  };

  const printAll = () => {
    const innerHtml = payslips.map((p: any) => buildPayslipHtml(p)).join('\n');
    printHtml(innerHtml, `Payslips - ${run.periodStart} to ${run.periodEnd}`);
  };

  const emailPayslips = async (employeeIds?: number[]) => {
    const count = employeeIds ? employeeIds.length : payslips.length;
    if (!count) return;
    if (!window.confirm(
      employeeIds
        ? `Email this payslip (${count})?`
        : `Email ${count} payslip${count === 1 ? '' : 's'} to all employees with a registered email address?`
    )) return;

    setEmailBusy(employeeIds ? employeeIds : "all");
    try {
      const res = await apiRequest("POST", `/api/companies/${companyId}/payroll/runs/${runId}/email-payslips`, { employeeIds:employeeIds??payslips.map((r:any)=>r.employee.id) });
      const result = await res.json();
      const parts = [`Sent: ${result.sent.length}`];
      if (result.skipped.length) parts.push(`skipped ${result.skipped.length} (no email)`);
      if (result.failed.length) parts.push(`failed ${result.failed.length}`);
      toast({ title: "Payslips emailed", description: parts.join(', ') });
    } catch (err: any) {
      toast({ title: "Email failed", description: err.message || "Something went wrong", variant: "destructive" });
    } finally {
      setEmailBusy(null);
    }
  };

  return (
    <HRLayout>
      <div className="space-y-6">
        <EmployerHeader companyId={companyId}/>
        {run.currency==="SPLIT" && <div className="rounded-xl border p-4 font-semibold">Net payments · USD {payslips.reduce((a:number,p:any)=>a+cents(p.runData.netSalaryUsd),0)/100} · ZiG {payslips.reduce((a:number,p:any)=>a+cents(p.runData.netSalaryZig),0)/100} · 1 USD = {num(run.exchangeRate)} ZiG</div>}
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/hr/payroll">
            <Button aria-label="Back to payroll" variant="outline" size="icon" className="h-9 w-9">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Payroll Run Details
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Period: {format(new Date(run.periodStart), 'MMM d, yyyy')} - {format(new Date(run.periodEnd), 'MMM d, yyyy')}
            </p>
          </div>
<div className="w-full lg:w-auto lg:ml-auto flex flex-wrap items-center gap-2">
{batch.length>0&&<Button variant="outline" onClick={()=>printHtml(batch.map(buildPayslipHtml).join(""),"Selected payslips")}>Print selected ({batch.length})</Button>}
            <Button
              variant="outline"
              onClick={printAll}
              disabled={!payslips?.length}
            >
              <Printer className="mr-2 h-4 w-4" />
Print all ({payslips.length})
            </Button>
            <Button
              variant="outline"
              onClick={downloadAllZip}
              disabled={!payslips?.length || zipBusy}
            >
              {zipBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Archive className="mr-2 h-4 w-4" />}
              {zipBusy ? "Zipping..." : `Download ZIP (${payslips.length})`}
            </Button>
            <Button
              variant="outline"
              onClick={() => emailPayslips()}
              disabled={!access?.approve||!["APPROVED","LOCKED"].includes(run.status)||emailBusy !== null || !payslips?.length}
            >
              {emailBusy === "all" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Mail className="mr-2 h-4 w-4" />
              )}
              Email All
            </Button>
            <Link href={`/hr/payroll/${runId}/report`}>
              <Button variant="outline" className="text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-900/20">
                <FileBarChart2 className="mr-2 h-4 w-4" />
                Run Report
              </Button>
            </Link>
            <Button disabled={!access?.export}
              variant="outline"
              onClick={() => {
                downloadExcel(`/api/companies/${companyId}/payroll/report/csv?runId=${runId}`, `payroll_report_run_${runId}.csv`);
              }}
            >
              <Download className="mr-2 h-4 w-4" />
              Summary CSV
            </Button>
<Button onClick={()=>setBankOpen(true)} disabled={!access?.bank||!isPayable} title={isPayable?"Choose a bank layout":"Approval required"}>Bank file…</Button>
{access?.bank && run.status === "LOCKED" && <Link href={`/hr/payroll/${runId}/report?tab=payments`}>
              <Button variant="outline">Payments</Button>
            </Link>}
{bankOpen&&companyId&&<BankExportDialog companyId={companyId} run={run.id} currency={run.currency} onClose={()=>setBankOpen(false)}/>}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-4">
          <Card className="bg-blue-50/50 border-blue-100 dark:bg-blue-900/10 dark:border-blue-900/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-blue-600 dark:text-blue-400 uppercase tracking-wider">Total Gross</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">{runMoney(run.totalGross)}</div>
            </CardContent>
          </Card>
          <Card className="bg-red-50/50 border-red-100 dark:bg-red-900/10 dark:border-red-900/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-red-600 dark:text-red-400 uppercase tracking-wider">Total Taxes</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">{runMoney(totalTaxes)}</div>
            </CardContent>
          </Card>
          <Card className="bg-orange-50/50 border-orange-100 dark:bg-orange-900/10 dark:border-orange-900/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-orange-600 dark:text-orange-400 uppercase tracking-wider">Total Deductions</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">{runMoney(run.totalDeductions)}</div>
            </CardContent>
          </Card>
          <Card className="bg-emerald-50/50 border-emerald-100 dark:bg-emerald-900/10 dark:border-emerald-900/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Total Net Pay</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">{runMoney(run.totalNet)}</div>
            </CardContent>
          </Card>
        </div>

        <Card className="border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <div className="flex flex-wrap items-center gap-3 p-4 text-sm">
            <input className="rounded-lg border bg-background p-2 w-full sm:w-72" type="search" placeholder="Search name or staff number" value={slipSearch} onChange={e=>findSlip(e.target.value)}/>
            <span>{batch.length} selected across all pages</span>
            <button type="button" className="underline" onClick={()=>select(matched.map((r:any)=>r.runData.id))}>Select all {matched.length} matches</button>
            {!!batch.length&&<button type="button" onClick={()=>select([])}>Clear selection</button>}
          </div>
          {!matched.length&&<p role="status" className="px-4 pb-3">No payslips match your search.</p>}
          <PagedRows items={matched}>{shown=>(<>
{shown.length>0&&<label className="flex items-center gap-2 px-4 py-3 text-sm cursor-pointer"><input className="size-5 accent-purple-800" type="checkbox" aria-label="Select payslips on this page" title="Select this page" checked={shown.length>0&&shown.every((r:any)=>selectedSet.has(r.runData.id))} onChange={e=>{
 const ids=shown.map((r:any)=>r.runData.id);
 select(e.target.checked?Array.from(new Set([...selected,...ids])):selected.filter(id=>!ids.includes(id)));
}}/> Select this page ({shown.length})</label>}
<Table>
              <TableHeader className="bg-slate-50 dark:bg-slate-900/50">
                <TableRow>
<TableHead>Select</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Staff number</TableHead>
                  <TableHead className="text-right">Gross Pay</TableHead>
                  <TableHead className="text-right">Taxes</TableHead>
                  <TableHead className="text-right">Net Pay</TableHead>
                  <TableHead className="text-right pr-6">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((p: any) => (
                  <>
                    <TableRow 
                      key={p.runData.id}
                      className={`cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-900/50 ${expandedId === p.runData.id ? 'bg-blue-50/30 dark:bg-blue-900/10' : ''}`}
                      onClick={() => setExpandedId(expandedId === p.runData.id ? null : p.runData.id)}
                    >
<TableCell><input type="checkbox" aria-label={"Select payslip for "+p.employee.firstName+" "+p.employee.lastName} checked={selectedSet.has(p.runData.id)} onClick={e=>e.stopPropagation()} onChange={e=>select(e.target.checked?[...selected,p.runData.id]:selected.filter(id=>id!==p.runData.id))}/>
                        {expandedId === p.runData.id ? (
                          <ChevronDown className="h-4 w-4 text-slate-500" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-slate-500" />
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-slate-900 dark:text-white">
                          {p.employee.firstName} {p.employee.lastName}
                        </div>

                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{p.employee.employeeNumber || "—"}</div>
                      </TableCell>
                      <TableCell className="text-right font-medium text-slate-700 dark:text-slate-300">
                        {runMoney(p.runData.grossSalary)}
                      </TableCell>
                      <TableCell className="text-right text-red-600 dark:text-red-400">
                        {runMoney(taxesOf(p))}
                      </TableCell>
                      <TableCell className="text-right font-bold text-emerald-600 dark:text-emerald-400">
                        {run.currency==="SPLIT"?<><div>USD {num(p.runData.netSalaryUsd).toFixed(2)}</div><div>ZiG {num(p.runData.netSalaryZig).toFixed(2)}</div></>:runMoney(p.runData.netSalary)}
                      </TableCell>
                      <TableCell className="text-right pr-6" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            className="h-8 hover:bg-blue-100 hover:text-blue-700 dark:hover:bg-blue-900/50 dark:hover:text-blue-400"
                            onClick={() => handlePrint(p)}
                          >
                            <FileText className="mr-2 h-4 w-4" />
                            Print
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            className="h-8 hover:bg-emerald-100 hover:text-emerald-700 dark:hover:bg-emerald-900/50 dark:hover:text-emerald-400"
                            disabled={!access?.approve||!["APPROVED","LOCKED"].includes(run.status)||emailBusy !== null}
                            onClick={() => emailPayslips([p.employee.id])}
                          >
                            {emailBusy !== null && Array.isArray(emailBusy) && emailBusy[0] === p.employee.id ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                              <Mail className="mr-2 h-4 w-4" />
                            )}
                            Email
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            title="Send private 7-day payslip link via WhatsApp"
                            disabled={!access?.approve || !["APPROVED", "LOCKED"].includes(run.status) || waBusyId === p.employee.id}
                            onClick={() => shareViaWhatsApp(p)}
                            className="h-8 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                          >
                            {waBusyId === p.employee.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <MessageCircle className="h-3.5 w-3.5" />
                            )}
                          </Button>
                          <Button disabled={!access?.export}
                            variant="outline" 
                            size="sm" 
                            className="h-8 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-900/20"
                            onClick={() => downloadExcel(
                              `/api/companies/${companyId}/payroll/report/payslip/${p.employee.id}?runId=${runId}`,
                              `payslip_${p.employee.employeeNumber || p.employee.id}_${run.periodStart.slice(0, 7)}.pdf`
                            )}
                          >
                            <Download className="mr-2 h-4 w-4" />
                            PDF
                          </Button>
                          {fa.isZimbabwe && access?.export && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                              title="View P6 annual certificate for this employee"
                              onClick={() => navigate(
                                `/hr/reports/p6?taxYear=${String(run.periodEnd).slice(0, 4)}&employeeId=${p.employee.id}&currency=${encodeURIComponent(run.currency)}`
                              )}
                            >
                              <FileBarChart2 className="mr-2 h-4 w-4" />
                              P6
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    
                    {expandedId === p.runData.id && (
                      <TableRow className="bg-slate-50/50 dark:bg-slate-900/20 border-b-2 border-slate-200">
                        <TableCell colSpan={7} className="p-0">
                          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-8">
                            <div>
                              <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center border-b pb-2">
                                <Banknote className="mr-2 h-4 w-4 text-emerald-500" />
                                Earnings Breakdown
                              </h4>
                              <div className="space-y-3">
                                <div className="flex justify-between text-sm">
                                  <span className="text-slate-600 dark:text-slate-400">Basic Salary</span>
                                  <span className="font-medium">{runMoney(p.runData.basicSalary)}</span>
                                </div>
                                {itemRows(p,true).map((row,index)=>(
                                  <div key={index} className="flex justify-between gap-2 text-sm">
                                    <span className="break-words min-w-0">{row.label}</span>
                                    <span className="font-medium whitespace-nowrap">{runMoney(row.value)}</span>
                                  </div>
                                ))}
                                <div className="flex justify-between text-sm font-bold pt-2 border-t mt-2">
                                  <span>Total Gross</span>
                                  <span>{runMoney(p.runData.grossSalary)}</span>
                                </div>
                              </div>
                            </div>

                            <div>
                              <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center border-b pb-2">
                                <Landmark className="mr-2 h-4 w-4 text-red-500" />
                                Deductions Breakdown
                              </h4>
                              <div className="space-y-3">
                                {statutoryRows(p).map((row) => (
                                  <div key={row.label} className="flex justify-between text-sm">
                                    <span className="text-slate-600 dark:text-slate-400">{row.label}</span>
                                    <span className="font-medium text-red-600">{runMoney(row.value)}</span>
                                  </div>
                                ))}
                                {itemRows(p,false).map((row,index)=>(
                                  <div key={index} className="flex justify-between gap-2 text-sm">
                                    <span className="break-words min-w-0">{row.label}</span>
                                    <span className="font-medium whitespace-nowrap">{runMoney(row.value)}</span>
                                  </div>
                                ))}
                                <div className="flex justify-between text-sm font-bold pt-2 border-t mt-2">
                                  <span>Total Deductions</span>
                                  <span className="text-red-600">{runMoney(p.runData.totalDeductions)}</span>
                                </div>
                                <div className="flex justify-between text-sm font-bold">
                                  <span>Net Pay</span>
                                  <span className="text-emerald-600">{runMoney(p.runData.netSalary)}</span>
                                </div>
                                {/* The band table behind this month's PAYE, so "what band
                                    was I taxed in?" is answerable on screen, and the
                                    unrecorded case says so instead of guessing. */}
                                <p
                                  className={
                                    p.taxTableLabel === TAX_TABLE_UNRECORDED
                                      ? "text-xs font-medium text-amber-600 dark:text-amber-400 pt-3 border-t border-slate-200/60 dark:border-slate-800"
                                      : "text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-200/60 dark:border-slate-800"
                                  }
                                >
                                  Tax table used for PAYE: {p.taxTableLabel}
                                </p>
                              </div>
                            </div>

                            <div>
                              <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center border-b pb-2">
                                <TrendingUp className="mr-2 h-4 w-4 text-blue-500" />
                                {ytdTitle}
                              </h4>
                              {p.ytd ? (
                                <div className="space-y-3">
                                  <div className="text-xs text-slate-500 dark:text-slate-400">
                                    Across {p.ytd.runs} run{p.ytd.runs === 1 ? "" : "s"} in {ytdCurrency}, in this run's currency only.
                                  </div>
                                  {[
                                    { label: "Gross", value: p.ytd.gross },
                                    { label: "PAYE", value: p.ytd.paye },
                                    { label: "NSSA", value: p.ytd.nssa },
                                    { label: "AIDS levy", value: p.ytd.aids },
                                    { label: "Net", value: p.ytd.net },
                                  ].map((row) => (
                                    <div key={row.label} className="flex justify-between text-sm">
                                      <span className="text-slate-600 dark:text-slate-400">{row.label}</span>
                                      <span className="font-medium">{runMoney(row.value)}</span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-sm text-slate-500 dark:text-slate-400">
                                  There is no year-to-date history in {ytdCurrency} for the {taxYear} tax year yet —
                                  this is the earliest run of the year on record.
                                </p>
                              )}
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </>
                ))}
              </TableBody>
            </Table></>
          )}</PagedRows>
          </div>
        </Card>
      </div>
    </HRLayout>
  );
}
