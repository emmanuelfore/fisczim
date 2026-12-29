import {
  branches,
  branchStocks,
  inventoryLocations,
  inventoryLocationStocks,
  products,
} from "@shared/schema";
import { and, eq, inArray, sql } from "drizzle-orm";

export async function ensureCompanyInventoryLocations(tx: any, companyId: number) {
  const readLocations = () => tx
    .select()
    .from(inventoryLocations)
    .where(eq(inventoryLocations.companyId, companyId));
  const hasWarehouse = (rows: { type: string; branchId: number | null }[]) =>
    rows.some((location) => location.type === "WAREHOUSE" && !location.branchId);
  let existing = await readLocations();
  if (!hasWarehouse(existing)) {
    // Two people adding a new company's first goods get here together; the second one waits
    // for the first and uses its warehouse. Some databases have no unique rule to rely on.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${companyId}, hashtext('inventory_locations'))`);
    existing = await readLocations();
  }
  if (!hasWarehouse(existing)) {
    await tx
      .insert(inventoryLocations)
      .values({
        companyId,
        type: "WAREHOUSE",
        name: "Main Warehouse",
        code: "MAIN-WAREHOUSE",
        isDefaultReceiving: true,
        isDefaultDispatch: true,
        isActive: true,
      })
      .onConflictDoNothing();
  }

  const companyBranches = await tx
    .select()
    .from(branches)
    .where(eq(branches.companyId, companyId));
  const existingBranchLocationIds = new Set(
    existing
      .filter((location: { branchId: number | null }) => location.branchId)
      .map((location: { branchId: number }) => Number(location.branchId)),
  );
  for (const branch of companyBranches) {
    if (existingBranchLocationIds.has(branch.id)) continue;
    await tx
      .insert(inventoryLocations)
      .values({
        companyId,
        type: "BRANCH",
        name: branch.name,
        code: branch.code || `BRANCH-${branch.id}`,
        address: branch.address || null,
        branchId: branch.id,
        isActive: branch.isActive ?? true,
      })
      .onConflictDoNothing();
  }

  const locations = await tx
    .select()
    .from(inventoryLocations)
    .where(eq(inventoryLocations.companyId, companyId));
  // The code can also belong to some other location. Stock must not go there unnoticed.
  const missing = companyBranches.find((branch: { id: number }) =>
    !locations.some((location: { branchId: number | null }) => location.branchId === branch.id));
  if (missing) {
    throw Object.assign(new Error(`Another stock location already uses the code of branch "${missing.name}". Change one of the codes.`), { statusCode: 409 });
  }
  return locations;
}

export async function resolveReceivingLocation(
  tx: any,
  companyId: number,
  branchId?: number | null,
) {
  const locations = await ensureCompanyInventoryLocations(tx, companyId);

  if (branchId) {
    const branchLocation = locations.find(
      (location: { branchId: number | null }) => location.branchId === branchId,
    );
    if (branchLocation) return branchLocation;
  }

  const defaultReceiving = locations.find(
    (location: { isDefaultReceiving: boolean | null }) => location.isDefaultReceiving,
  );
  if (defaultReceiving) return defaultReceiving;

  const warehouse = locations.find(
    (location: { type: string; branchId: number | null }) =>
      location.type === "WAREHOUSE" && !location.branchId,
  );
  if (warehouse) return warehouse;

  throw new Error("No default inventory location or warehouse found for this company.");
}

