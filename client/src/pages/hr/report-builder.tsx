import {apiRequest} from "@/lib/queryClient";
import { EmployerHeader, PrintReport } from "./employer";
import { useBranchContext } from "@/lib/branch-context";
import {
  dimensions,
  emptyFilters,
  filterRows,
  invalidRange,
  type Field,
  type Filters,
} from "./report-filters";
import { useState } from "react";
import { isHrOnly } from "@/lib/product-scope";
import { Redirect, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { HRLayout } from "./layout";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useAuth } from "@/hooks/use-auth";
import {
  ListPagination,
  useListPagination,
} from "@/components/hr/pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { displayCurrency, formatMoney } from "@shared/currency";

type Column = {
  key: string;
  title: string;
  value: (line: any) => unknown;
  money?: boolean;
  denomination?: string;
};
const amount = (n: unknown) => Math.round(Number(n ?? 0) * 100);
const columns: Column[] = [
  {
    key: "taxable",
    title: "Taxable income",
    value: (l) => l.snapshot?.taxableIncome,
    money: true,
  },
  {
    key: "taxDue",
    title: "PAYE + levy",
    value: (l) => (amount(l.runData.paye) + amount(l.runData.aidsLevy)) / 100,
    money: true,
  },
  {
    key: "nssaStatus",
    title: "NSSA number",
    value: (l) => (l.employee?.nssaNumber?.trim() ? "Recorded" : "Missing"),
  },
  {
    key: "totalNssa",
    title: "Combined NSSA",
    value: (l) =>
      (amount(l.runData.nssaEmployee) + amount(l.runData.nssaEmployer)) / 100,
    money: true,
  },
  {
    key: "other",
    title: "Other deductions",
    value: (l) =>
      (amount(l.runData.totalDeductions) -
        ["paye", "aidsLevy", "nssaEmployee", "necEmployee"].reduce(
          (n, k) => n + amount(l.runData[k]),
          0,
        ) -
        amount(l.snapshot?.pensionEmployee ?? l.runData.pensionEmployee)) /
      100,
    money: true,
  },
  {
    key: "number",
    title: "Employee number",
    value: (l) => l.employee?.employeeNumber,
  },
  {
    key: "name",
    title: "Employee",
    value: (l) =>
      `${l.employee?.firstName ?? ""} ${l.employee?.lastName ?? ""}`.trim(),
  },
  {
    key: "basic",
    title: "Basic salary",
    value: (l) => l.runData?.basicSalary,
    money: true,
  },
  {
    key: "allowances",
    title: "Allowances",
    value: (l) => l.runData?.totalAllowances,
    money: true,
  },
  {
    key: "gross",
    title: "Gross pay",
    value: (l) => l.runData?.grossSalary,
    money: true,
  },
  { key: "paye", title: "PAYE", value: (l) => l.runData?.paye, money: true },
  {
    key: "aids",
    title: "AIDS levy",
    value: (l) => l.runData?.aidsLevy,
    money: true,
  },
  {
    key: "nssa",
    title: "NSSA employee",
    value: (l) => l.runData?.nssaEmployee,
    money: true,
  },
  {
    key: "deductions",
    title: "Total deductions",
    value: (l) => l.runData?.totalDeductions,
    money: true,
  },
  {
    key: "net",
    title: "Net pay",
    value: (l) => l.runData?.netSalary,
    money: true,
  },
  {
    key: "nec",
    title: "NEC employee",
    value: (l) => l.runData?.necEmployee,
    money: true,
  },
  {
    key: "pension",
    title: "Pension employee",
    value: (l) =>
      l.snapshot?.pensionEmployee ?? l.runData?.pensionEmployee ?? 0,
    money: true,
  },
  {
    key: "employerNssa",
    title: "NSSA employer",
    value: (l) => l.runData?.nssaEmployer,
    money: true,
  },
  {
    key: "employerNec",
    title: "NEC employer",
    value: (l) => l.runData?.necEmployer,
    money: true,
  },
  {
    key: "employerPension",
    title: "Pension employer",
    value: (l) => l.runData?.pensionEmployer,
    money: true,
  },
  {
    key: "zimdef",
    title: "ZIMDEF",
    value: (l) => l.employerCosts?.zimdef,
    money: true,
  },
  {
    key: "apwcs",
    title: "APWCS",
    value: (l) => l.employerCosts?.apwcs,
    money: true,
  },
  {
    key: "standards",
    title: "Standards levy",
    value: (l) => l.employerCosts?.standardsLevy,
    money: true,
  },
  {
    key: "ytdGross",
    title: "YTD gross",
    value: (l) => l.ytd?.gross,
    money: true,
  },
  { key: "ytdPaye", title: "YTD PAYE", value: (l) => l.ytd?.paye, money: true },
  { key: "ytdNet", title: "YTD net", value: (l) => l.ytd?.net, money: true },
  {
    key: "employerCost",
    title: "Employer cost",
    value: (l) =>
      Number(l.runData?.grossSalary ?? 0) + Number(l.employerCosts?.total ?? 0),
    money: true,
  },
];
const presets: Record<string, string[]> = {
  salary: [
    "number",
    "name",
    "basic",
    "allowances",
    "gross",
    "deductions",
    "net",
  ],
  tax: ["number", "name", "gross", "taxable", "paye", "aids", "taxDue"],
  nssa: [
    "number",
    "name",
    "nssaStatus",
    "gross",
    "nssa",
    "employerNssa",
    "totalNssa",
  ],
  cost: [
    "number",
    "name",
    "gross",
    "employerNssa",
    "employerNec",
    "employerPension",
    "zimdef",
    "standards",
    "apwcs",
    "employerCost",
  ],
  deductions: [
    "number",
    "name",
    "gross",
    "paye",
    "aids",
    "nssa",
    "nec",
    "pension",
    "other",
    "deductions",
    "net",
  ],
  net: ["number", "name", "gross", "deductions", "net"],
  ytd: ["number", "name", "ytdGross", "ytdPaye", "ytdNet"],
};
const csvCell = (value: unknown) =>
  `"${String(value ?? "").replaceAll('"', '""')}"`;
