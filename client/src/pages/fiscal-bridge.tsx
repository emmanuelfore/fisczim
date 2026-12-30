import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { pdf } from "@react-pdf/renderer";
import QRCode from "qrcode";
import JSZip from "jszip";
import { BarChart, Bar, ResponsiveContainer, Tooltip as RechartsTooltip } from "recharts";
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
  Upload,
  Moon,
  Sun,
  Command,
  Archive,
  FileCheck2,
  Sparkles,
  Inbox,
  Activity,
  KeyRound,
  EyeOff,
  Lock,
  Unlock,
  Radio,
  Trash2,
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
  return !doc.fiscalCode;
}

function canDeleteDoc(doc: any): boolean {
  if (!doc) return false;
  if (doc.source === "uploaded_pdf" && doc.stampedPdfFile) return true;
  if (!doc.fiscalCode && Number(doc.id) > 0) return true;
  return false;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function formatAgo(ts: number): string {
  if (!ts) return "just now";
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 5) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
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

  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("fb_theme") === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("fb_theme", dark ? "dark" : "light");
    } catch {
      /* ignore */
    }
  }, [dark]);

  // Theme tokens
  const theme = useMemo(
    () =>
      dark
        ? {
            canvas: "#07111C",
            surface: "#0E1D2F",
            surfaceAlt: "#13263C",
            surfaceHover: "#152B43",
            border: "#1E3852",
            borderSoft: "#193048",
            text: "#F1F5F9",
            textMuted: "#94A3B8",
            textSubtle: "#64748B",
            inputBg: "#0A1624",
            pillInactiveBg: "#13263C",
            pillInactiveText: "#CBD5E1",
            modalMetaBg: "#0A1624",
            iframeBg: "#07111C",
          }
        : {
            canvas: "#F3F5F7",
            surface: "#FFFFFF",
            surfaceAlt: "#F3F5F7",
            surfaceHover: "#F8FAFB",
            border: "#DDE3E9",
            borderSoft: "#EAEEF2",
            text: "#0B1B2B",
            textMuted: "#5B6B7A",
            textSubtle: "#8A9BAE",
            inputBg: "#FFFFFF",
            pillInactiveBg: "#F3F5F7",
            pillInactiveText: "#475569",
            modalMetaBg: "#F8FAFC",
            iframeBg: "#E5E7EB",
          },
    [dark],
  );

  const [activePage, setActivePage] = useState<NavPage>("dashboard");
  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<"retry" | "zip" | null>(null);

  const [retryingId, setRetryingId] = useState<string | number | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | number | null>(null);
  const [deletingId, setDeletingId] = useState<string | number | null>(null);

  // Drag & drop PDF upload
  const [dragActive, setDragActive] = useState(false);
  const [uploadingPdfs, setUploadingPdfs] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Command palette (Ctrl+K)
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

  // Standalone document detail / PDF preview modal
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const [modalPdfUrl, setModalPdfUrl] = useState<string | null>(null);
  const [modalPdfLoading, setModalPdfLoading] = useState(false);
  const [modalPdfError, setModalPdfError] = useState<string | null>(null);

  // Relative "Updated Xs ago" ticker
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(id);
  }, []);

  // Native Fiscal Status / Day Close / Settings states
  const [pingResult, setPingResult] = useState<{ ms: number; reportingFrequency?: number; ok: boolean; error?: string; at: string } | null>(null);
  const [pingBusy, setPingBusy] = useState(false);
  const [syncConfigBusy, setSyncConfigBusy] = useState(false);
  const [dayActionBusy, setDayActionBusy] = useState<"open" | "close" | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [retryAllBusy, setRetryAllBusy] = useState(false);

  const {
    data: zimraStatus,
    isFetching: zimraStatusFetching,
    error: zimraStatusError,
    refetch: refetchZimraStatus,
  } = useQuery({
    queryKey: ["fiscal-bridge-zimra-status", companyId],
    queryFn: async () => {
      const res = await apiFetch(`/api/companies/${companyId}/zimra/status`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.message || `HTTP ${res.status}`);
      return body as {
        fiscalDayStatus?: string;
        lastFiscalDayNo?: number;
        lastReceiptGlobalNo?: number;
        lastReceiptCounter?: number;
        certificateValidTill?: string | null;
      };
    },
    enabled: companyId > 0 && (activePage === "fiscal" || activePage === "dayclose"),
    retry: false,
  });

  const {
    data: zReport,
    isFetching: zReportFetching,
    refetch: refetchZReport,
  } = useQuery({
    queryKey: ["fiscal-bridge-z-report", companyId],
    queryFn: async () => {
      const res = await apiFetch(`/api/companies/${companyId}/zimra/day/z-report`);
      if (!res.ok) return null;
      return await res.json();
    },
    enabled: companyId > 0 && activePage === "dayclose",
    retry: false,
  });

  const handlePingZimra = async () => {
    setPingBusy(true);
    const t0 = performance.now();
    try {
      const res = await apiFetch(`/api/companies/${companyId}/zimra/ping`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      const ms = Math.round(performance.now() - t0);
      if (!res.ok) throw new Error(body?.message || `HTTP ${res.status}`);
      setPingResult({
        ms,
        reportingFrequency: body?.reportingFrequency,
        ok: true,
        at: new Date().toLocaleTimeString(),
      });
      toast({ title: "ZIMRA FDMS reachable", description: `Responded in ${ms}ms` });
    } catch (err: any) {
      setPingResult({
        ms: Math.round(performance.now() - t0),
        ok: false,
        error: err?.message || "Ping failed",
        at: new Date().toLocaleTimeString(),
      });
      toast({ title: "ZIMRA ping failed", description: err?.message, variant: "destructive" });
    } finally {
      setPingBusy(false);
    }
  };

  const handleSyncZimraConfig = async () => {
    setSyncConfigBusy(true);
    try {
      const res = await apiFetch(`/api/companies/${companyId}/zimra/config/sync`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.message || `HTTP ${res.status}`);
      toast({ title: "Device config synced", description: "Updated from ZIMRA FDMS." });
      await refetchZimraStatus();
    } catch (err: any) {
      toast({ title: "Config sync failed", description: err?.message, variant: "destructive" });
    } finally {
      setSyncConfigBusy(false);
    }
  };

  const handleOpenFiscalDay = async () => {
    setDayActionBusy("open");
    try {
      const res = await apiFetch(`/api/companies/${companyId}/zimra/day/open`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.message || `HTTP ${res.status}`);
      toast({ title: "Fiscal day opened", description: body?.fiscalDayNo ? `Day #${body.fiscalDayNo} is now open.` : "Fiscal day is now open." });
      await Promise.all([refetchZimraStatus(), refetch()]);
    } catch (err: any) {
      toast({ title: "Open day failed", description: err?.message, variant: "destructive" });
    } finally {
      setDayActionBusy(null);
    }
  };

  const handleCloseFiscalDay = async () => {
    if (!window.confirm(`Close Fiscal Day #${zimraStatus?.lastFiscalDayNo || dayNo} with ZIMRA FDMS?`)) return;
    setDayActionBusy("close");
    try {
      const res = await apiFetch(`/api/companies/${companyId}/zimra/day/close`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.message || `HTTP ${res.status}`);
      toast({ title: "Fiscal day closed", description: "Z-Report submitted to ZIMRA FDMS." });
      await Promise.all([refetchZimraStatus(), refetchZReport(), refetch()]);
    } catch (err: any) {
      toast({ title: "Close day failed", description: err?.message, variant: "destructive" });
    } finally {
      setDayActionBusy(null);
    }
  };

  const handleRetryAllPending = async () => {
    const retryable = docs.filter((d) => isNeedsRetry(d));
    if (retryable.length === 0) return;
    setRetryAllBusy(true);
    let ok = 0;
    let fail = 0;
    try {
      for (const d of retryable) {
        try {
          const r = await apiFetch(`/api/invoices/${d.id}/fiscalize`, { method: "POST" });
          if (r.ok) ok++;
          else fail++;
        } catch {
          fail++;
        }
      }
      toast({
        title: "Retry complete",
        description: `${ok} fiscalized${fail ? `, ${fail} still need attention` : ""}.`,
      });
      await refetch();
    } finally {
      setRetryAllBusy(false);
    }
  };

  const { data, isLoading, isFetching, dataUpdatedAt, refetch } = useQuery({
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
      needs_review: docs.filter((d) => !d.fiscalCode && d.source !== "uploaded_pdf").length,
      missing_buyer: docs.filter((d) => d.fiscalCode && d.buyerDataSent !== true).length,
      stamped_pdf: docs.filter((d) => Boolean(d.stampedPdfUrl)).length,
    }),
    [docs],
  );

  // Mini 7-day activity sparkline for Total Documents KPI
  const sparkData = useMemo(() => {
    const counts = new Map<string, number>();
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      counts.set(d.toISOString().slice(0, 10), 0);
    }
    for (const doc of docs) {
      const raw = doc.issueDate || doc.createdAt;
      if (!raw) continue;
      const key = new Date(raw).toISOString().slice(0, 10);
      if (counts.has(key)) counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([date, count]) => ({
      day: date.slice(5),
      count,
    }));
  }, [docs]);

  const fiscalPct = summary.total > 0 ? Math.round((tabCounts.fiscalized / summary.total) * 100) : 0;
  const pdfPct = summary.total > 0 ? Math.round((tabCounts.stamped_pdf / summary.total) * 100) : 0;

  // Automatic sequence gap detector on fiscalized documents (INV / CN / DN)
  const sequenceGaps = useMemo(() => {
    const byPrefix = new Map<string, Set<number>>();
    for (const d of docs) {
      if (!d.fiscalCode || !d.invoiceNumber) continue;
      const m = String(d.invoiceNumber).trim().toUpperCase().match(/^([A-Z]+)-0*(\d+)$/);
      if (!m) continue;
      const prefix = m[1];
      const num = parseInt(m[2], 10);
      if (!["INV", "IN", "CN", "DN"].includes(prefix) || !Number.isFinite(num)) continue;
      if (!byPrefix.has(prefix)) byPrefix.set(prefix, new Set());
      byPrefix.get(prefix)!.add(num);
    }
    const gaps: { prefix: string; missing: string[] }[] = [];
    for (const [prefix, set] of byPrefix.entries()) {
      const nums = Array.from(set).sort((a, b) => a - b);
      if (nums.length < 2) continue;
      const min = nums[0];
      const max = nums[nums.length - 1];
      const missing: string[] = [];
      for (let n = min; n <= max && missing.length < 25; n++) {
        if (!set.has(n)) missing.push(`${prefix}-${String(n).padStart(3, "0")}`);
      }
      if (missing.length > 0) gaps.push({ prefix, missing });
    }
    return gaps;
  }, [docs]);

  const certExpiryInfo = useMemo(() => {
    const raw = zimraStatus?.certificateValidTill;
    if (!raw) return null;
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return null;
    const daysLeft = Math.ceil((dt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    return {
      dateStr: dt.toLocaleDateString(),
      daysLeft,
      severity: daysLeft < 7 ? "red" : daysLeft < 30 ? "amber" : "green",
    };
  }, [zimraStatus?.certificateValidTill]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromTs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toTs = dateTo ? new Date(`${dateTo}T23:59:59`).getTime() : null;

    return docs.filter((d) => {
      if (tab === "invoices" && (d.transactionType === "CreditNote" || d.transactionType === "DebitNote"))
        return false;
      if (tab === "credit_notes" && d.transactionType !== "CreditNote") return false;
      if (tab === "fiscalized" && !d.fiscalCode) return false;
      if (tab === "needs_review" && (d.fiscalCode || d.source === "uploaded_pdf")) {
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
      return [d.invoiceNumber, d.customerName, d.customerTin, d.customerVat, d.notes, d.fiscalCode].some((v) =>
        String(v || "").toLowerCase().includes(q),
      );
    });
  }, [docs, tab, search, dateFrom, dateTo]);

  useEffect(() => {
    setPage(1);
  }, [tab, search, dateFrom, dateTo, pageSize, activePage]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginatedRows = filtered.slice(startIdx, startIdx + pageSize);

  const cmdMatches = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return docs.slice(0, 8);
    return docs
      .filter((d) =>
        [d.invoiceNumber, d.customerName, d.customerTin, d.customerVat, d.fiscalCode].some((v) =>
          String(v || "").toLowerCase().includes(q),
        ),
      )
      .slice(0, 12);
  }, [docs, cmdQuery]);

  // Clean up object URL when modal closes or changes
  useEffect(() => {
    return () => {
      if (modalPdfUrl) URL.revokeObjectURL(modalPdfUrl);
    };
  }, [modalPdfUrl]);

  // Build PDF Blob without navigating away from /fiscal-bridge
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

  const selectedIndex = useMemo(() => {
    if (!selectedDoc) return -1;
    return filtered.findIndex((d) => d.id === selectedDoc.id);
  }, [filtered, selectedDoc]);

  const navigateModal = (delta: number) => {
    if (selectedIndex < 0) return;
    const nextIdx = selectedIndex + delta;
    if (nextIdx >= 0 && nextIdx < filtered.length) {
      openDocumentModal(filtered[nextIdx]);
    }
  };

  // Global keyboard shortcuts (Ctrl+K, Modal arrows / Esc / D / R)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
        setCmdQuery("");
        return;
      }
      if (e.key === "Escape") {
        if (cmdOpen) setCmdOpen(false);
        else if (selectedDoc) closeModal();
        return;
      }
      if (!selectedDoc || cmdOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") navigateModal(-1);
      else if (e.key === "ArrowRight") navigateModal(1);
      else if (e.key.toLowerCase() === "d") handleDownloadPdf(selectedDoc);
      else if (e.key.toLowerCase() === "r" && isNeedsRetry(selectedDoc)) handleRetryFiscalize(selectedDoc);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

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

  const handleDeleteDoc = async (doc: any) => {
    if (!canDeleteDoc(doc)) return;
    const label = doc.invoiceNumber || doc.stampedPdfFile || "this entry";
    if (!window.confirm(`Delete ${label}? This action cannot be undone.`)) return;
    setDeletingId(doc.id);
    try {
      let resp: Response;
      if (doc.source === "uploaded_pdf" && doc.stampedPdfFile) {
        resp = await apiFetch(
          `/api/companies/${companyId}/fiscal-bridge/stamped-pdf/${encodeURIComponent(doc.stampedPdfFile)}`,
          { method: "DELETE" },
        );
      } else {
        resp = await apiFetch(`/api/invoices/${doc.id}`, { method: "DELETE" });
      }
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(body?.message || body?.error || `HTTP ${resp.status}`);
      }
      toast({ title: "Entry deleted", description: `${label} has been removed.` });
      if (selectedDoc && selectedDoc.id === doc.id) closeModal();
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(doc.id);
        return next;
      });
      await refetch();
    } catch (err: any) {
      toast({
        title: "Delete blocked",
        description: err?.message || "Unable to delete entry",
        variant: "destructive",
      });
    } finally {
      setDeletingId(null);
    }
  };

  // Drag-and-drop / manual upload of stamped PDFs
  const handleUploadPdfFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (files.length === 0) {
      toast({ title: "No PDF files found", description: "Please drop .pdf files only.", variant: "destructive" });
      return;
    }
    setUploadingPdfs(true);
    let okCount = 0;
    let failCount = 0;
    try {
      for (const file of files) {
        try {
          const pdfBase64 = await fileToBase64(file);
          const invGuess = file.name.replace(/^FISCAL_/i, "").replace(/\.pdf$/i, "").replace(/\s*\(\d+\)$/, "").trim();
          const resp = await apiFetch("/api/zimra/fiscal-bridge/stamped-pdf", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              invoiceNumber: invGuess,
              fileName: file.name,
              pdfBase64,
            }),
          });
          if (resp.ok) okCount++;
          else failCount++;
        } catch {
          failCount++;
        }
      }
      if (okCount > 0) {
        toast({
          title: `Uploaded ${okCount} stamped PDF${okCount === 1 ? "" : "s"}`,
          description: failCount > 0 ? `${failCount} failed.` : "Ready to view and download.",
        });
        await refetch();
      } else {
        toast({ title: "Upload failed", description: "Could not upload selected PDF(s).", variant: "destructive" });
      }
    } finally {
      setUploadingPdfs(false);
    }
  };

  // Bulk actions
  const selectedDocs = useMemo(() => docs.filter((d) => selectedIds.has(d.id)), [docs, selectedIds]);
  const selectedRetryable = useMemo(() => selectedDocs.filter((d) => isNeedsRetry(d)), [selectedDocs]);

  const toggleRow = (id: string | number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectPage = () => {
    const pageIds = paginatedRows.map((d) => d.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const handleBulkRetry = async () => {
    if (selectedRetryable.length === 0) return;
    setBulkBusy("retry");
    let ok = 0;
    let fail = 0;
    try {
      for (const doc of selectedRetryable) {
        try {
          const resp = await apiFetch(`/api/invoices/${doc.id}/fiscalize`, { method: "POST" });
          if (resp.ok) ok++;
          else fail++;
        } catch {
          fail++;
        }
      }
      toast({
        title: `Bulk retry complete`,
        description: `${ok} succeeded${fail ? `, ${fail} failed` : ""}.`,
      });
      setSelectedIds(new Set());
      await refetch();
    } finally {
      setBulkBusy(null);
    }
  };

  const handleBulkZip = async () => {
    if (selectedDocs.length === 0) return;
    setBulkBusy("zip");
    try {
      const zip = new JSZip();
      let added = 0;
      for (const doc of selectedDocs) {
        try {
          const { blob, fileName } = await buildPdfBlob(doc);
          zip.file(fileName, blob);
          added++;
        } catch {
          /* skip unrenderable */
        }
      }
      if (added === 0) {
        throw new Error("Could not generate any PDFs for selection");
      }
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fiscalbridge-${added}-pdfs.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast({ title: `Downloaded ZIP`, description: `${added} PDF${added === 1 ? "" : "s"} bundled.` });
    } catch (err: any) {
      toast({ title: "ZIP failed", description: err?.message || "Unable to create ZIP", variant: "destructive" });
    } finally {
      setBulkBusy(null);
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
  const allPageSelected = paginatedRows.length > 0 && paginatedRows.every((d) => selectedIds.has(d.id));

  const renderFilterBar = () => (
    <div className="space-y-3 px-4 py-3" style={{ borderBottom: `1px solid ${theme.borderSoft}` }}>
      <div className="flex flex-wrap items-center gap-1.5">
        {filterTabs.map((ft) => {
          const active = tab === ft.id;
          return (
            <button
              key={ft.id}
              type="button"
              onClick={() => setTab(ft.id)}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-all"
              style={
                active
                  ? { background: dark ? "#3DDC97" : "#0B1B2B", color: dark ? "#07111C" : "#FFFFFF" }
                  : { background: theme.pillInactiveBg, color: theme.pillInactiveText }
              }
            >
              <span>{ft.label}</span>
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                style={
                  active
                    ? {
                        background: dark ? "rgba(7,17,28,0.16)" : "rgba(61,220,151,0.22)",
                        color: dark ? "#07111C" : "#3DDC97",
                      }
                    : { background: dark ? "#0A1624" : "#FFFFFF", color: theme.textMuted }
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
              style={{
                background: theme.inputBg,
                borderColor: theme.border,
                color: theme.text,
              }}
              className="h-8 w-full rounded-md border pl-8 pr-3 text-[12px] outline-none focus:border-[#0B7A5A]"
            />
          </div>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="From date"
            style={{ background: theme.inputBg, borderColor: theme.border, color: theme.text }}
            className="h-8 rounded-md border px-2 text-[12px] outline-none focus:border-[#0B7A5A]"
          />
          <span className="text-[11px]" style={{ color: theme.textSubtle }}>
            to
          </span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="To date"
            style={{ background: theme.inputBg, borderColor: theme.border, color: theme.text }}
            className="h-8 rounded-md border px-2 text-[12px] outline-none focus:border-[#0B7A5A]"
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
              style={{ background: theme.surface, borderColor: theme.border, color: theme.textMuted }}
              className="h-8 rounded-md border px-2.5 text-[12px] font-medium hover:opacity-80"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={uploadingPdfs}
            onClick={() => fileInputRef.current?.click()}
            style={{ background: theme.surface, borderColor: theme.border, color: theme.text }}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12px] font-medium hover:opacity-80 disabled:opacity-50"
          >
            {uploadingPdfs ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Upload PDFs
          </button>
          <button
            type="button"
            onClick={() => downloadCsv(filtered)}
            style={{ background: theme.surface, borderColor: theme.border, color: theme.text }}
            className="h-8 rounded-md border px-3 text-[12px] font-medium hover:opacity-80"
          >
            Export CSV
          </button>
        </div>
      </div>
    </div>
  );

  const renderPagination = () => (
    <div
      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12px]"
      style={{
        borderTop: `1px solid ${theme.borderSoft}`,
        background: theme.modalMetaBg,
        color: theme.textMuted,
      }}
    >
      <div className="flex items-center gap-3">
        <span className="tabular-nums">
          {filtered.length === 0
            ? "0 documents"
            : `Showing ${startIdx + 1}–${Math.min(startIdx + pageSize, filtered.length)} of ${filtered.length}`}
        </span>
        <select
          value={pageSize}
          onChange={(e) => setPageSize(Number(e.target.value))}
          style={{ background: theme.inputBg, borderColor: theme.border, color: theme.text }}
          className="h-7 rounded border px-2 text-[12px] outline-none"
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
          style={{ background: theme.surface, borderColor: theme.border, color: theme.text }}
          className="inline-flex h-7 items-center gap-1 rounded border px-2.5 font-medium disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </button>
        <span className="px-2 font-mono text-[11px] font-semibold tabular-nums" style={{ color: theme.text }}>
          Page {safePage} / {totalPages}
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          style={{ background: theme.surface, borderColor: theme.border, color: theme.text }}
          className="inline-flex h-7 items-center gap-1 rounded border px-2.5 font-medium disabled:opacity-40"
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  const renderSkeletonRows = () =>
    Array.from({ length: 6 }).map((_, i) => (
      <tr key={`sk-${i}`} style={{ borderColor: theme.borderSoft }}>
        <td colSpan={7} className="px-4 py-3">
          <div
            className="h-5 w-full animate-pulse rounded"
            style={{ background: dark ? "#162C44" : "#EAEEF2" }}
          />
        </td>
      </tr>
    ));

  const renderEmptyState = () => {
    const isCleanQueue = tab === "needs_review" || tab === "missing_buyer";
    return (
      <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
        <div
          className="flex h-12 w-12 items-center justify-center rounded-full mb-3"
          style={{ background: isCleanQueue ? "#D9F5EA" : theme.surfaceAlt }}
        >
          {isCleanQueue ? (
            <Sparkles className="h-6 w-6 text-[#0B6B4D]" />
          ) : (
            <Inbox className="h-6 w-6" style={{ color: theme.textSubtle }} />
          )}
        </div>
        <div className="text-[14px] font-semibold" style={{ color: theme.text }}>
          {tab === "needs_review"
            ? "All caught up — zero failed or pending documents"
            : tab === "missing_buyer"
              ? "Every fiscalized document includes buyer data"
              : "No matching documents"}
        </div>
        <div className="mt-1 text-[12px]" style={{ color: theme.textMuted }}>
          {search || dateFrom || dateTo || tab !== "all"
            ? "Try adjusting your filters or clearing the search query."
            : "Drop historical stamped PDFs here or wait for FiscalBridge Desktop to sync."}
        </div>
        {(search || dateFrom || dateTo || tab !== "all") && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setDateFrom("");
              setDateTo("");
              setTab("all");
            }}
            className="mt-3 rounded-md px-3 py-1.5 text-[12px] font-semibold text-white"
            style={{ background: "#0B7A5A" }}
          >
            Reset Filters
          </button>
        )}
      </div>
    );
  };

  const renderTable = (rows: any[]) => (
    <div
      className="relative overflow-x-auto max-h-[68vh]"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer.files?.length) handleUploadPdfFiles(e.dataTransfer.files);
      }}
    >
      {dragActive && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center border-2 border-dashed border-[#3DDC97] bg-[#0B1B2B]/85 text-white backdrop-blur-xs">
          <Upload className="h-9 w-9 text-[#3DDC97] mb-2" />
          <div className="text-[15px] font-semibold">Drop stamped PDF(s) to upload</div>
          <div className="text-[12px] text-[#B7C4D1]">Automatically matched by invoice number</div>
        </div>
      )}

      <table className="w-full text-left text-[13px]">
        <thead
          style={{ background: theme.surfaceAlt, color: theme.textMuted, borderBottom: `1px solid ${theme.borderSoft}` }}
          className="sticky top-0 z-10 text-[11px] font-semibold uppercase tracking-wide"
        >
          <tr>
            <th className="w-10 px-3 py-2.5">
              <input
                type="checkbox"
                checked={allPageSelected}
                onChange={toggleSelectPage}
                className="h-3.5 w-3.5 rounded accent-[#0B7A5A] cursor-pointer"
                title="Select all on page"
              />
            </th>
            <th className="px-3 py-2.5">Invoice</th>
            <th className="px-3 py-2.5">Customer / TIN</th>
            <th className="px-3 py-2.5 text-right">Amount</th>
            <th className="px-3 py-2.5">Fiscal Day</th>
            <th className="px-3 py-2.5">Status</th>
            <th className="px-4 py-2.5 text-right">Actions</th>
          </tr>
        </thead>
        <tbody style={{ borderColor: theme.borderSoft }} className="divide-y">
          {isLoading ? (
            renderSkeletonRows()
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={7}>{renderEmptyState()}</td>
            </tr>
          ) : (
            rows.map((doc) => {
              const isCN = doc.transactionType === "CreditNote";
              const verif = formatVerif(doc.qrCodeData);
              const dateStr = doc.issueDate ? new Date(doc.issueDate).toLocaleDateString() : "";
              const canRetry = isNeedsRetry(doc);
              const isBusyRetry = retryingId === doc.id;
              const isBusyDl = downloadingId === doc.id;
              const isChecked = selectedIds.has(doc.id);

              const edgeColor = doc.fiscalCode
                ? doc.buyerDataSent === false
                  ? "#F59E0B"
                  : "#10B981"
                : String(doc.fdmsStatus || "").toLowerCase() === "failed"
                  ? "#EF4444"
                  : "#F59E0B";

              return (
                <tr
                  key={doc.id}
                  style={{
                    background: isChecked ? (dark ? "#132940" : "#ECFDF5") : "transparent",
                    borderColor: theme.borderSoft,
                  }}
                  className="transition-colors hover:opacity-95"
                >
                  <td
                    className="w-10 px-3 py-2.5"
                    style={{ borderLeft: `3px solid ${edgeColor}` }}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleRow(doc.id)}
                      className="h-3.5 w-3.5 rounded accent-[#0B7A5A] cursor-pointer"
                    />
                  </td>
                  <td className="px-3 py-2.5">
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
                        style={{ color: theme.text }}
                        className="font-mono font-medium tabular-nums hover:text-[#0B7A5A] hover:underline text-left"
                      >
                        {doc.invoiceNumber}
                      </button>
                    </div>
                    <div className="text-[11px] tabular-nums" style={{ color: theme.textSubtle }}>
                      {dateStr}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-medium" style={{ color: theme.text }}>
                      {doc.customerName || "Walk-in Customer"}
                    </div>
                    <div
                      className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums"
                      style={{ color: theme.textMuted }}
                    >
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
                    {!doc.fiscalCode && doc.latestError && (
                      <div
                        className="mt-1 max-w-md truncate text-[11px] font-medium text-[#EF4444]"
                        title={doc.latestError}
                      >
                        Error: {doc.latestError}
                      </div>
                    )}
                  </td>
                  <td
                    className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums"
                    style={{ color: theme.text }}
                  >
                    {doc.currency || "USD"} {Number(doc.total || 0).toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px] tabular-nums" style={{ color: theme.text }}>
                    {doc.fiscalCode ? (
                      <>
                        <div>
                          Day {doc.fiscalDayNo || "-"} / #{doc.receiptGlobalNo || "-"}
                        </div>
                        {verif && (
                          <div className="text-[10px]" style={{ color: theme.textSubtle }}>
                            {verif}
                          </div>
                        )}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5">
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
                          <RotateCcw className={`h-3 w-3 ${isBusyRetry ? "animate-spin" : ""}`} />
                          <span className="hidden xl:inline">Retry</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openDocumentModal(doc)}
                        title="Preview PDF & details"
                        style={{ background: theme.surface, borderColor: theme.border, color: theme.text }}
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[12px] font-medium hover:opacity-80"
                      >
                        <Eye className="h-3 w-3" />
                        <span className="hidden xl:inline">View</span>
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
                        )}
                        <span className="hidden xl:inline">PDF</span>
                      </button>
                      {verif && (
                        <button
                          type="button"
                          onClick={() => copyCode(verif)}
                          title="Copy verification code"
                          style={{ background: theme.surface, borderColor: theme.border, color: theme.textMuted }}
                          className="inline-flex items-center rounded-md border p-1.5 hover:opacity-80"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      )}
                      {canDeleteDoc(doc) && (
                        <button
                          type="button"
                          disabled={deletingId === doc.id}
                          onClick={() => handleDeleteDoc(doc)}
                          title="Delete unfiscalized entry"
                          className="inline-flex items-center rounded-md border border-[#FECACA] bg-[#FEF2F2] p-1.5 text-[#DC2626] hover:bg-[#FEE2E2] disabled:opacity-50"
                        >
                          {deletingId === doc.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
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
      className="flex min-h-screen w-full transition-colors"
      style={{ background: theme.canvas, fontFamily: "'IBM Plex Sans', system-ui, sans-serif" }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleUploadPdfFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <aside
        className="hidden md:flex md:w-[216px] shrink-0 flex-col justify-between text-[#B7C4D1]"
        style={{ background: "#0B1B2B", borderRight: "1px solid #16304A" }}
      >
        <div>
          <div className="px-4 py-5" style={{ borderBottom: "1px solid #16304A" }}>
            <div className="text-[16px] font-semibold tracking-tight text-white leading-tight">
              FiscalBridge
            </div>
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
                    isActive ? { background: "#16304A", color: "#FFFFFF" } : { color: "#B7C4D1" }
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
                  {item.id === "documents" && tabCounts.needs_review > 0 && (
                    <span className="ml-auto rounded-full bg-[#EF4444]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#FCA5A5] tabular-nums">
                      {tabCounts.needs_review}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
        <div className="space-y-2 p-3" style={{ borderTop: "1px solid #16304A" }}>
          <div className="rounded-lg p-2.5 text-[11px]" style={{ background: "#16304A" }}>
            <div className="font-semibold text-white truncate">{company?.name || "Active Company"}</div>
            <div className="mt-0.5 font-mono text-[#8A9BAE] tabular-nums">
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

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Top subtle mint refresh progress bar */}
        {isFetching && (
          <div className="absolute top-0 left-0 right-0 z-20 h-[2px] overflow-hidden bg-transparent">
            <div className="h-full w-1/3 animate-pulse bg-[#3DDC97]" />
          </div>
        )}

        <header
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
          style={{ background: theme.surface, borderBottom: `1px solid ${theme.border}` }}
        >
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[18px] font-semibold" style={{ color: theme.text }}>
              {pageTitle[activePage]}
            </h1>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={{ background: theme.surfaceAlt, color: theme.text }}
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#3DDC97] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10B981]" />
              </span>
              Live • Device {(company as any)?.fdmsDeviceId || "—"}
            </span>
            <span className="text-[11px] tabular-nums" style={{ color: theme.textSubtle }}>
              Updated {formatAgo(dataUpdatedAt)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCmdOpen(true);
                setCmdQuery("");
              }}
              style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.textMuted }}
              className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] hover:opacity-80"
            >
              <Command className="h-3.5 w-3.5" />
              <span>Search</span>
              <kbd className="rounded px-1 text-[10px] font-mono opacity-75">Ctrl+K</kbd>
            </button>
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              title={dark ? "Switch to light mode" : "Switch to dark mode"}
              style={{ background: theme.surface, borderColor: theme.border, color: theme.text }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:opacity-80"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              style={{ background: theme.surface, borderColor: theme.border, color: theme.text }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12px] font-medium hover:opacity-80"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
            </button>
            <a
              href={data?.downloadUrl || "https://fiscalstack.co.zw/download/fiscalbridge"}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[12px] font-semibold text-white hover:opacity-90"
              style={{ background: "#0B7A5A" }}
            >
              <Download className="h-3.5 w-3.5" /> v{data?.version || "1.0.7"}
            </a>
          </div>
        </header>

        <main className="flex-1 p-5 pb-20">
          {activePage === "dashboard" && (
            <div className="space-y-4">
              {/* Clickable KPI Cards with Icon Chips + Mini 7-Day Activity Sparkline */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setTab("all")}
                  style={{ background: theme.surface, borderColor: theme.border }}
                  className="rounded-[10px] border p-4 text-left shadow-sm transition-all hover:border-[#0B7A5A]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wide" style={{ color: theme.textMuted }}>
                        Total Documents
                      </div>
                      <div className="mt-1 font-mono text-[24px] font-semibold tabular-nums" style={{ color: theme.text }}>
                        {summary.total}
                      </div>
                    </div>
                    <div className="h-10 w-20">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={sparkData}>
                          <RechartsTooltip
                            cursor={{ fill: "rgba(61,220,151,0.12)" }}
                            contentStyle={{
                              background: "#0B1B2B",
                              border: "none",
                              borderRadius: 6,
                              color: "#fff",
                              fontSize: 11,
                              padding: "4px 8px",
                            }}
                          />
                          <Bar dataKey="count" fill="#3DDC97" radius={[2, 2, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="mt-1 text-[11px]" style={{ color: theme.textSubtle }}>
                    Last 7 days activity
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTab("fiscalized")}
                  style={{ background: theme.surface, borderColor: theme.border }}
                  className="rounded-[10px] border p-4 text-left shadow-sm transition-all hover:border-[#10B981]"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wide" style={{ color: theme.textMuted }}>
                        Fiscalized
                      </div>
                      <div className="mt-1 font-mono text-[24px] font-semibold tabular-nums" style={{ color: dark ? "#3DDC97" : "#0B6B4D" }}>
                        {tabCounts.fiscalized}
                      </div>
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#D9F5EA] text-[#0B6B4D]">
                      <CheckCircle2 className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="mt-1 text-[11px] tabular-nums" style={{ color: theme.textSubtle }}>
                    {fiscalPct}% verified with ZIMRA
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTab("needs_review")}
                  style={{ background: theme.surface, borderColor: theme.border }}
                  className="rounded-[10px] border p-4 text-left shadow-sm transition-all hover:border-[#EF4444]"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wide" style={{ color: theme.textMuted }}>
                        Pending / Failed
                      </div>
                      <div className="mt-1 font-mono text-[24px] font-semibold tabular-nums text-[#EF4444]">
                        {summary.pendingOrFailed}
                      </div>
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#B91C1C]">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="mt-1 text-[11px]" style={{ color: theme.textSubtle }}>
                    Click to filter &amp; retry
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTab("stamped_pdf")}
                  style={{ background: theme.surface, borderColor: theme.border }}
                  className="rounded-[10px] border p-4 text-left shadow-sm transition-all hover:border-[#0369A1]"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wide" style={{ color: theme.textMuted }}>
                        Stamped PDFs
                      </div>
                      <div className="mt-1 font-mono text-[24px] font-semibold tabular-nums" style={{ color: dark ? "#38BDF8" : "#0369A1" }}>
                        {tabCounts.stamped_pdf}
                      </div>
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E0F2FE] text-[#0369A1]">
                      <FileCheck2 className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="mt-1 text-[11px] tabular-nums" style={{ color: theme.textSubtle }}>
                    {pdfPct}% archived online
                  </div>
                </button>
              </div>

              {/* Compact horizontal Fiscal Day bar */}
              <div
                style={{ background: theme.surface, borderColor: theme.border }}
                className="flex flex-col gap-3 rounded-[10px] border px-4 py-3 shadow-sm lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px]">
                  <div className="font-semibold" style={{ color: theme.text }}>
                    Ready to close day?
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span style={{ color: theme.textMuted }}>Fiscal Day</span>
                    <span className="font-mono font-semibold tabular-nums" style={{ color: theme.text }}>
                      #{dayNo}
                    </span>
                  </div>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    style={
                      dayOpen
                        ? { background: "#D9F5EA", color: "#0B6B4D" }
                        : { background: theme.surfaceAlt, color: theme.textMuted }
                    }
                  >
                    {dayStatus}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span style={{ color: theme.textMuted }}>Pending/Failed:</span>
                    <span className="font-mono font-semibold tabular-nums" style={{ color: theme.text }}>
                      {summary.pendingOrFailed}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span style={{ color: theme.textMuted }}>Missing Buyer:</span>
                    <span className="font-mono font-semibold tabular-nums text-[#D97706]">
                      {summary.missingBuyerData}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[11px]" style={{ color: theme.textSubtle }}>
                    Drop PDFs on table to upload • Ctrl+K to search
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePage("dayclose")}
                    className="shrink-0 rounded-md px-3.5 py-1.5 text-[12px] font-semibold text-white hover:opacity-90"
                    style={{ background: "#0B7A5A" }}
                  >
                    Review &amp; Close Day
                  </button>
                </div>
              </div>

              <div
                style={{ background: theme.surface, borderColor: theme.border }}
                className="rounded-[10px] border shadow-sm overflow-hidden"
              >
                {renderFilterBar()}
                {renderTable(paginatedRows)}
                {renderPagination()}
              </div>
            </div>
          )}

          {activePage === "documents" && (
            <div
              style={{ background: theme.surface, borderColor: theme.border }}
              className="rounded-[10px] border shadow-sm overflow-hidden"
            >
              {renderFilterBar()}
              {renderTable(paginatedRows)}
              {renderPagination()}
            </div>
          )}

          {activePage === "fiscal" && (
            <div className="space-y-4">
              {/* Top 3 live cards: FDMS Connection, Certificate Health, Daily Counters */}
              <div className="grid gap-4 lg:grid-cols-3">
                <div
                  style={{ background: theme.surface, borderColor: theme.border }}
                  className="rounded-[10px] border p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: theme.textMuted }}>
                        ZIMRA FDMS Connection
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                        style={
                          String((company as any)?.zimraEnvironment || "").toLowerCase() === "production"
                            ? { background: "#D9F5EA", color: "#0B6B4D" }
                            : { background: "#FEF3C7", color: "#8A4A06" }
                        }
                      >
                        {(company as any)?.zimraEnvironment || "test"}
                      </span>
                    </div>
                    <div className="mt-3 space-y-1.5 text-[13px]">
                      <div className="flex justify-between">
                        <span style={{ color: theme.textMuted }}>Device ID</span>
                        <span className="font-mono font-semibold tabular-nums" style={{ color: theme.text }}>
                          {(company as any)?.fdmsDeviceId || "—"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span style={{ color: theme.textMuted }}>Serial No</span>
                        <span className="font-mono text-[12px]" style={{ color: theme.text }}>
                          {(company as any)?.fdmsDeviceSerialNo || "—"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span style={{ color: theme.textMuted }}>Last Ping</span>
                        <span className="font-mono text-[12px] tabular-nums" style={{ color: pingResult?.ok === false ? "#EF4444" : theme.text }}>
                          {pingResult
                            ? pingResult.ok
                              ? `${pingResult.ms}ms (${pingResult.at})`
                              : `Failed (${pingResult.at})`
                            : "Not tested yet"}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={pingBusy}
                      onClick={handlePingZimra}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      style={{ background: "#0B7A5A" }}
                    >
                      {pingBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radio className="h-3.5 w-3.5" />}
                      Ping ZIMRA
                    </button>
                    <button
                      type="button"
                      disabled={syncConfigBusy}
                      onClick={handleSyncZimraConfig}
                      style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                      className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-[12px] font-medium hover:opacity-80 disabled:opacity-50"
                    >
                      {syncConfigBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      Sync Config
                    </button>
                  </div>
                </div>

                <div
                  style={{ background: theme.surface, borderColor: theme.border }}
                  className="rounded-[10px] border p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: theme.textMuted }}>
                        Device Certificate
                      </span>
                      <ShieldCheck
                        className="h-4 w-4"
                        style={{
                          color:
                            certExpiryInfo?.severity === "red"
                              ? "#EF4444"
                              : certExpiryInfo?.severity === "amber"
                                ? "#F59E0B"
                                : "#10B981",
                        }}
                      />
                    </div>
                    {zimraStatusFetching ? (
                      <div className="mt-4 flex items-center gap-2 text-[12px]" style={{ color: theme.textMuted }}>
                        <Loader2 className="h-4 w-4 animate-spin text-[#0B7A5A]" /> Querying FDMS status…
                      </div>
                    ) : certExpiryInfo ? (
                      <div className="mt-3">
                        <div
                          className="font-mono text-[26px] font-semibold tabular-nums"
                          style={{
                            color:
                              certExpiryInfo.severity === "red"
                                ? "#EF4444"
                                : certExpiryInfo.severity === "amber"
                                  ? "#F59E0B"
                                  : dark
                                    ? "#3DDC97"
                                    : "#0B6B4D",
                          }}
                        >
                          {certExpiryInfo.daysLeft > 0 ? `${certExpiryInfo.daysLeft} days` : "Expired"}
                        </div>
                        <div className="mt-1 text-[12px]" style={{ color: theme.textMuted }}>
                          Valid until <strong style={{ color: theme.text }}>{certExpiryInfo.dateStr}</strong>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 text-[12px]" style={{ color: theme.textMuted }}>
                        {zimraStatusError
                          ? (zimraStatusError as Error).message
                          : "Click Sync Status to inspect live certificate expiry."}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={zimraStatusFetching}
                    onClick={() => refetchZimraStatus()}
                    style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-[12px] font-medium hover:opacity-80 disabled:opacity-50"
                  >
                    <Activity className={`h-3.5 w-3.5 ${zimraStatusFetching ? "animate-spin" : ""}`} />
                    Refresh Live Status
                  </button>
                </div>

                <div
                  style={{ background: theme.surface, borderColor: theme.border }}
                  className="rounded-[10px] border p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: theme.textMuted }}>
                      Live Counters
                    </span>
                    <div className="mt-3 space-y-2 text-[13px]">
                      <div className="flex justify-between">
                        <span style={{ color: theme.textMuted }}>Fiscal Day</span>
                        <span className="font-mono font-semibold tabular-nums" style={{ color: theme.text }}>
                          #{zimraStatus?.lastFiscalDayNo ?? dayNo}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span style={{ color: theme.textMuted }}>Day Status</span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={
                            (zimraStatus?.fiscalDayStatus || dayStatus) === "FiscalDayOpened"
                              ? { background: "#D9F5EA", color: "#0B6B4D" }
                              : { background: theme.surfaceAlt, color: theme.textMuted }
                          }
                        >
                          {zimraStatus?.fiscalDayStatus || dayStatus}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span style={{ color: theme.textMuted }}>Last Global No</span>
                        <span className="font-mono font-semibold tabular-nums" style={{ color: theme.text }}>
                          {zimraStatus?.lastReceiptGlobalNo ?? (company as any)?.lastReceiptGlobalNo ?? "—"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span style={{ color: theme.textMuted }}>Daily Receipts</span>
                        <span className="font-mono font-semibold tabular-nums" style={{ color: theme.text }}>
                          {zimraStatus?.lastReceiptCounter ?? (company as any)?.dailyReceiptCount ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivePage("dayclose")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-[12px] font-semibold text-white hover:opacity-90"
                    style={{ background: "#0B7A5A" }}
                  >
                    <CalendarClock className="h-3.5 w-3.5" /> Manage Fiscal Day
                  </button>
                </div>
              </div>

              {/* Automatic Sequence Gap Detector */}
              <div
                style={{ background: theme.surface, borderColor: theme.border }}
                className="rounded-[10px] border p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold" style={{ color: theme.text }}>
                      Sequence Gap Detector (ZIMRA Compliance)
                    </h2>
                    <p className="text-[12px]" style={{ color: theme.textMuted }}>
                      Scans fiscalized INV / CN / DN numbers in your live ledger for skipped numbers.
                    </p>
                  </div>
                  {sequenceGaps.length === 0 ? (
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold"
                      style={{ background: "#D9F5EA", color: "#0B6B4D" }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Contiguous — No Gaps
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold"
                      style={{ background: "#FEF3C7", color: "#8A4A06" }}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" /> {sequenceGaps.reduce((a, g) => a + g.missing.length, 0)} Gap(s) Found
                    </span>
                  )}
                </div>

                {sequenceGaps.length > 0 && (
                  <div className="mt-4 space-y-2.5">
                    {sequenceGaps.map((g) => (
                      <div
                        key={g.prefix}
                        style={{ background: theme.surfaceAlt, borderColor: theme.borderSoft }}
                        className="rounded-lg border p-3 text-[12px]"
                      >
                        <div className="font-semibold mb-1.5" style={{ color: theme.text }}>
                          Prefix <span className="font-mono">{g.prefix}-*</span> — Missing {g.missing.length}:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {g.missing.map((num) => (
                            <span
                              key={num}
                              className="rounded bg-[#FEF3C7] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#8A4A06]"
                            >
                              {num}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activePage === "dayclose" && (
            <div className="max-w-3xl space-y-4">
              {/* Step 1: Pending / Failed Check */}
              <div
                style={{ background: theme.surface, borderColor: theme.border }}
                className="rounded-[10px] border p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-bold"
                      style={
                        summary.pendingOrFailed === 0
                          ? { background: "#D9F5EA", color: "#0B6B4D" }
                          : { background: "#FEE2E2", color: "#B91C1C" }
                      }
                    >
                      1
                    </div>
                    <div>
                      <div className="text-[14px] font-semibold" style={{ color: theme.text }}>
                        Pending &amp; Failed Documents Check
                      </div>
                      <div className="text-[12px]" style={{ color: theme.textMuted }}>
                        {summary.pendingOrFailed === 0
                          ? "All documents are fiscalized — safe to close the fiscal day."
                          : `${summary.pendingOrFailed} document(s) have not been fiscalized yet. Retry them before closing the day.`}
                      </div>
                    </div>
                  </div>
                  {summary.pendingOrFailed > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={retryAllBusy}
                        onClick={handleRetryAllPending}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#F59E0B] px-3 py-1.5 text-[12px] font-semibold text-[#0B1B2B] hover:bg-[#FBBF24] disabled:opacity-50"
                      >
                        <RotateCcw className={`h-3.5 w-3.5 ${retryAllBusy ? "animate-spin" : ""}`} />
                        Retry All ({summary.pendingOrFailed})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTab("needs_review");
                          setActivePage("documents");
                        }}
                        style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                        className="rounded-md border px-3 py-1.5 text-[12px] font-medium"
                      >
                        Inspect
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Step 2: Buyer Data Check */}
              <div
                style={{ background: theme.surface, borderColor: theme.border }}
                className="rounded-[10px] border p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-bold"
                      style={
                        summary.missingBuyerData === 0
                          ? { background: "#D9F5EA", color: "#0B6B4D" }
                          : { background: "#FEF3C7", color: "#8A4A06" }
                      }
                    >
                      2
                    </div>
                    <div>
                      <div className="text-[14px] font-semibold" style={{ color: theme.text }}>
                        Buyer Data Compliance Check
                      </div>
                      <div className="text-[12px]" style={{ color: theme.textMuted }}>
                        {summary.missingBuyerData === 0
                          ? "All fiscalized invoices include buyer TIN/VAT details."
                          : `${summary.missingBuyerData} fiscalized document(s) were sent without buyer data (informational).`}
                      </div>
                    </div>
                  </div>
                  {summary.missingBuyerData > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTab("missing_buyer");
                        setActivePage("documents");
                      }}
                      style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                      className="rounded-md border px-3 py-1.5 text-[12px] font-medium"
                    >
                      View Missing Buyer
                    </button>
                  )}
                </div>
              </div>

              {/* Step 3: Open / Close Fiscal Day + Z-Report Summary */}
              <div
                style={{ background: theme.surface, borderColor: theme.border }}
                className="rounded-[10px] border p-5 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-bold"
                      style={{ background: "#E0F2FE", color: "#0369A1" }}
                    >
                      3
                    </div>
                    <div>
                      <div className="text-[14px] font-semibold" style={{ color: theme.text }}>
                        {(zimraStatus?.fiscalDayStatus || dayStatus) === "FiscalDayOpened"
                          ? `Close Fiscal Day #${zimraStatus?.lastFiscalDayNo ?? dayNo}`
                          : "Open New Fiscal Day"}
                      </div>
                      <div className="text-[12px]" style={{ color: theme.textMuted }}>
                        Current status:{" "}
                        <strong style={{ color: theme.text }}>
                          {zimraStatus?.fiscalDayStatus || dayStatus}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {(zimraStatus?.fiscalDayStatus || dayStatus) === "FiscalDayOpened" ? (
                    <button
                      type="button"
                      disabled={dayActionBusy !== null}
                      onClick={handleCloseFiscalDay}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
                    >
                      {dayActionBusy === "close" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                      Close Fiscal Day #{zimraStatus?.lastFiscalDayNo ?? dayNo}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={dayActionBusy !== null}
                      onClick={handleOpenFiscalDay}
                      className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      style={{ background: "#0B7A5A" }}
                    >
                      {dayActionBusy === "open" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" />
                      )}
                      Open Fiscal Day
                    </button>
                  )}
                </div>

                {/* Live Z-Report Preview */}
                <div
                  style={{ background: theme.surfaceAlt, borderColor: theme.borderSoft }}
                  className="rounded-lg border p-4 text-[12px]"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold" style={{ color: theme.text }}>
                      Current Day Z-Report Summary
                    </span>
                    <button
                      type="button"
                      disabled={zReportFetching}
                      onClick={() => refetchZReport()}
                      className="text-[11px] font-medium text-[#0B7A5A] hover:underline"
                    >
                      {zReportFetching ? "Loading…" : "Refresh"}
                    </button>
                  </div>
                  {zReport && Array.isArray(zReport.docStats) && zReport.docStats.length > 0 ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {zReport.docStats.map((st: any, i: number) => (
                        <div
                          key={i}
                          style={{ background: theme.surface, borderColor: theme.border }}
                          className="rounded border p-2.5 space-y-1 tabular-nums"
                        >
                          <div className="font-mono font-semibold" style={{ color: theme.text }}>
                            {st.currency || "USD"}
                          </div>
                          <div className="flex justify-between" style={{ color: theme.textMuted }}>
                            <span>Invoices ({st.invoiceCount || 0})</span>
                            <span className="font-mono" style={{ color: theme.text }}>
                              {Number(st.invoiceTotal || 0).toFixed(2)}
                            </span>
                          </div>
                          <div className="flex justify-between" style={{ color: theme.textMuted }}>
                            <span>Credit Notes ({st.creditNoteCount || 0})</span>
                            <span className="font-mono" style={{ color: theme.text }}>
                              {Number(st.creditNoteTotal || 0).toFixed(2)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ color: theme.textMuted }}>
                      No Z-Report totals recorded for this fiscal day yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activePage === "settings" && (
            <div className="max-w-3xl space-y-4">
              {/* Desktop API Connection Card */}
              <div
                style={{ background: theme.surface, borderColor: theme.border }}
                className="rounded-[10px] border p-5 shadow-sm space-y-4"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[#0B7A5A]" />
                  <h2 className="text-[14px] font-semibold" style={{ color: theme.text }}>
                    FiscalBridge Desktop Connection
                  </h2>
                </div>
                <div className="space-y-3 text-[12px]">
                  <div>
                    <div className="mb-1 font-medium" style={{ color: theme.textMuted }}>
                      API Endpoint
                    </div>
                    <div className="flex items-center gap-2">
                      <code
                        style={{ background: theme.inputBg, borderColor: theme.border, color: theme.text }}
                        className="flex-1 rounded-md border px-3 py-2 font-mono text-[12px] truncate"
                      >
                        https://fiscalstack.co.zw/api/zimra/transact
                      </code>
                      <button
                        type="button"
                        onClick={() => copyCode("https://fiscalstack.co.zw/api/zimra/transact")}
                        style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                        className="inline-flex items-center gap-1 rounded-md border px-3 py-2 font-medium hover:opacity-80"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 font-medium" style={{ color: theme.textMuted }}>
                      Company API Key (`x-api-key`)
                    </div>
                    <div className="flex items-center gap-2">
                      <code
                        style={{ background: theme.inputBg, borderColor: theme.border, color: theme.text }}
                        className="flex-1 rounded-md border px-3 py-2 font-mono text-[12px] truncate"
                      >
                        {(company as any)?.apiKey
                          ? showApiKey
                            ? (company as any).apiKey
                            : "•".repeat(28) + String((company as any).apiKey).slice(-6)
                          : "Not generated yet — generate in FiscalStack Admin"}
                      </code>
                      {(company as any)?.apiKey && (
                        <>
                          <button
                            type="button"
                            onClick={() => setShowApiKey((v) => !v)}
                            style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                            className="inline-flex items-center rounded-md border p-2 hover:opacity-80"
                            title={showApiKey ? "Hide API key" : "Reveal API key"}
                          >
                            {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => copyCode(String((company as any).apiKey))}
                            style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                            className="inline-flex items-center gap-1 rounded-md border px-3 py-2 font-medium hover:opacity-80"
                          >
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Auto-Update & Stamped PDF Sync Card */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div
                  style={{ background: theme.surface, borderColor: theme.border }}
                  className="rounded-[10px] border p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="text-[14px] font-semibold" style={{ color: theme.text }}>
                      Desktop Auto-Updater
                    </div>
                    <div className="mt-2 space-y-1.5 text-[12px]" style={{ color: theme.textMuted }}>
                      <div>
                        Latest Release:{" "}
                        <strong className="font-mono" style={{ color: dark ? "#3DDC97" : "#0B6B4D" }}>
                          v{data?.version || "1.0.7"}
                        </strong>
                      </div>
                      <div className="break-all font-mono text-[11px]">
                        https://fiscalstack.co.zw/downloads/fiscalbridge/latest.yml
                      </div>
                    </div>
                  </div>
                  <a
                    href={data?.downloadUrl || "https://fiscalstack.co.zw/download/fiscalbridge"}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-[12px] font-semibold text-white hover:opacity-90"
                    style={{ background: "#0B7A5A" }}
                  >
                    <Download className="h-3.5 w-3.5" /> Download Installer v{data?.version || "1.0.7"}
                  </a>
                </div>

                <div
                  style={{ background: theme.surface, borderColor: theme.border }}
                  className="rounded-[10px] border p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="text-[14px] font-semibold" style={{ color: theme.text }}>
                      Stamped PDF Archive
                    </div>
                    <div className="mt-2 text-[12px]" style={{ color: theme.textMuted }}>
                      <strong className="font-mono tabular-nums" style={{ color: theme.text }}>
                        {tabCounts.stamped_pdf}
                      </strong>{" "}
                      of{" "}
                      <strong className="font-mono tabular-nums" style={{ color: theme.text }}>
                        {summary.total}
                      </strong>{" "}
                      documents have an archived stamped PDF. Desktop v1.0.7+ uploads automatically on startup and after every stamp.
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={uploadingPdfs}
                    onClick={() => fileInputRef.current?.click()}
                    style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border px-3.5 py-2 text-[12px] font-medium hover:opacity-80 disabled:opacity-50"
                  >
                    {uploadingPdfs ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                    Upload Historical PDFs
                  </button>
                </div>
              </div>

              {/* Appearance + Admin Shortcut */}
              <div
                style={{ background: theme.surface, borderColor: theme.border }}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-5 py-4 shadow-sm"
              >
                <div>
                  <div className="text-[13px] font-semibold" style={{ color: theme.text }}>
                    Console Appearance &amp; Advanced Device Registration
                  </div>
                  <div className="text-[12px]" style={{ color: theme.textMuted }}>
                    Switch theme or manage ZIMRA device certificates in FiscalStack Admin.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDark((d) => !d)}
                    style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                    className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[12px] font-medium"
                  >
                    {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                    {dark ? "Light Mode" : "Dark Mode"}
                  </button>
                  <Link
                    href="/settings?tab=zimra"
                    style={{ background: theme.surfaceAlt, borderColor: theme.border, color: theme.text }}
                    className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[12px] font-medium"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> ZIMRA Settings
                  </Link>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Floating Bulk Actions Pill Bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-full border border-[#1E3852] bg-[#0B1B2B] px-4 py-2 text-[12px] text-white shadow-2xl">
          <span className="font-semibold tabular-nums text-[#3DDC97]">
            {selectedIds.size} selected
          </span>
          <span className="h-4 w-px bg-[#1E3852]" />
          {selectedRetryable.length > 0 && (
            <button
              type="button"
              disabled={bulkBusy !== null}
              onClick={handleBulkRetry}
              className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B] px-3 py-1 font-semibold text-[#0B1B2B] hover:bg-[#FBBF24] disabled:opacity-50"
            >
              <RotateCcw className={`h-3 w-3 ${bulkBusy === "retry" ? "animate-spin" : ""}`} />
              Retry ({selectedRetryable.length})
            </button>
          )}
          <button
            type="button"
            disabled={bulkBusy !== null}
            onClick={handleBulkZip}
            className="inline-flex items-center gap-1 rounded-full bg-[#0B7A5A] px-3 py-1 font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {bulkBusy === "zip" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Archive className="h-3 w-3" />
            )}
            Download ZIP
          </button>
          <button
            type="button"
            onClick={() => downloadCsv(selectedDocs)}
            className="rounded-full border border-[#334E68] px-3 py-1 font-medium text-[#CBD5E1] hover:bg-[#16304A]"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="rounded-full p-1 text-[#94A3B8] hover:text-white"
            title="Clear selection"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Command Palette (Ctrl+K) */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-20 p-4"
          onClick={() => setCmdOpen(false)}
        >
          <div
            style={{ background: theme.surface, borderColor: theme.border }}
            className="w-full max-w-lg overflow-hidden rounded-xl border shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: `1px solid ${theme.borderSoft}` }}>
              <Search className="h-4 w-4 text-[#8A9BAE]" />
              <input
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to invoice #, customer, TIN..."
                style={{ background: "transparent", color: theme.text }}
                className="flex-1 text-[14px] outline-none"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="rounded px-1.5 py-0.5 text-[10px] font-mono text-[#8A9BAE]"
                style={{ background: theme.surfaceAlt }}
              >
                ESC
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y" style={{ borderColor: theme.borderSoft }}>
              {cmdMatches.length === 0 ? (
                <div className="px-4 py-6 text-center text-[13px]" style={{ color: theme.textMuted }}>
                  No matching documents.
                </div>
              ) : (
                cmdMatches.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setCmdOpen(false);
                      openDocumentModal(d);
                    }}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[13px] transition-colors hover:bg-[#0B7A5A]/10"
                  >
                    <div>
                      <span className="font-mono font-semibold" style={{ color: theme.text }}>
                        {d.invoiceNumber}
                      </span>
                      <span className="ml-2 text-[12px]" style={{ color: theme.textMuted }}>
                        {d.customerName || "Walk-in"}
                      </span>
                    </div>
                    <span className="font-mono text-[12px] font-semibold tabular-nums" style={{ color: theme.text }}>
                      {d.currency || "USD"} {Number(d.total || 0).toFixed(2)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Standalone Document Preview & Actions Modal */}
      {selectedDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={closeModal}
        >
          <div
            style={{ background: theme.surface }}
            className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              style={{ background: "#0B1B2B", color: "#FFFFFF" }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={selectedIndex <= 0}
                    onClick={() => navigateModal(-1)}
                    title="Previous document (←)"
                    className="rounded border border-[#334E68] p-1 text-[#CBD5E1] hover:bg-[#16304A] disabled:opacity-30"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={selectedIndex < 0 || selectedIndex >= filtered.length - 1}
                    onClick={() => navigateModal(1)}
                    title="Next document (→)"
                    className="rounded border border-[#334E68] p-1 text-[#CBD5E1] hover:bg-[#16304A] disabled:opacity-30"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[16px] font-semibold tabular-nums">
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
                  <div className="mt-0.5 text-[12px] text-[#B7C4D1] truncate tabular-nums">
                    {selectedDoc.customerName || "Walk-in Customer"} •{" "}
                    {selectedDoc.currency || "USD"} {Number(selectedDoc.total || 0).toFixed(2)}
                    {selectedIndex >= 0 && ` • ${selectedIndex + 1} of ${filtered.length}`}
                  </div>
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
                    Retry
                  </button>
                )}
                {canDeleteDoc(selectedDoc) && (
                  <button
                    type="button"
                    disabled={deletingId === selectedDoc.id}
                    onClick={() => handleDeleteDoc(selectedDoc)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
                  >
                    {deletingId === selectedDoc.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Delete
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
              className="flex flex-wrap items-center gap-x-6 gap-y-1.5 px-5 py-2.5 text-[12px]"
              style={{
                background: theme.modalMetaBg,
                borderBottom: `1px solid ${theme.border}`,
                color: theme.textMuted,
              }}
            >
              <div>
                <strong style={{ color: theme.text }}>TIN:</strong>{" "}
                <span className="font-mono tabular-nums">{selectedDoc.customerTin || "—"}</span>
              </div>
              <div>
                <strong style={{ color: theme.text }}>VAT:</strong>{" "}
                <span className="font-mono tabular-nums">{selectedDoc.customerVat || "—"}</span>
              </div>
              <div>
                <strong style={{ color: theme.text }}>Fiscal Day:</strong>{" "}
                <span className="font-mono tabular-nums">
                  {selectedDoc.fiscalDayNo
                    ? `Day ${selectedDoc.fiscalDayNo} / #${selectedDoc.receiptGlobalNo || "-"}`
                    : "—"}
                </span>
              </div>
              {formatVerif(selectedDoc.qrCodeData) && (
                <div className="flex items-center gap-1">
                  <strong style={{ color: theme.text }}>Code:</strong>{" "}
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
              <div className="ml-auto flex items-center gap-3 text-[11px]" style={{ color: theme.textSubtle }}>
                <span className="hidden sm:inline">←/→ Navigate • D Download • Esc Close</span>
                {Number(selectedDoc.id) > 0 && (
                  <Link
                    href={`/invoices/${selectedDoc.id}`}
                    className="inline-flex items-center gap-1 font-medium hover:text-[#0B7A5A]"
                  >
                    <ExternalLink className="h-3 w-3" /> FiscalStack
                  </Link>
                )}
              </div>
            </div>

            {/* Error & Diagnostics Panel (mirrors desktop app error inspector) */}
            {(!selectedDoc.fiscalCode || selectedDoc.latestError) && (
              <div
                className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 text-[12px]"
                style={
                  !selectedDoc.fiscalCode
                    ? { background: dark ? "#2B1215" : "#FEF2F2", borderBottom: "1px solid #FCA5A5", color: dark ? "#FECACA" : "#991B1B" }
                    : { background: dark ? "#2B2112" : "#FFFBEB", borderBottom: "1px solid #FCD34D", color: dark ? "#FDE68A" : "#92400E" }
                }
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-semibold">
                      {!selectedDoc.fiscalCode ? "Fiscalization Error / Pending Details" : "Previous Fiscalization Warning"}
                      {selectedDoc.latestErrorCode ? ` (${selectedDoc.latestErrorCode})` : ""}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] break-words">
                      {selectedDoc.latestError ||
                        "This document has not yet received a ZIMRA fiscal code. Click Retry to submit it to FDMS."}
                    </div>
                    {(selectedDoc.jobAttempts || selectedDoc.latestErrorAt) && (
                      <div className="mt-1 text-[11px] opacity-80">
                        {selectedDoc.jobAttempts ? `Attempts: ${selectedDoc.jobAttempts}` : ""}
                        {selectedDoc.jobAttempts && selectedDoc.latestErrorAt ? " • " : ""}
                        {selectedDoc.latestErrorAt
                          ? `Last error: ${new Date(selectedDoc.latestErrorAt).toLocaleString()}`
                          : ""}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isNeedsRetry(selectedDoc) && (
                    <button
                      type="button"
                      disabled={retryingId === selectedDoc.id}
                      onClick={() => handleRetryFiscalize(selectedDoc)}
                      className="inline-flex items-center gap-1 rounded-md bg-[#F59E0B] px-2.5 py-1 text-[11px] font-semibold text-[#0B1B2B] hover:bg-[#FBBF24] disabled:opacity-50"
                    >
                      <RotateCcw className={`h-3 w-3 ${retryingId === selectedDoc.id ? "animate-spin" : ""}`} />
                      Retry Now
                    </button>
                  )}
                  {canDeleteDoc(selectedDoc) && (
                    <button
                      type="button"
                      disabled={deletingId === selectedDoc.id}
                      onClick={() => handleDeleteDoc(selectedDoc)}
                      className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" /> Delete Entry
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Inline PDF Preview */}
            <div className="relative flex-1" style={{ background: theme.iframeBg }}>
              {modalPdfLoading ? (
                <div className="flex h-full items-center justify-center gap-2 text-[13px]" style={{ color: theme.textMuted }}>
                  <Loader2 className="h-5 w-5 animate-spin text-[#0B7A5A]" />
                  Rendering PDF preview…
                </div>
              ) : modalPdfError ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                  <AlertTriangle className="h-8 w-8 text-[#EF4444]" />
                  <div className="text-[13px] font-medium" style={{ color: theme.text }}>
                    {modalPdfError}
                  </div>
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
