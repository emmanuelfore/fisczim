import { useState } from "react";
import { ListPagination, useListPagination } from "@/components/hr/pagination";
import { HRLayout } from "./layout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import { FileText, Download, Printer, Building, Users, Calendar, Calculator, Loader2 } from "lucide-react";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import { displayCurrency, formatMoney } from "@shared/currency";
import { jurisdictionForCountry, jurisdictionLevies, STATUTORY_RULE_CODES } from "@shared/statutory/jurisdictions";

type P2Result = {
  month: string;
  currency?: string | null;
  employeeCount: number;
  totalGross: string;
  totalPaye: string;
  totalAids: string;
  totalRemittable: string;
};

type ZimdefResult = {
  month: string;
  currency?: string | null;
  totalGrossWageBill: string;
  zimdefAmount: string;
  standardsLevyAmount: string;
  totalDue: string;
};

/**
 * A return is filed in one currency at a time, so the export takes ?currency=.
 * "All runs" stays available: the server accepts it when the period only used one.
 */
function ReturnCurrencySelect({ choices, value, onChange }: { choices: string[]; value: string; onChange: (next: string) => void }) {
  if (choices.length < 2) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-slate-500 uppercase">Return currency</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Currency" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">All runs in the period</SelectItem>
          {choices.map((code) => (
            <SelectItem key={code} value={code}>{code === "SPLIT" ? "SPLIT (USD/ZiG)" : code}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

type CsvPreview = { kind: "itf16" | "p6"; csv: string; filename: string; context: string; headers: string[]; rows: string[][] };

function parseReportCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (char === '"') {
      if (quoted && csv[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(cell); cell = "";
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && csv[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(value => value !== "")) rows.push(row);
      row = []; cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export default function ZimraReports() {
  const fa = useFiscalAuthority();
  const { user } = useAuth();
  const { activeCompanyId, activeCompany } = useActiveCompany(!!user, user?.id ?? null);
  const companyId = activeCompanyId ?? null;

  // A filing is a document handed to the authority, so every figure on it has to
  // carry the company's currency - "$" was wrong for loti and ZiG tenants.
  const companyCurrency = displayCurrency(String(activeCompany?.currency || "USD"));
  const money = (value: unknown, currency?: string | null) => formatMoney(value, displayCurrency(currency || companyCurrency));
  const jurisdiction = jurisdictionForCountry(activeCompany?.country);
  const levies = (ruleCode: string) => jurisdictionLevies(jurisdiction, ruleCode);

  // A return is filed in one currency at a time, so "any" means "whatever the
  // period holds" and the server refuses it when two currencies were paid.
  const [reportCurrency, setReportCurrency] = useState<string>("any");
  const currencyQuery = reportCurrency === "any" ? "" : `&currency=${encodeURIComponent(reportCurrency)}`;
  const currencySuffix = reportCurrency === "any" ? "" : `_${reportCurrency}`;
  const currentYear = new Date().getFullYear();
  const [taxYear, setTaxYear] = useState<string>(String(currentYear));
  const [month, setMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState<"itf16" | "p2" | "zimdef" | "p6" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const previewPage = useListPagination(preview?.rows, [preview?.filename, preview?.context]);
  const [p2, setP2] = useState<P2Result | null>(null);
  const [zimdef, setZimdef] = useState<ZimdefResult | null>(null);

  const printSummary = (title: string, subtitle: string, rows: [string, string][]) => {
    const win = window.open("", "_blank", "width=820,height=680");
    if (!win) return;
    const htmlRows = rows
      .map(([k, v]) => `<tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:500;">${k}</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:600;">${v}</td></tr>`)
      .join("");
    win.document.write(`<!doctype html><html><head><title>${title}</title></head><body style="font-family:system-ui,sans-serif;padding:32px;color:#0f172a;">
      <h2 style="margin:0 0 4px;">${title}</h2>
      <p style="margin:0 0 20px;color:#475569;font-size:13px;">${subtitle} · Generated ${new Date().toLocaleString()}</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">${htmlRows}</table>
      <div style="margin-top:48px;display:flex;justify-content:space-between;font-size:12px;color:#475569;">
        <div>Prepared by: ___________________________</div>
        <div>Approved by: ___________________________</div>
      </div>
      <script>window.onload=function(){window.print();}</script>
    </body></html>`);
    win.document.close();
  };

  const downloadCSV = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleItf16 = async () => {
    if (!companyId) return;
    setBusy("itf16");
    setError(null);
    try {
      const res = await apiRequest("GET", `/api/companies/${companyId}/payroll/exports/itf16?taxYear=${taxYear}${currencyQuery}`);
      const csv = await res.text();
      const [headers = [], ...rows] = parseReportCsv(csv);
      setPreview({ kind: "itf16", csv, filename: `ITF16_${taxYear}${currencySuffix}.csv`, context: `${taxYear}|${reportCurrency}`, headers, rows });
    } catch (e: any) {
      setError(e.message || "Failed to generate ITF16");
    } finally {
      setBusy(null);
    }
  };

  const handleP2 = async () => {
    if (!companyId) return;
    setBusy("p2");
    setError(null);
    try {
      const res = await apiRequest("GET", `/api/companies/${companyId}/payroll/exports/p2?month=${month}${currencyQuery}`);
      setP2(await res.json());
    } catch (e: any) {
      setError(e.message || "Failed to generate P2");
    } finally {
      setBusy(null);
    }
  };

  const handleZimdef = async () => {
    if (!companyId) return;
    setBusy("zimdef");
    setError(null);
    try {
      const res = await apiRequest("GET", `/api/companies/${companyId}/payroll/exports/zimdef?month=${month}${currencyQuery}`);
      setZimdef(await res.json());
    } catch (e: any) {
      setError(e.message || "Failed to generate ZIMDEF");
    } finally {
      setBusy(null);
    }
  };

  const exportSummary = async (kind: "p2" | "zimdef") => {
    if (!companyId) return;
    setError(null);
    try {
      const res = await apiRequest("GET", `/api/companies/${companyId}/payroll/exports/${kind}?month=${month}&format=csv${currencyQuery}`);
      downloadCSV(`${kind.toUpperCase()}_${month}${currencySuffix}.csv`, await res.text());
    } catch (e: any) { setError(e.message || "Could not export report"); }
  };

  const handleP6 = async () => {
    if (!companyId) return;
    setBusy("p6");
    setError(null);
    try {
      const res = await apiRequest("GET", `/api/companies/${companyId}/payroll/exports/p6?taxYear=${taxYear}${currencyQuery}`);
      const csv = await res.text();
      const [headers = [], ...rows] = parseReportCsv(csv);
      setPreview({ kind: "p6", csv, filename: `P6_${taxYear}${currencySuffix}.csv`, context: `${taxYear}|${reportCurrency}`, headers, rows });
    } catch (e: any) {
      setError(e.message || "Failed to generate P6 certificates");
    } finally {
      setBusy(null);
    }
  };

  return (
    <HRLayout>
      <div className="flex flex-col gap-6 h-full max-w-5xl mx-auto">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {fa.authorityShortName} Compliance Reports
          </h1>
          <p className="text-slate-500">Generate statutory exports and remittance schedules for your jurisdiction.</p>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {!fa.isZimbabwe && (
            <Card className="md:col-span-2 border-slate-200 dark:border-slate-800 shadow-sm">
              <CardContent className="p-6 flex items-start gap-4">
                <div className="h-10 w-10 shrink-0 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 rounded-lg flex items-center justify-center">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">No statutory returns are filed from {jurisdiction.name} payroll yet</h3>
                  <p className="text-sm text-slate-500 mt-1">
                    ITF16, P2, P6 and ZIMDEF are Zimbabwe documents. {jurisdiction.name} filings are not implemented here, so nothing on this page
                    would be valid to submit - the remittance tracker below only lists obligations this payroll actually charges.
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          {/* ITF16 Card */}
          {levies(STATUTORY_RULE_CODES.aidsLevy) && (
          <Card className="border-indigo-100 dark:border-indigo-900/40 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-50 dark:bg-indigo-900/10 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110" />
            <CardHeader className="pb-3 relative z-10">
              <div className="h-10 w-10 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-lg flex items-center justify-center mb-2">
                <FileText className="h-5 w-5" />
              </div>
              <CardTitle>ITF16 Return</CardTitle>
              <CardDescription>Year-end employee tax return (CSV format for e-Taxes portal)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 relative z-10">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500 uppercase">Tax Year</label>
                <Select value={taxYear} onValueChange={setTaxYear}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select Year" />
                  </SelectTrigger>
                  <SelectContent>
                    {[0,1,2].map(i => {
                      const y = currentYear - i;
                      return <SelectItem key={y} value={String(y)}>{y}</SelectItem>;
                    })}
                  </SelectContent>
                </Select>
              </div>
              <ReturnCurrencySelect choices={jurisdiction.currencies} value={reportCurrency} onChange={setReportCurrency} />
              <Button onClick={handleItf16} disabled={busy !== null} className="w-full bg-gradient-to-r from-indigo-600 to-blue-600 text-white gap-2">
                {busy === "itf16" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} View table
              </Button>
            </CardContent>
          </Card>
          )}

          {/* P2 Return Card */}
          {levies(STATUTORY_RULE_CODES.aidsLevy) && (
          <Card className="border-emerald-100 dark:border-emerald-900/40 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-50 dark:bg-emerald-900/10 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110" />
            <CardHeader className="pb-3 relative z-10">
              <div className="h-10 w-10 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 rounded-lg flex items-center justify-center mb-2">
                <Building className="h-5 w-5" />
              </div>
              <CardTitle>P2 Monthly Return</CardTitle>
              <CardDescription>Monthly PAYE and AIDS Levy remittance schedule</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 relative z-10">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500 uppercase">Month</label>
                <Input type="month" value={month} onChange={(e: any) => setMonth(e.target.value)} />
              </div>
              <ReturnCurrencySelect choices={jurisdiction.currencies} value={reportCurrency} onChange={setReportCurrency} />
              <Button onClick={handleP2} disabled={busy !== null} variant="outline" className="w-full gap-2 border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-400 dark:hover:bg-emerald-900/20">
                {busy === "p2" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />} View summary
              </Button>
              {p2 && <div className="space-y-3"><table className="w-full text-sm"><caption className="sr-only">P2 monthly return summary</caption><tbody>
                {[["Employees paid", String(p2.employeeCount)], ["Total gross", money(p2.totalGross, p2.currency)], ["PAYE", money(p2.totalPaye, p2.currency)], ["AIDS levy", money(p2.totalAids, p2.currency)], ["Total remittable", money(p2.totalRemittable, p2.currency)]].map(([label, value]) => <tr key={label} className="border-b"><th scope="row" className="py-2 text-left font-medium">{label}</th><td className="py-2 text-right">{value}</td></tr>)}
              </tbody></table><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => exportSummary("p2")}><Download className="mr-2 h-4 w-4" />Download CSV</Button><Button variant="outline" size="sm" onClick={() => printSummary("ZIMRA P2 Monthly Return Summary", `Period: ${month} · Currency: ${p2.currency}`, [["Employees paid", String(p2.employeeCount)], ["Total gross", money(p2.totalGross, p2.currency)], ["PAYE", money(p2.totalPaye, p2.currency)], ["AIDS levy (3%)", money(p2.totalAids, p2.currency)], ["Total remittable", money(p2.totalRemittable, p2.currency)]])}><Printer className="mr-2 h-4 w-4" />Print / PDF</Button></div></div>}
            </CardContent>
          </Card>
          )}

          {/* P6 Certificates Card */}
          {levies(STATUTORY_RULE_CODES.aidsLevy) && (
          <Card className="border-amber-100 dark:border-amber-900/40 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
            <div className="absolute top-0 right-0 w-32 h-32 bg-amber-50 dark:bg-amber-900/10 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110" />
            <CardHeader className="pb-3 relative z-10">
              <div className="h-10 w-10 bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 rounded-lg flex items-center justify-center mb-2">
                <Users className="h-5 w-5" />
              </div>
              <CardTitle>P6 Certificates</CardTitle>
              <CardDescription>Employee annual tax deduction certificates (CSV for e-Taxes portal)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 relative z-10">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500 uppercase">Tax Year</label>
                <Select value={taxYear} onValueChange={setTaxYear}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select Year" />
                  </SelectTrigger>
                  <SelectContent>
                    {[0,1,2].map(i => {
                      const y = currentYear - i;
                      return <SelectItem key={y} value={String(y)}>{y}</SelectItem>;
                    })}
                  </SelectContent>
                </Select>
              </div>
              <ReturnCurrencySelect choices={jurisdiction.currencies} value={reportCurrency} onChange={setReportCurrency} />
              <Button onClick={handleP6} disabled={busy !== null} variant="outline" className="w-full gap-2 border-amber-200 text-amber-700 hover:bg-amber-50 dark:border-amber-900 dark:text-amber-400 dark:hover:bg-amber-900/20">
                {busy === "p6" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} View table
              </Button>
            </CardContent>
          </Card>
          )}

          {/* ZIMDEF Levy Card */}
          {levies(STATUTORY_RULE_CODES.zimdef) && (
          <Card className="border-rose-100 dark:border-rose-900/40 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
            <div className="absolute top-0 right-0 w-32 h-32 bg-rose-50 dark:bg-rose-900/10 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110" />
            <CardHeader className="pb-3 relative z-10">
              <div className="h-10 w-10 bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 rounded-lg flex items-center justify-center mb-2">
                <Calendar className="h-5 w-5" />
              </div>
              <CardTitle>ZIMDEF & Standards Levy</CardTitle>
              <CardDescription>Monthly Manpower and Standards Development return</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 relative z-10">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500 uppercase">Month</label>
                <Input type="month" value={month} onChange={(e: any) => setMonth(e.target.value)} />
              </div>
              <ReturnCurrencySelect choices={jurisdiction.currencies} value={reportCurrency} onChange={setReportCurrency} />
              <Button onClick={handleZimdef} disabled={busy !== null} variant="outline" className="w-full gap-2 border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-900/20">
                {busy === "zimdef" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />} Generate Report
              </Button>
              {zimdef && <div className="space-y-3"><table className="w-full text-sm"><caption className="sr-only">ZIMDEF monthly return summary</caption><tbody>
                {[["Gross wage bill", money(zimdef.totalGrossWageBill, zimdef.currency)], ["ZIMDEF", money(zimdef.zimdefAmount, zimdef.currency)], ["Standards levy", money(zimdef.standardsLevyAmount, zimdef.currency)], ["Total due", money(zimdef.totalDue, zimdef.currency)]].map(([label, value]) => <tr key={label} className="border-b"><th scope="row" className="py-2 text-left font-medium">{label}</th><td className="py-2 text-right">{value}</td></tr>)}
              </tbody></table><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => exportSummary("zimdef")}><Download className="mr-2 h-4 w-4" />Download CSV</Button><Button variant="outline" size="sm" onClick={() => printSummary("ZIMDEF & Standards Levy Summary", `Period: ${month} · Currency: ${zimdef.currency}`, [["Gross wage bill", money(zimdef.totalGrossWageBill, zimdef.currency)], ["ZIMDEF (1%)", money(zimdef.zimdefAmount, zimdef.currency)], ["Standards levy", money(zimdef.standardsLevyAmount, zimdef.currency)], ["Total due", money(zimdef.totalDue, zimdef.currency)]])}><Printer className="mr-2 h-4 w-4" />Print / PDF</Button></div></div>}
            </CardContent>
          </Card>
          )}

        </div>

        {preview && preview.context === `${taxYear}|${reportCurrency}` && (
          <Card className="border-slate-200 dark:border-slate-800 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle>{preview.kind === "itf16" ? "ITF16" : "P6"} table preview</CardTitle>
                <CardDescription>{taxYear} · {reportCurrency === "any" ? "Period currency" : reportCurrency} · {preview.rows.length} employee{preview.rows.length === 1 ? "" : "s"}</CardDescription>
              </div>
              <Button variant="outline" onClick={() => downloadCSV(preview.filename, preview.csv)} disabled={!preview.rows.length}>
                <Download className="mr-2 h-4 w-4" /> Download CSV
              </Button>
            </CardHeader>
            <CardContent>
              {preview.rows.length ? (
                <div className="max-h-[32rem] overflow-auto rounded-md border" role="region" aria-label="Report table" tabIndex={0}>
                  <table className="w-full min-w-max text-sm">
                    <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900">
                      <tr>{preview.headers.map((header, index) => <th key={index} scope="col" className="whitespace-nowrap border-b px-3 py-2 text-left font-semibold">{header}</th>)}</tr>
                    </thead>
                    <tbody>{previewPage.rows.map((row, rowIndex) => (
                      <tr key={rowIndex} className="even:bg-slate-50 dark:even:bg-slate-900/40">
                        {preview.headers.map((_, index) => <td key={index} className="whitespace-nowrap border-b px-3 py-2">{row[index] ?? ""}</td>)}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-slate-500">No finalized payroll lines for this period and currency.</p>}
              <ListPagination {...previewPage.controls} />
            </CardContent>
          </Card>
        )}
      </div>
    </HRLayout>
  );
}
