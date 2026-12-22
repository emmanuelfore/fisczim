import { exactAdd2, exactDiv2, exactMul2, exactRound2, exactSub2 } from "./fiscal-money";

export interface ApplicableTaxLike {
  taxID: number;
  taxName?: string | null;
  taxPercent?: number | null;
}

export interface OfflineTaxItemLike {
  taxTypeId?: number | null;
  taxID?: number | null;
  taxRate?: number | string | null;
  taxPercent?: number | string | null;
  taxCode?: string | null;
  lineTotal?: number | string | null;
  price?: number | string | null;
  unitPrice?: number | string | null;
  quantity?: number | string | null;
}

export interface PreparedOfflineTax {
  taxID: number;
  taxCode: string;
  taxPercent?: number;
  taxAmount: number;
  salesAmountWithTax: number;
}

/**
 * Mirrors server/zimra.ts prepareReceipt() taxCode resolution exactly:
 * uses the device's live applicableTaxes name when available, falling back
 * to legacy ZIMRA taxIDs (1=Exempt/C, 2=Zero/B, 3=Standard/A, 4=Other/E).
 */
export function resolveReceiptTaxCode(
  taxID: number,
  explicitTaxCode?: string | null,
  applicableTaxes?: ApplicableTaxLike[] | null,
): string {
  if (explicitTaxCode) return explicitTaxCode;
  const liveTax = applicableTaxes?.find((t) => Number(t.taxID) === Number(taxID));
  if (liveTax) {
    const name = String(liveTax.taxName || "").toLowerCase();
    const pct = Number(liveTax.taxPercent || 0);
    if (name.includes("exempt")) return "C";
    if (name.includes("zero")) return "B";
    if (pct > 0 && !name.includes("non-vat") && !name.includes("withholding")) return "A";
    if (pct > 0) return "D";
    return "B";
  }
  if (taxID === 1) return "C";
  if (taxID === 2) return "B";
  if (taxID === 3) return "A";
  if (taxID === 4) return "E";
  return "A";
}

/**
 * Mirrors server/zimra.ts prepareReceipt() taxID auto-detection when omitted.
 */
export function resolveReceiptTaxId(
  rawTaxId?: number | null,
  taxPercent?: number | null,
): number {
  if (rawTaxId && Number.isFinite(Number(rawTaxId))) {
    return Number(rawTaxId);
  }
  const absTaxPercent = Math.abs(Number(taxPercent || 0));
  if (absTaxPercent === 0) return 2; // Zero Rate (not Exempt)
  if (absTaxPercent === 15.5) return 3; // Standard
  return 3;
}

/**
 * Aggregates line items into canonical ZIMRA receiptTaxes buckets using
 * exact decimal math and single end-of-bucket rounding — matching
 * server/zimra.ts prepareReceipt() identically so offline signatures verify
 * without being discarded and re-signed on sync.
 */
export function prepareCanonicalReceiptTaxes(
  items: OfflineTaxItemLike[],
  taxInclusive: boolean,
  applicableTaxes?: ApplicableTaxLike[] | null,
): { receiptTaxes: PreparedOfflineTax[]; receiptTotal: number } {
  const taxMap = new Map<
    string,
    { taxPercent?: number; taxID: number; taxCode: string; baseTotal: number }
  >();

  for (const item of items || []) {
    const rawPct = item.taxPercent ?? item.taxRate;
    const taxPercent = rawPct !== undefined && rawPct !== null ? Number(rawPct) : 0;
    const rawTaxId = item.taxID ?? item.taxTypeId;
    const taxID = resolveReceiptTaxId(rawTaxId, taxPercent);
    const taxCode = resolveReceiptTaxCode(taxID, item.taxCode, applicableTaxes);

    const hasLineTotal =
      item.lineTotal !== undefined &&
      item.lineTotal !== null &&
      Number.isFinite(Number(item.lineTotal));
    const lineTotal = hasLineTotal
      ? exactRound2(Number(item.lineTotal))
      : exactMul2(Number(item.price ?? item.unitPrice ?? 0), Number(item.quantity ?? 1));

    const effectiveTaxPercent = taxID === 1 ? undefined : taxPercent;
    const key = `${effectiveTaxPercent}-${taxID}-${taxCode}`;
    if (!taxMap.has(key)) {
      taxMap.set(key, {
        taxPercent: effectiveTaxPercent,
        taxID,
        taxCode,
        baseTotal: 0,
      });
    }
    const bucket = taxMap.get(key)!;
    bucket.baseTotal = exactAdd2(bucket.baseTotal, lineTotal);
  }

  const receiptTaxes: PreparedOfflineTax[] = Array.from(taxMap.values()).map((t) => {
    let salesAmountWithTax = 0;
    let taxAmount = 0;

    if (taxInclusive) {
      salesAmountWithTax = exactRound2(t.baseTotal);
      if (t.taxPercent) {
        const rate = t.taxPercent / 100;
        taxAmount = exactSub2(salesAmountWithTax, exactDiv2(salesAmountWithTax, 1 + rate));
      }
    } else {
      const netTotal = exactRound2(t.baseTotal);
      if (t.taxPercent) {
        taxAmount = exactMul2(netTotal, t.taxPercent / 100);
        salesAmountWithTax = exactAdd2(netTotal, taxAmount);
      } else {
        taxAmount = 0;
        salesAmountWithTax = netTotal;
      }
    }

    const result: PreparedOfflineTax = {
      taxID: t.taxID,
      taxCode: t.taxCode,
      taxAmount,
      salesAmountWithTax,
    };
    if (t.taxID !== 1) {
      result.taxPercent = parseFloat((t.taxPercent || 0).toFixed(2));
    }
    return result;
  });

  const receiptTotal = exactRound2(
    receiptTaxes.reduce((acc, t) => exactAdd2(acc, t.salesAmountWithTax), 0),
  );

  return { receiptTaxes, receiptTotal };
}

/**
 * Mirrors server/lib/fiscal-signatures.ts buildReceiptDeviceSignatureInput().
 */
export function buildCanonicalReceiptSignatureInput(params: {
  deviceId: string | number;
  receiptType: string;
  receiptCurrency: string;
  receiptGlobalNo: number;
  receiptDate: string;
  receiptTotal: number;
  receiptTaxes: Array<{
    taxID: number;
    taxCode?: string | null;
    taxPercent?: number | null;
    taxAmount: number;
    salesAmountWithTax: number;
  }>;
  previousReceiptHash?: string | null;
}): string {
  const sortedTaxes = [...(params.receiptTaxes || [])].sort((a, b) => {
    if (a.taxID !== b.taxID) return a.taxID - b.taxID;
    return (a.taxCode || "").localeCompare(b.taxCode || "");
  });

  const concatenatedTaxes = sortedTaxes
    .map((t) => {
      const percentStr =
        t.taxID === 1 || t.taxPercent === undefined || t.taxPercent === null
          ? ""
          : Number(t.taxPercent).toFixed(2);
      const amount = Math.round(Number(t.taxAmount) * 100).toString();
      const sales = Math.round(Number(t.salesAmountWithTax) * 100).toString();
      return `${t.taxCode || ""}${percentStr}${amount}${sales}`;
    })
    .join("");

  const base = [
    String(parseInt(String(params.deviceId), 10)),
    String(params.receiptType).toUpperCase(),
    String(params.receiptCurrency).toUpperCase(),
    String(params.receiptGlobalNo),
    params.receiptDate,
    Math.round(Number(params.receiptTotal) * 100).toString(),
    concatenatedTaxes,
  ].join("");

  return params.previousReceiptHash ? `${base}${params.previousReceiptHash}` : base;
}
