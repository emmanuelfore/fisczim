import { describe, expect, test } from "vitest";
import { buildReceiptDeviceSignatureInput } from "../fiscal-signatures.js";
import {
  buildCanonicalReceiptSignatureInput,
  prepareCanonicalReceiptTaxes,
  resolveReceiptTaxCode,
  resolveReceiptTaxId,
} from "../../../shared/zimra-offline-payload.js";

describe("offline signature parity with server ZIMRA signing", () => {
  test("normalizes deviceId with leading zeros identically to server", () => {
    const receiptTaxes = [
      { taxID: 3, taxCode: "A", taxPercent: 15.5, taxAmount: 15.5, salesAmountWithTax: 115.5 },
    ];
    const offline = buildCanonicalReceiptSignatureInput({
      deviceId: "00012345",
      receiptType: "FISCALINVOICE",
      receiptCurrency: "usd",
      receiptGlobalNo: 42,
      receiptDate: "2026-12-22T06:00:00",
      receiptTotal: 115.5,
      receiptTaxes,
      previousReceiptHash: "ABC123",
    });
    const server = buildReceiptDeviceSignatureInput({
      deviceId: "00012345",
      receiptType: "FISCALINVOICE",
      receiptCurrency: "usd",
      receiptGlobalNo: 42,
      receiptDate: "2026-12-22T06:00:00",
      receiptTotal: 115.5,
      receiptTaxes,
      previousReceiptHash: "ABC123",
    });
    expect(offline).toBe(server);
    expect(offline.startsWith("12345FISCALINVOICEUSD42")).toBe(true);
  });

  test("aggregates multi-line tax-inclusive buckets with exact decimal rounding (no per-line drift)", () => {
    // 3 lines at $10.00 tax-inclusive @ 15.5%:
    // Per-line rounded tax would be 1.34 * 3 = 4.02,
    // Bucket-level exact math: 30 - round(30 / 1.155) = 30 - 25.97 = 4.03!
    const { receiptTaxes, receiptTotal } = prepareCanonicalReceiptTaxes(
      [
        { taxTypeId: 3, taxRate: 15.5, lineTotal: 10 },
        { taxTypeId: 3, taxRate: 15.5, lineTotal: 10 },
        { taxTypeId: 3, taxRate: 15.5, lineTotal: 10 },
      ],
      true,
    );
    expect(receiptTotal).toBe(30);
    expect(receiptTaxes).toEqual([
      { taxID: 3, taxCode: "A", taxPercent: 15.5, taxAmount: 4.03, salesAmountWithTax: 30 },
    ]);
  });

  test("aggregates multi-line tax-exclusive buckets identically to server prepareReceipt", () => {
    // 2 lines at 57.15 net @ 9% -> 114.30 net -> round(114.30 * 0.09) = round(10.287) = 10.29
    const { receiptTaxes, receiptTotal } = prepareCanonicalReceiptTaxes(
      [
        { taxTypeId: 3, taxRate: 9, lineTotal: 57.15 },
        { taxTypeId: 3, taxRate: 9, lineTotal: 57.15 },
      ],
      false,
    );
    expect(receiptTaxes).toEqual([
      { taxID: 3, taxCode: "A", taxPercent: 9, taxAmount: 10.29, salesAmountWithTax: 124.59 },
    ]);
    expect(receiptTotal).toBe(124.59);
  });

  test("auto-detects missing taxID from taxPercent (0% -> Zero Rated 2, 15.5% -> Standard 3)", () => {
    expect(resolveReceiptTaxId(undefined, 0)).toBe(2);
    expect(resolveReceiptTaxId(null, 15.5)).toBe(3);
    expect(resolveReceiptTaxId(undefined, 15)).toBe(3);
  });

  test("resolves live device applicableTaxes taxIDs (e.g. 515, 517) by name", () => {
    const applicable = [
      { taxID: 515, taxName: "Standard Rated 15.5%", taxPercent: 15.5 },
      { taxID: 516, taxName: "Zero Rated 0%", taxPercent: 0 },
      { taxID: 517, taxName: "Exempt", taxPercent: 0 },
    ];
    expect(resolveReceiptTaxCode(515, undefined, applicable)).toBe("A");
    expect(resolveReceiptTaxCode(516, undefined, applicable)).toBe("B");
    expect(resolveReceiptTaxCode(517, undefined, applicable)).toBe("C");
  });

  test("omits taxPercent for Exempt taxID 1 and sorts by taxID then taxCode", () => {
    const offline = buildCanonicalReceiptSignatureInput({
      deviceId: "99",
      receiptType: "FISCALINVOICE",
      receiptCurrency: "USD",
      receiptGlobalNo: 7,
      receiptDate: "2026-12-22T06:00:00",
      receiptTotal: 115.5,
      receiptTaxes: [
        { taxID: 3, taxCode: "A", taxPercent: 15.5, taxAmount: 15.5, salesAmountWithTax: 115.5 },
        { taxID: 1, taxCode: "C", taxPercent: 0, taxAmount: 0, salesAmountWithTax: 10 },
      ],
      previousReceiptHash: null,
    });
    const server = buildReceiptDeviceSignatureInput({
      deviceId: "99",
      receiptType: "FISCALINVOICE",
      receiptCurrency: "USD",
      receiptGlobalNo: 7,
      receiptDate: "2026-12-22T06:00:00",
      receiptTotal: 115.5,
      receiptTaxes: [
        { taxID: 3, taxCode: "A", taxPercent: 15.5, taxAmount: 15.5, salesAmountWithTax: 115.5 },
        { taxID: 1, taxCode: "C", taxPercent: 0, taxAmount: 0, salesAmountWithTax: 10 },
      ],
      previousReceiptHash: null,
    });
    expect(offline).toBe(server);
  });
});