export default function PayrollReportBuilder({
  fixed,
  title,
}: { fixed?: string; title?: string } = {}) {
  const { user } = useAuth();
  const { activeCompanyId } = useActiveCompany(!!user, user?.id ?? null);
  const companyId = activeCompanyId ?? null;
  const {data:access}=useQuery<{bank:boolean;approve:boolean;export:boolean}>({
    queryKey:["/api/companies/"+companyId+"/payroll/controls/access"],enabled:!!companyId,staleTime:0
  });
  const searchParams = useSearch();
  const requestedPreset =
    new URLSearchParams(searchParams).get("preset") ?? "salary";
  const initialPreset: string =
    fixed ??
    (Object.prototype.hasOwnProperty.call(presets, requestedPreset)
      ? requestedPreset
      : "salary");
  const [choice, setRunId] = useState("");
  const [preset, setPreset] = useState(initialPreset);
  const [selected, setSelected] = useState<string[]>(presets[initialPreset]);
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState({ companyId, filters: emptyFilters });
  const filters = scope.companyId === companyId ? scope.filters : emptyFilters;
  const [layoutName,setName]=useState("");
  const [hint,showHint]=useState("");
  const [saving,setSaving]=useState(false);
  const layoutPath="/api/companies/"+companyId+"/payroll/controls/templates";
  const layouts=useQuery<any[]>({queryKey:[layoutPath,user?.id],queryFn:async()=>(await apiRequest("GET",layoutPath)).json(),enabled:!!companyId&&!fixed&&isHrOnly,staleTime:0});
  async function saveLayout(){
    setSaving(true);
    try{
      await apiRequest("POST",layoutPath,{name:layoutName,preset,selected,filters});
      await layouts.refetch();showHint("Version saved. Run selection and employee search are excluded.");
    }catch(e:any){showHint(e.message)}finally{setSaving(false)}
  }
  const change = (key: keyof Filters, value: string) =>
    setScope({ companyId, filters: { ...filters, [key]: value } });
  function clear() {
    setScope({ companyId, filters: emptyFilters });
    setSearch("");
  }
  const { branches } = useBranchContext();
  const { data: departments = [] } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/payroll/departments`],
    enabled: !!companyId && isHrOnly,
  });
  const { data: positions = [] } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/payroll/positions`],
    enabled: !!companyId && isHrOnly,
  });
  const branchNames = new Map<number, string>(
    branches.map((b) => [b.id, b.name]),
  );
  const groupNames: Record<Field, Map<number, string>> = {
    branchId: branchNames,
    departmentId: new Map(departments.map((d) => [d.id, d.name])),
    positionId: new Map(positions.map((p) => [p.id, p.title])),
  };
  const groupLabels: Record<Field, string> = {
    branchId: "Branch",
    departmentId: "Department",
    positionId: "Position",
  };
  const groupKeys = Object.keys(groupLabels) as Field[];
  const available: Column[] = isHrOnly
    ? [
        ...columns,
        ...groupKeys.map((k) => ({
          key: k,
          title: groupLabels[k],
          value: (l: any) =>
            l.employee?.[k] == null
              ? "Unassigned"
              : (groupNames[k].get(l.employee[k]) ?? "#" + l.employee[k]),
        })),
        {
          key: "tinStatus",
          title: "ZIMRA TIN status",
          value: (l: any) =>
            l.employee?.zimraTaxNumber?.trim() ? "Recorded" : "Missing",
        },
      ]
    : columns;
  const {
    data: runs = [],
    isLoading: waiting,
    isError: failed,
  } = useQuery<any[]>({
    queryKey: [`/api/companies/${companyId}/payroll/runs`],
    enabled: !!companyId,
  });
  const runId = runs.some((r) => String(r.id) === choice)
    ? choice
    : String(
        runs.find((r) => r.status !== "REVERSED")?.id ?? runs[0]?.id ?? "",
      );
  const { data, isLoading, isError } = useQuery<any>({
    queryKey: [`/api/companies/${companyId}/payroll/runs/${runId}/report`],
    enabled: !!companyId && !!runId,
  });
  const visible: Column[] = selected
    .map((key) => available.find((c) => c.key === key)!)
    .filter(Boolean);
  const split = data?.run?.currency === "SPLIT";
  if(split){
    for(const [key,field,label] of [["net","netSalary","Net"],["paye","paye","PAYE + levy"],["nssa","nssaEmployee","Employee NSSA"]]){
      const index=visible.findIndex(c=>c.key===key);
      if(index<0)continue;
      visible.splice(index,1,{...visible[index],title:visible[index].title+" (USD equivalent)"},
        ...["USD","ZiG"].map(denomination=>({
          key:key+denomination,title:label+" "+denomination,denomination,money:true,
          value:(l:any)=>l.runData[field+(denomination==="USD"?"Usd":"Zig")]
        })));
    }
  }
  const source = data?.lines ?? [];
  const lines = filterRows(source, search, filters);
  const activeCount =
    Object.keys(filters).filter(
      (k) => filters[k as keyof Filters] !== emptyFilters[k as keyof Filters],
    ).length + Number(!!search.trim());
  function picker(key: keyof Filters, label: string, options: string[][]) {
    return (
      <label className="flex flex-col gap-1 text-sm font-medium" key={key}>
        {label}
        <select
          value={filters[key]}
          onChange={(e) => change(key, e.target.value)}
          className="h-10 w-full min-w-0 rounded-md border bg-background px-2 font-normal"
        >
          {options.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const page = useListPagination<any>(lines, [
    companyId,
    runId,
    search,
    selected.join(","),
    JSON.stringify(filters),
  ]);
  const currency = displayCurrency(data?.run?.currency ?? "USD");
  const exportCsv = async () => {
    try{await apiRequest("POST","/api/companies/"+companyId+"/payroll/controls/export",{runId:Number(runId),preset,count:lines.length})}
    catch(err:any){window.alert(err.message);return}
    const csv = [
      visible.map((c) => csvCell(c.title)).join(","),
      ...lines.map((l: any) =>
        visible.map((c) => csvCell(c.value(l))).join(","),
      ),
    ].join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `payroll_${preset}_run_${runId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  if (
    isHrOnly &&
    !fixed &&
    requestedPreset &&
    new URLSearchParams(searchParams).has("preset") &&
    Object.prototype.hasOwnProperty.call(presets, requestedPreset)
  ) {
    return (
      <Redirect
        to={
          requestedPreset === "salary"
            ? "/hr/reports"
            : "/hr/reports/" + requestedPreset
        }
      />
    );
  }
  return (
    <HRLayout>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">
          {title ?? "Payroll report builder"}
        </h1>
        <EmployerHeader companyId={companyId} />
        {!fixed&&isHrOnly&&<div className="rounded-xl border p-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <select className="max-w-full rounded-md border p-2 text-sm bg-background" value="" aria-label="My report versions" onChange={e=>{
            const row=layouts.data?.find(r=>String(r.id)===e.target.value);
            if(!row)return;
            const layout=row.layout;
            setSelected(layout.selected.filter((key:string)=>available.some(c=>c.key===key)));
            setPreset(layout.preset);setScope({companyId,filters:layout.filters});setSearch("");setName(layout.name);
            showHint("Loaded version #"+row.id+" for the selected run.");
          }}><option value="">My saved layouts</option>{layouts.data?.map(r=><option key={r.id} value={r.id}>{r.layout.name} · #{r.id} · {new Date(r.stamp).toLocaleDateString()}</option>)}</select>
          <input className="rounded-md border p-2 text-sm bg-background" placeholder="Layout name" value={layoutName} maxLength={60} onChange={e=>setName(e.target.value)}/>
          <Button variant="outline" disabled={saving||layoutName.trim().length<2||!selected.length||invalidRange(filters)} onClick={saveLayout}>Save new version</Button>
        </div><p className="text-sm text-muted-foreground">{layouts.isError?"Unable to load saved layouts.":hint||"Private to your account and company. Saves columns and filters without employee data."}</p></div>}
        {fixed === "ytd" && (
          <p className="text-sm text-muted-foreground">
            All non-reversed runs in the selected tax year and currency,
            including drafts, for employees in the selected run.
          </p>
        )}
        {fixed === "cost" && (
          <p className="text-sm text-muted-foreground">
            Employer cost includes gross pay, employer contributions and levies.
          </p>
        )}
        {fixed === "nssa" && (
          <p className="text-sm text-muted-foreground">
            Review both contributions and registration status. This schedule
            does not submit a return.
          </p>
        )}
        <Card>
          <CardContent className="space-y-4 pt-5">
            <div
              className={
                fixed
                  ? "grid min-w-0 grid-cols-1 gap-4 [&>div]:min-w-0 md:grid-cols-2"
                  : "grid min-w-0 grid-cols-1 gap-4 [&>div]:min-w-0 md:grid-cols-3"
              }
            >
              <div>
                <label className="mb-1 block text-sm font-medium">
                  Pay run
                </label>
                <Select
                  value={runId}
                  onValueChange={(id) => {
                    setRunId(id);
                    clear();
                  }}
                >
                  <SelectTrigger className="min-w-0 h-auto min-h-10 text-left whitespace-normal max-w-full">
                    <SelectValue className="min-w-0 whitespace-normal break-words" placeholder="Choose a pay run" />
                  </SelectTrigger>
                  <SelectContent>
                    {runs.map((r: any) => (
                      <SelectItem key={r.id} value={String(r.id)}>
                        #{r.id} · {String(r.periodStart).slice(0, 10)} –{" "}
                        {String(r.periodEnd).slice(0, 10)} · {r.currency} ·{" "}
                        {r.runType === "BONUS" ? "Bonus" : "Regular"} ·{" "}
                        {r.branchId
                          ? (branchNames.get(r.branchId) ??
                            "Branch #" + r.branchId)
                          : "All branches"}{" "}
                        · {String(r.status).replaceAll("_", " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {!fixed && (
                <div>
                  <label className="mb-1 block text-sm font-medium">
                    Report
                  </label>
                  <Select
                    value={preset}
                    onValueChange={(v) => {
                      setPreset(v);
                      setSelected(presets[v] ?? selected);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="salary">Salary register</SelectItem>
                      <SelectItem value="nssa">NSSA contributions</SelectItem>
                      <SelectItem value="tax">Tax and deductions</SelectItem>
                      <SelectItem value="cost">
                        Employer cost and levies
                      </SelectItem>
                      <SelectItem value="deductions">
                        Deductions register
                      </SelectItem>
                      <SelectItem value="net">Net pay schedule</SelectItem>
                      <SelectItem value="ytd">Year-to-date summary</SelectItem>
                      <SelectItem value="custom">Custom</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div>
                <label className="mb-1 block text-sm font-medium">
                  Find employee
                </label>
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name or employee number"
                />
              </div>
            </div>
            {isHrOnly && data?.run && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {lines.length} of {source.length} employees
                  </span>
                  <button
                    className="text-sm font-semibold text-[#702261] dark:text-purple-300 disabled:opacity-50"
                    type="button"
                    disabled={!activeCount}
                    onClick={clear}
                  >
                    Reset filters
                  </button>
                </div>
                <details className="rounded-lg border p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    Filters and sorting
                    {activeCount ? " (" + activeCount + ")" : ""} · Branch,
                    position, registration and pay
                  </summary>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {groupKeys.map((k) =>
                      picker(k, groupLabels[k], [
                        ["", "All"],
                        ...dimensions(source, k, groupNames[k]).map((x) => [
                          x.id,
                          x.name,
                        ]),
                      ]),
                    )}
                    {picker("registration", "Registration", [
                      ["", "All employees"],
                      ["either", "Missing either number"],
                      ["nssa", "Missing NSSA"],
                      ["tin", "Missing ZIMRA TIN"],
                      ["both", "Missing both"],
                      ["complete", "Both recorded"],
                    ])}
                    {picker("pay", "Amount to filter", [
                      ["netSalary", "Net pay"],
                      ["grossSalary", "Gross pay"],
                      ["basicSalary", "Basic salary"],
                      ["totalDeductions", "Total deductions"],
                      ["paye", "PAYE"],
                    ])}
                    {(["min", "max"] as const).map((k) => (
                      <label key={k} className="text-sm font-medium">
                        {k === "min" ? "Minimum" : "Maximum"} ({currency})
                        <Input
                          className="mt-1"
                          type="number"
                          step="0.01"
                          min="0"
                          value={filters[k]}
                          placeholder="No limit"
                          onChange={(e) => change(k, e.target.value)}
                        />
                      </label>
                    ))}
                    {picker("sort", "Sort by", [
                      ["", "Default order"],
                      ["surname", "Surname"],
                      ["number", "Employee number"],
                      ["desc", "Amount ↓"],
                      ["asc", "Amount ↑"],
                    ])}
                  </div>
                  {invalidRange(filters) && (
                    <p className="mt-2 text-sm text-red-600" role="alert">
                      Enter a nonnegative range with the minimum at or below the
                      maximum.
                    </p>
                  )}
                  <p className="mt-3 text-xs text-muted-foreground">
                    Amounts come from this pay run. Staff assignments and
                    registration use current records. Totals and CSV include all
                    matching pages.
                  </p>
                </details>
              </>
            )}
            {!fixed && (
              <div>
                <details>
                  <summary className="cursor-pointer mb-3 text-sm font-medium">
                    Choose columns ({selected.length})
                  </summary>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {available.map((c) => (
                      <label
                        key={c.key}
                        className="flex items-center gap-2 text-sm"
                      >
                        <Checkbox
                          checked={selected.includes(c.key)}
                          onCheckedChange={(yes) => {
                            setPreset("custom");
                            setSelected((current) =>
                              yes
                                ? [...current, c.key]
                                : current.filter((k) => k !== c.key),
                            );
                          }}
                        />
                        {c.title}
                      </label>
                    ))}
                  </div>
                </details>
                {!selected.length && (
                  <p role="alert">Select at least one column.</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
        {!waiting && !failed && !runs.length && (
          <p>No pay runs available for this company.</p>
        )}
        {(isError || failed) && (
          <p role="alert" className="text-sm text-red-600">
            Could not load the report.
          </p>
        )}
        {(waiting || isLoading) && (
          <p className="text-sm text-muted-foreground">Loading report…</p>
        )}
        {data?.run && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                {!fixed && <CardTitle>Report preview</CardTitle>}
                <p className="text-sm text-muted-foreground">
                  {lines.length} employees · {split ? "USD equivalent · 1 USD = "+Number(data.run.exchangeRate)+" ZiG" : currency} · {data.run.status}
                  {split && <span className="block font-semibold">Net payments · USD {(lines.reduce((a,l)=>a+amount(l.runData.netSalaryUsd),0)/100).toFixed(2)} · ZiG {(lines.reduce((a,l)=>a+amount(l.runData.netSalaryZig),0)/100).toFixed(2)}</span>}
                </p>
              </div>
              <Button
                variant="outline"
                onClick={exportCsv}
                title={access?.export?"Download current report":"Payroll export permission required"} disabled={!access?.export||!lines.length || !visible.length}
              >
                Export CSV
              </Button>
              {!!lines.length && !!visible.length && (
                <PrintReport
                  companyId={companyId}
                  title={[
                    title || "Payroll report",
                    data.run.periodStart,
                    data.run.periodEnd,
                    split ? "USD equivalent · 1 USD = "+Number(data.run.exchangeRate)+" ZiG" : currency,
                    data.run.status,
                  ].join(" · ")}
                  columns={visible.map((c) => c.title)}
                  rows={() => lines.map((l) => visible.map((c) => c.value(l)))}
                />
              )}
            </CardHeader>
            <CardContent>
              <div
                className="overflow-x-auto rounded-md border"
                role="region"
                aria-label="Payroll report table"
                tabIndex={0}
              >
                <table className="w-full min-w-max text-sm">
                  <thead className="bg-slate-100 dark:bg-slate-900">
                    <tr>
                      {visible.map((c) => (
                        <th
                          key={c.key}
                          scope="col"
                          className="border-b px-3 py-2 text-left"
                        >
                          {c.title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {page.rows.map((l: any, i: number) => (
                      <tr
                        key={l.runData?.id ?? i}
                        className="even:bg-slate-50 dark:even:bg-slate-900/40"
                      >
                        {visible.map((c) => (
                          <td key={c.key} className="border-b px-3 py-2">
                            {c.money
                              ? c.value(l) == null
                                ? "—"
                                : formatMoney(c.value(l), c.denomination ?? currency)
                              : String(c.value(l) ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {lines.length > 0 && visible.length > 0 && (
                    <tfoot className="border-t bg-purple-50 font-semibold dark:bg-purple-950">
                      <tr>
                        {visible.map((c, i) => (
                          <td key={c.key} className="px-3 py-3 tabular-nums">
                            {c.money
                              ? lines.some((l: any) => c.value(l) == null)
                                ? "—"
                                : formatMoney(
                                    lines.reduce(
                                      (sum: number, l: any) =>
                                        sum +
                                        Math.round(
                                          Number(c.value(l) ?? 0) * 100,
                                        ),
                                      0,
                                    ) / 100,
                                    c.denomination ?? currency,
                                  )
                              : i === 0
                                ? "Total"
                                : ""}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
              {!lines.length && (
                <p className="py-5 text-center text-sm text-muted-foreground">
                  No employees match this report.
                </p>
              )}
              <ListPagination {...page.controls} />
            </CardContent>
          </Card>
        )}
      </div>
    </HRLayout>
  );
}
