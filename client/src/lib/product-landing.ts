export type LandingProduct = "payroll" | "bus-ticketing" | "platform";

/** Exact hosts only: unrelated tenants and the main site keep their own landing. */
export function resolveLandingProduct(hostname: string): LandingProduct | null {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host === "payroll.fiscalstack.co.zw") return "payroll";
  if (host === "busticketing.fiscalstack.co.zw") return "bus-ticketing";
  if (host === "fiscalstack.co.zw" || host === "www.fiscalstack.co.zw") return "platform";
  return null;
}
