import { Table } from "@/components/ui/table";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import { apiFetch } from "@/lib/api";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { format } from "date-fns";
import { Loader2, Package, History, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useReportExport } from "./report-export";

interface ReportProps {
  companyId: number;
  dateRange: { from: Date; to: Date };
  search: string;
  hideZeroActivity?: boolean;
}

export function InventoryHealthReport({ companyId, search }: ReportProps) {
  const { data, isLoading, error } = useQuery<any[]>({
    queryKey: [api.reports.stockAlerts.path, companyId],
    queryFn: async () => {
      const url = buildUrl(api.reports.stockAlerts.path, { companyId });
      const res = await apiFetch(url);
      if (!res.ok) throw new Error(`Failed to load stock alerts (${res.status})`);
      return res.json();
    },
    enabled: !!companyId,
  });

  const filteredData = (Array.isArray(data) ? data : []).filter(
    (item) =>
      String(item.name || "").toLowerCase().includes(search.toLowerCase()) ||
      String(item.sku || "").toLowerCase().includes(search.toLowerCase()),
  );

  useReportExport(() => ({
    label: "stock-alerts",
    columns: [
      { key: "name", header: "Product" },
      { key: "sku", header: "SKU" },
      { key: "stockLevel", header: "Current Stock" },
      { key: "lowStockThreshold", header: "Threshold" },
    ],
    rows: filteredData,
  }));

  if (isLoading)
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="animate-spin" />
      </div>
    );

  if (error)
    return (
      <div className="m-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
        {(error as Error).message}
      </div>
    );

  return (
    <div className="p-6">
      <Card className="border-none shadow-md bg-white overflow-hidden">
        <CardHeader className="bg-rose-50 border-b border-rose-100">
          <CardTitle className="text-lg font-black text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-5 h-5" /> Low Stock Items
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <Table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100">
                <th className="px-6 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Product
                </th>
                <th className="px-6 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400">
                  SKU
                </th>
                <th className="px-6 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400 text-center">
                  Current Stock
                </th>
                <th className="px-6 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400 text-center">
                  Threshold
                </th>
                <th className="px-6 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400 text-right">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredData?.map((item, index) => {
                const stock = Number(item.stockLevel || 0);
                const threshold = Number(item.lowStockThreshold || 0);
                const isOut = stock <= 0;
                const isLow = !isOut && stock <= threshold;
                return (
                  <tr key={item.id || index} className="hover:bg-rose-50/30">
                    <td className="px-6 py-3 font-semibold text-slate-800">{item.name}</td>
                    <td className="px-6 py-3 text-slate-500">{item.sku || "-"}</td>
                    <td className="px-6 py-3 text-center font-black text-slate-700">{stock.toFixed(0)}</td>
                    <td className="px-6 py-3 text-center text-slate-500">{threshold.toFixed(0)}</td>
                    <td className="px-6 py-3 text-right">
                      <span
                        className={cn(
                          "text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-full",
                          isOut
                            ? "bg-rose-100 text-rose-700"
                            : isLow
                              ? "bg-amber-100 text-amber-700"
                              : "bg-emerald-100 text-emerald-700",
                        )}
                      >
                        {isOut ? "Out of Stock" : isLow ? "Low Stock" : "OK"}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {(!filteredData || filteredData.length === 0) && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-12 text-center text-slate-400 italic "
                  >
                    No low stock items found. Your inventory is healthy!
                  </td>
                </tr>
              )}
            </tbody>
          </Table>
        </div>
      </Card>
    </div>
  );
}

// ── StockOnHandReport ─────────────────────────────────────────────────────────

export function StockOnHandReport({ companyId, search }: ReportProps) {
  const [selectedRow, setSelectedRow] = useState<any>(null);

  const { data, isLoading, error } = useQuery<any[]>({
    queryKey: [api.reports.stockOnHand.path, companyId],
    queryFn: async () => {
      const url = buildUrl(api.reports.stockOnHand.path, { companyId });
      const res = await apiFetch(url);
      if (!res.ok) throw new Error(`Failed to load stock on hand (${res.status})`);
      return res.json();
    },
    enabled: !!companyId,
  });

  const filteredData = (Array.isArray(data) ? data : []).filter(
    (item) =>
      String(item.name || "").toLowerCase().includes(search.toLowerCase()) ||
      String(item.sku || "").toLowerCase().includes(search.toLowerCase()),
  );

  useReportExport(() => ({
    label: "stock-on-hand",
    columns: [
      { key: "name", header: "Product" },
      { key: "sku", header: "SKU" },
      { key: "stockLevel", header: "Stock" },
      { key: "unitCost", header: "Unit Cost" },
      { key: "sellingPrice", header: "Selling Price" },
      { key: "totalValue", header: "Value" },
    ],
    rows: filteredData,
  }));

  if (isLoading)
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="animate-spin" />
      </div>
    );

  if (error)
    return (
      <div className="m-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
        {(error as Error).message}
      </div>
    );

  return (
    <div className="flex h-full min-h-[500px]">
      <div className="w-1/2 border-r border-slate-100 overflow-auto">
        <div className="px-6 py-3 border-b border-slate-100 bg-slate-50 flex justify-between items-center sticky top-0 z-10">
          <span className="text-xs font-black text-slate-500 uppercase tracking-widest">
            Stock On Hand
          </span>
          <span className="text-xs font-black text-slate-700">
            {filteredData?.length || 0} Products
          </span>
        </div>
        <Table containerClassName="md:contents" className="w-full text-xs">
          <thead className="sticky top-[41px] bg-white border-b border-slate-100 z-10">
            <tr>
              <th className="text-left px-6 py-3 font-black text-slate-400 uppercase tracking-widest text-[9px]">
                Product
              </th>
              <th className="text-right px-6 py-3 font-black text-slate-400 uppercase tracking-widest text-[9px]">
                Stock
              </th>
              <th className="text-right px-6 py-3 font-black text-slate-400 uppercase tracking-widest text-[9px]">
                Value
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredData?.map((row, i) => (
              <tr
                key={i}
                className={cn(
                  "border-b border-slate-50 cursor-pointer hover:bg-slate-50 transition-colors group",
                  selectedRow === row && "bg-blue-50/50",
                )}
                onClick={() => setSelectedRow(row === selectedRow ? null : row)}
              >
                <td className="px-6 py-3">
                  <div className="flex flex-col">
                    <span className="font-bold text-slate-800">{row.name}</span>
                    <span className="text-[10px] text-slate-400 font-medium italic">
                      {row.sku || "No SKU"}
                    </span>
                  </div>
                </td>
                <td className="px-6 py-3 text-right">
                  <span
                    className={cn(
                      "font-black",
                      Number(row.stockLevel) <= 0
                        ? "text-rose-500"
                        : "text-slate-700",
                    )}
                  >
                    {Number(row.stockLevel).toFixed(0)}
                  </span>
                </td>
                <td className="px-6 py-3 text-right font-black text-slate-900">
                  ${Number(row.totalValue).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      <div className="flex-1 overflow-auto p-6 bg-slate-50/30">
        {!selectedRow ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-300 gap-3">
            <Package className="w-12 h-12 opacity-20" />
            <p className=" font-medium">
              Select a product to view valuation details
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-blue-100 rounded-2xl flex items-center justify-center">
                <Package className="w-6 h-6 text-blue-600" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 leading-tight">
                  {selectedRow.name}
                </h3>
                <p className=" font-bold text-slate-500 uppercase tracking-tighter">
                  {selectedRow.sku || "No SKU"}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Inventory Category
                </p>
                <p className=" font-black text-slate-800">
                  {selectedRow.category || "General"}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Unit Cost (Avg/Current)
                </p>
                <p className=" font-black text-slate-800">
                  ${Number(selectedRow.unitCost).toFixed(2)}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1 border-l-4 border-blue-500">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Current Stock
                </p>
                <p className="text-2xl font-black text-slate-900">
                  {Number(selectedRow.stockLevel).toFixed(0)}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1 border-l-4 border-emerald-500">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Stock Valuation
                </p>
                <p className="text-2xl font-black text-emerald-700">
                  ${Number(selectedRow.totalValue).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── InventoryMovementsReport ──────────────────────────────────────────────────

export function InventoryMovementsReport({
  companyId,
  dateRange,
  search,
}: ReportProps) {
  const [selectedRow, setSelectedRow] = useState<any>(null);

  const { data, isLoading, error } = useQuery<any[]>({
    queryKey: [
      api.reports.inventoryMovements.path,
      companyId,
      dateRange.from,
      dateRange.to,
    ],
    queryFn: async () => {
      const url = buildUrl(api.reports.inventoryMovements.path, { companyId });
      const res = await apiFetch(
        `${url}?startDate=${dateRange.from.toISOString()}&endDate=${dateRange.to.toISOString()}`,
      );
      if (!res.ok) throw new Error(`Failed to load inventory movements (${res.status})`);
      return res.json();
    },
    enabled: !!companyId,
  });

  const filteredData = (Array.isArray(data) ? data : []).filter(
    (item) =>
      String(item.productName || "").toLowerCase().includes(search.toLowerCase()) ||
      String(item.reference || "").toLowerCase().includes(search.toLowerCase()) ||
      String(item.type || "").toLowerCase().includes(search.toLowerCase()),
  );

  useReportExport(() => ({
    label: "inventory-movements",
    columns: [
      { key: "date", header: "Date" },
      { key: "productName", header: "Product" },
      { key: "type", header: "Type" },
      { key: "quantity", header: "Qty" },
      { key: "unitCost", header: "Unit Cost" },
      { key: "reference", header: "Reference" },
      { key: "notes", header: "Notes" },
    ],
    rows: filteredData,
  }));

  if (isLoading)
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="animate-spin" />
      </div>
    );

  if (error)
    return (
      <div className="m-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
        {(error as Error).message}
      </div>
    );

  return (
    <div className="flex h-full min-h-[500px]">
      <div className="w-1/2 border-r border-slate-100 overflow-auto">
        <div className="px-6 py-3 border-b border-slate-100 bg-slate-50 flex justify-between items-center sticky top-0 z-10">
          <span className="text-xs font-black text-slate-500 uppercase tracking-widest">
            Log History
          </span>
          <span className="text-xs font-black text-slate-700">
            {filteredData?.length || 0} Events
          </span>
        </div>
        <Table containerClassName="md:contents" className="w-full text-xs">
          <thead className="sticky top-[41px] bg-white border-b border-slate-100 z-10">
            <tr>
              <th className="text-left px-6 py-3 font-black text-slate-400 uppercase tracking-widest text-[9px]">
                Date
              </th>
              <th className="text-left px-6 py-3 font-black text-slate-400 uppercase tracking-widest text-[9px]">
                Product
              </th>
              <th className="text-right px-6 py-3 font-black text-slate-400 uppercase tracking-widest text-[9px]">
                Qty
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredData?.map((row, i) => (
              <tr
                key={i}
                className={cn(
                  "border-b border-slate-50 cursor-pointer hover:bg-slate-50 transition-colors group",
                  selectedRow === row && "bg-violet-50/50",
                )}
                onClick={() => setSelectedRow(row === selectedRow ? null : row)}
              >
                <td className="px-6 py-3 text-slate-500 font-medium">
                  {format(new Date(row.date), "dd MMM")}
                </td>
                <td className="px-6 py-3">
                  <div className="flex flex-col">
                    <span className="font-bold text-slate-800">
                      {row.productName}
                    </span>
                    <span
                      className={cn(
                        "text-[9px] font-black uppercase tracking-tighter w-fit",
                        row.type === "STOCK_IN"
                          ? "text-emerald-600"
                          : row.type === "STOCK_OUT"
                            ? "text-rose-600"
                            : "text-amber-600",
                      )}
                    >
                      {row.type === "STOCK_IN"
                        ? "↑ IN"
                        : row.type === "STOCK_OUT"
                          ? "↓ OUT"
                          : "± ADJ"}
                    </span>
                  </div>
                </td>
                <td className="px-6 py-3 text-right font-black text-slate-700">
                  {row.type === "STOCK_OUT" ? "-" : "+"}
                  {Number(row.quantity).toFixed(0)}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      <div className="flex-1 overflow-auto p-6 bg-slate-50/30">
        {!selectedRow ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-300 gap-3">
            <History className="w-12 h-12 opacity-20" />
            <p className=" font-medium">
              Select a movement to view transaction details
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <div
                className={cn(
                  "w-12 h-12 rounded-2xl flex items-center justify-center",
                  selectedRow.type === "STOCK_IN"
                    ? "bg-emerald-100"
                    : "bg-rose-100",
                )}
              >
                <History
                  className={cn(
                    "w-6 h-6",
                    selectedRow.type === "STOCK_IN"
                      ? "text-emerald-600"
                      : "text-rose-600",
                  )}
                />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 leading-tight">
                  Stock{" "}
                  {selectedRow.type === "STOCK_IN" ? "Arrival" : "Reduction"}
                </h3>
                <p className=" font-bold text-slate-500 uppercase tracking-tighter">
                  {format(new Date(selectedRow.date), "dd MMM yyyy 'at' HH:mm")}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1 col-span-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Product Information
                </p>
                <p className=" font-black text-slate-800">
                  {selectedRow.productName}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Quantity Flow
                </p>
                <p
                  className={cn(
                    "text-xl font-black",
                    selectedRow.type === "STOCK_IN"
                      ? "text-emerald-700"
                      : "text-rose-700",
                  )}
                >
                  {selectedRow.type === "STOCK_IN" ? "+" : "-"}
                  {Number(selectedRow.quantity).toFixed(0)} units
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Related Reference
                </p>
                <p className=" font-black text-slate-800">
                  {selectedRow.reference || "Internal Sync"}
                </p>
              </div>
              {selectedRow.notes && (
                <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1 col-span-2">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                    Movement Notes
                  </p>
                  <p className=" text-slate-600 italic">
                    "{selectedRow.notes}"
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── PurchaseHistoryReport ─────────────────────────────────────────────────────

export function PurchaseHistoryReport({
  companyId,
  dateRange,
  search,
}: ReportProps) {
  const [selectedRow, setSelectedRow] = useState<any>(null);

  const { data, isLoading, error } = useQuery<any[]>({
    queryKey: [
      api.reports.purchaseHistory.path,
      companyId,
      dateRange.from,
      dateRange.to,
    ],
    queryFn: async () => {
      const url = buildUrl(api.reports.purchaseHistory.path, { companyId });
      const res = await apiFetch(
        `${url}?startDate=${dateRange.from.toISOString()}&endDate=${dateRange.to.toISOString()}`,
      );
      if (!res.ok) throw new Error(`Failed to load purchase history (${res.status})`);
      return res.json();
    },
    enabled: !!companyId,
  });

  const filteredData = (Array.isArray(data) ? data : []).filter(
    (item) =>
      String(item.productName || "").toLowerCase().includes(search.toLowerCase()) ||
      String(item.supplierName || "").toLowerCase().includes(search.toLowerCase()) ||
      String(item.reference || "").toLowerCase().includes(search.toLowerCase()),
  );

  useReportExport(() => ({
    label: "purchase-report",
    columns: [
      { key: "date", header: "Date" },
      { key: "supplierName", header: "Supplier" },
      { key: "productName", header: "Product" },
      { key: "quantity", header: "Qty" },
      { key: "unitCost", header: "Unit Cost" },
      { key: "totalCost", header: "Total Cost" },
      { key: "reference", header: "Reference" },
    ],
    rows: filteredData,
  }));

  if (isLoading)
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="animate-spin" />
      </div>
    );

  if (error)
    return (
      <div className="m-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
        {(error as Error).message}
      </div>
    );

  return (
    <div className="flex h-full min-h-[500px]">
      <div className="w-1/2 border-r border-slate-100 overflow-auto">
        <div className="px-6 py-3 border-b border-slate-100 bg-slate-50 flex justify-between items-center sticky top-0 z-10">
          <span className="text-xs font-black text-slate-500 uppercase tracking-widest">
            Incoming Stock
          </span>
          <span className="text-xs font-black text-slate-700">
            {filteredData?.length || 0} Records
          </span>
        </div>
        <Table containerClassName="md:contents" className="w-full text-xs">
          <thead className="sticky top-[41px] bg-white border-b border-slate-100 z-10">
            <tr>
              <th className="text-left px-6 py-3 font-black text-slate-400 uppercase tracking-widest text-[9px]">
                Date
              </th>
              <th className="text-left px-6 py-3 font-black text-slate-400 uppercase tracking-widest text-[9px]">
                Supplier / Product
              </th>
              <th className="text-right px-6 py-3 font-black text-slate-400 uppercase tracking-widest text-[9px]">
                Total Cost
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredData?.map((row, i) => (
              <tr
                key={i}
                className={cn(
                  "border-b border-slate-50 cursor-pointer hover:bg-slate-50 transition-colors group",
                  selectedRow === row && "bg-emerald-50/50",
                )}
                onClick={() => setSelectedRow(row === selectedRow ? null : row)}
              >
                <td className="px-6 py-3 text-slate-500 font-medium">
                  {format(new Date(row.date), "dd MMM")}
                </td>
                <td className="px-6 py-3">
                  <div className="flex flex-col">
                    <span className="font-bold text-slate-800 line-clamp-1">
                      {row.supplierName || "Direct / Internal"}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium line-clamp-1">
                      {row.productName}
                    </span>
                  </div>
                </td>
                <td className="px-6 py-3 text-right font-black text-slate-900">
                  ${Number(row.totalCost).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      <div className="flex-1 overflow-auto p-6 bg-slate-50/30">
        {!selectedRow ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-300 gap-3">
            <Truck className="w-12 h-12 opacity-20" />
            <p className=" font-medium">
              Select a purchase record to view costing
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-emerald-100 rounded-2xl flex items-center justify-center">
                <Truck className="w-6 h-6 text-emerald-600" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 leading-tight">
                  Purchase Confirmation
                </h3>
                <p className=" font-bold text-slate-500 uppercase tracking-tighter">
                  {format(new Date(selectedRow.date), "dd MMMM yyyy")}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1 col-span-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Supplier
                </p>
                <p className=" font-black text-slate-800">
                  {selectedRow.supplierName || "General Vendor"}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1 col-span-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Product Purchased
                </p>
                <p className=" font-black text-slate-800">
                  {selectedRow.productName}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Unit Cost
                </p>
                <p className="text-xl font-black text-slate-900">
                  ${Number(selectedRow.unitCost).toFixed(2)}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Quantity
                </p>
                <p className="text-xl font-black text-slate-900">
                  {Number(selectedRow.quantity).toFixed(0)} units
                </p>
              </div>
              <div className="bg-white p-5 rounded-2xl shadow-sm space-y-1 col-span-2 border-l-8 border-emerald-500 bg-emerald-50/20">
                <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">
                  Total Transaction Cost
                </p>
                <p className="text-3xl font-black text-emerald-800">
                  ${Number(selectedRow.totalCost).toFixed(2)}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1 col-span-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Reference / Invoice #
                </p>
                <p className=" font-mono text-slate-700">
                  {selectedRow.reference || "N/A"}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
