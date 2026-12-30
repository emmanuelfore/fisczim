import { useState, useMemo } from "react";
import { useRoute, Link } from "wouter";
import { PDFDownloadLink, PDFViewer } from "@react-pdf/renderer";
import { ArrowLeft, Download, Loader2, Pencil } from "lucide-react";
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
  const companyId = quotation.companyId || parseInt(localStorage.getItem("selectedCompanyId") || "0", 10);
  const { data: company } = useCompany(companyId, false);
  const { data: products } = useProducts(companyId);
  const { taxTypes } = useTaxConfig(companyId);
  const quotationLogo = useQuotationLogo(company?.logoUrl, Boolean(company?.logoUrl));

  const pdfCompany = useMemo(() => {
    if (!company) return undefined;
    return {
      ...company,
      logoUrl: quotationLogo.data || company.logoUrl,
    };
  }, [company, quotationLogo.data]);

  const pdfInvoice = useMemo(() => {
    const items = (quotation.items || []).map((item: any) => {
      const matchedProduct = products?.find((p: any) => p.id === item.productId);
      const hsCode = item.product?.hsCode || item.hsCode || matchedProduct?.hsCode || undefined;
      return {
        ...item,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        taxRate: Number(item.taxRate),
        lineTotal: String(item.lineTotal ?? Number(item.quantity) * Number(item.unitPrice)),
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
  const totalDisplay = `${quotation.currency || "USD"} ${Number(quotation.total || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

  return (
    <Layout>
      <div className="flex flex-col gap-4 h-[calc(100vh-110px)] min-h-[680px]">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <Button asChild variant="ghost" size="sm" className="h-9 px-2.5 text-slate-600">
              <Link href="/quotations">
                <ArrowLeft className="w-4 h-4 mr-1.5" />
                Quotations
              </Link>
            </Button>
            <div className="h-6 w-px bg-slate-200" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900 font-mono truncate">
                  {quotation.quotationNumber}
                </h1>
                {quotation.status && <StatusBadge status={quotation.status} />}
              </div>
              <p className="text-xs text-slate-500 truncate">
                {quotation.customer?.name || "Customer"} • {totalDisplay}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={onEdit}>
              <Pencil className="w-3.5 h-3.5" />
              Edit / Convert
            </Button>
            {pdfCompany && !quotationLogo.isLoading && (
              <PDFDownloadLink
                document={
                  <InvoicePDF
                    invoice={pdfInvoice}
                    company={pdfCompany}
                    customer={quotation.customer}
                    taxTypes={taxTypes.data}
                  />
                }
                fileName={fileName}
              >
                {({ loading }) => (
                  <Button size="sm" className="h-9 gap-1.5" disabled={loading}>
                    {loading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    {loading ? "Generating..." : "Download PDF"}
                  </Button>
                )}
              </PDFDownloadLink>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm">
          {!pdfCompany || quotationLogo.isLoading ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading quotation PDF…
            </div>
          ) : (
            <PDFViewer width="100%" height="100%" showToolbar={true}>
              <InvoicePDF
                invoice={pdfInvoice}
                company={pdfCompany}
                customer={quotation.customer}
                taxTypes={taxTypes.data}
              />
            </PDFViewer>
          )}
        </div>
      </div>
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

    if (existingQuotation && existingQuotation.status && existingQuotation.status !== "draft") {
      return (
        <IssuedQuotationPdfView
          quotation={existingQuotation}
          onEdit={() => setEditMode(true)}
        />
      );
    }
  }

  return <CreateInvoicePage key={quotationId || "new"} quotation quotationId={quotationId} />;
}
