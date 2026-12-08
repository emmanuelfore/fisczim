import { pdf } from "@react-pdf/renderer";
import QRCode from "qrcode";
import type { ComponentProps } from "react";
import { InvoicePDF } from "@/components/invoices/pdf-document";

type InvoicePdfProps = ComponentProps<typeof InvoicePDF>;

export async function createInvoiceQrDataUrl(
  invoice: InvoicePdfProps["invoice"],
  company: InvoicePdfProps["company"],
) {
  const value = invoice.fiscalCode ? invoice.qrCodeData || company?.qrUrl : "";
  return value ? QRCode.toDataURL(value) : "";
}

export function createInvoicePdfPreview(
  invoice: InvoicePdfProps["invoice"],
  company: InvoicePdfProps["company"],
  taxTypes: InvoicePdfProps["taxTypes"],
  qrCodeUrl: string,
) {
  return pdf(
    <InvoicePDF
      invoice={invoice}
      company={company}
      customer={invoice.customer}
      qrCodeUrl={qrCodeUrl}
      taxTypes={taxTypes}
    />,
  ).toBlob();
}
