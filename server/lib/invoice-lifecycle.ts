export const DRAFT_INVOICE_STATUSES = new Set(["draft", "quote"]);

function hasValue(value: unknown): boolean {
  return value !== null && value !== undefined && String(value).trim().length > 0;
}

/** Receipt and ledger evidence used when checking destructive operations. */
export function invoiceFiscalEvidence(invoice: any): string[] {
  const reasons: string[] = [];
  if (hasValue(invoice?.fiscalCode)) reasons.push("a fiscal code is present");
  if (hasValue(invoice?.fiscalSignature)) reasons.push("a fiscal signature is present");
  if (hasValue(invoice?.qrCodeData)) reasons.push("fiscal QR data is present");
  if (hasValue(invoice?.verificationCode)) reasons.push("a verification code is present");
  if (hasValue(invoice?.submissionId)) reasons.push("a fiscal submission is present");
  if (invoice?.syncedWithFdms === true) reasons.push("the invoice was synced to FDMS");
  const fdmsStatus = String(invoice?.fdmsStatus || "").trim().toLowerCase();
  if (fdmsStatus === "issued" || fdmsStatus === "fiscalized") {
    reasons.push(`the FDMS status is ${fdmsStatus}`);
  }
  // isFiscalized is the POS fiscalization preference and defaults to true,
  // including on draft credit and debit notes with no receipt.
  if (hasValue(invoice?.journalEntryId)) reasons.push("a journal entry is attached");
  return reasons;
}

/**
 * How much of an invoice may still change.
 *  - open:   nothing has been recorded against it, so everything may.
 *  - posted: it is in the accounts and stock has moved, so amounts, quantities, currency
 *            and date are fixed. Wording and the customer can still be corrected so that a
 *            receipt the revenue authority rejected can be resubmitted.
 *  - final:  a receipt or money exists. Only delivery and reference details may change.
 */
export type InvoiceEditLevel = "open" | "posted" | "final";

export function invoiceEditLevel(invoice: any, posted: boolean): InvoiceEditLevel {
  const status = String(invoice?.status || "").toLowerCase();
  if (["cancelled", "canceled", "void", "voided"].includes(status)) return "final";
  if (invoiceFiscalEvidence(invoice).length || Number(invoice?.paidAmount || 0) > 0) return "final";
  if (!DRAFT_INVOICE_STATUSES.has(status) && (invoice?.isPos || status === "paid" || status === "partial")) return "final";
  return posted ? "posted" : "open";
}

const FINAL_FIELDS = new Set(["deliveryAddress", "deliveryNotes", "dueDate", "poNumber", "customFields", "invoiceTemplate", "covers", "diningOption"]);
const POSTED_FIELDS = new Set([...Array.from(FINAL_FIELDS), "customerId", "customerName", "customerPhone", "buyerVat", "buyerTin", "notes", "paymentMethod"]);

export const mayEditField = (level: InvoiceEditLevel, field: string) =>
  level === "open" || (level === "posted" ? POSTED_FIELDS : FINAL_FIELDS).has(field);

const blank = (value: unknown) => value === null || value === undefined || value === "";

/** Compares the way a person would: 5 and "5.00" are the same, and so are two times on one day. */
export function sameInvoiceValue(field: string, next: unknown, saved: unknown): boolean {
  if (blank(next) && blank(saved)) return true;
  if (blank(next) !== blank(saved)) return (field === "taxInclusive" && !next && !saved);
  if (field === "issueDate" || field === "dueDate") {
    return new Date(next as any).toDateString() === new Date(saved as any).toDateString();
  }
  if (typeof next === "boolean" || typeof saved === "boolean") return Boolean(next) === Boolean(saved);
  if (typeof next === "object") return JSON.stringify(next) === JSON.stringify(saved);
  const a = Number(next), b = Number(saved);
  if (Number.isFinite(a) && Number.isFinite(b)) return Math.abs(a - b) < 0.0000005;
  return String(next).trim() === String(saved).trim();
}

type Line = { productId?: unknown; variationId?: unknown; quantity?: unknown; unitPrice?: unknown; description?: unknown };

/** The products, quantities and (for a final invoice) prices and wording must match line by line. */
export function sameInvoiceLines(next: Line[], saved: Line[], level: InvoiceEditLevel): boolean {
  return next.length === saved.length && next.every((line, index) => {
    const other = saved[index];
    return Number(line.productId || 0) === Number(other.productId || 0) &&
      Number(line.variationId || 0) === Number(other.variationId || 0) &&
      Math.abs(Number(line.quantity) - Number(other.quantity)) < 0.000001 &&
      Math.abs(Number(line.unitPrice) - Number(other.unitPrice)) < 0.005 &&
      (level === "posted" || String(line.description ?? "").trim() === String(other.description ?? "").trim());
  });
}
