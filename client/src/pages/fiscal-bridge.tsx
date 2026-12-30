import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { pdf } from "@react-pdf/renderer";
import QRCode from "qrcode";
import {
  LayoutDashboard,
  FileText,
  ShieldCheck,
  CalendarClock,
  Settings,
  RefreshCw,
  Download,
  Search,
  Copy,
  ExternalLink,
  Eye,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RotateCcw,
  X,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/hooks/use-companies";
import { useTaxConfig } from "@/hooks/use-tax-config";
import { InvoicePDF } from "@/components/invoices/pdf-document";

type NavPage = "dashboard" | "documents" | "fiscal" | "dayclose" | "settings";
type FilterTab =
  | "all"
  | "invoices"
  | "credit_notes"
  | "fiscalized"
  | "needs_review"
  | "missing_buyer"
  | "stamped_pdf";

function formatVerif(qrCodeData?: string | null): string {
  if (!qrCodeData) return "";
  return qrCodeData.slice(-16).toUpperCase();
}

function isNeedsRetry(doc: any): boolean {
  if (!doc || !(Number(doc.id) > 0)) return false;
  if (!doc.fiscalCode) return true;
  const st = String(doc.fdmsStatus || "").toLowerCase();
  return ["pending", "failed", "warning", "error"].includes(st);
}

function downloadCsv(docs: any[]) {
  const header = [
    "Invoice No",
    "Type",
    "Date",
    "Customer",
    "TIN",
    "VAT",
    "Currency",
    "Total",
    "Buyer Data Sent",
    "Stamped PDF",
    "Fiscal Day",
    "Global No",
    "Status",
  ];
  const rows = docs.map((d) => [
    d.invoiceNumber,
    d.transactionType,
    d.issueDate ? new Date(d.issueDate).toISOString().slice(0, 10) : "",
    (d.customerName || "").replace(/"/g, '""'),
    d.customerTin || "",
    d.customerVat || "",
    d.currency || "USD",
    Number(d.total || 0).toFixed(2),
    d.buyerDataSent ? "YES" : "NO",
    d.stampedPdfUrl ? "YES" : "NO",
    d.fiscalDayNo || "",
    d.receiptGlobalNo || "",
    d.fiscalCode ? "Fiscalized" : d.fdmsStatus || d.status || "",
  ]);
  const csv = [header.join(","), ...rows.map((r) => r.map((v) => `"${v}"`).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `fiscalbridge-documents-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function FiscalBridgeOnlinePage() {
  const { toast } = useToast();
  const companyId = parseInt(localStorage.getItem("selectedCompanyId") || "0", 10);
  const { data: company } = useCompany(companyId, false);
  const { taxTypes } = useTaxConfig(companyId || 0);

  const [activePage, setActivePage] = useState<NavPage>("dashboard");
  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [retryingId, setRetryingId] = useState<string | number | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | number | null>(null);

  // Standalone document detail / PDF preview modal
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const [modalPdfUrl, setModalPdfUrl] = useState<string | null>(null);
  const [modalPdfLoading, setModalPdfLoading] = useState(false);
  const [modalPdfError, setModalPdfError] = useState<string | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["fiscal-bridge-documents", companyId],
    queryFn: async () => {
      const res = await apiFetch(`/api/companies/${companyId}/fiscal-bridge/documents?limit=500`);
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

  const docs = data?.documents || [];
  const summary = data?.summary || {
    total: 0,
    invoices: 0,
    creditNotes: 0,
    withBuyerData: 0,
    missingBuyerData: 0,
    pendingOrFailed: 0,
  };

  const tabCounts = useMemo(
    () => ({
      all: docs.length,
      invoices: docs.filter((d) => d.transactionType !== "CreditNote" && d.transactionType !== "DebitNote").length,
      credit_notes: docs.filter((d) => d.transactionType === "CreditNote").length,
      fiscalized: docs.filter((d) => Boolean(d.fiscalCode)).length,
      needs_review: docs.filter(
        (d) => !d.fiscalCode || ["pending", "failed", "warning", "error"].includes(String(d.fdmsStatus || "").toLowerCase()),
      ).length,
      missing_buyer: docs.filter((d) => d.fiscalCode && d.buyerDataSent !== true).length,
      stamped_pdf: docs.filter((d) => Boolean(d.stampedPdfUrl)).length,
    }),
    [docs],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromTs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toTs = dateTo ? new Date(`${dateTo}T23:59:59`).getTime() : null;

    return docs.filter((d) => {
      if (tab === "invoices" && (d.transactionType === "CreditNote" || d.transactionType === "DebitNote")) return false;
      if (tab === "credit_notes" && d.transactionType !== "CreditNote") return false;
      if (tab === "fiscalized" && !d.fiscalCode) return false;
      if (
        tab === "needs_review" &&
        d.fiscalCode &&
        !["pending", "failed", "warning", "error"].includes(String(d.fdmsStatus || "").toLowerCase())
      ) {
        return false;
      }
      if (tab === "missing_buyer" && !(d.fiscalCode && d.buyerDataSent !== true)) return false;
      if (tab === "stamped_pdf" && !d.stampedPdfUrl) return false;

      if (fromTs || toTs) {
        const dt = d.issueDate || d.createdAt ? new Date(d.issueDate || d.createdAt).getTime() : 0;
        if (fromTs && dt < fromTs) return false;
        if (toTs && dt > toTs) return false;
      }

      if (!q) return true;
      return [d.invoiceNumber, d.customerName, d.customerTin, d.customerVat, d.notes, d.fiscalCode]
        .some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [docs, tab, search, dateFrom, dateTo]);

  useEffect(() => {
    setPage(1);
  }, [tab, search, dateFrom, dateTo, pageSize, activePage]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginatedRows = filtered.slice(startIdx, startIdx + pageSize);

  // Clean up object URL when modal closes or changes
  useEffect(() => {
    return () => {
      if (modalPdfUrl) URL.revokeObjectURL(modalPdfUrl);
    };
  }, [modalPdfUrl]);

  // Build PDF Blob URL without navigating away from /fiscal-bridge
  const buildPdfBlob = async (doc: any): Promise<{ blob: Blob; fileName: string }> => {
    if (doc.stampedPdfUrl) {
      const resp = await apiFetch(doc.stampedPdfUrl);
      if (!resp.ok) throw new Error(`Failed to fetch stamped PDF (HTTP ${resp.status})`);
      const blob = await resp.blob();
      return {
        blob,
        fileName: doc.stampedPdfFile || `${doc.invoiceNumber || "document"}.pdf`,
      };
    }

    if (!(Number(doc.id) > 0)) {
      throw new Error("No PDF available for this document");
    }

    const invResp = await apiFetch(`/api/invoices/${doc.id}`);
    if (!invResp.ok) throw new Error(`Failed to load invoice details (HTTP ${invResp.status})`);
    const fullInvoice = await invResp.json();

    let qrCodeUrl: string | undefined;
    if (fullInvoice.qrCodeData) {
      try {
        qrCodeUrl = await QRCode.toDataURL(fullInvoice.qrCodeData, { width: 220, margin: 1 });
      } catch {
        qrCodeUrl = undefined;
      }
    }

    const blob = await pdf(
      <InvoicePDF
        invoice={fullInvoice}
        company={company as any}
        customer={fullInvoice.customer}
        qrCodeUrl={qrCodeUrl}
        taxTypes={taxTypes.data}
      />,
    ).toBlob();

    return {
      blob,
      fileName: `${fullInvoice.invoiceNumber || doc.invoiceNumber || doc.id}.pdf`,
    };
  };

  const openDocumentModal = async (doc: any) => {
    if (modalPdfUrl) {
      URL.revokeObjectURL(modalPdfUrl);
      setModalPdfUrl(null);
    }
    setSelectedDoc(doc);
    setModalPdfError(null);
    setModalPdfLoading(true);
    try {
      const { blob } = await buildPdfBlob(doc);
      const url = URL.createObjectURL(blob);
      setModalPdfUrl(url);
    } catch (err: any) {
      setModalPdfError(err?.message || "Could not render PDF preview");
    } finally {
      setModalPdfLoading(false);
    }
  };

  const closeModal = () => {
    if (modalPdfUrl) URL.revokeObjectURL(modalPdfUrl);
    setModalPdfUrl(null);
    setModalPdfError(null);
    setSelectedDoc(null);
  };

  const handleDownloadPdf = async (doc: any) => {
    setDownloadingId(doc.id);
    try {
      const { blob, fileName } = await buildPdfBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast({ title: "PDF downloaded", description: fileName });
    } catch (err: any) {
      toast({
        title: "Download failed",
        description: err?.message || "Unable to generate PDF",
        variant: "destructive",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRetryFiscalize = async (doc: any) => {
    if (!(Number(doc.id) > 0)) return;
    setRetryingId(doc.id);
    try {
      const resp = await apiFetch(`/api/invoices/${doc.id}/fiscalize`, {
        method: "POST",
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(body?.message || body?.error || `HTTP ${resp.status}`);
      }
      toast({
        title: "Fiscalization retried",
        description: `${doc.invoiceNumber} submitted successfully.`,
      });
      await refetch();
      if (selectedDoc && selectedDoc.id === doc.id) {
        const updated = {
          ...selectedDoc,
          fiscalCode: body.fiscalCode || selectedDoc.fiscalCode,
          fdmsStatus: body.fdmsStatus || "Submitted",
          qrCodeData: body.qrCodeData || selectedDoc.qrCodeData,
          fiscalDayNo: body.fiscalDayNo || selectedDoc.fiscalDayNo,
          receiptGlobalNo: body.receiptGlobalNo || selectedDoc.receiptGlobalNo,
        };
        openDocumentModal(updated);
      }
    } catch (err: any) {
      toast({
        title: "Retry failed",
        description: err?.message || "Could not fiscalize document",
        variant: "destructive",
      });
    } finally {
      setRetryingId(null);
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast({ title: "Copied verification code", description: code });
    } catch {
      toast({ title: "Copy failed", variant: "destructive" });
    }
  };

  const navItems: { id: NavPage; label: string; icon: any }[] = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "documents", label: "Documents", icon: FileText },
    { id: "fiscal", label: "Fiscal Status", icon: ShieldCheck },
    { id: "dayclose", label: "Day Close", icon: CalendarClock },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const pageTitle: Record<NavPage, string> = {
    dashboard: "Dashboard",
    documents: "Documents",
    fiscal: "Fiscal Status",
    dayclose: "Day Close",
    settings: "Settings",
  };

  const filterTabs: { id: FilterTab; label: string; count: number }[] = [
    { id: "all", label: "All", count: tabCounts.all },
    { id: "invoices", label: "Invoices", count: tabCounts.invoices },
    { id: "credit_notes", label: "Credit Notes", count: tabCounts.credit_notes },
    { id: "fiscalized", label: "Fiscalized", count: tabCounts.fiscalized },
    { id: "needs_review", label: "Pending / Failed", count: tabCounts.needs_review },
    { id: "missing_buyer", label: "Missing Buyer", count: tabCounts.missing_buyer },
    { id: "stamped_pdf", label: "Stamped PDF", count: tabCounts.stamped_pdf },
  ];

  const dayOpen = Boolean((company as any)?.fiscalDayOpen);
  const dayNo = (company as any)?.currentFiscalDayNo || "-";
  const dayStatus = (company as any)?.lastFiscalDayStatus || (dayOpen ? "FiscalDayOpened" : "FiscalDayClosed");

  const renderFilterBar = () => (
    <div className="space-y-3 px-4 py-3" style={{ borderBottom: "1px solid #EAEEF2" }}>
      <div className="flex flex-wrap items-center gap-1.5">
        {filterTabs.map((ft) => {
          const active = tab === ft.id;
          return (
            <button
              key={ft.id}
              type="button"
              onClick={() => setTab(ft.id)}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors"
              style={
                active
                  ? { background: "#0B1B2B", color: "#FFFFFF" }
                  : { background: "#F3F5F7", color: "#475569" }
              }
            >
              <span>{ft.label}</span>
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                style={
                  active
                    ? { background: "rgba(61,220,151,0.22)", color: "#3DDC97" }
                    : { background: "#FFFFFF", color: "#5B6B7A" }
                }
              >
                {ft.count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A9BAE]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice, customer, TIN..."
              className="h-8 w-full rounded-md border border-[#C5CED8] bg-white pl-8 pr-3 text-[12px] outline-none focus:border-[#0B7A5A]"
            />
          </div>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="From date"
            className="h-8 rounded-md border border-[#C5CED8] bg-white px-2 text-[12px] text-[#0B1B2B] outline-none focus:border-[#0B7A5A]"
          />
          <span className="text-[11px] text-[#8A9BAE]">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="To date"
            className="h-8 rounded-md border border-[#C5CED8] bg-white px-2 text-[12px] text-[#0B1B2B] outline-none focus:border-[#0B7A5A]"
          />
          {(search || dateFrom || dateTo || tab !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setDateFrom("");
                setDateTo("");
                setTab("all");
              }}
              className="h-8 rounded-md border border-[#C5CED8] bg-white px-2.5 text-[12px] font-medium text-[#5B6B7A] hover:bg-[#F3F5F7]"
            >
              Clear
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => downloadCsv(filtered)}
          className="h-8 rounded-md border border-[#C5CED8] bg-white px-3 text-[12px] font-medium text-[#0B1B2B] hover:bg-[#F3F5F7]"
        >
          Export CSV
        </button>
      </div>
    </div>
  );

  const renderPagination = () => (
    <div
      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12px] text-[#5B6B7A]"
      style={{ borderTop: "1px solid #EAEEF2", background: "#FAFBFD" }}
    >
      <div className="flex items-center gap-3">
        <span>
          {filtered.length === 0
            ? "0 documents"
            : `Showing ${startIdx + 1}–${Math.min(startIdx + pageSize, filtered.length)} of ${filtered.length}`}
        </span>
        <select
          value={pageSize}
          onChange={(e) => setPageSize(Number(e.target.value))}
          className="h-7 rounded border border-[#C5CED8] bg-white px-2 text-[12px] text-[#0B1B2B] outline-none"
        >
          <option value={25}>25 / page</option>
          <option value={50}>50 / page</option>
          <option value={100}>100 / page</option>
        </select>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          className="inline-flex h-7 items-center gap-1 rounded border border-[#C5CED8] bg-white px-2.5 font-medium text-[#0B1B2B] disabled:opacity-40 hover:bg-[#F3F5F7]"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </button>
        <span className="px-2 font-mono text-[11px] font-semibold text-[#0B1B2B]">
          Page {safePage} / {totalPages}
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          className="inline-flex h-7 items-center gap-1 rounded border border-[#C5CED8] bg-white px-2.5 font-medium text-[#0B1B2B] disabled:opacity-40 hover:bg-[#F3F5F7]"
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  const renderTable = (rows: any[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead
          style={{ background: "#F3F5F7" }}
          className="text-[11px] font-semibold uppercase tracking-wide text-[#5B6B7A]"
        >
          <tr>
            <th className="px-4 py-2.5">Invoice</th>
            <th className="px-4 py-2.5">Customer / TIN</th>
            <th className="px-4 py-2.5 text-right">Amount</th>
            <th className="px-4 py-2.5">Fiscal Day</th>
            <th className="px-4 py-2.5">Status</th>
            <th className="px-4 py-2.5 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EAEEF2]">
          {isLoading ? (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-[#5B6B7A]">
                Loading live documents from PostgreSQL…
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-[#5B6B7A]">
                No matching documents.
              </td>
            </tr>
          ) : (
            rows.map((doc) => {
              const isCN = doc.transactionType === "CreditNote";
              const verif = formatVerif(doc.qrCodeData);
              const dateStr = doc.issueDate ? new Date(doc.issueDate).toLocaleDateString() : "";
              const canRetry = isNeedsRetry(doc);
              const isBusyRetry = retryingId === doc.id;
              const isBusyDl = downloadingId === doc.id;

              return (
                <tr key={doc.id} className="hover:bg-[#F8FAFB]">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        style={
                          isCN
                            ? { background: "#EDE9FE", color: "#6D28D9" }
                            : { background: "#E0F2FE", color: "#0369A1" }
                        }
                      >
                        {isCN ? "CN" : "INV"}
                      </span>
                      <button
                        type="button"
                        onClick={() => openDocumentModal(doc)}
                        className="font-mono font-medium text-[#0B1B2B] hover:text-[#0B7A5A] hover:underline text-left"
                      >
                        {doc.invoiceNumber}
                      </button>
                    </div>
                    <div className="text-[11px] text-[#8A9BAE]">{dateStr}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-[#0B1B2B]">{doc.customerName || "Walk-in Customer"}</div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#5B6B7A]">
                      <span>
                        {doc.customerTin ? `TIN: ${doc.customerTin}` : "No TIN"}
                        {doc.customerVat ? ` • VAT: ${doc.customerVat}` : ""}
                      </span>
                      {doc.fiscalCode && !doc.buyerDataSent && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-[#FEF3C7] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#8A4A06]">
                          <AlertTriangle className="h-2.5 w-2.5" /> No buyer sent
                        </span>
                      )}
                      {doc.stampedPdfUrl && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-[#D9F5EA] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#0B6B4D]">
                          Stamped PDF
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#0B1B2B]">
                    {doc.currency || "USD"} {Number(doc.total || 0).toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[12px] text-[#0B1B2B]">
                    {doc.fiscalCode ? (
                      <>
                        <div>
                          Day {doc.fiscalDayNo || "-"} / #{doc.receiptGlobalNo || "-"}
                        </div>
                        {verif && <div className="text-[10px] text-[#8A9BAE]">{verif}</div>}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {doc.fiscalCode ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                        style={{ background: "#D9F5EA", color: "#0B6B4D" }}
                      >
                        <CheckCircle2 className="h-3 w-3" /> Fiscalized
                      </span>
                    ) : String(doc.fdmsStatus || "").toLowerCase() === "failed" ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                        style={{ background: "#FEE2E2", color: "#B91C1C" }}
                      >
                        <AlertTriangle className="h-3 w-3" /> Failed
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                        style={{ background: "#FEF3C7", color: "#8A4A06" }}
                      >
                        <Clock className="h-3 w-3" /> {doc.fdmsStatus || doc.status || "Pending"}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      {canRetry && (
                        <button
                          type="button"
                          disabled={isBusyRetry}
                          onClick={() => handleRetryFiscalize(doc)}
                          title="Retry fiscalization"
                          className="inline-flex items-center gap-1 rounded-md border border-[#F59E0B] bg-[#FFFBEB] px-2 py-1 text-[12px] font-medium text-[#92400E] hover:bg-[#FEF3C7] disabled:opacity-50"
                        >
                          <RotateCcw className={`h-3 w-3 ${isBusyRetry ? "animate-spin" : ""}`} /> Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openDocumentModal(doc)}
                        title="Preview PDF & details"
                        className="inline-flex items-center gap-1 rounded-md border border-[#C5CED8] bg-white px-2 py-1 text-[12px] font-medium text-[#0B1B2B] hover:bg-[#F3F5F7]"
                      >
                        <Eye className="h-3 w-3" /> View
                      </button>
                      <button
                        type="button"
                        disabled={isBusyDl}
                        onClick={() => handleDownloadPdf(doc)}
                        title="Download PDF"
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                        style={{ background: "#0B7A5A" }}
                      >
                        {isBusyDl ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}{" "}
                        PDF
                      </button>
                      {verif && (
                        <button
                          type="button"
                          onClick={() => copyCode(verif)}
                          title="Copy verification code"
                          className="inline-flex items-center rounded-md border border-[#C5CED8] bg-white p-1.5 text-[#5B6B7A] hover:bg-[#F3F5F7] hover:text-[#0B1B2B]"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div
      className="flex min-h-screen w-full"
      style={{ background: "#F3F5F7", fontFamily: "'IBM Plex Sans', system-ui, sans-serif" }}
    >
      <aside
        className="hidden md:flex md:w-[216px] shrink-0 flex-col justify-between text-[#B7C4D1]"
        style={{ background: "#0B1B2B", borderRight: "1px solid #16304A" }}
      >
        <div>
          <div className="px-4 py-5" style={{ borderBottom: "1px solid #16304A" }}>
            <div className="text-[16px] font-semibold tracking-tight text-white leading-tight">FiscalBridge</div>
            <div className="mt-0.5 text-[11px] text-[#8A9BAE]">
              Online Console • v{data?.version || "1.0.7"}
            </div>
          </div>
          <nav className="mt-3 space-y-0.5 px-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePage(item.id)}
                  className="relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium transition-colors"
                  style={
                    isActive
                      ? { background: "#16304A", color: "#FFFFFF" }
                      : { color: "#B7C4D1" }
                  }
                >
                  {isActive && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r"
                      style={{ background: "#3DDC97" }}
                    />
                  )}
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
        <div className="space-y-2 p-3" style={{ borderTop: "1px solid #16304A" }}>
          <div className="rounded-lg p-2.5 text-[11px]" style={{ background: "#16304A" }}>
            <div className="font-semibold text-white truncate">{company?.name || "Active Company"}</div>
            <div className="mt-0.5 font-mono text-[#8A9BAE]">
              Device {(company as any)?.fdmsDeviceId || "—"}
            </div>
          </div>
          <Link
            href="/invoices"
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-[#B7C4D1] hover:bg-[#16304A] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to FiscalStack
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
          style={{ background: "#FFFFFF", borderBottom: "1px solid #DDE3E9" }}
        >
          <div className="flex items-center gap-3">
            <h1 className="text-[18px] font-semibold text-[#0B1B2B]">{pageTitle[activePage]}</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F5F7] px-2.5 py-1 text-[11px] font-medium text-[#0B1B2B]">
              <span className="h-2 w-2 rounded-full" style={{ background: "#3DDC97" }} /> Live PostgreSQL Sync
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#C5CED8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#0B1B2B] hover:bg-[#F3F5F7]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
            </button>
            <a
              href={data?.downloadUrl || "https://fiscalstack.co.zw/download/fiscalbridge"}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold text-white"
              style={{ background: "#0B7A5A" }}
            >
              <Download className="h-3.5 w-3.5" /> Download v{data?.version || "1.0.7"}
            </a>
          </div>
        </header>

        <main className="flex-1 p-5">
          {activePage === "dashboard" && (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
              <div className="space-y-4 min-w-0">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-[#5B6B7A]">
                      Total Documents
                    </div>
                    <div className="mt-1 font-mono text-[22px] font-semibold text-[#0B1B2B]">
                      {summary.total}
                    </div>
                  </div>
                  <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-[#5B6B7A]">
                      Fiscalized
                    </div>
                    <div className="mt-1 font-mono text-[22px] font-semibold" style={{ color: "#0B6B4D" }}>
                      {tabCounts.fiscalized}
                    </div>
                  </div>
                  <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-[#5B6B7A]">
                      Pending / Failed
                    </div>
                    <div className="mt-1 font-mono text-[22px] font-semibold text-[#B91C1C]">
                      {summary.pendingOrFailed}
                    </div>
                  </div>
                  <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-[#5B6B7A]">
                      Stamped PDFs
                    </div>
                    <div className="mt-1 font-mono text-[22px] font-semibold text-[#0369A1]">
                      {tabCounts.stamped_pdf}
                    </div>
                  </div>
                </div>

                <div className="rounded-[10px] border border-[#DDE3E9] bg-white shadow-sm overflow-hidden">
                  {renderFilterBar()}
                  {renderTable(paginatedRows)}
                  {renderPagination()}
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm">
                  <h3 className="text-[14px] font-semibold text-[#0B1B2B]">Ready to close day?</h3>
                  <div className="mt-3 space-y-2.5 text-[12px]">
                    <div className="flex justify-between">
                      <span className="text-[#5B6B7A]">Fiscal Day</span>
                      <span className="font-mono font-semibold text-[#0B1B2B]">#{dayNo}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5B6B7A]">Day Status</span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={
                          dayOpen
                            ? { background: "#D9F5EA", color: "#0B6B4D" }
                            : { background: "#F3F5F7", color: "#5B6B7A" }
                        }
                      >
                        {dayStatus}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5B6B7A]">Pending / Failed</span>
                      <span className="font-mono font-semibold text-[#0B1B2B]">
                        {summary.pendingOrFailed}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5B6B7A]">Missing Buyer</span>
                      <span className="font-mono font-semibold text-[#8A4A06]">
                        {summary.missingBuyerData}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivePage("dayclose")}
                    className="mt-4 w-full rounded-md py-2 text-[12px] font-semibold text-white"
                    style={{ background: "#0B7A5A" }}
                  >
                    Review &amp; Close Day
                  </button>
                </div>
                <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm text-[12px] text-[#5B6B7A]">
                  <div className="font-semibold text-[#0B1B2B] mb-1">Database Sync Status</div>
                  <p className="leading-relaxed">
                    Connected directly to the live <strong>FiscalStack PostgreSQL</strong> database
                    (auto-refreshes every 30s). Stamped PDFs uploaded from FiscalBridge Desktop v1.0.7+
                    are viewable and downloadable right here.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activePage === "documents" && (
            <div className="rounded-[10px] border border-[#DDE3E9] bg-white shadow-sm overflow-hidden">
              {renderFilterBar()}
              {renderTable(paginatedRows)}
              {renderPagination()}
            </div>
          )}

          {(activePage === "fiscal" || activePage === "dayclose" || activePage === "settings") && (
            <div className="max-w-2xl rounded-[10px] border border-[#DDE3E9] bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-[15px] font-semibold text-[#0B1B2B]">{pageTitle[activePage]}</h2>
              <div className="space-y-2 text-[13px] text-[#5B6B7A]">
                <div>
                  <strong className="text-[#0B1B2B]">Company:</strong> {company?.name || "-"}
                </div>
                <div>
                  <strong className="text-[#0B1B2B]">FDMS Device ID:</strong>{" "}
                  <span className="font-mono">{(company as any)?.fdmsDeviceId || "-"}</span>
                </div>
                <div>
                  <strong className="text-[#0B1B2B]">Current Fiscal Day:</strong>{" "}
                  <span className="font-mono">#{dayNo}</span> ({dayStatus})
                </div>
                <div>
                  <strong className="text-[#0B1B2B]">Auto-Update Feed:</strong>{" "}
                  <span className="font-mono text-[12px]">
                    https://fiscalstack.co.zw/downloads/fiscalbridge/latest.yml
                  </span>
                </div>
              </div>
              <div className="pt-2">
                <Link
                  href={activePage === "settings" ? "/settings?tab=zimra" : "/zimra-logs"}
                  className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[12px] font-semibold text-white"
                  style={{ background: "#0B7A5A" }}
                >
                  Open in FiscalStack Admin
                </Link>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Standalone Document Preview & Actions Modal */}
      {selectedDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={closeModal}
        >
          <div
            className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              style={{ background: "#0B1B2B", color: "#FFFFFF" }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[16px] font-semibold">
                    {selectedDoc.invoiceNumber}
                  </span>
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
                    style={
                      selectedDoc.transactionType === "CreditNote"
                        ? { background: "#EDE9FE", color: "#6D28D9" }
                        : { background: "#E0F2FE", color: "#0369A1" }
                    }
                  >
                    {selectedDoc.transactionType === "CreditNote" ? "Credit Note" : "Invoice"}
                  </span>
                  {selectedDoc.stampedPdfUrl && (
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{ background: "rgba(61,220,151,0.2)", color: "#3DDC97" }}
                    >
                      Stamped PDF
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-[12px] text-[#B7C4D1] truncate">
                  {selectedDoc.customerName || "Walk-in Customer"} •{" "}
                  {selectedDoc.currency || "USD"} {Number(selectedDoc.total || 0).toFixed(2)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {isNeedsRetry(selectedDoc) && (
                  <button
                    type="button"
                    disabled={retryingId === selectedDoc.id}
                    onClick={() => handleRetryFiscalize(selectedDoc)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#F59E0B] px-3 py-1.5 text-[12px] font-semibold text-[#0B1B2B] hover:bg-[#FBBF24] disabled:opacity-50"
                  >
                    <RotateCcw
                      className={`h-3.5 w-3.5 ${retryingId === selectedDoc.id ? "animate-spin" : ""}`}
                    />
                    Retry Fiscalization
                  </button>
                )}
                <button
                  type="button"
                  disabled={downloadingId === selectedDoc.id}
                  onClick={() => handleDownloadPdf(selectedDoc)}
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  style={{ background: "#0B7A5A" }}
                >
                  {downloadingId === selectedDoc.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-md p-1.5 text-[#B7C4D1] hover:bg-[#16304A] hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Metadata strip */}
            <div
              className="flex flex-wrap items-center gap-x-6 gap-y-1.5 px-5 py-2.5 text-[12px] text-[#475569]"
              style={{ background: "#F8FAFC", borderBottom: "1px solid #DDE3E9" }}
            >
              <div>
                <strong className="text-[#0B1B2B]">TIN:</strong>{" "}
                <span className="font-mono">{selectedDoc.customerTin || "—"}</span>
              </div>
              <div>
                <strong className="text-[#0B1B2B]">VAT:</strong>{" "}
                <span className="font-mono">{selectedDoc.customerVat || "—"}</span>
              </div>
              <div>
                <strong className="text-[#0B1B2B]">Fiscal Day:</strong>{" "}
                <span className="font-mono">
                  {selectedDoc.fiscalDayNo ? `Day ${selectedDoc.fiscalDayNo} / #${selectedDoc.receiptGlobalNo || "-"}` : "—"}
                </span>
              </div>
              {formatVerif(selectedDoc.qrCodeData) && (
                <div className="flex items-center gap-1">
                  <strong className="text-[#0B1B2B]">Code:</strong>{" "}
                  <span className="font-mono">{formatVerif(selectedDoc.qrCodeData)}</span>
                  <button
                    type="button"
                    onClick={() => copyCode(formatVerif(selectedDoc.qrCodeData))}
                    className="ml-1 text-[#0B7A5A] hover:underline"
                  >
                    Copy
                  </button>
                </div>
              )}
              {Number(selectedDoc.id) > 0 && (
                <Link
                  href={`/invoices/${selectedDoc.id}`}
                  className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-[#5B6B7A] hover:text-[#0B7A5A]"
                >
                  <ExternalLink className="h-3 w-3" /> Open in FiscalStack
                </Link>
              )}
            </div>

            {/* Inline PDF Preview */}
            <div className="relative flex-1 bg-[#E5E7EB]">
              {modalPdfLoading ? (
                <div className="flex h-full items-center justify-center gap-2 text-[13px] text-[#475569]">
                  <Loader2 className="h-5 w-5 animate-spin text-[#0B7A5A]" />
                  Rendering PDF preview…
                </div>
              ) : modalPdfError ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                  <AlertTriangle className="h-8 w-8 text-[#B91C1C]" />
                  <div className="text-[13px] font-medium text-[#0B1B2B]">{modalPdfError}</div>
                  <button
                    type="button"
                    onClick={() => openDocumentModal(selectedDoc)}
                    className="rounded-md bg-[#0B7A5A] px-3 py-1.5 text-[12px] font-semibold text-white"
                  >
                    Try Again
                  </button>
                </div>
              ) : modalPdfUrl ? (
                <iframe
                  title={`PDF preview ${selectedDoc.invoiceNumber}`}
                  src={modalPdfUrl}
                  className="h-full w-full border-0"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
