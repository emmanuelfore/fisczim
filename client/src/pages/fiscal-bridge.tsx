import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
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
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/hooks/use-companies";

type NavPage = "dashboard" | "documents" | "fiscal" | "dayclose" | "settings";
type FilterTab = "all" | "invoices" | "credit_notes" | "missing_buyer" | "needs_review";

function formatVerif(qrCodeData?: string | null): string {
  if (!qrCodeData) return "";
  return qrCodeData.slice(-16).toUpperCase();
}

function downloadCsv(docs: any[]) {
  const header = ["Invoice No", "Type", "Date", "Customer", "TIN", "VAT", "Currency", "Total", "Buyer Data Sent", "Fiscal Day", "Global No", "Status"];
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
    d.fiscalDayNo || "",
    d.receiptGlobalNo || "",
    d.fiscalCode ? "Fiscalized" : (d.fdmsStatus || d.status || ""),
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
  const [activePage, setActivePage] = useState<NavPage>("dashboard");
  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["fiscal-bridge-documents", companyId],
    queryFn: async () => {
      const res = await apiFetch(`/api/companies/${companyId}/fiscal-bridge/documents?limit=250`);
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (tab === "invoices" && (d.transactionType === "CreditNote" || d.transactionType === "DebitNote")) return false;
      if (tab === "credit_notes" && d.transactionType !== "CreditNote") return false;
      if (tab === "missing_buyer" && !(d.fiscalCode && d.buyerDataSent !== true)) return false;
      if (tab === "needs_review" && d.fiscalCode && !["pending", "failed", "warning"].includes(String(d.fdmsStatus || "").toLowerCase())) return false;
      if (!q) return true;
      return [d.invoiceNumber, d.customerName, d.customerTin, d.customerVat, d.notes]
        .some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [docs, tab, search]);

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

  const dayOpen = Boolean((company as any)?.fiscalDayOpen);
  const dayNo = (company as any)?.currentFiscalDayNo || "-";
  const dayStatus = (company as any)?.lastFiscalDayStatus || (dayOpen ? "FiscalDayOpened" : "FiscalDayClosed");

  const renderTable = (rows: any[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead style={{ background: "#F3F5F7" }} className="text-[11px] font-semibold uppercase tracking-wide text-[#5B6B7A]">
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
              return (
                <tr key={doc.id} className="hover:bg-[#F8FAFB]">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        style={isCN ? { background: "#EDE9FE", color: "#6D28D9" } : { background: "#E0F2FE", color: "#0369A1" }}
                      >
                        {isCN ? "CN" : "INV"}
                      </span>
                      <Link href={`/invoices/${doc.id}`} className="font-mono font-medium text-[#0B1B2B] hover:text-[#0B7A5A]">
                        {doc.invoiceNumber}
                      </Link>
                    </div>
                    <div className="text-[11px] text-[#8A9BAE]">{dateStr}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-[#0B1B2B]">{doc.customerName || "Walk-in Customer"}</div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#5B6B7A]">
                      <span>{doc.customerTin ? `TIN: ${doc.customerTin}` : "No TIN"}{doc.customerVat ? ` • VAT: ${doc.customerVat}` : ""}</span>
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
                        <div>Day {doc.fiscalDayNo || "-"} / #{doc.receiptGlobalNo || "-"}</div>
                        {verif && <div className="text-[10px] text-[#8A9BAE]">{verif}</div>}
                      </>
                    ) : "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    {doc.fiscalCode ? (
                      <span className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: "#D9F5EA", color: "#0B6B4D" }}>Fiscalized</span>
                    ) : String(doc.fdmsStatus || "").toLowerCase() === "failed" ? (
                      <span className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: "#FEE4E2", color: "#B42318" }}>Failed</span>
                    ) : (
                      <span className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: "#FEF3C7", color: "#8A4A06" }}>{doc.fdmsStatus || doc.status || "Pending"}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      {verif && (
                        <button type="button" onClick={() => copyCode(verif)} title="Copy verification code" className="rounded-md border border-[#C5CED8] bg-white p-1.5 text-[#5B6B7A] hover:bg-[#F3F5F7]">
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {doc.stampedPdfUrl ? (
                        <>
                          <a href={doc.stampedPdfUrl} target="_blank" rel="noreferrer" title="View stamped PDF" className="inline-flex items-center gap-1 rounded-md border border-[#C5CED8] bg-white px-2 py-1 text-[12px] font-medium text-[#0B1B2B] hover:bg-[#F3F5F7]">
                            <Eye className="h-3 w-3" /> View
                          </a>
                          <a href={`${doc.stampedPdfUrl}?download=1`} download title="Download stamped PDF" className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium text-white hover:opacity-90" style={{ background: "#0B7A5A" }}>
                            <Download className="h-3 w-3" /> PDF
                          </a>
                        </>
                      ) : Number(doc.id) > 0 ? (
                        <Link href={`/invoices/${doc.id}`} title="View & download PDF" className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium text-white hover:opacity-90" style={{ background: "#0B7A5A" }}>
                          <Download className="h-3 w-3" /> PDF
                        </Link>
                      ) : null}
                      {Number(doc.id) > 0 && (
                        <Link href={`/invoices/${doc.id}`} title="Open invoice details" className="inline-flex items-center gap-1 rounded-md border border-[#C5CED8] bg-white px-2 py-1 text-[12px] font-medium text-[#0B1B2B] hover:bg-[#F3F5F7]">
                          <ExternalLink className="h-3 w-3" />
                        </Link>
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
    <div className="flex min-h-screen w-full" style={{ background: "#F3F5F7", fontFamily: "'IBM Plex Sans', system-ui, sans-serif" }}>
      <aside className="hidden md:flex md:w-[216px] shrink-0 flex-col justify-between text-[#B7C4D1]" style={{ background: "#0B1B2B", borderRight: "1px solid #16304A" }}>
        <div>
          <div className="px-4 py-5" style={{ borderBottom: "1px solid #16304A" }}>
            <div className="text-[16px] font-semibold tracking-tight text-white leading-tight">FiscalBridge</div>
            <div className="mt-0.5 text-[11px] text-[#8A9BAE]">Online Console • v{data?.version || "1.0.7"}</div>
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
                  style={isActive ? { background: "#16304A", color: "#FFFFFF" } : { color: "#B7C4D1" }}
                >
                  {isActive && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r" style={{ background: "#3DDC97" }} />}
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
            <div className="mt-0.5 font-mono text-[#8A9BAE]">Device {(company as any)?.fdmsDeviceId || "—"}</div>
          </div>
          <Link href="/invoices" className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-[#B7C4D1] hover:bg-[#16304A] hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to FiscalStack
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3" style={{ background: "#FFFFFF", borderBottom: "1px solid #DDE3E9" }}>
          <div className="flex items-center gap-3">
            <h1 className="text-[18px] font-semibold text-[#0B1B2B]">{pageTitle[activePage]}</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F5F7] px-2.5 py-1 text-[11px] font-medium text-[#0B1B2B]">
              <span className="h-2 w-2 rounded-full" style={{ background: "#3DDC97" }} /> Live PostgreSQL Sync
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => refetch()} disabled={isFetching} className="inline-flex items-center gap-1.5 rounded-md border border-[#C5CED8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#0B1B2B] hover:bg-[#F3F5F7]">
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
            </button>
            <a href={data?.downloadUrl || "https://fiscalstack.co.zw/download/fiscalbridge"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold text-white" style={{ background: "#0B7A5A" }}>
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
                    <div className="text-[11px] font-semibold uppercase text-[#5B6B7A]">Total Docs</div>
                    <div className="mt-1 text-2xl font-bold text-[#0B1B2B]">{summary.total}</div>
                  </div>
                  <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-[#0B6B4D]">Buyer Data OK</div>
                    <div className="mt-1 text-2xl font-bold text-[#0B6B4D]">{summary.withBuyerData}</div>
                  </div>
                  <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-[#8A4A06]">Missing Buyer</div>
                    <div className="mt-1 text-2xl font-bold text-[#8A4A06]">{summary.missingBuyerData}</div>
                  </div>
                  <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-[#6D28D9]">Credit Notes</div>
                    <div className="mt-1 text-2xl font-bold text-[#6D28D9]">{summary.creditNotes}</div>
                  </div>
                </div>

                <div className="rounded-[10px] border border-[#DDE3E9] bg-white shadow-sm overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" style={{ borderBottom: "1px solid #EAEEF2" }}>
                    <h2 className="text-[14px] font-semibold text-[#0B1B2B]">Recent Documents</h2>
                    <div className="relative w-full sm:w-64">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A9BAE]" />
                      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search invoice, customer, TIN..." className="h-8 w-full rounded-md border border-[#C5CED8] bg-white pl-8 pr-3 text-[12px] outline-none focus:border-[#0B7A5A]" />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 px-4 pt-2.5 pb-2" style={{ borderBottom: "1px solid #EAEEF2" }}>
                    {([
                      { id: "all", label: "All", count: summary.total },
                      { id: "invoices", label: "Invoices", count: summary.invoices },
                      { id: "credit_notes", label: "Credit notes", count: summary.creditNotes },
                      { id: "missing_buyer", label: "Missing buyer", count: summary.missingBuyerData },
                      { id: "needs_review", label: "Needs review", count: summary.pendingOrFailed },
                    ] as const).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors"
                        style={tab === t.id ? { background: "#0B1B2B", color: "#FFFFFF" } : { background: "#F3F5F7", color: "#5B6B7A" }}
                      >
                        {t.label}
                        <span className="rounded px-1 text-[10px]" style={tab === t.id ? { background: "rgba(255,255,255,0.18)" } : { background: "#FFFFFF" }}>{t.count}</span>
                      </button>
                    ))}
                  </div>
                  {renderTable(filtered.slice(0, 60))}
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm">
                  <h3 className="text-[14px] font-semibold text-[#0B1B2B]">Ready to close day?</h3>
                  <div className="mt-3 space-y-2.5 text-[12px]">
                    <div className="flex justify-between"><span className="text-[#5B6B7A]">Fiscal Day</span><span className="font-mono font-semibold text-[#0B1B2B]">#{dayNo}</span></div>
                    <div className="flex justify-between">
                      <span className="text-[#5B6B7A]">Day Status</span>
                      <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={dayOpen ? { background: "#D9F5EA", color: "#0B6B4D" } : { background: "#F3F5F7", color: "#5B6B7A" }}>{dayStatus}</span>
                    </div>
                    <div className="flex justify-between"><span className="text-[#5B6B7A]">Pending / Failed</span><span className="font-mono font-semibold text-[#0B1B2B]">{summary.pendingOrFailed}</span></div>
                    <div className="flex justify-between"><span className="text-[#5B6B7A]">Missing Buyer</span><span className="font-mono font-semibold text-[#8A4A06]">{summary.missingBuyerData}</span></div>
                  </div>
                  <button type="button" onClick={() => setActivePage("dayclose")} className="mt-4 w-full rounded-md py-2 text-[12px] font-semibold text-white" style={{ background: "#0B7A5A" }}>
                    Review &amp; Close Day
                  </button>
                </div>
                <div className="rounded-[10px] border border-[#DDE3E9] bg-white p-4 shadow-sm text-[12px] text-[#5B6B7A]">
                  <div className="font-semibold text-[#0B1B2B] mb-1">Database Sync Status</div>
                  <p className="leading-relaxed">Connected directly to the live <strong>FiscalStack PostgreSQL</strong> database (auto-refreshes every 30s). Any credit note or replacement invoice issued in FiscalStack appears here immediately.</p>
                </div>
              </div>
            </div>
          )}

          {activePage === "documents" && (
            <div className="rounded-[10px] border border-[#DDE3E9] bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" style={{ borderBottom: "1px solid #EAEEF2" }}>
                <h2 className="text-[14px] font-semibold text-[#0B1B2B]">All Documents ({filtered.length})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A9BAE]" />
                    <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search invoice, customer, TIN..." className="h-8 w-full rounded-md border border-[#C5CED8] bg-white pl-8 pr-3 text-[12px] outline-none focus:border-[#0B7A5A]" />
                  </div>
                  <button type="button" onClick={() => downloadCsv(filtered)} className="rounded-md border border-[#C5CED8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#0B1B2B] hover:bg-[#F3F5F7]">Export CSV</button>
                </div>
              </div>
              {renderTable(filtered)}
            </div>
          )}

          {(activePage === "fiscal" || activePage === "dayclose" || activePage === "settings") && (
            <div className="max-w-2xl rounded-[10px] border border-[#DDE3E9] bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-[15px] font-semibold text-[#0B1B2B]">{pageTitle[activePage]}</h2>
              <div className="space-y-2 text-[13px] text-[#5B6B7A]">
                <div><strong className="text-[#0B1B2B]">Company:</strong> {company?.name || "-"}</div>
                <div><strong className="text-[#0B1B2B]">FDMS Device ID:</strong> <span className="font-mono">{(company as any)?.fdmsDeviceId || "-"}</span></div>
                <div><strong className="text-[#0B1B2B]">Current Fiscal Day:</strong> <span className="font-mono">#{dayNo}</span> ({dayStatus})</div>
                <div><strong className="text-[#0B1B2B]">Auto-Update Feed:</strong> <span className="font-mono text-[12px]">https://fiscalstack.co.zw/downloads/fiscalbridge/latest.yml</span></div>
              </div>
              <div className="pt-2">
                <Link href={activePage === "settings" ? "/settings?tab=zimra" : "/zimra-logs"} className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[12px] font-semibold text-white" style={{ background: "#0B7A5A" }}>
                  Open in FiscalStack Admin
                </Link>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
