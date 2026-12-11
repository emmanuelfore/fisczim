import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import JSZip from "jszip";
import type { Company, Invoice } from "@shared/schema";
import type { ZimraDocumentPlacement } from "@shared/xlsx-pdf-objects";

const templateName = "zimra-production-application.xlsx";
function resolveTemplatePath(): string {
  const candidates = [
    ...(typeof __dirname === "string"
      ? [join(__dirname, templateName), join(__dirname, "..", "templates", templateName)]
      : []),
    join(process.cwd(), "server", "templates", templateName),
    join("server", "templates", templateName),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[candidates.length - 1];
}
const registrationSheet = "xl/worksheets/sheet1.xml";
const fiscalizedStatuses = new Set(["fiscalized", "issued", "approved"]);

function textCell(address: string, value: string | null | undefined) {
  if (!value) return "";
  const escaped = value
    .replace(/_x[0-9a-f]{4}_/gi, (literal) => "_x005F" + literal)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`;
}

export async function createZimraProductionApplication(
  company: Company,
  device: Pick<Company, "fdmsDeviceSerialNo" | "fdmsDeviceId">,
  invoices: Invoice[],
) {
  const workbook = await JSZip.loadAsync(await readFile(resolveTemplatePath()));
  const sheet = await workbook.file(registrationSheet)!.async("string");
  const address = String(company.address ?? "").trim();
  const addressParts = address.match(/^(\d+[A-Za-z]?(?:[-/]\d+)?)\s+(.+)$/);
  const fields = [
    company.tin, company.name, company.vatNumber, company.email,
    company.tradingName || company.name, company.phone, company.email,
    null, addressParts?.[2] ?? address, addressParts?.[1], company.city,
    "Region 1 Small Clients Office", "SCO Kurima",
    device.fdmsDeviceSerialNo, "Server", "Self (Server to Server)",
    device.fdmsDeviceSerialNo, device.fdmsDeviceId,
  ];
  const registrationCells = fields.map((value, index) =>
    textCell(`${String.fromCharCode(65 + index)}2`, value),
  ).join("");

  const documentsByType = { FiscalInvoice: [] as Invoice[], CreditNote: [] as Invoice[], DebitNote: [] as Invoice[] };
  for (const invoice of invoices) {
    const fiscalized = invoice.syncedWithFdms || invoice.fiscalCode ||
      fiscalizedStatuses.has(invoice.fdmsStatus?.trim().toLowerCase() ?? "");
    if (!fiscalized || !invoice.invoiceNumber) continue;
    const type = invoice.transactionType || "FiscalInvoice";
    if (type === "FiscalInvoice" || type === "CreditNote" || type === "DebitNote") {
      documentsByType[type].push(invoice);
    }
  }
  const columns = Object.entries(documentsByType);
  const lastRow = Math.max(4, ...columns.map(([, documents]) => documents.length + 1));
  const documentsToEmbed: ZimraDocumentPlacement[] = [];
  let updatedSheet = sheet;
  let extraRows = "";
  for (let row = 2; row <= lastRow; row++) {
    let documents = "";
    for (const [index, [type, entries]] of columns.entries()) {
      const invoice = entries[row - 2];
      if (!invoice) continue;
      const number = invoice.invoiceNumber.replace(/[^a-z0-9_-]/gi, "_").slice(0, 100);
      documentsToEmbed.push({
        invoiceId: invoice.id,
        filename: `${type}-${number}.pdf`,
        row: row - 1,
        column: 18 + index,
      });
      documents += textCell(`${String.fromCharCode(83 + index)}${row}`, invoice.invoiceNumber);
    }
    if (row === 2) {
      updatedSheet = updatedSheet.replace(/(<row r="2"[^>]*>)(<\/row>)/, (_, start, end) =>
        start + registrationCells + documents + end,
      );
    } else if (row <= 4) {
      updatedSheet = updatedSheet.replace(new RegExp(`(<row r="${row}"[^>]*>.*?)</row>`), (_, content) =>
        content + documents + "</row>",
      );
    } else {
      extraRows += `<row r="${row}" ht="58" customHeight="1">${documents}</row>`;
    }
  }
  updatedSheet = updatedSheet.replace('<dimension ref="A1:V4"/>', () => `<dimension ref="A1:V${lastRow}"/>`);
  updatedSheet = updatedSheet.replace("</sheetData>", () => extraRows + "</sheetData>");
  workbook.file(registrationSheet, updatedSheet);
  return {
    workbook: await workbook.generateAsync({ type: "base64", compression: "DEFLATE" }),
    documents: documentsToEmbed,
  };
}
