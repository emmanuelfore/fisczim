import { Layout } from "@/components/layout";
import { cn } from "@/lib/utils";
import { currencyLabel, formatCurrencyAmount } from "@shared/currency";

function displayInvoiceAmount(invoice: any, value: unknown) {
  const amount = Number(value || 0);
  const rate = Number(invoice?.exchangeRate || 1);
  const converted = amount * (Number.isFinite(rate) && rate > 0 ? rate : 1);
  return Math.round((converted + Number.EPSILON) * 100) / 100;
}
import { isQuotationDocument } from "@shared/quotation-document";
import { useQuotationLogo } from "@/hooks/use-quotation-logo";
import { usePermissions } from "@/hooks/use-permissions";
import { vehicleInvoiceDisbursements, vehicleDealTotals } from "@/lib/vehicle-invoice-costs";
import {
  useInvoices,
  useInvoice,
  useDeleteInvoice,
  useFiscalizeInvoice,
  useUpdateInvoice,
  useCreateCreditNote,
  useCreateDebitNote,
  usePayments,
  useConvertQuotation,
} from "@/hooks/use-invoices";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { Link, useLocation, useRoute } from "wouter";
import { PaymentReceipt } from "@/components/invoices/payment-receipt";
import {
  ArrowLeft,
  Printer,
  Send,
  ShieldCheck,
  Loader2,
  Download,
  Undo2,
  ClipboardList,
  MessageCircle,
  MoreVertical,
  Mail,
  Share2,
  CreditCard,
  Search,
  FileText,
  Filter,
  MoreHorizontal,
  Eye,
  Edit,
  Trash2,
  User,
  Copy,
  AlertCircle,
  Car,
} from "lucide-react";
import { PDFDownloadLink } from "@react-pdf/renderer";
import { InvoicePDF } from "@/components/invoices/pdf-document";
import { useCompany } from "@/hooks/use-companies";
import { createInvoicePdfPreview, createInvoiceQrDataUrl } from "@/lib/invoice-pdf-preview";
import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { PaymentModal } from "@/components/invoices/payment-modal";
import { EmailInvoiceDialog } from "@/components/invoices/email-invoice-dialog";
import { pdf } from "@react-pdf/renderer";
import { apiFetch } from "@/lib/api";
import { useTaxConfig } from "@/hooks/use-tax-config";
import { useConvertToSalesOrder } from "@/hooks/use-sales-orders";
import { useToast } from "@/hooks/use-toast";
import { ValidationErrorsDisplay } from "@/components/invoices/validation-errors-display";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Calendar as CalendarIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { DateRange } from "react-day-picker";
import { useAuth } from "@/hooks/use-auth";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";

import { LoadingRows } from "@/components/ui/page-skeleton";

