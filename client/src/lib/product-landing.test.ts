import { describe, expect, it } from "vitest";
import { resolveLandingProduct } from "./product-landing";

describe("product landing selection", () => {
  it("selects each product using its exact hostname", () => {
    expect(resolveLandingProduct("payroll.fiscalstack.co.zw")).toBe("payroll");
    expect(resolveLandingProduct("BUSTICKETING.FISCALSTACK.CO.ZW.")).toBe("bus-ticketing");
  });
  it.each(["fiscalstack.co.zw", "www.fiscalstack.co.zw", "fiscalzone.co.zw", "fiscalstack.co.ls", "payroll.fiscalstack.co.zw.example.com", "demo.fiscalstack.co.zw", "localhost"])("preserves the existing landing on %s", (host) => {
    expect(resolveLandingProduct(host)).toBeNull();
  });
});
