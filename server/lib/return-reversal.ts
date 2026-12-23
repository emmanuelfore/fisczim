import { and, eq } from "drizzle-orm";
import { inventoryLocations, inventoryTransactions, journalEntries, ledgerEntries, products,
  purchaseReturns, purchaseReturnItems, supplierInvoices } from "../../shared/schema.js";
import { db } from "../db.js";
import { storage } from "../storage.js";
import { adjustLocationStock } from "./location-stock.js";

export async function reverseReturn(companyId: number, id: number, userId: string, reason: string) {
  return db.transaction(async tx => {
    const [doc] = await tx.select().from(purchaseReturns).where(and(
      eq(purchaseReturns.companyId, companyId), eq(purchaseReturns.id, id))).for("update");
    if (!doc || !["SHIPPED","COMPLETED"].includes(doc.status)) throw new Error("Return is not reversible");
    if (doc.createdBy === userId) throw new Error("Another reviewer must reverse the return");
    const sources: [string, number][] = [["PurchaseReturn", id]];
    if (doc.status === "COMPLETED") {
      const credits = await tx.select().from(supplierInvoices).where(and(
        eq(supplierInvoices.companyId, companyId), eq(supplierInvoices.supplierId, doc.supplierId),
        eq(supplierInvoices.transactionType, "CreditNote"),
        eq(supplierInvoices.invoiceNumber, "CN-PR-" + doc.returnNumber))).for("update");
      const credit = credits[0];
      if (credits.length !== 1 || credit.status !== "unpaid" || Number(credit.paidAmount) !== 0)
        throw new Error("Reconcile missing or applied supplier credit before reversal");
      sources.push(["SupplierInvoice", credit.id]);
      await tx.update(supplierInvoices).set({status: "cancelled"}).where(eq(supplierInvoices.id, credit.id));
    }
    const reversals: number[] = [];
    for (const [type, sourceId] of sources) {
      const originals = await tx.select().from(journalEntries).where(and(
        eq(journalEntries.companyId, companyId), eq(journalEntries.referenceType, type),
        eq(journalEntries.referenceId, String(sourceId)), eq(journalEntries.status, "POSTED"))).for("update");
      if (originals.length !== 1) throw new Error("Reconcile missing or ambiguous return journals");
      const original = originals[0];
      const prior = await tx.select().from(journalEntries).where(eq(journalEntries.reversalOfJournalEntryId, original.id));
      if (prior.length) throw new Error("Journal already reversed");
      const entries = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.journalEntryId, original.id));
      const reversal = await storage.postToLedger(companyId, {
        entryDate: new Date(), description: "Reverse return " + doc.returnNumber + " — " + reason,
        referenceType: "PURCHASE_RETURN_REVERSAL", referenceId: String(id), createdBy: userId,
        postingKey: "return-reversal:" + original.id,
        lines: entries.map(line => ({
          accountId: line.accountId, type: line.type === "DEBIT" ? "CREDIT" as const : "DEBIT" as const,
          amount: Number(line.amount), currency: line.currency || undefined, exchangeRate: Number(line.exchangeRate),
          branchId: line.branchId, departmentId: line.departmentId, costCenterId: line.costCenterId, segmentId: line.segmentId,
        })),
      }, tx);
      await tx.update(journalEntries).set({reversalOfJournalEntryId: original.id}).where(eq(journalEntries.id, reversal.id));
      await tx.update(journalEntries).set({status: "REVERSED"}).where(eq(journalEntries.id, original.id));
      reversals.push(reversal.id);
    }
    // Restore only quantities with matching shipment evidence, into the original warehouse.
    const items = await tx.select().from(purchaseReturnItems).where(eq(purchaseReturnItems.purchaseReturnId, id));
    const shipments = await tx.select().from(inventoryTransactions).where(and(
      eq(inventoryTransactions.companyId, companyId), eq(inventoryTransactions.referenceType, "PURCHASE_RETURN"),
      eq(inventoryTransactions.referenceId, String(id))));
    if (!items.length || shipments.length !== items.length) throw new Error("Reconcile unlinked stock movements");
    for (const item of items) {
      const qty = Number(item.quantity);
      const index = shipments.findIndex(m => m.productId === item.productId && Number(m.quantity) === -qty &&
        Number(m.unitCost) === Number(item.unitCost));
      if (index < 0 || !item.productId || qty <= 0) throw new Error("Shipment differs from return");
      const [move] = shipments.splice(index, 1);
      const [location] = await tx.select().from(inventoryLocations).where(and(
        eq(inventoryLocations.id, move.locationId!), eq(inventoryLocations.companyId, companyId), eq(inventoryLocations.isActive, true)));
      const [product] = await tx.select().from(products).where(and(
        eq(products.companyId, companyId), eq(products.id, item.productId))).for("update");
      if (!location || !product) throw new Error("Check shipment product and warehouse");
      await tx.insert(inventoryTransactions).values({
        companyId, productId: product.id, branchId: location.branchId, locationId: location.id,
        type: "STOCK_IN", quantity: item.quantity, remainingQuantity: item.quantity,
        unitCost: move.unitCost, totalCost: move.totalCost, createdBy: userId,
        referenceType: "PURCHASE_RETURN_REVERSAL", referenceId: String(id), notes: reason,
      });
      await adjustLocationStock(tx, product.id, qty, location);
    }
    await tx.update(purchaseReturns).set({status: "CANCELLED", updatedAt: new Date()}).where(eq(purchaseReturns.id, id));
    return {id, reversals};
  });
}
