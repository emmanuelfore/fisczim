import { describe, expect, it } from "vitest";
import { resolveHostProductScope, isProductSurfacePath, isProductSettingsTab } from "@shared/product-scope";

describe("product subdomain isolation", () => {
  it("selects exact hosts and preserves full-platform and HR deployments", () => {
    expect(resolveHostProductScope("PAYROLL.FISCALSTACK.CO.ZW.")).toBe("hr");
    expect(resolveHostProductScope("busticketing.fiscalstack.co.zw")).toBe("bus");
    expect(resolveHostProductScope("fiscalstack.co.zw")).toBe("full");
    expect(resolveHostProductScope("payroll.fiscalstack.co.zw.evil.test")).toBe("full");
    expect(resolveHostProductScope("localhost", "hr")).toBe("hr");
  });
  it("keeps module routes isolated, including deep links and trailing slashes", () => {
    for (const scope of ["hr", "bus"] as const) {
      for (const path of ["/pos", "/dashboard", "/manufacturing/boms", "/accounting", "/approvals", "/super-admin"]) expect(isProductSurfacePath(scope, path)).toBe(false);
      for (const path of ["/auth", "/onboarding", "/profile", "/settings?tab=profile", "/reset-password?token=test"]) expect(isProductSurfacePath(scope, path)).toBe(true);
    }
    expect(isProductSurfacePath("hr", "/hr/payroll/?period=2026-12")).toBe(true);
    expect(isProductSurfacePath("hr", "/bus/dashboard")).toBe(false);
    expect(isProductSurfacePath("bus", "/hr")).toBe(false);
    expect(isProductSurfacePath("bus", "/bus/trips/123")).toBe(true);
    expect(isProductSurfacePath("bus", "/business")).toBe(false);
    expect(isProductSurfacePath("full", "/pos")).toBe(true);
  });
  it("prevents settings from exposing other modules", () => {
    for (const scope of ["hr", "bus"] as const) {
      for (const tab of ["app-mode", "features", "inventory", "pos", "restaurant", "accounting"]) expect(isProductSettingsTab(scope, tab)).toBe(false);
      expect(isProductSettingsTab(scope, "profile")).toBe(true);
    }
    expect(isProductSettingsTab("hr", "banking")).toBe(true);
    expect(isProductSettingsTab("hr", "bus-ticketing")).toBe(false);
    expect(isProductSettingsTab("bus", "bus-ticketing")).toBe(true);
  });
});
