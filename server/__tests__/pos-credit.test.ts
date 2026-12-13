import { describe, expect, it } from "vitest";
import { creditCollectionInput, validateCreditCollection } from "../lib/pos-credit";

const invoice = { isPos: true, paymentMethod: "CREDIT", status: "issued", total: "100.00", paidAmount: "25.00" };
describe("POS credit collections", () => {
  it("supports partial and full settlement using the remaining balance", () => {
    expect(validateCreditCollection(invoice, "20.00")).toBe("55.00");
    expect(validateCreditCollection({ ...invoice, status: "partial" }, "75.00")).toBe("0.00");
  });
  it.each(["0", "-1", "75.01", "NaN", "Infinity", "1.001"])("rejects invalid amount %s", amount => {
    expect(() => validateCreditCollection(invoice, amount)).toThrow();
  });
  it.each(["paid", "cancelled", "draft"])("does not collect against %s invoices", status => {
    expect(() => validateCreditCollection({ ...invoice, status }, "1")).toThrow();
  });
  it("does not collect cash sales or non-POS invoices", () => {
    expect(() => validateCreditCollection({ ...invoice, paymentMethod: "CASH" }, "1")).toThrow();
    expect(() => validateCreditCollection({ ...invoice, isPos: false }, "1")).toThrow();
  });
  it("handles decimal balances in cents", () => {
    expect(validateCreditCollection({ ...invoice, total: "0.30", paidAmount: "0.10" }, "0.20")).toBe("0.00");
    expect(validateCreditCollection({ ...invoice, total: "0.07", paidAmount: "0.00" }, "0.07")).toBe("0.00");
  });
  it("requires a retry reference and an actual collection method", () => {
    const input = { amount: "12.50", paymentMethod: "CASH", requestId: "test-payment-123" };
    expect(creditCollectionInput.safeParse(input).success).toBe(true);
    expect(creditCollectionInput.safeParse({ ...input, paymentMethod: "CREDIT" }).success).toBe(false);
    expect(creditCollectionInput.safeParse({ ...input, requestId: "" }).success).toBe(false);
    expect(creditCollectionInput.safeParse({ ...input, amount: "1.001" }).success).toBe(false);
  });
});
