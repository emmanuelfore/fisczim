import { isLotiFiscalAccount } from "./currency.js";

type VatCompany = { vatRegistered?: boolean | null; country?: string | null; fiscalProvider?: string | null };
type VatTaxType = { id?: number; name?: string | null; rate?: string | number | null; isActive?: boolean | null };
type VatProduct = { taxRate?: string | number | null; taxTypeId?: number | null };

/** The rate Zimbabwe charged before 15.5%. Old products, drafts and pages may still carry it. */
const OLD_RATE = 15;

const chargedRates = (taxTypes?: VatTaxType[] | null) => (taxTypes || [])
  .filter((tax) => tax.isActive !== false && Number(tax.rate) > 0 && !/withholding|non-vat/i.test(tax.name || ""))
  .map((tax) => Number(tax.rate));

/** The standard VAT rate a company charges: 0 when it is not registered. */
export function standardVatRate(company?: VatCompany | null, taxTypes?: VatTaxType[] | null): number {
  if (company && !company.vatRegistered) return 0;
  const lesotho = isLotiFiscalAccount(company);
  const usual = lesotho ? 15 : 15.5;
  const rates = chargedRates(taxTypes).filter((rate) => lesotho || rate !== OLD_RATE);
  return !rates.length || rates.includes(usual) ? usual : Math.max(...rates);
}

/** A saved rate as it applies today: the old 15% becomes the standard rate unless the company still has a 15% tax. */
export function currentVatRate(company: VatCompany | null | undefined, rate: unknown, taxTypes?: VatTaxType[] | null): number {
  const saved = Number(rate) || 0;
  if (company && !company.vatRegistered) return 0;
  if (saved !== OLD_RATE || chargedRates(taxTypes).includes(OLD_RATE)) return saved;
  return standardVatRate(company, taxTypes);
}

/** The rate for a product, decided the way the server does: its tax type first, then its own rate. */
export function productVatRate(company: VatCompany | null | undefined, product: VatProduct, taxTypes?: VatTaxType[] | null): number {
  if (company && !company.vatRegistered) return 0;
  const type = product.taxTypeId != null ? taxTypes?.find((tax) => tax.id === product.taxTypeId) : undefined;
  if (type) return Number(type.rate) || 0;
  return product.taxRate == null ? standardVatRate(company, taxTypes) : currentVatRate(company, product.taxRate, taxTypes);
}
