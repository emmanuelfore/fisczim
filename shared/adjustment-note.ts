export function getAdjustmentNoteReasonError(transactionType: unknown, reason: unknown): string | undefined {
  if (typeof reason === "string" && reason.trim()) return;
  if (transactionType === "CreditNote") return "Enter a reason for the credit note.";
  if (transactionType === "DebitNote") return "Enter a reason for the debit note.";
}
