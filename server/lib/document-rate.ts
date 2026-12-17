import { and, eq } from "drizzle-orm";
import { companies, currencies } from "../../shared/schema.js";
import { baseCurrencyOf } from "../../shared/currency.js";
import { checkedRate } from "./settlement-fx.js";

// Exchange rates are units of the transaction currency per one base unit.
export async function documentRate(tx: any, companyId: number, code: string, supplied?: unknown) {
  const [company] = await tx.select({ currency: companies.currency, country: companies.country })
    .from(companies).where(eq(companies.id, companyId)).limit(1);
  if (!company) throw new Error("Company not found");
  const base = baseCurrencyOf(company);
  const currency = code.trim().toUpperCase();
  if (!/^[A-Z]{3,5}$/.test(currency)) throw new Error("Select a valid document currency");
  if (currency === base) return checkedRate(supplied ?? 1, currency, base);
  if (supplied != null) return checkedRate(supplied, currency, base);
  const [configured] = await tx.select({ rate: currencies.exchangeRate }).from(currencies)
    .where(and(eq(currencies.companyId, companyId), eq(currencies.code, currency), eq(currencies.isActive, true))).limit(1);
  if (!configured) throw new Error("Configure an exchange rate for " + currency + " before posting");
  return checkedRate(configured.rate, currency, base);
}