async function recalculateProductStockLevels(
  tx: any,
  productId: number,
  companyId: number,
  branchId?: number | null,
) {
  if (branchId) {
    const branchLocations = await tx
      .select({ id: inventoryLocations.id })
      .from(inventoryLocations)
      .where(eq(inventoryLocations.branchId, branchId));

    const locationIds = branchLocations.map((location: { id: number }) => location.id);
    let totalBranchStock = 0;
    if (locationIds.length > 0) {
      const [sumRow] = await tx
        .select({
          total: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric), 0)`,
        })
        .from(inventoryLocationStocks)
        .where(
          and(
            inArray(inventoryLocationStocks.locationId, locationIds),
            eq(inventoryLocationStocks.productId, productId),
          ),
        );
      totalBranchStock = Number(sumRow?.total || 0);
    }

    const [branchStock] = await tx
      .select()
      .from(branchStocks)
      .where(and(eq(branchStocks.branchId, branchId), eq(branchStocks.productId, productId)))
      .limit(1);

    if (branchStock) {
      await tx
        .update(branchStocks)
        .set({ stockLevel: totalBranchStock.toString() })
        .where(eq(branchStocks.id, branchStock.id));
    } else {
      await tx.insert(branchStocks).values({
        branchId,
        productId,
        stockLevel: totalBranchStock.toString(),
      });
    }
  }

  const companyLocations = await tx
    .select({ id: inventoryLocations.id })
    .from(inventoryLocations)
    .where(eq(inventoryLocations.companyId, companyId));

  const companyLocIds = companyLocations.map((location: { id: number }) => location.id);
  let totalCompanyStock = 0;
  if (companyLocIds.length > 0) {
    const [sumRow] = await tx
      .select({
        total: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric), 0)`,
      })
      .from(inventoryLocationStocks)
      .where(
        and(
          inArray(inventoryLocationStocks.locationId, companyLocIds),
          eq(inventoryLocationStocks.productId, productId),
        ),
      );
    totalCompanyStock = Number(sumRow?.total || 0);
  }

  await tx
    .update(products)
    .set({ stockLevel: totalCompanyStock.toString() })
    .where(eq(products.id, productId));

  return totalCompanyStock;
}

/**
 * Holds the products until the transaction ends, so two stock movements on one product
 * follow each other instead of both starting from the same level. Always taken in id order:
 * documents that share products then queue up rather than block each other.
 */
export async function lockProducts(tx: any, companyId: number, productIds: Iterable<number | null | undefined>): Promise<number[]> {
  const ids = Array.from(new Set(Array.from(productIds, Number))).filter((id) => Number.isInteger(id) && id > 0).sort((a, b) => a - b);
  if (!ids.length) return [];
  const rows = await tx.select({ id: products.id }).from(products)
    .where(and(eq(products.companyId, companyId), inArray(products.id, ids)))
    .orderBy(products.id)
    .for("no key update");
  return (rows as { id: number }[]).map((row) => row.id);
}

/**
 * For stock changes that have already updated the product's own total: brings the location along,
 * so that the next sale, which adds the locations up again, does not undo the change.
 * A product with no stock record at the location starts from `before`.
 * The caller holds the product (lockProducts), so nobody else adds its record meanwhile.
 */
export async function followLocationStock(
  tx: any,
  productId: number,
  quantityDelta: number,
  before: number,
  location: { id: number },
) {
  const [record] = await tx.select({ id: inventoryLocationStocks.id }).from(inventoryLocationStocks)
    .where(and(eq(inventoryLocationStocks.locationId, location.id), eq(inventoryLocationStocks.productId, productId)))
    .orderBy(inventoryLocationStocks.id)
    .limit(1);
  if (!record) {
    const started = (before + quantityDelta).toString();
    await tx.insert(inventoryLocationStocks)
      .values({ locationId: location.id, productId, stockLevel: started, reservedQuantity: "0", availableQuantity: started });
    return;
  }
  await tx.update(inventoryLocationStocks)
    .set({
      stockLevel: sql`${inventoryLocationStocks.stockLevel} + ${quantityDelta}::numeric`,
      availableQuantity: sql`${inventoryLocationStocks.stockLevel} + ${quantityDelta}::numeric - ${inventoryLocationStocks.reservedQuantity}`,
      updatedAt: new Date(),
    })
    .where(eq(inventoryLocationStocks.id, record.id));
}

export async function adjustLocationStock(
  tx: any,
  productId: number,
  quantityDelta: number,
  location: { id: number; companyId: number; branchId?: number | null; type?: string },
) {
  await lockProducts(tx, location.companyId, [productId]);
  const [stock] = await tx
    .select()
    .from(inventoryLocationStocks)
    .where(
      and(
        eq(inventoryLocationStocks.locationId, location.id),
        eq(inventoryLocationStocks.productId, productId),
      ),
    )
    .limit(1);

  const next = Number(stock?.stockLevel || 0) + quantityDelta;
  const nextText = next.toString();

  if (stock) {
    await tx
      .update(inventoryLocationStocks)
      .set({
        stockLevel: nextText,
        availableQuantity: nextText,
        updatedAt: new Date(),
      })
      .where(eq(inventoryLocationStocks.id, stock.id));
  } else {
    await tx.insert(inventoryLocationStocks).values({
      locationId: location.id,
      productId,
      stockLevel: nextText,
      reservedQuantity: "0",
      availableQuantity: nextText,
    });
  }

  return recalculateProductStockLevels(
    tx,
    productId,
    location.companyId,
    location.branchId ?? null,
  );
}