export default function InvoiceDetailsPage() {
  const { user } = useAuth();
  const fa = useFiscalAuthority();
  const [, params] = useRoute("/invoices/:id");
  const [, setLocation] = useLocation();
  const { canAccessPath } = usePermissions();
  const invoiceId = parseInt(params?.id || "0");
  const { data: invoice, isLoading } = useInvoice(invoiceId);
  const isQuotation = !!invoice && isQuotationDocument(invoice);

  // ── List panel state ──────────────────────────────────────────────────────
  const selectedCompanyId = parseInt(
    localStorage.getItem("selectedCompanyId") || "0",
  );
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);

  const { data: listResult, isLoading: listLoading } = useInvoices(
    selectedCompanyId,
    {
      page,
      limit: pageSize,
      search: searchTerm || undefined,
      status: isQuotation ? undefined : statusFilter,
      documentScope: isQuotation ? "quotation" : "invoice",
      dateFrom: dateRange?.from,
      dateTo: dateRange?.to,
    },
  );
  const listInvoices = listResult?.data;
  const totalPages = listResult?.pages || 0;
  const totalInvoices = listResult?.total || 0;
  const deleteInvoice = useDeleteInvoice();
  const { toast } = useToast();
  const [loadingId, setLoadingId] = useState<number | null>(null);

  // ── Selected invoice (right pane) ─────────────────────────────────────────
  const { data: company } = useCompany(invoice?.companyId || 0);
  const quotationLogo = useQuotationLogo(company?.logoUrl, isQuotation);
  const pdfCompany = isQuotation && company ? { ...company, logoUrl: quotationLogo.data } : company;
  const pdfInvoice = isQuotation && invoice ? { ...invoice, status: "quote" } : invoice;
  const { taxTypes } = useTaxConfig(invoice?.companyId || 0);
  const fiscalize = useFiscalizeInvoice();
  const { data: payments } = usePayments(invoiceId);
  const { data: paymentSummary } = useQuery<any>({
    queryKey: ["/api/invoices", invoiceId, "payment-summary"],
    queryFn: async () => {
      const res = await apiFetch(`/api/invoices/${invoiceId}/payment-summary`);
      if (!res.ok) throw new Error("Failed to fetch payment summary");
      return res.json();
    },
    enabled: !!invoiceId,
  });
  const updateInvoice = useUpdateInvoice();
  const createCreditNote = useCreateCreditNote();
  const createDebitNote = useCreateDebitNote();
  const convertQuotation = useConvertQuotation();
  const convertToSalesOrder = useConvertToSalesOrder();

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showEmailDialog, setShowEmailDialog] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<any | null>(null);
  const [isFiscalizing, setIsFiscalizing] = useState(false);
  const [isIssuing, setIsIssuing] = useState(false);
  const [isCreatingCN, setIsCreatingCN] = useState(false);
  const [isCreatingDN, setIsCreatingDN] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>("");
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const autoDownloadedRef = useRef(false);

  const itemizedAgencyInvoice = Boolean((invoice as any)?.vehicle?.itemizedAgencyInvoice);
  const totalPaid = Number(
    (itemizedAgencyInvoice ? invoice?.paidAmount : paymentSummary?.allocatedTotal) ??
      payments?.reduce((sum: number, p: any) => sum + Number(p.allocatedToThisInvoice ?? p.amount ?? 0), 0) ??
      0,
  );
  const recordInvoicePayment = () => {
    if (itemizedAgencyInvoice) setLocation(`/vehicles/${(invoice as any).vehicle.id}?tab=payments`);
    else setShowPaymentModal(true);
  };
  const balanceDue = Math.max(0, Math.round(Number(invoice?.total || 0) * 100) - Math.round(totalPaid * 100)) / 100;
  const isPaid = balanceDue === 0;

  useEffect(() => {
    let active = true;
    setQrCodeDataUrl("");
    if (invoice) {
      createInvoiceQrDataUrl(invoice, company)
        .then((url) => { if (active) setQrCodeDataUrl(url); })
        .catch(console.error);
    }
    return () => { active = false; };
  }, [invoice?.fiscalCode, invoice?.qrCodeData, company?.qrUrl]);

  const pdfBlobUrlRef = useRef<string | null>(null);
  useEffect(() => {
    pdfBlobUrlRef.current = pdfBlobUrl;
  }, [pdfBlobUrl]);
  useEffect(() => {
    return () => {
      if (pdfBlobUrlRef.current) URL.revokeObjectURL(pdfBlobUrlRef.current);
    };
  }, []);

  useEffect(() => {
    autoDownloadedRef.current = false;
  }, [invoiceId]);

  // Generate PDF blob URL for the viewer (no internal scroll)
  useEffect(() => {
    if (!invoice || !company || !canPreview) {
      setPdfBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    let revoked = false;
    setPdfGenerating(true);
    createInvoicePdfPreview(invoice, company, taxTypes.data, qrCodeDataUrl)
      .then((blob) => {
        if (revoked) return;
        const url = URL.createObjectURL(blob);
        setPdfBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      })
      .catch(console.error)
      .finally(() => {
        if (!revoked) setPdfGenerating(false);
      });
    return () => {
      revoked = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    invoice?.id,
    invoice?.status,
    invoice?.fiscalCode,
    invoice?.paidAmount,
    invoice?.total,
    invoice?.items,
    taxTypes.data,
    qrCodeDataUrl,
    company?.id,
    company?.bankName,
    company?.accountName,
    company?.accountNumber,
    company?.branchCode,
    company?.bankDetails,
  ]);

  // Direct download link support (?download=1), used by the vehicle page.
  useEffect(() => {
    if (!pdfBlobUrl || !invoice || autoDownloadedRef.current) return;
    if (new URLSearchParams(window.location.search).get("download") !== "1") return;
    autoDownloadedRef.current = true;
    const a = document.createElement("a");
    a.href = pdfBlobUrl;
    a.download = `${invoice.invoiceNumber}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [pdfBlobUrl, invoice]);

  const handleIssue = async () => {
    if (isIssuing || !invoice) return;
    setIsIssuing(true);
    try {
      const invoiceNumber = invoice.invoiceNumber.startsWith("DRAFT")
        ? `INV-${Date.now().toString().slice(-6)}`
        : invoice.invoiceNumber;
      const updated = await updateInvoice.mutateAsync({
        id: invoiceId,
        data: { status: "issued", invoiceNumber },
      });
      toast({ title: (updated as any).requiresApproval ? "Invoice submitted for approval" : "Invoice Issued" });
    } catch {
      // The update mutation displays the failure.
    } finally {
      setIsIssuing(false);
    }
  };

  const handleCreateCreditNote = async () => {
    if (!invoice || isCreatingCN) return;
    setIsCreatingCN(true);
    try {
      const reason = window.prompt("Enter a reason for the credit note.")?.trim();
      if (!reason) return;
      const n = await createCreditNote.mutateAsync({ invoiceId, reason });
      setLocation(n.approval ? "/approvals" : `/invoices/new?edit=${n.id}`);
    } catch {
      // The mutation displays the error.
    } finally {
      setIsCreatingCN(false);
    }
  };

  const handleCreateDebitNote = async () => {
    if (!invoice || isCreatingDN) return;
    setIsCreatingDN(true);
    try {
      const reason = window.prompt("Enter a reason for the debit note.")?.trim();
      if (!reason) return;
      const n = await createDebitNote.mutateAsync({ invoiceId, reason });
      setLocation(`/invoices/new?edit=${n.id}`);
    } catch {
      // The mutation displays the error.
    } finally {
      setIsCreatingDN(false);
    }
  };

  const handleShareWhatsapp = async () => {
    if (!invoice || !company) return;
    const phoneParam = (invoice.customer?.phone || "").replace(/\D/g, "");
    const text = `Hello ${invoice.customer?.name || "Customer"},\n\nHere is your *Invoice ${invoice.invoiceNumber}* from *${company.tradingName || company.name}*.\n\nTotal: *${currencyLabel(invoice.currency)} ${displayInvoiceAmount(invoice, invoice.total).toFixed(2)}*`;
    try {
      const blob = await pdf(
        <InvoicePDF
          invoice={pdfInvoice}
          company={pdfCompany}
          customer={invoice.customer}
          qrCodeUrl={qrCodeDataUrl}
          taxTypes={taxTypes.data}
        />,
      ).toBlob();
      const file = new File([blob], `${invoice.invoiceNumber}.pdf`, {
        type: "application/pdf",
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Invoice ${invoice.invoiceNumber}`,
          text,
        });
        return;
      }
    } catch (e) {
      /* fallback */
    }
    window.open(
      `https://wa.me/${phoneParam}?text=${encodeURIComponent(text)}`,
      "_blank",
    );
  };

  const handlePrint = () => {
    if (!pdfBlobUrl || pdfGenerating || (invoice?.fiscalCode && !qrCodeDataUrl)) {
      toast({
        title: "Fiscal PDF is still preparing",
        description: "Wait for the QR code and PDF preview before printing.",
      });
      return;
    }

    const printWindow = window.open("about:blank", "_blank");
    if (!printWindow) {
      const link = document.createElement("a");
      link.href = pdfBlobUrl;
      link.download = (invoice?.invoiceNumber || "fiscal-document") + ".pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast({
        title: "PDF downloaded",
        description: "Your browser blocked the print window. Open the downloaded PDF to print it.",
      });
      return;
    }

    printWindow.addEventListener("load", () => {
      window.setTimeout(() => {
        printWindow.focus();
        printWindow.print();
      }, 700);
    }, { once: true });
    printWindow.location.replace(pdfBlobUrl);
  };

  const handleSendEmail = async (email: string) => {
    if (!invoice || !company) return;
    setIsSendingEmail(true);
    try {
      const blob = await pdf(
        <InvoicePDF
          invoice={pdfInvoice}
          company={pdfCompany}
          customer={invoice.customer}
          qrCodeUrl={qrCodeDataUrl}
          taxTypes={taxTypes.data}
        />,
      ).toBlob();
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === "string") resolve(reader.result);
          else reject(new Error("Failed to read generated PDF"));
        };
        reader.onerror = () => reject(reader.error || new Error("Failed to read generated PDF"));
        reader.readAsDataURL(blob);
      });
      const res = await apiFetch(`/api/invoices/${invoiceId}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, pdfBase64 }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || "Failed to send email");
      }
      toast({
        title: "Email Sent",
        description: `Sent to ${email}`,
        className: "bg-emerald-600 text-white",
      });
      setShowEmailDialog(false);
    } catch (e: any) {
      toast({
        title: "Email Failed",
        description: e?.message || "Failed to send email",
        variant: "destructive",
      });
    } finally {
      setIsSendingEmail(false);
    }
  };

  const isCreditNote = invoice?.transactionType === "CreditNote";
  const canIssueDraft = !isQuotation && invoice?.status === "draft";
  // A paid or fiscalised invoice is corrected with a credit note, never by editing it.
  const canCorrectIssued = !isQuotation && invoice?.status === "issued" && !invoice.isPos &&
    !invoice.sourcePickListId && !invoice.fiscalCode && !invoice.syncedWithFdms;
  const canPreview = !invoice?.fiscalCode || !!qrCodeDataUrl;

  return (
    <Layout>
      {/* Split panel */}
      <div className="flex gap-4">
        {/* ── LEFT: invoice list ── */}
        <div className="hidden">
          {/* List header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 shrink-0">
            <span className=" font-black text-slate-800 uppercase tracking-tight">
              {isQuotation ? "Earlier Quotations" : "Invoices"}
            </span>
            <Button
              size="sm"
              className="h-7 px-2.5 text-xs btn-gradient rounded-lg"
              onClick={() => setLocation(isQuotation ? "/quotations/new" : "/invoices/new")}
            >
              + New
            </Button>
          </div>

          {/* Filters */}
          <div className="px-3 py-2 border-b border-slate-100 shrink-0 space-y-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <Input
                placeholder="Search..."
                className="pl-8 h-8 text-xs border-slate-200 rounded-lg"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="flex gap-2">
              {!isQuotation && <Select
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v);
                  setPage(1);
                }}
              >
                <SelectTrigger className="flex-1 h-8 text-xs border-slate-200 rounded-lg">
                  <div className="flex items-center gap-1.5">
                    <Filter className="w-3 h-3 text-slate-400" />
                    <SelectValue placeholder="Status" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="issued">Issued</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="fiscalized">Fiscalized</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>}
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "h-8 px-2 text-xs border-slate-200 rounded-lg",
                      !dateRange && "text-muted-foreground",
                    )}
                  >
                    <CalendarIcon className="w-3.5 h-3.5" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="w-auto p-0 rounded-2xl shadow-2xl"
                  align="start"
                >
                  <Calendar
                    initialFocus
                    mode="range"
                    defaultMonth={dateRange?.from}
                    selected={dateRange}
                    onSelect={(r) => {
                      setDateRange(r);
                      setPage(1);
                    }}
                    numberOfMonths={1}
                    className="p-3"
                  />
                </PopoverContent>
              </Popover>
              {(searchTerm || statusFilter !== "all" || dateRange) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-xs text-red-400"
                  onClick={() => {
                    setSearchTerm("");
                    setStatusFilter("all");
                    setDateRange(undefined);
                    setPage(1);
                  }}
                >
                  ✕
                </Button>
              )}
            </div>
          </div>

          {/* Invoice rows */}
          <div className="flex-1 overflow-y-auto">
            {listLoading ? (
              <div className="flex items-center justify-center h-32">
                <LoadingRows rows={4} />
              </div>
            ) : listInvoices?.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 text-slate-400 gap-2">
                <FileText className="w-7 h-7 text-slate-200" />
                <p className="text-xs font-bold">No invoices found</p>
              </div>
            ) : (
              <TooltipProvider>
                {listInvoices!.map((inv: any) => {
                  const hasError =
                    inv.fdmsStatus?.toLowerCase() === "failed" ||
                    inv.validationStatus === "red";
                  const isCN = inv.transactionType === "CreditNote";
                  const isDN = inv.transactionType === "DebitNote";
                  const isSelected = inv.id === invoiceId;
                  return (
                    <div
                      key={inv.id}
                      className={cn(
                        "flex items-start gap-2 px-3 py-2.5 border-b border-slate-50 cursor-pointer hover:bg-slate-50 transition-colors group",
                        isSelected &&
                          "bg-violet-50 border-l-2 border-l-violet-500",
                      )}
                      onClick={() => setLocation(`/invoices/${inv.id}`)}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <div className="flex items-center gap-1 min-w-0">
                            {hasError && (
                              <AlertCircle className="w-3 h-3 text-red-500 shrink-0" />
                            )}
                            <span className="text-xs font-black font-mono text-primary truncate">
                              {inv.invoiceNumber}
                            </span>
                            {inv.fiscalCode && (
                              <span className="text-[9px] font-black text-emerald-600 bg-emerald-50 px-1 py-0.5 rounded-full shrink-0">
                                ✓
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-bold text-slate-800 shrink-0">
                            {currencyLabel(inv.currency)} {Number(inv.total).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] text-slate-500 truncate">
                            {inv.customer?.name || "Walk-in"}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {inv.issueDate
                              ? format(new Date(inv.issueDate), "dd MMM yy")
                              : ""}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 mt-0.5">
                          <StatusBadge
                            status={hasError ? "failed" : inv.status!}
                          />
                          {isCN && (
                            <Badge className="bg-orange-100 text-orange-600 border-none text-[9px] px-1 py-0">
                              CN
                            </Badge>
                          )}
                          {isDN && (
                            <Badge className="bg-blue-100 text-blue-600 border-none text-[9px] px-1 py-0">
                              DN
                            </Badge>
                          )}
                        </div>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          asChild
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            variant="ghost"
                            className="h-6 w-6 p-0 shrink-0 opacity-0 group-hover:opacity-100"
                          >
                            <MoreHorizontal className="h-3.5 w-3.5 text-slate-400" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          className="w-44 rounded-xl p-1.5"
                        >
                          <DropdownMenuItem
                            onClick={(e) => {
                              e.stopPropagation();
                              setLocation(`/invoices/${inv.id}`);
                            }}
                            className="text-xs rounded-lg"
                          >
                            <Eye className="h-3.5 w-3.5 mr-2" /> View
                          </DropdownMenuItem>
                          {inv.status === "draft" && (
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                setLocation(`/invoices/new?edit=${inv.id}`);
                              }}
                              className="text-xs rounded-lg"
                            >
                              <Edit className="h-3.5 w-3.5 mr-2" /> Edit
                            </DropdownMenuItem>
                          )}
                          {inv.customerId && (
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                setLocation(`/customers/${inv.customerId}`);
                              }}
                              className="text-xs rounded-lg"
                            >
                              <User className="h-3.5 w-3.5 mr-2" /> Customer
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={(e) => {
                              e.stopPropagation();
                              setLocation(`/invoices/new?duplicate=${inv.id}`);
                            }}
                            className="text-xs rounded-lg"
                          >
                            <Copy className="h-3.5 w-3.5 mr-2" /> Duplicate
                          </DropdownMenuItem>
                          {["draft", "issued"].includes(inv.status || "") && (
                            <DropdownMenuItem
                              className="text-xs rounded-lg text-red-600 focus:bg-red-50"
                              disabled={deleteInvoice.isPending}
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (confirm("Delete?")) {
                                  try {
                                    await deleteInvoice.mutateAsync(inv.id);
                                    toast({ title: "Deleted" });
                                  } catch (error: any) {
                                    toast({ title: "Delete Failed", description: error?.message || "Could not delete invoice", variant: "destructive" });
                                  }
                                }
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  );
                })}
              </TooltipProvider>
            )}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-3 py-2 border-t border-slate-100 bg-slate-50/50 shrink-0">
            <span className="text-[10px] text-slate-400 font-bold">
              {totalInvoices} total
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-6 px-2 text-[10px] rounded-md"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1 || listLoading}
              >
                ‹
              </Button>
              <span className="text-[10px] font-bold text-slate-500 px-1">
                {page}/{totalPages || 1}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-6 px-2 text-[10px] rounded-md"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || listLoading}
              >
                ›
              </Button>
            </div>
          </div>
        </div>

        {/* ── RIGHT: invoice preview ── */}
        <div className="flex min-h-[calc(100vh-104px)] min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {isLoading ? (
            <div className="flex items-center justify-center h-full">
              <LoadingRows rows={5} />
            </div>
          ) : !invoice ? (
            <div className="flex items-center justify-center h-full text-slate-400">
              Invoice not found
            </div>
          ) : (
            <>
              {/* Toolbar */}
              <div className="sticky top-0 z-30 flex shrink-0 flex-col gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:flex-row lg:items-center lg:justify-between">
                <div className="flex min-w-0 items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 shrink-0"
                    onClick={() => setLocation(isQuotation ? "/quotations" : "/invoices")}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </Button>
                  <span className=" font-bold text-slate-900 truncate">
                    {isQuotation
                      ? "Quotation"
                      : isCreditNote
                        ? "Credit Note"
                        : "Invoice"}{" "}
                    {invoice.invoiceNumber}
                  </span>
                  <StatusBadge
                    status={
                      isQuotation ? "quote" : canIssueDraft ? "draft" :
                        invoice.fdmsStatus === "failed" || invoice.validationStatus === "red" ? "failed" : invoice.status!
                    }
                  >
                  </StatusBadge>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
                  {!isQuotation && (invoice.hasPostedJournal || ["issued", "partial", "paid"].includes(invoice.status || "")) &&
                    !invoice.fiscalCode && (
                      <Button
                        size="sm"
                        className={cn(
                          "h-8 px-3 text-xs gap-1.5 text-white",
                          invoice.fdmsStatus === "failed" ||
                            invoice.validationStatus === "red"
                            ? "bg-red-600 hover:bg-red-700"
                            : "bg-emerald-600 hover:bg-emerald-700",
                        )}
                        onClick={() => {
                          if (isFiscalizing) return;
                          setIsFiscalizing(true);
                          fiscalize.mutate(invoiceId, {
                            onSettled: () => setIsFiscalizing(false),
                          });
                        }}
                        disabled={fiscalize.isPending || isFiscalizing}
                      >
                        {isFiscalizing ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-3 h-3" />
                        )}
                        {invoice.fdmsStatus === "failed" ||
                        invoice.validationStatus === "red"
                          ? "Retry Fiscalization"
                          : "Fiscalize"}
                      </Button>
                    )}
                  {!isQuotation && !isCreditNote && !isPaid &&
                    ["issued", "fiscalized", "partial"].includes(invoice.status || "") && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 px-3 text-xs gap-1.5 bg-blue-50 text-blue-700 border-blue-200"
                        onClick={recordInvoicePayment}
                      >
                        <CreditCard className="w-3 h-3" /> Pay
                      </Button>
                    )}
                  {canIssueDraft && (
                    <Button
                      size="sm"
                      className="h-8 px-3 text-xs gap-1.5 bg-primary hover:bg-primary/90"
                      onClick={handleIssue}
                      disabled={isIssuing}
                    >
                      {isIssuing ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Send className="w-3 h-3" />
                      )}{" "}
                      Issue
                    </Button>
                  )}
                  {isQuotation && (
                    <>
                    <Button
                      size="sm"
                      disabled={convertQuotation.isPending}
                      onClick={() => convertQuotation.mutate(invoiceId, {
                        onSuccess: () => setLocation(`/invoices/new?edit=${invoiceId}`),
                      })}
                    >
                      Convert to Invoice
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="sm"
                          className="h-8 px-3 text-xs gap-1.5 bg-primary hover:bg-primary/90"
                          disabled={convertQuotation.isPending}
                        >
                          {convertQuotation.isPending ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <ClipboardList className="w-3 h-3" />
                          )}{" "}
                          More conversion options
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={async () => {
                            try {
                              const order = await convertToSalesOrder.mutateAsync(invoiceId);
                              setLocation(`/sales-orders/${order.id}`);
                              toast({ title: "Success", description: "Converted to Sales Order" });
                            } catch (e: any) {
                              toast({ title: "Error", description: e.message, variant: "destructive" });
                            }
                          }}
                          className="cursor-pointer"
                        >
                          Convert to Sales Order
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    </>
                  )}
                  {(isQuotation || ["issued", "paid", "fiscalized"].includes(
                    invoice.status || "",
                  )) &&
                    canPreview && !quotationLogo.isLoading && (
                      <>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-3 text-xs gap-1.5"
                            >
                              <Share2 className="w-3 h-3" /> Share
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Share Document</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={handleShareWhatsapp}>
                              <MessageCircle className="w-4 h-4 mr-2" />{" "}
                              WhatsApp
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => setShowEmailDialog(true)}
                            >
                              <Mail className="w-4 h-4 mr-2" /> Email
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        <PDFDownloadLink
                          document={
                            <InvoicePDF
                              invoice={pdfInvoice}
                              company={pdfCompany}
                              customer={invoice.customer}
                              qrCodeUrl={qrCodeDataUrl}
                              taxTypes={taxTypes.data}
                            />
                          }
                          fileName={`${isCreditNote ? "CreditNote" : isQuotation ? "Quotation" : "Invoice"}-${invoice.invoiceNumber}.pdf`}
                        >
                          {({ loading }) => (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-3 text-xs gap-1.5"
                              disabled={loading}
                            >
                              {loading ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Download className="w-3 h-3" />
                              )}{" "}
                              Download
                            </Button>
                          )}
                        </PDFDownloadLink>
                      </>
                    )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                        <MoreVertical className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>Actions</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {canIssueDraft && !invoice.sourcePickListId && (
                        <DropdownMenuItem
                          onClick={() =>
                            setLocation(`/invoices/new?edit=${invoiceId}`)
                          }
                        >
                          Edit Draft
                        </DropdownMenuItem>
                      )}
                      {isQuotation && (
                        <DropdownMenuItem
                          onClick={() =>
                            setLocation(`/invoices/new?edit=${invoiceId}`)
                          }
                        >
                          Edit Quotation
                        </DropdownMenuItem>
                      )}
                      {!isQuotation && canCorrectIssued && (
                          <DropdownMenuItem
                            onClick={() =>
                              setLocation(`/invoices/new?edit=${invoiceId}`)
                            }
                          >
                            Edit Document
                          </DropdownMenuItem>
                        )}
                      {!isQuotation && ["issued", "paid", "fiscalized"].includes(
                        invoice.status || "",
                      ) && (
                        <>
                          <DropdownMenuItem
                            onClick={handleCreateCreditNote}
                            disabled={isCreatingCN}
                          >
                            <Undo2 className="w-4 h-4 mr-2" /> Issue Credit Note
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={handleCreateDebitNote}
                            disabled={isCreatingDN}
                          >
                            <Send className="w-4 h-4 mr-2" /> Issue Debit Note
                          </DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={handlePrint}
                        disabled={pdfGenerating || !pdfBlobUrl || (!!invoice.fiscalCode && !qrCodeDataUrl)}
                      >
                        <Printer className="w-4 h-4 mr-2" /> Print
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              {(invoice.sourceOrder || invoice.sourceQuotationId) && (
                <div className="flex flex-wrap items-center gap-2 px-4 pt-2 text-xs">
                  {(invoice.sourceQuotationId || invoice.sourceOrder?.quotationId) && canAccessPath("/quotations") && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/quotations/${invoice.sourceQuotationId || invoice.sourceOrder?.quotationId}`}>Source Quotation</Link>
                    </Button>
                  )}
                  {invoice.sourceOrder && canAccessPath("/sales-orders") && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/sales-orders/${invoice.sourceOrder.id}`}>Sales order {invoice.sourceOrder.orderNumber}</Link>
                    </Button>
                  )}
                  {invoice.sourceOrder && invoice.sourceDelivery && canAccessPath("/sales-orders") && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/sales-orders/${invoice.sourceOrder.id}#delivery-${invoice.sourceDelivery.id}`}>
                        {invoice.sourceDelivery.deliveryNumber ? `Delivery ${invoice.sourceDelivery.deliveryNumber}` : `Pick list ${invoice.sourceDelivery.pickNumber}`}
                      </Link>
                    </Button>
                  )}
                </div>
              )}

              {/* Validation banners */}
              {!isQuotation && (invoice as any)?.validationErrors?.length > 0 && (
                <div className="px-4 pt-2 shrink-0">
                  <ValidationErrorsDisplay
                    errors={(invoice as any).validationErrors}
                    onEdit={(canIssueDraft && !invoice.sourcePickListId) || canCorrectIssued
                      ? () => setLocation(`/invoices/new?edit=${invoiceId}`)
                      : undefined}
                    onResubmit={!invoice.syncedWithFdms && !invoice.fiscalCode &&
                      (invoice.hasPostedJournal || ["issued", "partial", "paid"].includes(invoice.status || ""))
                      ? () => fiscalize.mutate(invoiceId)
                      : undefined}
                    isResubmitting={fiscalize.isPending || isFiscalizing}
                  />
                </div>
              )}
              {!isQuotation && invoice?.validationStatus &&
                invoice.validationStatus !== "valid" && (
                  <div
                    className={cn(
                      "mx-4 mt-2 border rounded-lg p-3 flex items-start gap-3 shrink-0",
                      invoice.validationStatus === "red"
                        ? "bg-red-50 border-red-200"
                        : invoice.validationStatus === "grey"
                          ? "bg-slate-50 border-slate-200"
                          : "bg-yellow-50 border-yellow-200",
                    )}
                  >
                    <ShieldCheck
                      className={cn(
                        "h-4 w-4 mt-0.5 shrink-0",
                        invoice.validationStatus === "red"
                          ? "text-red-400"
                          : invoice.validationStatus === "grey"
                            ? "text-slate-400"
                            : "text-yellow-400",
                      )}
                    />
                    <p
                      className={cn(
                        "text-xs",
                        invoice.validationStatus === "red"
                          ? "text-red-700"
                          : invoice.validationStatus === "grey"
                            ? "text-slate-700"
                            : "text-yellow-700",
                      )}
                    >
                      <span className="font-bold">
                        {fa.authorityShortName} {invoice.validationStatus.toUpperCase()}:{" "}
                      </span>
                      {invoice.validationStatus === "red" &&
                        "Major validation errors — cannot close fiscal day until resolved."}
                      {invoice.validationStatus === "grey" &&
                        "Missing previous receipt in chain — cannot close fiscal day until resolved."}
                      {invoice.validationStatus === "yellow" &&
                        "Minor validation issues — review recommended."}
                    </p>
                  </div>
                )}

              {/* Document workspace */}
              <div className="min-h-0 flex-1 overflow-hidden bg-slate-100">
                <div className="grid h-full min-h-[760px] grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px]">
                  <div className="min-h-0 overflow-auto px-3 py-4 sm:px-6">
                    {canPreview ? (
                      pdfGenerating || !pdfBlobUrl ? (
                        <div className="flex h-full min-h-64 items-center justify-center gap-2 text-slate-400">
                          <Loader2 className="w-5 h-5 animate-spin" />{" "}
                          Generating preview...
                        </div>
                      ) : (
                        <div className="mx-auto h-[calc(100vh-190px)] min-h-[620px] max-h-[1150px] w-full max-w-[1020px] overflow-hidden rounded-sm bg-white shadow-[0_18px_45px_rgba(15,23,42,0.18)] ring-1 ring-slate-200">
                          <iframe
                            src={`${pdfBlobUrl}#toolbar=0&navpanes=0&view=Fit`}
                            title="Invoice Preview"
                            width="100%"
                            height="100%"
                            className="h-full w-full"
                            style={{ border: "none", display: "block" }}
                          />
                        </div>
                      )
                    ) : (
                      <div className="flex h-full min-h-64 items-center justify-center gap-2 text-slate-400">
                        <Loader2 className="w-5 h-5 animate-spin" /> Generating
                        preview...
                      </div>
                    )}
                  </div>

                  <aside className="min-h-0 overflow-y-auto border-t border-slate-200 bg-white xl:border-l xl:border-t-0">
                    <div className="space-y-4 p-4">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Invoice total
                            </p>
                            <p className="mt-1 truncate text-2xl font-black text-slate-950">
                              {currencyLabel(invoice.currency)}{" "}
                              {displayInvoiceAmount(invoice, invoice.total).toFixed(2)}
                            </p>
                          </div>
                          <StatusBadge
                            status={
                              invoice.fdmsStatus === "failed" ||
                              invoice.validationStatus === "red"
                                ? "failed"
                                : invoice.status!
                            }
                          />
                        </div>
                        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-2 ">
                          <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
                            <p className="text-[10px] font-bold uppercase text-slate-400">
                              Paid
                            </p>
                            <p className="mt-1 font-black text-emerald-700">
                              {currencyLabel(invoice.currency)} {totalPaid.toFixed(2)}
                            </p>
                          </div>
                          <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
                            <p className="text-[10px] font-bold uppercase text-slate-400">
                              Balance
                            </p>
                            <p
                              className={cn(
                                "mt-1 font-black",
                                isPaid ? "text-emerald-700" : "text-rose-700",
                              )}
                            >
                              {currencyLabel(invoice.currency)} {balanceDue.toFixed(2)}
                            </p>
                          </div>
                        </div>
                        {!isCreditNote && !isPaid &&
                          ["issued", "fiscalized", "partial"].includes(
                            invoice.status || "",
                          ) && (
                            <Button
                              className="mt-4 h-9 w-full gap-2 bg-blue-600 text-white hover:bg-blue-700"
                              onClick={recordInvoicePayment}
                            >
                              <CreditCard className="h-4 w-4" /> Record Payment
                            </Button>
                          )}
                      </div>

                      <Tabs defaultValue="details" className="w-full">
                        <TabsList className="grid h-9 w-full grid-cols-1 md:grid-cols-3 rounded-xl bg-slate-100 p-1">
                          <TabsTrigger
                            value="details"
                            className="rounded-lg text-xs"
                          >
                            Details
                          </TabsTrigger>
                          <TabsTrigger
                            value="payments"
                            className="rounded-lg text-xs"
                          >
                            Payments
                          </TabsTrigger>
                          <TabsTrigger
                            value="zimra"
                            className="rounded-lg text-xs"
                          >
                            {fa.authorityShortName}
                          </TabsTrigger>
                        </TabsList>

                        <TabsContent value="details" className="mt-3 space-y-3">
                          <div className="rounded-xl border border-slate-200 p-4">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Customer
                            </p>
                            <p className="mt-2  font-black text-slate-900">
                              {invoice.customer?.name || "Walk-in Customer"}
                            </p>
                            <div className="mt-2 space-y-1 text-xs text-slate-500">
                              {invoice.customer?.tin ? (
                                <p>
                                  TIN:{" "}
                                  <span className="font-mono text-slate-700">
                                    {invoice.customer?.tin}
                                  </span>
                                </p>
                              ) : null}
                              {invoice.customer?.vatNumber ? (
                                <p>
                                  VAT:{" "}
                                  <span className="font-mono text-slate-700">
                                    {invoice.customer?.vatNumber}
                                  </span>
                                </p>
                              ) : null}
                              {invoice.customer?.bpNumber?.trim() ? (
                                <p>BP Number: <span className="font-mono text-slate-700">{invoice.customer.bpNumber.trim()}</span></p>
                              ) : null}
                              {invoice.customer?.email ? (
                                <p className="truncate">
                                  Email: {invoice.customer?.email}
                                </p>
                              ) : null}
                              {invoice.customer?.phone ? (
                                <p>Phone: {invoice.customer?.phone}</p>
                              ) : null}
                            </div>
                          </div>
                          <div className="rounded-xl border border-slate-200 p-4">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Document
                            </p>
                            <div className="mt-3 space-y-2 ">
                              <div className="flex justify-between gap-4">
                                <span className="text-slate-500">Date</span>
                                <span className="font-semibold">
                                  {invoice.issueDate
                                    ? format(
                                        new Date(invoice.issueDate),
                                        "dd MMM yyyy",
                                      )
                                    : "-"}
                                </span>
                              </div>
                              <div className="flex justify-between gap-4">
                                <span className="text-slate-500">Due</span>
                                <span className="font-semibold">
                                  {invoice.dueDate
                                    ? format(
                                        new Date(invoice.dueDate),
                                        "dd MMM yyyy",
                                      )
                                    : "-"}
                                </span>
                              </div>
                              {invoice.poNumber ? (
                                <div className="flex justify-between gap-4">
                                  <span className="text-slate-500">
                                    PO Number
                                  </span>
                                  <span className="font-mono font-semibold">
                                    {invoice.poNumber}
                                  </span>
                                </div>
                              ) : null}
                              <div className="flex justify-between gap-4">
                                <span className="text-slate-500">Currency</span>
                                <span className="font-semibold">
                                  {invoice.currency}
                                </span>
                              </div>
                            </div>
                          </div>

                          {!itemizedAgencyInvoice && ((invoice as any)?.vehicleCosts?.length > 0 || (invoice as any)?.vehicle?.dealSummary) && (() => {
                            const inv = invoice as any;
                            const costs = (inv.vehicleCosts ?? []).filter((c: any) => c.status !== "cancelled");
                            const landed = costs.reduce((sum: number, c: any) => sum + Number(c.baseAmount ?? c.amount ?? 0), 0);
                            const saleRate = Number(inv.exchangeRate || 1) || 1;
                            const sale = inv.currency === "USD" ? Number(inv.total || 0) : (Number(inv.total || 0) / saleRate);
                            const profit = sale - landed;
                            const isAgency = inv.vehicle && inv.vehicle.accountingModel !== "principal";
                            const disbursements = isAgency ? vehicleInvoiceDisbursements(costs, inv.exchangeRate) : [];
                            if (isAgency && !disbursements.length && !inv.vehicle?.dealSummary) return null;
                            if (isAgency) return (
                              <div className="rounded-xl border border-slate-200 p-4 space-y-2 bg-slate-50/50">
                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                  <Car className="w-3.5 h-3.5 text-blue-600" />
                                  Vehicle import cost breakdown
                                </p>
                                <p className="text-xs text-slate-600">
                                  These customer-funded costs are shown for reference. The invoice total is the processing fee.
                                </p>
                                <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white px-2.5 text-xs">
                                  {disbursements.map(cost => (
                                    <div key={cost.id} className="flex justify-between gap-3 py-2">
                                      <dt className="capitalize">{cost.description}</dt>
                                      <dd className="shrink-0">{formatCurrencyAmount(cost.amount, inv.currency)}</dd>
                                    </div>
                                  ))}
                                  <div className="flex justify-between gap-3 py-2 font-semibold">
                                    <dt>Total customer-funded costs</dt>
                                    <dd>{formatCurrencyAmount(disbursements.reduce((sum, cost) => sum + cost.amount, 0), inv.currency)}</dd>
                                  </div>
                                  {vehicleDealTotals(disbursements, Number(inv.total), inv.vehicle?.dealSummary).map(row => (
                                    <div key={row.label} className="flex justify-between gap-3 py-2 font-semibold">
                                      <dt>{row.label}</dt><dd>{formatCurrencyAmount(row.amount, inv.currency)}</dd>
                                    </div>
                                  ))}
                                </dl>
                                {inv.vehicle?.id && (
                                  <Link href={`/vehicles/${inv.vehicle.id}`} className="text-[11px] text-blue-600 hover:underline font-semibold">
                                    Open vehicle statement →
                                  </Link>
                                )}
                              </div>
                            );
                            return (
                              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                                <div className="flex items-center justify-between">
                                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                    <Car className="w-3.5 h-3.5 text-blue-600" />
                                    Vehicle Costing Summary
                                  </p>
                                  {inv.vehicle?.id && (
                                    <Link
                                      href={`/vehicles/${inv.vehicle.id}`}
                                      className="text-[11px] text-blue-600 hover:underline font-semibold"
                                    >
                                      Stock {inv.vehicle.stockNumber} →
                                    </Link>
                                  )}
                                </div>
                                {inv.vehicle && (
                                  <div className="text-xs text-slate-700 pb-1 border-b border-slate-200">
                                    <span className="font-bold text-slate-900">
                                      {[inv.vehicle.year, inv.vehicle.make, inv.vehicle.model].filter(Boolean).join(" ")}
                                    </span>
                                    {inv.vehicle.vin && (
                                      <span className="ml-2 font-mono text-[11px] text-slate-500">
                                        VIN: {inv.vehicle.vin}
                                      </span>
                                    )}
                                  </div>
                                )}
                                <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                                  <div className="grid grid-cols-[1fr_auto] gap-2 bg-slate-100 px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider text-slate-500">
                                    <span>Vehicle cost line</span>
                                    <span>Amount</span>
                                  </div>
                                  {costs.map((cost: any) => (
                                    <div key={cost.id} className="grid grid-cols-[1fr_auto] gap-2 border-t border-slate-100 px-2.5 py-1.5 text-xs text-slate-600">
                                      <span className="capitalize">
                                        {(cost.category || "Other").replace(/_/g, " ")}
                                        {cost.description ? ` — ${cost.description}` : ""}
                                      </span>
                                      <span className="font-semibold text-slate-800">
                                        {currencyLabel(inv.currency)}{" "}
                                        {Number(cost.baseAmount ?? cost.amount ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                                <p className="text-[10px] italic text-slate-400">
                                  Informational cost lines — not included in the invoice total.
                                </p>
                                <div className="border-t border-slate-200 pt-2 space-y-1 text-xs">
                                  <div className="flex justify-between font-bold text-slate-800">
                                    <span>Landed Cost</span>
                                    <span>${landed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                  </div>
                                  <div className="flex justify-between font-bold text-emerald-600">
                                    <span>Estimated Margin</span>
                                    <span>
                                      ${profit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
                                      ({sale > 0 ? ((profit / sale) * 100).toFixed(1) : "0.0"}%)
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </TabsContent>

                        <TabsContent
                          value="payments"
                          className="mt-3 space-y-3"
                        >
                          <div className="rounded-xl border border-slate-200 p-4">
                            <div className="flex items-center justify-between">
                              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                Receipt history
                              </p>
                              {!isCreditNote && !isPaid &&
                                ["issued", "fiscalized", "partial"].includes(
                                  invoice.status || "",
                                ) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={recordInvoicePayment}
                                  >
                                    Add
                                  </Button>
                                )}
                            </div>
                            <div className="mt-3 space-y-2">
                              {paymentSummary?.receiptHistory?.length ? (
                                paymentSummary.receiptHistory.map(
                                  (payment: any) => (
                                    <div
                                      key={`${payment.paymentId}-${payment.allocationId}`}
                                      className="rounded-lg border border-slate-100 bg-slate-50 p-3"
                                    >
                                      <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                          <p className="text-xs font-bold text-slate-900">
                                            {payment.paymentMethod || "Payment"}
                                          </p>
                                          <p className="mt-0.5 text-[11px] text-slate-500">
                                            {payment.paymentDate
                                              ? format(
                                                  new Date(payment.paymentDate),
                                                  "dd MMM yyyy",
                                                )
                                              : "-"}
                                            {payment.reference
                                              ? ` | ${payment.reference}`
                                              : ""}
                                          </p>
                                        </div>
                                        <p className="shrink-0  font-black text-emerald-700">
                                          {invoice.currency}{" "}
                                          {Number(
                                            payment.allocatedToThisInvoice || 0,
                                          ).toFixed(2)}
                                        </p>
                                      </div>
                                      {Number(payment.unallocatedAmount || 0) >
                                        0 && (
                                        <p className="mt-2 text-[11px] font-semibold text-amber-700">
                                          Unallocated: {invoice.currency}{" "}
                                          {Number(
                                            payment.unallocatedAmount || 0,
                                          ).toFixed(2)}
                                        </p>
                                      )}
                                    </div>
                                  ),
                                )
                              ) : (
                                <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                                  No receipts allocated to this invoice yet.
                                </div>
                              )}
                            </div>
                          </div>
                        </TabsContent>

                        <TabsContent value="zimra" className="mt-3 space-y-3">
                          <div className="rounded-xl border border-slate-200 p-4">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Fiscal status
                            </p>
                            <div className="mt-3 space-y-2 ">
                              {(invoice.customFields || []).filter(field => field.value?.trim()).map(field => <div key={field.key} className="flex justify-between gap-4"><span className="text-slate-500">{field.label}</span><span className="font-semibold break-words">{field.value}</span></div>)}
                                <div className="flex justify-between gap-4">
                                <span className="text-slate-500">FDMS</span>
                                <span className="font-semibold">
                                  {invoice.fdmsStatus || "Pending"}
                                </span>
                              </div>
                              <div className="flex justify-between gap-4">
                                <span className="text-slate-500">
                                  Fiscal Day
                                </span>
                                <span className="font-semibold">
                                  {invoice.fiscalDayNo || "N/A"}
                                </span>
                              </div>
                              <div className="flex justify-between gap-4">
                                <span className="text-slate-500">Receipt</span>
                                <span className="font-semibold">
                                  {invoice.receiptCounter || "N/A"}
                                </span>
                              </div>
                              <div className="flex justify-between gap-4">
                                <span className="text-slate-500">
                                  Global No
                                </span>
                                <span className="font-semibold">
                                  {invoice.receiptGlobalNo || "N/A"}
                                </span>
                              </div>
                            </div>
                          </div>
                          {(invoice as any)?.validationErrors?.length > 0 && (
                            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
                              {(invoice as any).validationErrors.length}{" "}
                              validation issue(s) need review.
                            </div>
                          )}
                        </TabsContent>
                      </Tabs>
                    </div>
                  </aside>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {invoice && (
        <PaymentModal
          invoice={invoice}
          remainingBalance={balanceDue}
          open={showPaymentModal}
          onOpenChange={setShowPaymentModal}
        />
      )}
      <EmailInvoiceDialog
        open={showEmailDialog}
        onOpenChange={setShowEmailDialog}
        defaultEmail={invoice?.customer?.email ?? undefined}
        onSend={handleSendEmail}
        isSending={isSendingEmail}
      />
      {receiptPayment && invoice && (
        <PaymentReceipt
          open={!!receiptPayment}
          onClose={() => setReceiptPayment(null)}
          payment={{
            amount: receiptPayment.amount,
            paymentMethod: receiptPayment.paymentMethod,
            reference: receiptPayment.reference,
            notes: receiptPayment.notes,
            currency: receiptPayment.currency || invoice.currency,
            createdAt: receiptPayment.paymentDate,
            balanceDue: balanceDue,
          }}
          invoice={invoice}
          company={company}
          customer={invoice.customer}
        />
      )}
    </Layout>
  );
}
