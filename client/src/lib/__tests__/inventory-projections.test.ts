import { describe, it, expect } from "vitest";
import { projectInventory } from "../inventory-projections";
import { getWorkspacePage, workspaceSections } from "../workspace-navigation";
const stock = [{ productId: 1, name: "Widget", sku: "W", stockLevel: "10" }];
describe("inventory reports", () => {
  it("keeps every report in the same navigation group on direct entry", () => {
    for (const [, href] of workspaceSections.inventoryReports.pages) {
      expect(getWorkspacePage(href)?.section).toBe("inventoryReports");
    }
  });
  it("projects invoice sales across inclusive calendar days, excluding other movements", () => {
    const movement = { productId: 1, referenceType: "INVOICE", type: "STOCK_OUT", quantity: "-20", createdAt: "2026-12-02T12:00:00" };
    const rows = projectInventory(stock, [movement, { ...movement, referenceType: "TRANSFER", quantity: "-100" }, { ...movement, createdAt: "2026-11-01" }, { ...movement, type: "STOCK_IN", quantity: "5" }], "2026-12-01", "2026-12-10", 30);
    expect(rows[0]).toMatchObject({ unitsSold: 20, daily: 2, projected: 60, cover: 5, replenish: 50 });
  });
  it("does not invent demand when no sales exist and rejects inverted dates", () => {
    expect(projectInventory(stock, [], "2026-12-01", "2026-12-10", 30)[0]).toMatchObject({ projected: 0, cover: "No sales history", replenish: 0 });
    expect(projectInventory(stock, [], "2026-12-10", "2026-12-01", 30)).toEqual([]);
  });
});
