import { db } from "../db";
import { lockProducts } from "./location-stock";
import { 
    inventoryTransactions, 
    inventoryCostComponents, 
    products, 
    companies,
    landedCostAllocations,
    landedCostDocuments
} from "@shared/schema";
import { eq, and, sql, desc, asc } from "drizzle-orm";

export type CostComponentType = 'BASE' | 'FREIGHT' | 'DUTY' | 'INSURANCE' | 'ADJUSTMENT';
export type ConsumedLayer = {
    transactionId: number;
    quantity: number;
    unitCost: number;
    totalCost: number;
};

/** Weighted average unit cost for the remaining positive inventory layers. */
export function averageUnitCost(totalQuantity: number, totalCost: number): number {
    return totalQuantity > 0 ? totalCost / totalQuantity : 0;
}

/** Cost assigned to an issue quantity not covered by positive stock layers. */
export function uncoveredStockCost(quantity: number, unitCost: number): number {
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost < 0) return 0;
    return Math.round(quantity * unitCost * 100) / 100;
}

export function assertSaleStockAvailability(
    available: number,
    requested: number,
    allowNegativeStock: boolean,
    productName: string,
): void {
    if (allowNegativeStock || requested <= available + 0.000001) return;
    throw Object.assign(
        new Error(`Insufficient stock for ${productName}. Available: ${available}; requested: ${requested}. Enable negative stock sales in Settings > Inventory to allow this sale.`),
        { statusCode: 409 },
    );
}

/**
 * Recalculates the Weighted Average Cost (AVCO) for a product in a specific branch.
 * Independent valuation per warehouse as per spec 4.1.
 */
export async function recalculateBranchAVCO(
    productId: number, 
    branchId: number | null | undefined, 
    companyId: number,
    tx?: any
) {
    const activeDb = tx || db;
    
    // Inventory Value = Σ (All Cost Layers Remaining in Stock)
    const result = await activeDb
        .select({
            totalQuantity: sql<number>`SUM(remaining_quantity)`,
            totalCost: sql<number>`SUM(remaining_quantity * unit_cost)`,
        })
        .from(inventoryTransactions)
        .where(
            and(
                eq(inventoryTransactions.productId, productId),
                eq(inventoryTransactions.companyId, companyId),
                branchId === undefined
                    ? sql`TRUE`
                    : branchId === null
                        ? sql`branch_id IS NULL`
                        : eq(inventoryTransactions.branchId, branchId),
                sql`remaining_quantity > 0`,
                sql`type IN ('STOCK_IN', 'ADJUSTMENT', 'CORRECTION')`
            )
        );

    const { totalQuantity, totalCost } = result[0];
    const avgCost = averageUnitCost(Number(totalQuantity || 0), Number(totalCost || 0));

    // We might want to store this somewhere, or just return it.
    // The spec says costPrice on product is updated.
    // If we have independent valuation per branch, we might need branch_stocks.cost_price.
    
    return { avgCost, totalQuantity, totalCost };
}

/** Company-wide product cost used by the product master and total stock reports. */
export function recalculateCompanyAVCO(productId: number, companyId: number, tx?: any) {
    return recalculateBranchAVCO(productId, undefined, companyId, tx);
}

/**
 * Creates a new cost layer for an inventory transaction.
 */
export async function createCostLayer(
    transactionId: number,
    components: Array<{
        type: CostComponentType;
        unitCost: number;
        totalCost: number;
        currency?: string;
        exchangeRate?: number;
    }>,
    tx?: any
) {
    const activeDb = tx || db;
    
    const values = components.map(c => ({
        inventoryTransactionId: transactionId,
        type: c.type,
        unitCost: c.unitCost.toString(),
        totalCost: c.totalCost.toString(),
        currency: c.currency || 'USD',
        exchangeRate: (c.exchangeRate || 1).toString(),
    }));

    await activeDb.insert(inventoryCostComponents).values(values);
}

/**
 * Consumes inventory units from available layers based on the company's valuation method.
 */
export async function consumeInventory(
    productId: number,
    branchId: number | null,
    quantityToConsume: number,
    companyId: number,
    method: 'FIFO' | 'LIFO' | 'AVCO',
    tx?: any
) {
    const activeDb = tx || db;
    const order = method === 'LIFO' ? desc : asc;
    // Two sales must not both draw on the same remaining layer.
    if (tx) await lockProducts(tx, companyId, [productId]);

    // For AVCO, we still consume units from layers, but the COST used for COGS 
    // is the current average cost at the time of sale.
    let unitCostForCogs: number | null = null;
    if (method === 'AVCO') {
        const { avgCost } = await recalculateBranchAVCO(productId, branchId, companyId, activeDb);
        unitCostForCogs = avgCost;
    }

    const layers = await activeDb
        .select()
        .from(inventoryTransactions)
        .where(
            and(
                eq(inventoryTransactions.productId, productId),
                eq(inventoryTransactions.companyId, companyId),
                branchId ? eq(inventoryTransactions.branchId, branchId) : sql`branch_id IS NULL`,
                sql`remaining_quantity > 0`,
                sql`type IN ('STOCK_IN', 'ADJUSTMENT', 'CORRECTION')`
            )
        )
        .orderBy(order(inventoryTransactions.createdAt));

    let remainingToConsume = quantityToConsume;
    let totalCogs = 0;
    const consumedLayers: ConsumedLayer[] = [];

    for (const layer of layers) {
        if (remainingToConsume <= 0) break;

        const available = Number(layer.remainingQuantity);
        const take = Math.min(available, remainingToConsume);
        
        // If AVCO, use the calculated avgCost. If FIFO/LIFO, use the layer's specific unit cost.
        const costPerUnit = unitCostForCogs !== null ? unitCostForCogs : Number(layer.unitCost);
        
        totalCogs = Math.round((totalCogs + take * costPerUnit) * 100) / 100;
        remainingToConsume -= take;
        consumedLayers.push({
            transactionId: layer.id,
            quantity: take,
            unitCost: costPerUnit,
            totalCost: Math.round(take * costPerUnit * 100) / 100,
        });

        await activeDb
            .update(inventoryTransactions)
            .set({ remainingQuantity: (available - take).toFixed(2) })
            .where(eq(inventoryTransactions.id, layer.id));
    }

    if (remainingToConsume > 0) {
        // WAC uses the current positive-layer average. If no positive layer
        // exists, use the saved item cost so the sale still receives full COGS.
        let shortfallUnitCost = unitCostForCogs;
        if (shortfallUnitCost === null || shortfallUnitCost === 0) {
            const [product] = await activeDb
                .select({ costPrice: products.costPrice })
                .from(products)
                .where(and(eq(products.id, productId), eq(products.companyId, companyId)))
                .limit(1);
            shortfallUnitCost = Number(product?.costPrice || 0);
        }
        totalCogs = Math.round((totalCogs + uncoveredStockCost(remainingToConsume, shortfallUnitCost)) * 100) / 100;
    }

    return {
        totalCogs,
        consumedLayers,
        fullyConsumed: remainingToConsume === 0,
        unmetQuantity: remainingToConsume
    };
}
