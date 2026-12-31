import { EmployerHeader, PrintReport } from "./employer";
import { useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  ListPagination,
  useListPagination,
} from "@/components/hr/pagination";
import { HRLayout } from "./layout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  jurisdictionForCountry,
  jurisdictionLevies,
  STATUTORY_RULE_CODES,
} from "@shared/statutory/jurisdictions";

/**
 * A return is filed in one currency at a time, so the export takes ?currency=.
 * "All runs" stays available: the server accepts it when the period only used one.
 */
function ReturnCurrencySelect({
  choices,
  value,
  onChange,
}: {
  choices: string[];
  value: string;
  onChange: (next: string) => void;
}) {
  if (choices.length < 2) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-slate-500 uppercase">
        Return currency
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Currency" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">All runs in the period</SelectItem>
          {choices.map((code) => (
            <SelectItem key={code} value={code}>
              {code === "SPLIT" ? "SPLIT (USD/ZiG)" : code}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function parseReportCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (char === '"') {
      if (quoted && csv[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && csv[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export default function ZimraReports() {
  const { user } = useAuth();
  const { activeCompanyId, activeCompany } = useActiveCompany(
    !!user,
    user?.id ?? null,
  );
  const companyId = activeCompanyId ?? null;

  const jurisdiction = jurisdictionForCountry(activeCompany?.country);
  const levies = (ruleCode: string) =>
    jurisdictionLevies(jurisdiction, ruleCode);

  // A return is filed in one currency at a time, so "any" means "whatever the
  // period holds" and the server refuses it when two currencies were paid.
  const params = new URLSearchParams(useSearch());
  const currency = params.get("currency") ?? "";
  const [reportCurrency, setReportCurrency] = useState(
    ["USD", "ZiG", "SPLIT"].includes(currency) ? currency : "any",
  );
  const currencyQuery =
    reportCurrency === "any"
      ? ""
      : `&currency=${encodeURIComponent(reportCurrency)}`;

  const [location] = useLocation();
  const titles: Record<string, string> = {
    p2: "P2 monthly return",
    itf16: "ITF16 annual return",
    p6: "P6 certificates",
    zimdef: "ZIMDEF and standards levy",
  };
  const slug = location.split("/")[3];
  const kind = titles[slug] ? slug : "p2";
  const annual = kind === "p6" || kind === "itf16";
  const [period, setPeriod] = useState(
    params.get(annual ? "taxYear" : "month") ?? new Date().toISOString().slice(0, annual ? 4 : 7),
  );
  const valid = annual ? /^\d{4}$/.test(period) : /^\d{4}-\d{2}$/.test(period);
  const employeeId = kind === "p6" ? params.get("employeeId") : null;
  const employeeQuery = employeeId ? "&employeeId=" + encodeURIComponent(employeeId) : "";
  const path = `/api/companies/${companyId}/payroll/exports/${kind}?${annual ? "taxYear" : "month"}=${period}&format=csv${currencyQuery}${employeeQuery}`;
  const supported = levies(
    kind === "zimdef"
      ? STATUTORY_RULE_CODES.zimdef
      : STATUTORY_RULE_CODES.aidsLevy,
  );
  const { data, error, isLoading } = useQuery({
    queryKey: [path],
    enabled: !!companyId && valid && supported,
    retry: false,
    queryFn: async () => {
      const response = await apiFetch(path);
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const reasons = new Set<string>();
        if (Array.isArray(body?.issues)) {
          for (const issue of body.issues) {
            if (typeof issue?.message === "string") reasons.add(issue.message);
          }
        }
        throw new Error(
          reasons.size
            ? Array.from(reasons).join("\n")
            : body?.message || "Could not load this return.",
        );
      }
      const csv = await response.text();
      const [headers, ...rows] = parseReportCsv(csv);
      if (!headers || headers.length < 2)
        throw new Error("Unexpected report format");
      const usd=response.headers.get("X-Payroll-Net-USD");
      const zig=response.headers.get("X-Payroll-Net-ZiG");
      const payments=usd!==null && zig!==null ? "Net payments · USD "+usd+" · ZiG "+zig : "";
      return { csv, headers, rows, payments };
    },
  });
  const page = useListPagination<string[]>(data?.rows ?? [], [path]);
  const download = () => {
    if (!data) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([data.csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = `${kind}_${period}_${reportCurrency}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  let issue =
    "Unable to load this return. Check the period, currency and payroll status.";
  if (error instanceof Error) issue = error.message;
  return (
    <HRLayout>
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">{titles[kind]}</h1>
        {employeeId && <a className="underline" href={`/hr/reports/p6?taxYear=${period}${currencyQuery}`}>View all employees</a>}
        <EmployerHeader companyId={companyId} />
        {data?.payments && <p className="text-sm"><strong>{data.payments}</strong> · Return amounts in USD equivalent</p>}
        <Card>
          <CardContent className="pt-5 space-y-5">
            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
              <label className="text-sm font-medium">
                {annual ? "Tax year" : "Payroll month"}
                <Input
                  className="mt-1"
                  type={annual ? "number" : "month"}
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                />
              </label>
              <ReturnCurrencySelect
                choices={jurisdiction.currencies}
                value={reportCurrency}
                onChange={setReportCurrency}
              />
              <Button
                className="ml-auto"
                variant="outline"
                onClick={download}
                disabled={!data?.rows.length}
              >
                Export CSV
              </Button>
              {!!data?.rows.length && (
                <PrintReport
                  companyId={companyId}
                  title={[titles[kind], period, data.payments ? "USD equivalent · "+data.payments : reportCurrency].join(" · ")}
                  columns={data.headers}
                  rows={() => data.rows}
                />
              )}
            </div>
            {!supported ? (
              <p>This return is unavailable for {jurisdiction.name} payroll.</p>
            ) : !valid ? (
              <p>Select a valid period.</p>
            ) : error ? (
              <div
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
              >
                <p className="font-semibold">Return unavailable</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {issue.split("\n").map((reason, i) => (
                    <li key={i}>{reason}</li>
                  ))}
                </ul>
              </div>
            ) : isLoading ? (
              <p>Loading return…</p>
            ) : !data?.rows.length ? (
              <p>No eligible records for this period.</p>
            ) : (
              <>
                <div className="overflow-auto rounded-lg border">
                  <table className="w-full min-w-max text-sm">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        {data.headers.map((h, i) => (
                          <th className="p-3 text-left" key={i}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {page.rows.map((row, i) => (
                        <tr key={i} className="border-t">
                          {row.map((v, j) => (
                            <td key={j} className="p-3 tabular-nums">
                              {v}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ListPagination {...page.controls} />
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </HRLayout>
  );
}
