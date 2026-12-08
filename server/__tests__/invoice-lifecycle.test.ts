import { describe, expect, test } from "vitest";
import {
  DRAFT_INVOICE_STATUSES,
  invoiceFiscalEvidence,
} from "../lib/invoice-lifecycle.js";

describe("invoice correction lifecycle", () => {
  test.each(["CreditNote", "DebitNote"])("allows a draft %s with the default fiscalization preference to be issued", (transactionType) => {
    expect(invoiceFiscalEvidence({
      transactionType,
      status: "draft",
      isFiscalized: true,
      fdmsStatus: "pending",
    })).toEqual([]);
  });

  test("protects legacy FDMS records marked fiscalized", () => {
    expect(invoiceFiscalEvidence({ fdmsStatus: "Fiscalized" })).toContain("the FDMS status is fiscalized");
  });

  test("issued invoices are correctable until fiscal or ledger evidence exists", () => {
    expect(DRAFT_INVOICE_STATUSES.has("issued")).toBe(false);
    expect(invoiceFiscalEvidence({ status: "issued", fdmsStatus: "Failed" })).toEqual([]);
  });

  test("successful fiscalization is detected on issued invoices", () => {
    expect(invoiceFiscalEvidence({
      status: "issued",
      fiscalCode: "FC-123",
      fdmsStatus: "Fiscalized",
      syncedWithFdms: true,
    })).toEqual(expect.arrayContaining([
      "a fiscal code is present",
      "the invoice was synced to FDMS",
    ]));
  });

  test("empty fiscal fields from a failed attempt are not treated as evidence", () => {
    expect(invoiceFiscalEvidence({
      status: "issued",
      fiscalCode: "",
      qrCodeData: "",
      submissionId: "",
      fdmsStatus: "Failed",
    })).toEqual([]);
  });

  test("ledger posting evidence is detected", () => {
    expect(invoiceFiscalEvidence({ status: "issued", journalEntryId: 42 })).toContain("a journal entry is attached");
  });
});
