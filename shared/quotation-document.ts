export function isQuotationDocument(document: {
  status?: string | null;
  transactionType?: string | null;
}) {
  return /^(quote|quotation)$/i.test(document.status?.trim() ?? "") ||
    /^(quote|quotation)$/i.test(document.transactionType?.trim() ?? "");
}
