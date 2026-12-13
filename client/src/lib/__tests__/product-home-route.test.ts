import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
async function homeFor(host: string) {
  vi.stubGlobal("window", { location: { hostname: host } });
  vi.stubGlobal("localStorage", { getItem: () => "1" });
  return (await import("../company-home-route")).getCompanyHomeRoute;
}
describe("product login destinations", () => {
  it("routes HR cashiers and bus-configured companies to HR", async () => {
    const home = await homeFor("payroll.fiscalstack.co.zw");
    expect(home([{ id: 1, role: "cashier", appMode: "bus_ticketing" }])).toBe("/hr");
    expect(home([{ id: 1 }], { isSuperAdmin: true })).toBe("/hr");
    expect(home([])).toBe("/onboarding");
  });
  it("routes bus cashiers to ticketing", async () => {
    const home = await homeFor("busticketing.fiscalstack.co.zw");
    expect(home([{ id: 1, role: "cashier", appMode: "pos" }])).toBe("/bus/dashboard");
    expect(home([])).toBe("/onboarding");
  });
  it("preserves existing main-platform destinations", async () => {
    const home = await homeFor("fiscalstack.co.zw");
    expect(home([{ id: 1, role: "cashier" }])).toBe("/pos");
    expect(home([{ id: 1, role: "owner" }])).toBe("/dashboard");
    expect(home([{ id: 1, role: "owner", appMode: "bus_ticketing" }])).toBe("/bus/dashboard");
  });
});
