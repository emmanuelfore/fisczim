import { useCompany } from "@/hooks/use-companies";

export const DEFAULT_QUANTITY_DECIMAL_PLACES = 2;

export function clampDecimalPlaces(value: unknown, fallback = DEFAULT_QUANTITY_DECIMAL_PLACES): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(4, Math.trunc(num)));
}

export function resolveQuantityDecimalPlaces(company: any): number {
  const raw =
    company?.featureSettings?.quantityDecimalPlaces ??
    company?.posSettings?.quantityDecimalPlaces;
  return clampDecimalPlaces(raw, DEFAULT_QUANTITY_DECIMAL_PLACES);
}

/**
 * Returns the active company's configured decimal places for quantities (0–4, default 2).
 */
export function useQuantityDecimalPlaces(explicitCompanyId?: number): number {
  const storedId =
    typeof window !== "undefined"
      ? parseInt(window.localStorage.getItem("selectedCompanyId") || "0", 10)
      : 0;
  const companyId = explicitCompanyId ?? (Number.isFinite(storedId) ? storedId : 0);
  const { data: company } = useCompany(companyId, false);
  return resolveQuantityDecimalPlaces(company);
}

export interface SanitizeDecimalOptions {
  decimalPlaces?: number;
  allowNegative?: boolean;
}

/**
 * Normalizes a numeric text input string:
 * - Removes non-numeric characters (keeps one decimal point and optional leading minus)
 * - Strips redundant leading zeros ("007" -> "7", "05" -> "5", "00" -> "0", keeps "0." and "0.5")
 * - Caps fractional digits to `decimalPlaces` when provided
 */
export function sanitizeDecimalInput(
  raw: string,
  { decimalPlaces = DEFAULT_QUANTITY_DECIMAL_PLACES, allowNegative = false }: SanitizeDecimalOptions = {},
): string {
  let cleaned = raw.replace(/,/g, "").replace(/[^\d.-]/g, "");

  let negative = false;
  if (allowNegative && cleaned.startsWith("-")) {
    negative = true;
  }
  cleaned = cleaned.replace(/-/g, "");

  if (decimalPlaces <= 0) {
    cleaned = cleaned.replace(/\./g, "");
    cleaned = cleaned.replace(/^0+(?=\d)/, "");
    return negative ? `-${cleaned}` : cleaned;
  }

  const dotIndex = cleaned.indexOf(".");
  let intPart = dotIndex >= 0 ? cleaned.slice(0, dotIndex) : cleaned;
  let fracPart = dotIndex >= 0 ? cleaned.slice(dotIndex + 1).replace(/\./g, "") : undefined;

  if (intPart.length > 1) {
    intPart = intPart.replace(/^0+(?=\d)/, "");
  }
  if (fracPart !== undefined) {
    fracPart = fracPart.slice(0, decimalPlaces);
    if (intPart === "") intPart = "0";
    const result = `${intPart}.${fracPart}`;
    return negative ? `-${result}` : result;
  }

  return negative ? `-${intPart}` : intPart;
}
