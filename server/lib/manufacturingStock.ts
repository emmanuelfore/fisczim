import { and, eq, sql } from "drizzle-orm";
import { products, inventoryTransactions, inventoryLocations, inventoryLocationStocks, branchStocks } from "../../shared/schema.js";

// Caller owns the transaction: ledger and stock balances must commit together.
export async function postManufacturingStock(tx: any, movement: {
  companyId: number; productionRunId: number; productId: number;
  quantity: number; locationId?: number | null; userId?: string | null; unitCost?: number;
}) {
  if (!Number.isFinite(movement.quantity)) throw new Error("Invalid stock quantity");
  if (movement.quantity === 0) return;
  const [product] = await tx.select().from(products).where(and(
    eq(products.id, movement.productId), eq(products.companyId, movement.companyId))).for("update");
  if (!product) throw new Error("Product does not belong to this company");
  let location: any = null;
  if (movement.locationId) {
    [location] = await tx.select().from(inventoryLocations).where(and(
      eq(inventoryLocations.id, movement.locationId), eq(inventoryLocations.companyId, movement.companyId)));
    if (!location) throw new Error("Location does not belong to this company");
  }
  const quantity = movement.quantity.toString();
  await tx.insert(inventoryTransactions).values({
    companyId: movement.companyId, productId: movement.productId,
    branchId: location?.branchId ?? null, locationId: location?.id ?? null,
    type: movement.quantity > 0 ? "STOCK_IN" : "STOCK_OUT", quantity,
    unitCost: String(movement.unitCost ?? Number(product.costPrice || 0)),
    totalCost: (Math.abs(movement.quantity) * (movement.unitCost ?? Number(product.costPrice || 0))).toFixed(2),
    remainingQuantity: movement.quantity > 0 ? quantity : "0",
    referenceType: "MANUFACTURING", referenceId: String(movement.productionRunId),
    createdBy: movement.userId || null,
    notes: `Production run #${movement.productionRunId}`,
  });
  if (location) {
    await tx.insert(inventoryLocationStocks).values({
      locationId: location.id, productId: product.id, stockLevel: quantity,
      availableQuantity: quantity, reservedQuantity: "0",
    }).onConflictDoUpdate({
      target: [inventoryLocationStocks.locationId, inventoryLocationStocks.productId],
      set: {
        stockLevel: sql`${inventoryLocationStocks.stockLevel} + ${quantity}::numeric`,
        availableQuantity: sql`${inventoryLocationStocks.stockLevel} + ${quantity}::numeric - ${inventoryLocationStocks.reservedQuantity}`,
        updatedAt: new Date(),
      },
    });
    if (location.branchId) {
      await tx.insert(branchStocks).values({ branchId: location.branchId, productId: product.id, stockLevel: quantity })
        .onConflictDoUpdate({ target: [branchStocks.branchId, branchStocks.productId],
          set: { stockLevel: sql`${branchStocks.stockLevel} + ${quantity}::numeric` } });
    }
  }
  await tx.update(products).set({ stockLevel: sql`coalesce(${products.stockLevel}, 0) + ${quantity}::numeric` })
    .where(eq(products.id, product.id));
}
