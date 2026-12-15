import { resolveHostProductScope, isProductSurfacePath, HR_HOME_PATH, type ProductScope } from "@shared/product-scope";
export type { ProductScope };
export const productScope = resolveHostProductScope(typeof window === "undefined" ? "" : window.location.hostname, import.meta.env.VITE_PRODUCT_SCOPE);
export const isHrOnly = productScope === "hr";
export const isBusOnly = productScope === "bus";
export const isFocusedProduct = productScope !== "full";
export const productHomePath = isHrOnly ? HR_HOME_PATH : isBusOnly ? "/bus/dashboard" : "/dashboard";
export const productName = isHrOnly ? "FiscalStack Payroll" : isBusOnly ? "FiscalStack Bus Ticketing" : "FiscalStack";
export function isPathInScope(path: string): boolean { return isProductSurfacePath(productScope, path); }
export { HR_HOME_PATH };
