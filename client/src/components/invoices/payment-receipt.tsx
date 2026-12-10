import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, Loader2, Download, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { pdf } from "@react-pdf/renderer";
import { PaymentReceiptPDF, paymentReceiptNumber, type PaymentReceiptData } from "./payment-receipt-pdf";
import { usePaymentThankYou, useLogPaymentThankYou } from "@/hooks/use-payment-thankyou";
import { useToast } from "@/hooks/use-toast";

interface PaymentReceiptProps {
  open: boolean;
  onClose: () => void;
  payment: PaymentReceiptData;
  allPayments?: PaymentReceiptData[];
  invoice: any;
  company: any;
  customer?: any;
}

export function PaymentReceipt({ open, onClose, payment, allPayments, invoice, company, customer }: PaymentReceiptProps) {
  const preview = useRef<HTMLIFrameElement>(null);
  const [pdfUrl, setPdfUrl] = useState<string>();
  const [pdfError, setPdfError] = useState(false);
  const { toast } = useToast();
  const companyId = company?.id || 0;
  const invoiceId = invoice?.id ?? null;
  const amount = Number(payment.paymentAmount ?? payment.amount);
  const currency = payment.currency || invoice?.currency || "USD";
  const thankyou = usePaymentThankYou(companyId, invoiceId, amount, currency, open);
  const logThankYou = useLogPaymentThankYou(companyId);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let objectUrl: string | undefined;
    setPdfUrl(undefined);
    setPdfError(false);

    pdf(<PaymentReceiptPDF payment={payment} allPayments={allPayments} invoice={invoice} company={company} customer={customer} />)
      .toBlob()
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPdfUrl(objectUrl);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Could not generate payment receipt:", error);
        setPdfError(true);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, payment, allPayments, invoice, company, customer]);

  const sendThankYou = () => {
    const context = thankyou.data;
    if (!context) return;
    if (!context.waLink) {
      toast({
        title: context.hasPhone ? "WhatsApp not ready" : "No WhatsApp number",
        description: context.hasPhone ? "Try again in a moment." : "This customer has no phone number on file.",
        variant: "destructive",
      });
      return;
    }
    window.open(context.waLink, "_blank", "noopener");
    if (invoiceId) {
      logThankYou.mutate(
        { invoiceId, amount, currency, message: context.message },
        {
          onError: (error: Error) =>
            toast({ title: "Could not log thank-you", description: error.message, variant: "destructive" }),
        },
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Payment Receipt</DialogTitle>
          <DialogDescription>Preview, download, or print the A4 receipt.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {pdfUrl ? (
            <Button size="sm" variant="outline" asChild>
              <a href={pdfUrl} download={`${paymentReceiptNumber(payment)}.pdf`}>
                <Download className="mr-1 h-4 w-4" /> Download PDF
              </a>
            </Button>
          ) : null}
          <Button size="sm" variant="outline" disabled={!pdfUrl} onClick={() => preview.current?.contentWindow?.print()}>
            <Printer className="mr-1 h-4 w-4" /> Print
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-emerald-200 text-emerald-700 hover:bg-emerald-50"
            disabled={thankyou.isLoading || !thankyou.data?.hasPhone}
            onClick={sendThankYou}
            title={thankyou.data?.hasPhone === false ? "Customer has no phone number on file" : "Thank the customer on WhatsApp"}
          >
            <MessageCircle className="mr-1 h-4 w-4" /> WhatsApp
          </Button>
        </div>
        {pdfUrl ? (
          <iframe ref={preview} src={pdfUrl} title="A4 payment receipt" className="h-[68vh] w-full rounded-md border" />
        ) : (
          <div role={pdfError ? "alert" : "status"} className="grid min-h-48 place-items-center rounded-md border p-4 text-center">
            {pdfError ? "The payment was recorded, but the receipt could not be generated." : (
              <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Generating receipt…</span>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
