import { z } from "zod";

export const creditCollectionInput = z.object({
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Enter a positive amount with at most two decimals"),
  paymentMethod: z.enum(["CASH", "CARD", "ECOCASH", "TRANSFER"]),
  requestId: z.string().min(12).max(100).regex(/^[a-zA-Z0-9-]+$/),
});

export function validateCreditCollection(invoice: { isPos?: boolean | null; paymentMethod?: string | null; status?: string | null; total: string; paidAmount?: string | null }, amount: string) {
  if (!invoice.isPos || invoice.paymentMethod !== "CREDIT" || !["issued", "partial"].includes(invoice.status || "")) {
    throw new Error("This invoice is not an outstanding POS credit sale.");
  }
  const balance = Math.round(Number(invoice.total) * 100) - Math.round(Number(invoice.paidAmount || 0) * 100);
  const cents = Number(amount) * 100;
  if (!Number.isFinite(cents) || cents <= 0 || Math.abs(cents - Math.round(cents)) > 0.00001 || Math.round(cents) > balance) {
    throw new Error("Payment must be positive and cannot exceed the outstanding balance.");
  }
  return ((balance - Math.round(cents)) / 100).toFixed(2);
}

export const creditCollectionShiftNote = (shiftId: number) => `POS credit collection; shift=${shiftId}`;
