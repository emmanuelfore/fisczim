import { BlobProvider } from "@react-pdf/renderer";
import { currencyLabel } from "@shared/currency";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { PagePreview } from "@/components/document-page-preview";
import { useState, useMemo } from "react";
import { useRoute, Link } from "wouter";
import {
  ArrowLeft,
  Loader2,
  Pencil,
  MoreVertical,
  Share2,
  Mail,
  MessageCircle,
} from "lucide-react";
import CreateInvoicePage from "./create-invoice";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { InvoicePDF } from "@/components/invoices/pdf-document";
import { useQuotation } from "@/hooks/use-quotations";
import { useCompany } from "@/hooks/use-companies";
import { useProducts } from "@/hooks/use-products";
import { useTaxConfig } from "@/hooks/use-tax-config";
import { useQuotationLogo } from "@/hooks/use-quotation-logo";

function IssuedQuotationPdfView({
  quotation,
  onEdit,
}: {
  quotation: any;
  onEdit: () => void;
}) {
  const companyId =
    quotation.companyId ||
    parseInt(localStorage.getItem("selectedCompanyId") || "0", 10);
  const { data: company } = useCompany(companyId, false);
  const { data: products } = useProducts(companyId);
  const { taxTypes } = useTaxConfig(companyId);
  const quotationLogo = useQuotationLogo(
    company?.logoUrl,
    Boolean(company?.logoUrl),
  );

  const [previewTools, setPreviewTools] = useState<HTMLDivElement | null>(null);
  const pdfCompany = useMemo(() => {
    if (!company) return undefined;
    return {
      ...company,
      logoUrl: quotationLogo.data || company.logoUrl,
    };
  }, [company, quotationLogo.data]);

  const pdfInvoice = useMemo(() => {
    const items = (quotation.items || []).map((item: any) => {
      const matchedProduct = products?.find(
        (p: any) => p.id === item.productId,
      );
      const hsCode =
        item.product?.hsCode ||
        item.hsCode ||
        matchedProduct?.hsCode ||
        undefined;
      return {
        ...item,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        taxRate: Number(item.taxRate),
        lineTotal: String(
          item.lineTotal ?? Number(item.quantity) * Number(item.unitPrice),
        ),
        product: hsCode ? { ...(item.product || {}), hsCode } : item.product,
      };
    });

    return {
      invoiceNumber: quotation.quotationNumber,
      issueDate: quotation.issueDate || new Date().toISOString(),
      dueDate: quotation.expiryDate || null,
      expiryDate: quotation.expiryDate || undefined,
      status: "quote",
      currency: quotation.currency || "USD",
      taxInclusive: Boolean(quotation.taxInclusive),
      subtotal: String(quotation.subtotal ?? "0.00"),
      taxAmount: String(quotation.taxAmount ?? "0.00"),
      total: String(quotation.total ?? "0.00"),
      notes: quotation.notes || "",
      invoiceTemplate: quotation.invoiceTemplate || undefined,
      items,
    };
  }, [quotation, products]);

  const fileName = `Quotation-${quotation.quotationNumber || quotation.id}.pdf`;
  const customer = quotation.customer;
  const { toast } = useToast();
  const label = "Quotation " + quotation.quotationNumber;
  const date = (value?: string) =>
    value
      ? new Date(value).toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })
      : "—";
  const currency = currencyLabel(quotation.currency || "USD");
  const amount = (n: unknown) =>
    currency +
    " " +
    Number(n ?? 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const status =
    quotation.convertedAt || quotation.linkedInvoice
      ? "invoiced"
      : quotation.status;
  const summary = [
    label,
    company?.tradingName || company?.name,
    "Total " + amount(quotation.total),
    quotation.expiryDate && "Valid until " + date(quotation.expiryDate),
  ]
    .filter(Boolean)
    .join("\n");
  const mailTo =
    "mailto:" +
    encodeURIComponent(customer?.email || "") +
    "?subject=" +
    encodeURIComponent(label) +
    "&body=" +
    encodeURIComponent(summary);
  const phone = String(customer?.phone || "")
    .replace(/\D/g, "")
    .replace(/^00/, "")
    .replace(/^0(?=\d{9}$)/, "263");
  const whatsapp =
    "https://wa.me/" + phone + "?text=" + encodeURIComponent(summary);
  function details(heading: string, rows: [string, unknown][]) {
    return (
      <section className="rounded-xl border border-slate-200 p-4">
        <h2 className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
          {heading}
        </h2>
        <dl className="space-y-2 text-xs text-slate-500">
          {rows
            .filter(([, v]) => v !== undefined && v !== null && v !== "")
            .map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <dt className="shrink-0">{k}</dt>
                <dd className="min-w-0 text-right font-medium text-slate-900 [overflow-wrap:anywhere]">
                  {String(v)}
                </dd>
              </div>
            ))}
        </dl>
      </section>
    );
  }
  function view(url: string | null, blob: Blob | null, failed = false) {
    const file =
      blob && typeof File !== "undefined"
        ? new File([blob], fileName, { type: "application/pdf" })
        : null;
    const canShare =
      file &&
      typeof navigator.share === "function" &&
      navigator.canShare?.({ files: [file] });
    async function share() {
      if (!file) return;
      try {
        await navigator.share({ files: [file], title: label });
      } catch (e) {
        if ((e as Error).name !== "AbortError")
          toast({
            title: "Couldn’t share the PDF",
            description: "Download the PDF and attach it to your message.",
            variant: "destructive",
          });
      }
    }
    return (
      <div className="min-w-0 overflow-hidden rounded-[14px] border border-[var(--platform-outline,#E5E7EB)] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <header className="flex flex-col gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-8 shrink-0 px-2"
            >
              <Link href="/quotations" aria-label="Back to quotations">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <h1 className="truncate font-bold text-slate-900">{label}</h1>
            <StatusBadge status={status} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
            <div className="flex shrink-0" ref={setPreviewTools} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 px-3 text-xs"
                  aria-label="Share quotation"
                  disabled={!url}
                >
                  <Share2 className="h-3 w-3" /> Share
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>Share quotation</DropdownMenuLabel>
                {canShare && (
                  <DropdownMenuItem onSelect={share}>
                    <Share2 className="mr-2 h-4 w-4" />
                    Share PDF
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <a href={mailTo}>
                    <Mail className="mr-2 h-4 w-4" />
                    Email summary
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={whatsapp} target="_blank" rel="noreferrer">
                    <MessageCircle className="mr-2 h-4 w-4" />
                    WhatsApp summary
                  </a>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <p className="px-2 py-1 text-xs text-slate-500">
                  To include the PDF with a summary, download and attach it.
                </p>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="Quotation actions"
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Edit / Convert
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <div className="grid grid-cols-1 bg-slate-100 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 p-2 sm:p-3">
            {failed ? (
              <p role="alert" className="p-6 text-center">
                Couldn’t prepare the quotation PDF.
              </p>
            ) : (
              <PagePreview
                toolbar={previewTools}
                fileName={fileName}
                title="Quotation preview"
                url={url}
              />
            )}
          </div>
          <aside
            aria-label="Quotation details"
            className="min-w-0 space-y-4 border-t border-slate-200 bg-white p-4 xl:border-l xl:border-t-0"
          >
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Quotation total
                </h2>
                <StatusBadge status={status} />
              </div>
              <p className="mt-1 text-2xl font-black text-slate-950 [overflow-wrap:anywhere]">
                {amount(quotation.total)}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {[
                  ["Subtotal", quotation.subtotal],
                  [
                    quotation.taxInclusive ? "Tax included" : "Tax",
                    quotation.taxAmount,
                  ],
                ].map(([name, value]) => (
                  <div
                    key={name}
                    className="rounded-lg bg-white p-3 ring-1 ring-slate-200"
                  >
                    <p className="text-[10px] font-bold uppercase text-slate-400">
                      {name}
                    </p>
                    <p className="mt-1 text-sm font-black text-slate-900 [overflow-wrap:anywhere]">
                      {amount(value)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
            <section className="space-y-1 rounded-xl border border-slate-200 p-4 text-xs text-slate-500 [overflow-wrap:anywhere]">
              <h2 className="pb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                Customer
              </h2>
              <p className="text-sm font-bold text-slate-900">
                {customer?.name || "—"}
              </p>
              {customer?.tin && <p>TIN {customer.tin}</p>}
              {customer?.vatNumber && <p>VAT {customer.vatNumber}</p>}
              {customer?.email && <p>{customer.email}</p>}
              {customer?.phone && <p>{customer.phone}</p>}
              {customer?.address && <p>{customer.address}</p>}
            </section>
            {details("Document", [
              ["Date", date(quotation.issueDate)],
              [
                "Valid until",
                quotation.expiryDate
                  ? date(quotation.expiryDate)
                  : "Not specified",
              ],
              ["Currency", currency],
              ["Items", pdfInvoice.items.length],
            ])}
            {quotation.linkedInvoice && (
              <Button asChild variant="outline" className="w-full">
                <Link href={"/invoices/" + quotation.linkedInvoice.id}>
                  View invoice {quotation.linkedInvoice.invoiceNumber}
                </Link>
              </Button>
            )}
            {quotation.notes && (
              <section className="rounded-xl border p-4">
                <h2 className="text-[10px] font-black uppercase text-slate-400">
                  Notes
                </h2>
                <p className="mt-2 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
                  {quotation.notes}
                </p>
              </section>
            )}
          </aside>
        </div>
      </div>
    );
  }
  const document = useMemo(
    () =>
      pdfCompany ? (
        <InvoicePDF
          invoice={pdfInvoice}
          company={pdfCompany}
          customer={customer}
          taxTypes={taxTypes.data}
        />
      ) : null,
    [pdfInvoice, pdfCompany, customer, taxTypes.data],
  );
  return (
    <Layout>
      {!document || quotationLogo.isLoading ? (
        view(null, null)
      ) : (
        <BlobProvider document={document}>
          {({ url, blob, loading, error }) =>
            view(loading ? null : url, loading ? null : blob, !!error)
          }
        </BlobProvider>
      )}
    </Layout>
  );
}

export default function CreateQuotationPage() {
  const [, params] = useRoute("/quotations/:id");
  const quotationId = params?.id !== "new" ? params?.id : undefined;
  const numericId = quotationId ? parseInt(quotationId, 10) : 0;
  const [editMode, setEditMode] = useState(false);

  const { data: existingQuotation, isLoading } = useQuotation(numericId);

  if (quotationId && !editMode) {
    if (isLoading) {
      return (
        <Layout>
          <div className="flex h-[60vh] items-center justify-center gap-2 text-sm text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading quotation…
          </div>
        </Layout>
      );
    }

    if (
      existingQuotation &&
      existingQuotation.status &&
      existingQuotation.status !== "draft"
    ) {
      return (
        <IssuedQuotationPdfView
          quotation={existingQuotation}
          onEdit={() => setEditMode(true)}
        />
      );
    }
  }

  return (
    <CreateInvoicePage
      key={quotationId || "new"}
      quotation
      quotationId={quotationId}
    />
  );
}
