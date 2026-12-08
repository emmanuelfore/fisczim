import JSZip from "jszip";
import { api, buildUrl } from "@shared/routes";
import { embedPdfObjects, type ZimraDocumentPlacement } from "@shared/xlsx-pdf-objects";
import { apiFetch } from "@/lib/api";
import { createInvoicePdfPreview, createInvoiceQrDataUrl } from "@/lib/invoice-pdf-preview";

type ApplicationDownload = {
  workbook: string;
  documents: ZimraDocumentPlacement[];
  filename: string;
};

async function fetchJson(path: string, errorMessage: string) {
  const response = await apiFetch(path);
  const text = await response.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!response.ok) throw new Error(errorMessage);
      throw new Error("Received an unexpected response format from the server");
    }
  }
  if (!response.ok) throw new Error(data?.message || errorMessage);
  return data;
}

export async function downloadZimraApplication(companyId: number) {
  const application: ApplicationDownload = await fetchJson(
    `/api/companies/${companyId}/zimra/sample-script`,
    "Failed to prepare the ZIMRA application",
  );
  const workbook = await JSZip.loadAsync(application.workbook, { base64: true });

  if (application.documents.length) {
    const [companyData, taxesData] = await Promise.all([
      fetchJson(buildUrl(api.companies.get.path, { id: companyId }), "Failed to fetch company"),
      fetchJson(`${api.tax.types.path}?companyId=${companyId}`, "Failed to fetch tax types"),
    ]);
    const company = api.companies.get.responses[200].parse(companyData);
    const taxTypes = api.tax.types.responses[200].parse(taxesData);
    const files: Parameters<typeof embedPdfObjects>[1] = [];
    for (const placement of application.documents) {
      const data = await fetchJson(
        buildUrl(api.invoices.get.path, { id: placement.invoiceId }),
        `Failed to load ${placement.filename}`,
      );
      const invoice = api.invoices.get.responses[200].parse(data);
      if (invoice.companyId !== companyId) throw new Error("Invoice belongs to a different company");
      const qrCodeUrl = await createInvoiceQrDataUrl(invoice, company);
      const pdf = await createInvoicePdfPreview(invoice, company, taxTypes, qrCodeUrl);
      files.push({ ...placement, pdf: new Uint8Array(await pdf.arrayBuffer()) });
    }
    await embedPdfObjects(workbook, files);
  }

  const blob = await workbook.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  return { blob, filename: application.filename };
}
