import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { Layout } from "@/components/layout";
import { PageHeader } from "@/components/page-header";
import { useActiveCompany } from "@/hooks/use-active-company";
import { apiFetch } from "@/lib/api";
import { projectInventory } from "@/lib/inventory-projections";
import { downloadCsv, generateCsv } from "@/lib/report-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ListPagination, useListPagination } from "@/components/ui/list-pagination";

const titles: Record<string, string> = { "projected-sales": "Projected Sales", replenishment: "Stock Replenishment", "stock-takes": "Stock Take Reports", transfers: "Stock Transfer Reports" };
const number = (value: unknown) => Number(value || 0);
export default function InventoryAnalysisPage() {
  const [location] = useLocation();
  const kind = location.split("/").pop() || "projected-sales";
  const forecast = kind === "projected-sales" || kind === "replenishment";
  const { activeCompanyId } = useActiveCompany();
  const [start, setStart] = useState(format(subDays(new Date(), 29), "yyyy-MM-dd"));
  const [end, setEnd] = useState(format(new Date(), "yyyy-MM-dd"));
  const [horizon, setHorizon] = useState(30);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [selectedTake, setSelectedTake] = useState("");
  const validDates = !!start && !!end && start <= end;
  const report = useQuery({
    queryKey: ["inventory-analysis", activeCompanyId, kind],
    enabled: !!activeCompanyId,
    queryFn: async () => {
      const get = async (path: string) => {
        const response = await apiFetch(`/api/companies/${activeCompanyId}/${path}`);
        if (!response.ok) throw new Error("Unable to load this report. Check your access and try again.");
        return response.json();
      };
      if (forecast) {
        return get("reports/inventory-projection-data");
      }
      return { stock: [], movements: [], records: await get(kind === "transfers" ? "inventory/transfers" : "stock-takes") };
    },
  });
  const takes = report.data?.records || [];
  const activeTake = kind === "stock-takes" && takes.some((take: any) => String(take.id) === selectedTake) ? selectedTake : "";
  const detail = useQuery({
    queryKey: ["inventory-report-stock-take", activeCompanyId, activeTake],
    enabled: !!activeCompanyId && !!activeTake,
    queryFn: async () => {
      const response = await apiFetch(`/api/stock-takes/${activeTake}`);
      if (!response.ok) throw new Error("Unable to load stock take details.");
      return response.json();
    },
  });
  let rows: Record<string, any>[] = [];
  let columns: { key: string; header: string }[];
  if (forecast) {
    rows = projectInventory(report.data?.stock || [], report.data?.movements || [], start, end, horizon);
    if (kind === "replenishment") rows = rows.filter(row => row.replenish > 0);
    columns = [{ key: "product", header: "Product" }, { key: "sku", header: "SKU" }, { key: "onHand", header: "On hand now" }, { key: "unitsSold", header: "Units sold" }, { key: "daily", header: "Units / day" }, { key: "projected", header: `Projected units (${horizon} days)` }, { key: "cover", header: "Days of cover" }, { key: "replenish", header: "Suggested replenishment" }];
  } else if (kind === "transfers") {
    rows = takes.filter((record: any) => (status === "all" || record.status === status) && String(record.createdAt).slice(0, 10) >= start && String(record.createdAt).slice(0, 10) <= end).flatMap((record: any) => (record.items || []).map((item: any) => ({ reference: record.transferNumber || record.id, date: String(record.createdAt).slice(0, 10), status: record.status, from: record.fromLocationName, to: record.toLocationName, product: item.productName, sku: item.sku, quantity: number(item.quantity), received: item.quantityReceived == null ? "Pending" : number(item.quantityReceived), difference: item.quantityReceived == null ? "Pending" : number(item.quantityReceived) - number(item.quantity) })));
    columns = ["reference", "date", "status", "from", "to", "product", "sku", "quantity", "received", "difference"].map(key => ({ key, header: key === "difference" ? "Received − sent" : key.charAt(0).toUpperCase() + key.slice(1) }));
  } else if (activeTake) {
    rows = (detail.data?.items || []).map((item: any) => ({ product: item.product?.name, sku: item.product?.sku, system: number(item.systemCount), physical: item.physicalCount == null ? "Uncounted" : number(item.physicalCount), variance: item.physicalCount == null ? "Uncounted" : number(item.physicalCount) - number(item.systemCount), varianceValue: item.physicalCount == null ? "Uncounted" : ((number(item.physicalCount) - number(item.systemCount)) * number(item.unitCost)).toFixed(2) }));
    columns = [{ key: "product", header: "Product" }, { key: "sku", header: "SKU" }, { key: "system", header: "System count" }, { key: "physical", header: "Physical count" }, { key: "variance", header: "Quantity variance" }, { key: "varianceValue", header: "Variance at recorded cost" }];
  } else {
    rows = takes.filter((record: any) => (status === "all" || record.status === status) && String(record.startDate).slice(0, 10) >= start && String(record.startDate).slice(0, 10) <= end).map((record: any) => ({ reference: record.id, date: String(record.startDate).slice(0, 10), status: record.status, completed: record.completedAt ? String(record.completedAt).slice(0, 10) : "—", notes: record.notes || "" }));
    columns = ["reference", "date", "status", "completed", "notes"].map(key => ({ key, header: key.charAt(0).toUpperCase() + key.slice(1) }));
  }
  rows = validDates ? rows.filter(row => Object.values(row).some(value => String(value ?? "").toLowerCase().includes(search.toLowerCase()))) : [];
  const pagination = useListPagination(rows, [activeCompanyId, kind, start, end, search, status, horizon, activeTake]);
  const loading = report.isLoading || (!!activeTake && detail.isLoading);
  const error = report.error || (activeTake ? detail.error : null);
  return <Layout><div className="space-y-6">
    <PageHeader title={titles[kind]} subtitle={forecast ? "Plan demand and replenishment using recorded inventory sales." : "Review inventory activity and investigate differences."} />
    <div className="flex flex-wrap items-end gap-3">
      {!activeTake && <><label className="text-sm">From<Input aria-label="From date" type="date" value={start} onChange={e => setStart(e.target.value)} /></label><label className="text-sm">To<Input aria-label="To date" type="date" value={end} onChange={e => setEnd(e.target.value)} /></label></>}
      {forecast && <label className="text-sm">Projection period<select className="block rounded-md border p-2" value={horizon} onChange={e => setHorizon(Number(e.target.value))}>{[7, 30, 60, 90].map(days => <option key={days} value={days}>{days} days</option>)}</select></label>}
      {!forecast && !activeTake && <label className="text-sm">Status<select className="block rounded-md border p-2" value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option>{Array.from(new Set<string>(takes.map((take: any) => take.status))).map(value => <option key={value}>{value}</option>)}</select></label>}
      {kind === "stock-takes" && <label className="text-sm">Count details<select className="block rounded-md border p-2" value={activeTake} onChange={e => setSelectedTake(e.target.value)}><option value="">All stock takes</option>{takes.map((take: any) => <option key={take.id} value={take.id}>#{take.id} · {String(take.startDate).slice(0, 10)} · {take.status}</option>)}</select></label>}
      <Input className="max-w-xs" aria-label="Search report" placeholder="Search report…" value={search} onChange={e => setSearch(e.target.value)} />
      <Button variant="outline" disabled={loading || !!error || !rows.length} onClick={() => downloadCsv(`${kind}-${start}-${end}.csv`, generateCsv(rows, columns))}>Export CSV</Button>
    </div>
    {forecast && <p className="rounded-lg bg-muted p-4 text-sm">Projected units = invoice stock-out units in the selected period ÷ calendar days × projection days. Uses company-wide gross sales before returns; excludes transfers and adjustments. Days of cover uses current stock. Estimates assume the same sales pace, with no seasonality, pending purchases or supplier lead times. No sales history means no demand estimate.</p>}
    {!validDates && <p role="alert" className="text-destructive">Choose a valid date range with the end on or after the start.</p>}
    {error ? <div role="alert"><p>{error.message}</p><Button variant="outline" onClick={() => { void report.refetch(); if (activeTake) void detail.refetch(); }}>Retry</Button></div> : <div className="rounded-lg border bg-card">
      <Table><TableHeader><TableRow>{columns.map(column => <TableHead key={column.key}>{column.header}</TableHead>)}</TableRow></TableHeader><TableBody>
        {loading ? <TableRow><TableCell colSpan={columns.length}>Loading report…</TableCell></TableRow> : !rows.length ? <TableRow><TableCell colSpan={columns.length}>No records match these filters.</TableCell></TableRow> : pagination.rows.map((row, index) => <TableRow key={index}>{columns.map(column => <TableCell key={column.key}>{row[column.key] ?? "—"}</TableCell>)}</TableRow>)}
      </TableBody></Table><ListPagination {...pagination.controls} />
      <p className="p-3 text-sm text-muted-foreground">{rows.length} matching rows{activeTake ? ` · Stock take #${activeTake}` : ""}</p>
    </div>}
  </div></Layout>;
}
