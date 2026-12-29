import { describe, it, expect, vi } from "vitest";
import { postManufacturingStock } from "../lib/manufacturingStock.js";
import { inventoryTransactions, inventoryLocationStocks, branchStocks } from "../../shared/schema.js";
import { bomSchema } from "../../shared/manufacturing.js";

function transaction(product: any = { id: 3, costPrice: "5" }, location: any = { id: 8, branchId: 2 }, stockRecord: any = null) {
  const writes: { table: any; value: any }[] = [];
  let selects = 0;
  const tx = {
    select: vi.fn(() => ({ from: () => ({ where: () => {
      // In order: the product, the location, then its stock record.
      const rows = [product, location, stockRecord][selects++] ? [[product, location, stockRecord][selects - 1]] : [];
      return Object.assign(Promise.resolve(rows), { for: () => Promise.resolve(rows), orderBy: () => ({ limit: () => Promise.resolve(rows) }) });
    } }) })),
    insert: vi.fn((table: any) => ({ values: (value: any) => {
      writes.push({ table, value });
      return Object.assign(Promise.resolve(), { onConflictDoUpdate: vi.fn().mockResolvedValue(undefined) });
    } })),
    update: vi.fn(() => ({ set: () => ({ where: vi.fn().mockResolvedValue(undefined) }) })),
  };
  return { tx, writes };
}
const movement = { companyId: 1, productionRunId: 12, productId: 3, quantity: -6, locationId: 8 };

describe("manufacturing inventory postings", () => {
  it.each([-6, 10])("posts signed quantity %s to the ledger and location/branch balances", async quantity => {
    const { tx, writes } = transaction();
    await postManufacturingStock(tx, { ...movement, quantity });
    expect(writes.find(w => w.table === inventoryTransactions)?.value).toMatchObject({
      quantity: String(quantity), type: quantity > 0 ? "STOCK_IN" : "STOCK_OUT",
      referenceType: "MANUFACTURING", referenceId: "12", branchId: 2, locationId: 8,
    });
    expect(writes.find(w => w.table === inventoryLocationStocks)?.value.stockLevel).toBe(String(quantity));
    expect(writes.find(w => w.table === branchStocks)?.value.stockLevel).toBe(String(quantity));
    expect(tx.update).toHaveBeenCalledOnce();
  });
  it("adds to a stock record that is already there instead of making a second one", async () => {
    const { tx, writes } = transaction(undefined, undefined, { id: 5 });
    await postManufacturingStock(tx, movement);
    expect(writes.some(w => w.table === inventoryLocationStocks)).toBe(false);
    expect(tx.update).toHaveBeenCalledWith(inventoryLocationStocks);
  });
  it("posts to the ledger even without a warehouse", async () => {
    const { tx, writes } = transaction();
    await postManufacturingStock(tx, { ...movement, locationId: null });
    expect(writes).toHaveLength(1);
    expect(writes[0].value).toMatchObject({ quantity: "-6", locationId: null });
  });
  it.each(["product", "location"])("rejects a foreign or missing %s before writing", async missing => {
    const { tx, writes } = transaction(missing === "product" ? null : { id: 3 }, missing === "location" ? null : { id: 8 });
    await expect(postManufacturingStock(tx, movement)).rejects.toThrow("does not belong");
    expect(writes).toHaveLength(0);
  });
});

describe("BOM validation", () => {
  const bom = { name: "Chair", productId: 1, lines: [{ componentProductId: 2, quantity: 3, unitOfMeasure: "pcs" }] };
  it("preserves line types and scrap on edit", () => {
    expect(bomSchema.parse({ ...bom, lines: [{ ...bom.lines[0], type: "BY_PRODUCT", scrapPercentage: 5 }] }).lines[0])
      .toMatchObject({ type: "BY_PRODUCT", scrapPercentage: 5 });
  });
  it("rejects empty recipes, self-reference, and invalid quantities", () => {
    expect(bomSchema.safeParse({ ...bom, lines: [] }).success).toBe(false);
    for (const line of [{ componentProductId: 1 }, { quantity: 0 }, { quantity: Infinity }, { scrapPercentage: 101 }]) {
      expect(bomSchema.safeParse({ ...bom, lines: [{ ...bom.lines[0], ...line }] }).success).toBe(false);
    }
  });
});
