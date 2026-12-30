import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Download,
  Search,
  ExternalLink,
  Copy,
  FileText,
  RotateCcw,
  Clock,
} from "lucide-react";
import { Layout } from "@/components/layout";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

type FilterTab = "all" | "invoices" | "credit-notes" | "missing-buyer" | "pending";

function formatVerif(qrCodeData?: string | null): string {
  if (!qrCodeData) return "";
  return qrCodeData.slice(-16).toUpperCase();
}

export default function FiscalBridgeOnlinePage() {
  const { toast } = useToast();
  const companyId = parseInt(localStorage.getItem("selectedCompanyId") || "0", 10);
  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["fiscal-bridge-documents", companyId],
    queryFn: async () => {
      const res = await apiFetch(`/api/companies/${companyId}/fiscal-bridge/documents?limit=200`);
      if (!res.ok) throw new Error("Failed to load FiscalBridge documents");
      return (await res.json()) as {
        version: string;
        downloadUrl: string;
        summary: {
          total: number;
          invoices: number;
          creditNotes: number;
          withBuyerData: number;
          missingBuyerData: number;
          pendingOrFailed: number;
        };
        documents: any[];
      };
    },
    enabled: companyId > 0,
    refetchInterval: 30000,
  });

  const filtered = useMemo(() => {
    const docs = data?.documents || [];
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (tab === "invoices" && (d.transactionType === "CreditNote" || d.transactionType === "DebitNote")) return false;
      if (tab === "credit-notes" && d.transactionType !== "CreditNote") return false;
      if (tab === "missing-buyer" && !(d.fiscalCode && d.buyerDataSent !== true)) return false;
      if (tab === "pending" && d.fiscalCode && !["pending", "failed", "warning"].includes(String(d.fdmsStatus || "").toLowerCase())) return false;
      if (!q) return true;
      return [d.invoiceNumber, d.customerName, d.customerTin, d.customerVat, d.notes]
        .some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [data, tab, search]);

  const summary = data?.summary || {
    total: 0,
    invoices: 0,
    creditNotes: 0,
    withBuyerData: 0,
    missingBuyerData: 0,
    pendingOrFailed: 0,
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast({ title: "Copied verification code", description: code });
    } catch {
      toast({ title: "Copy failed", variant: "destructive" });
    }
  };

  const tabs: { id: FilterTab; label: string; count: number }[] = [
    { id: "all", label: "All", count: summary.total },
    { id: "invoices", label: "Invoices", count: summary.invoices },
    { id: "credit-notes", label: "Credit Notes", count: summary.creditNotes },
    { id: "missing-buyer", label: "Missing Buyer", count: summary.missingBuyerData },
    { id: "pending", label: "Pending / Failed", count: summary.pendingOrFailed },
  ];

  return (
    <Layout>
      <PageHeader
        title="FiscalBridge Online"
        subtitle="Live server view of invoices, credit notes, ZIMRA buyer data, and receipt status."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1.5">
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button asChild size="sm" className="gap-1.5">
              <a href={data?.downloadUrl || "https://fiscalstack.co.zw/download/fiscalbridge"} target="_blank" rel="noreferrer">
                <Download className="h-4 w-4" />
                Desktop App v{data?.version || "1.0.4"}
              </a>
            </Button>
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-xs font-medium text-slate-500">Recent Documents</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
          <div className="text-xs font-medium text-emerald-700">Buyer Data Sent</div>
          <div className="mt-1 text-2xl font-bold text-emerald-800">{summary.withBuyerData}</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
          <div className="text-xs font-medium text-amber-700">Missing Buyer Data</div>
          <div className="mt-1 text-2xl font-bold text-amber-800">{summary.missingBuyerData}</div>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
          <div className="text-xs font-medium text-blue-700">Credit Notes</div>
          <div className="mt-1 text-2xl font-bold text-blue-800">{summary.creditNotes}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-xs font-medium text-slate-500">Pending / Failed</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{summary.pendingOrFailed}</div>
        </div>
      </div>

      {/* Filters + Search */}
      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <span>{t.label}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${tab === t.id ? "bg-white/20 text-white" : "bg-white text-slate-600"}`}>
                {t.count}
              </span>
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice, customer, TIN..."
            className="h-9 pl-9"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Document</th>
                <th className="px-4 py-3">Customer / TIN</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Buyer Data</th>
                <th className="px-4 py-3">ZIMRA</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Loading live FiscalBridge documents…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No matching documents found.
                  </td>
                </tr>
              ) : (
                filtered.map((doc) => {
                  const isCN = doc.transactionType === "CreditNote";
                  const verif = formatVerif(doc.qrCodeData);
                  const dateStr = doc.issueDate ? new Date(doc.issueDate).toLocaleDateString() : "";
                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              isCN ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"
                            }`}
                          >
                            {isCN ? <RotateCcw className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
                            {isCN ? "CN" : "INV"}
                          </span>
                          <Link href={`/invoices/${doc.id}`} className="font-mono font-semibold text-slate-900 hover:text-blue-600">
                            {doc.invoiceNumber}
                          </Link>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">{dateStr}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{doc.customerName || "Walk-in Customer"}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {doc.customerTin ? `TIN: ${doc.customerTin}` : "No TIN"}
                          {doc.customerVat ? ` • VAT: ${doc.customerVat}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                        {doc.currency || "USD"} {Number(doc.total || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        {!doc.fiscalCode ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                            <Clock className="h-3 w-3" /> Not sent
                          </span>
                        ) : doc.buyerDataSent ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> Sent
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                            <AlertTriangle className="h-3 w-3" /> Missing
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {doc.fiscalCode ? (
                          <div>
                            <div className="font-mono font-medium text-slate-800">
                              Day {doc.fiscalDayNo || "-"} / #{doc.receiptGlobalNo || "-"}
                            </div>
                            {verif && <div className="font-mono text-[11px] text-slate-500">{verif}</div>}
                          </div>
                        ) : (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-600">{doc.fdmsStatus || doc.status}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {verif && (
                            <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => copyCode(verif)} title="Copy verification code">
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <Button asChild variant="outline" size="sm" className="h-8 gap-1 px-2.5 text-xs">
                            <Link href={`/invoices/${doc.id}`}>
                              <ExternalLink className="h-3.5 w-3.5" />
                              Open
                            </Link>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Layout>
  );
}
