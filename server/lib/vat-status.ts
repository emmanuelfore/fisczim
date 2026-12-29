type VatFlags = { vatRegistered?: boolean | null; vatEnabled?: boolean | null };
type LiveTax = { taxPercent?: number | string | null; taxName?: string | null };

/**
 * Whether receipts must go to ZIMRA without VAT.
 *
 * `vatRegistered` decides. `vatEnabled` is only the "apply VAT by default on new items"
 * setting: when it is off for a registered company, VAT is dropped only if the taxes ZIMRA
 * gives the device confirm that the taxpayer has no VAT.
 */
export function isNotVatRegistered(company?: VatFlags | null, liveTaxes?: LiveTax[] | null): boolean {
  if (company?.vatRegistered === false) return true;
  if (company?.vatEnabled !== false || !liveTaxes?.length) return false;
  return !liveTaxes.some((tax) => Number(tax.taxPercent || 0) > 0 && !/withholding/i.test(tax.taxName || ""));
}
