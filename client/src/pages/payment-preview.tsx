import { useRoute, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useInvoice, useInvoiceReceiptHistory } from "@/hooks/use-invoices";
import { apiFetch } from "@/lib/api";
import { PaymentReceiptPDF } from "@/components/invoices/payment-receipt-pdf";
import { pdf } from "@react-pdf/renderer";
import { useState, useEffect } from "react";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Layout } from "@/components/layout";

import { LoadingRows } from "@/components/ui/page-skeleton";

export default function PaymentPreviewPage() {
  const [, params] = useRoute("/payments/:id/preview");
  const [, setLocation] = useLocation();
  const paymentId = parseInt(params?.id || "0");

  const { data: payment, isLoading: isLoadingPayment } = useQuery<any>({
    queryKey: ["/api/payments", paymentId],
    queryFn: async () => {
      const res = await apiFetch(`/api/payments/${paymentId}`);
      if (!res.ok) throw new Error("Failed to fetch payment");
      return res.json();
    },
    enabled: !!paymentId,
  });

  const { data: invoice, isLoading: isLoadingInvoice } = useInvoice(
    payment?.invoiceId || 0,
  );
  const { data: receiptHistory, isLoading: isLoadingHistory } = useInvoiceReceiptHistory(payment?.invoiceId || 0);

  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfGenerating, setPdfGenerating] = useState(false);

  useEffect(() => {
    if (!payment || !payment.company || isLoadingInvoice || isLoadingHistory) return;

    let revoked = false;
    setPdfGenerating(true);

    const generatePdf = async () => {
      try {
        const blob = await pdf(
          <PaymentReceiptPDF
            payment={{
              ...payment,
              invoiceNumber: payment.invoice?.invoiceNumber || "N/A",
              customerName: payment.customer?.name,
              customerEmail: payment.customer?.email,
              allocatedToThisInvoice: receiptHistory?.find((entry) => entry.id === payment.id)?.allocatedToThisInvoice,
            }}
            company={payment.company}
            invoice={invoice || payment.invoice}
            customer={payment.customer}
            allPayments={receiptHistory}
          />,
        ).toBlob();

        if (!revoked) {
          const url = URL.createObjectURL(blob);
          setPdfBlobUrl(url);
        }
      } catch (error) {
        console.error("Failed to generate PDF:", error);
      } finally {
        if (!revoked) setPdfGenerating(false);
      }
    };

    generatePdf();

    return () => {
      revoked = true;
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [payment, invoice, receiptHistory, isLoadingInvoice, isLoadingHistory]);

  const isLoading = isLoadingPayment || isLoadingInvoice || isLoadingHistory || !payment?.company;

  return (
    <Layout>
      <div className="flex flex-col h-full bg-slate-50 -mx-4 sm:-mx-8 -mt-6">
        {/* Toolbar */}
        <div className="flex items-center justify-between px-6 py-3 bg-white border-b border-slate-200 sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLocation("/payments-received")}
            >
              <ArrowLeft className="w-4 h-4 mr-2" /> Back
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4 mr-2" /> Print
            </Button>
            {pdfBlobUrl && (
              <Button asChild size="sm" className="btn-gradient">
                <a
                  href={pdfBlobUrl}
                  download={`Receipt-${payment?.invoiceNumber || paymentId}.pdf`}
                >
                  <Download className="w-4 h-4 mr-2" /> Download
                </a>
              </Button>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center">
          <div className="w-full max-w-[850px] bg-white shadow-2xl rounded-xl overflow-hidden min-h-[1100px]">
            {isLoading || pdfGenerating ? (
              <div className="flex flex-col items-center justify-center h-[600px] text-slate-400 gap-3">
                <LoadingRows rows={5} />
                <p className="font-medium">Preparing A4 Preview...</p>
              </div>
            ) : pdfBlobUrl ? (
              <iframe
                src={pdfBlobUrl}
                title="Payment Receipt Preview"
                width="100%"
                height="1200px"
                className="border-none"
              />
            ) : (
              <div className="flex items-center justify-center h-[600px] text-red-400">
                Failed to load preview data.
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
