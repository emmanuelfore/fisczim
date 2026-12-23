import { Router } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import {
  companies,
  consignmentPurchaseOrders,
  consignments,
  freightForwarders,
  insertConsignmentSchema,
  insertFreightForwarderSchema,
  inventoryLocations,
  purchaseOrderItems,
  purchaseOrders,
  suppliers,
} from "../../shared/schema.js";
import { APPROVAL_TYPES } from "../../shared/permissions.js";
import { resolveActionAccess } from "../lib/approval-policies.js";
import { documentRate } from "../lib/document-rate.js";
import { recordBatchStockIn } from "../lib/inventory.js";

class RequestError extends Error {
  constructor(message: string, public statusCode = 400) {
    super(message);
  }
}

const day = z.coerce.date().nullish();
const money = z.union([z.string(), z.number()]).transform(String)
  .refine((value) => value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0, "Enter an amount of zero or more");

const consignmentFields = insertConsignmentSchema.omit({ companyId: true }).extend({
  dispatchDate: day,
  expectedArrivalDate: day,
  actualArrivalDate: day,
  shippingCost: money.optional(),
  insuranceCost: money.optional(),
  customsDuty: money.optional(),
  handlingCharges: money.optional(),
  purchaseOrderIds: z.array(z.number().int().positive()).max(200).optional(),
});

const receiptSchema = z.object({
  destinationLocationId: z.number().int().positive(),
  items: z.array(z.object({
    purchaseOrderItemId: z.number().int().positive(),
    receivedQuantity: z.number().finite().positive(),
  })).max(2000).default([]),
});

function respond(res: any, error: any, fallback: string) {
  if (error instanceof z.ZodError) {
    const text = error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", ");
    return res.status(400).json({ error: text, message: text });
  }
  const status = error?.statusCode;
  if (status && status < 500) return res.status(status).json({ error: error.message, message: error.message });
  console.error("[freight]", error);
  return res.status(500).json({ error: fallback, message: fallback });
}

/** Every record a consignment points at must belong to the same company. */
async function assertOwned(tx: any, companyId: number, refs: {
  forwarderId?: number | null; supplierId?: number | null;
  destinationLocationId?: number | null; purchaseOrderIds?: number[];
}) {
  const check = async (table: any, ids: number[], label: string) => {
    const wanted = Array.from(new Set(ids));
    if (!wanted.length) return;
    const found = await tx.select({ id: table.id }).from(table)
      .where(and(inArray(table.id, wanted), eq(table.companyId, companyId)));
    if (found.length !== wanted.length) throw new RequestError(`${label} not found for this company`, 404);
  };
  await check(freightForwarders, refs.forwarderId ? [refs.forwarderId] : [], "Freight forwarder");
  await check(suppliers, refs.supplierId ? [refs.supplierId] : [], "Supplier");
  await check(inventoryLocations, refs.destinationLocationId ? [refs.destinationLocationId] : [], "Destination warehouse");
  await check(purchaseOrders, refs.purchaseOrderIds ?? [], "Purchase order");
}

// The guard must verify that the caller belongs to the company in the path, not only
// that they are signed in.
export function createFreightRouter(requireCompanyAccess: any) {
  const router = Router();

  router.get("/companies/:companyId/freight/forwarders", requireCompanyAccess, async (req: any, res) => {
    try {
      const forwarders = await db
        .select()
        .from(freightForwarders)
        .where(and(
          eq(freightForwarders.companyId, Number(req.params.companyId)),
          eq(freightForwarders.isActive, true),
        ))
        .orderBy(freightForwarders.name);
      res.json(forwarders);
    } catch (error) {
      respond(res, error, "Failed to fetch freight forwarders");
    }
  });

  router.post("/companies/:companyId/freight/forwarders", requireCompanyAccess, async (req: any, res) => {
    try {
      const data = insertFreightForwarderSchema.parse({ ...req.body, companyId: Number(req.params.companyId) });
      const [forwarder] = await db.insert(freightForwarders).values(data).returning();
      res.status(201).json(forwarder);
    } catch (error) {
      respond(res, error, "Failed to create freight forwarder");
    }
  });

  router.get("/companies/:companyId/freight/consignments", requireCompanyAccess, async (req: any, res) => {
    try {
      const records = await db.query.consignments.findMany({
        where: eq(consignments.companyId, Number(req.params.companyId)),
        orderBy: (table, { desc }) => [desc(table.createdAt)],
        with: {
          forwarder: true,
          supplier: true,
          destination: true,
          // The receiving screen counts goods line by line.
          purchaseOrders: { with: { purchaseOrder: { with: { items: { with: { product: true } } } } } },
        },
      });
      res.json(records);
    } catch (error) {
      respond(res, error, "Failed to fetch consignments");
    }
  });

  router.post("/companies/:companyId/freight/consignments", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const { purchaseOrderIds = [], ...data } = consignmentFields.parse(req.body);
      if (data.status === "RECEIVED") throw new RequestError("Use Freight Receiving to receive a consignment");
      const consignment = await db.transaction(async (tx) => {
        await assertOwned(tx, companyId, { ...data, purchaseOrderIds });
        const [created] = await tx.insert(consignments).values({ ...data, companyId }).returning();
        if (purchaseOrderIds.length) {
          await tx.insert(consignmentPurchaseOrders)
            .values(Array.from(new Set(purchaseOrderIds)).map((purchaseOrderId) => ({ consignmentId: created.id, purchaseOrderId })));
        }
        return created;
      });
      res.status(201).json(consignment);
    } catch (error) {
      respond(res, error, "Failed to create consignment");
    }
  });

  router.patch("/companies/:companyId/freight/consignments/:id", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const consignmentId = Number(req.params.id);
      if (!Number.isInteger(consignmentId)) throw new RequestError("Consignment not found", 404);
      const { purchaseOrderIds, ...updates } = consignmentFields.partial().parse(req.body);
      const updated = await db.transaction(async (tx) => {
        const [current] = await tx.select().from(consignments)
          .where(and(eq(consignments.id, consignmentId), eq(consignments.companyId, companyId))).for("update");
        if (!current) throw new RequestError("Consignment not found", 404);
        const received = current.status === "RECEIVED";
        if (!received && updates.status === "RECEIVED") throw new RequestError("Use Freight Receiving to receive a consignment", 409);
        if (received && ((updates.status && updates.status !== "RECEIVED") || purchaseOrderIds)) {
          throw new RequestError("This consignment has already been received", 409);
        }
        await assertOwned(tx, companyId, { ...updates, purchaseOrderIds });
        const [saved] = Object.keys(updates).length
          ? await tx.update(consignments).set(updates).where(eq(consignments.id, current.id)).returning()
          : [current];
        if (purchaseOrderIds) {
          await tx.delete(consignmentPurchaseOrders).where(eq(consignmentPurchaseOrders.consignmentId, current.id));
          if (purchaseOrderIds.length) {
            await tx.insert(consignmentPurchaseOrders)
              .values(Array.from(new Set(purchaseOrderIds)).map((purchaseOrderId) => ({ consignmentId: current.id, purchaseOrderId })));
          }
        }
        return saved;
      });
      res.json(updated);
    } catch (error) {
      respond(res, error, "Failed to update consignment");
    }
  });

  // Receiving goods goes through the same receipt as a goods received voucher, so stock
  // on hand, cost and the ledger all move together with the consignment.
  router.post("/companies/:companyId/freight/consignments/:id/receive", requireCompanyAccess, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const consignmentId = Number(req.params.id);
      if (!Number.isInteger(consignmentId)) throw new RequestError("Consignment not found", 404);
      const { items, destinationLocationId } = receiptSchema.parse(req.body);

      const access = await resolveActionAccess(req.user.id, companyId, APPROVAL_TYPES.GRN_CONFIRM, !!req.user.isSuperAdmin);
      if (!access.allowed) throw new RequestError("You do not have permission to receive goods", 403);
      if (access.requiresApproval && items.length) {
        throw new RequestError("Your goods receipts need approval. Receive these purchase orders with a goods delivery note, which can be sent for approval.", 403);
      }

      await db.transaction(async (tx) => {
        const [consignment] = await tx.select().from(consignments)
          .where(and(eq(consignments.id, consignmentId), eq(consignments.companyId, companyId))).for("update");
        if (!consignment) throw new RequestError("Consignment not found", 404);
        if (["RECEIVED", "CANCELLED"].includes(consignment.status ?? "")) {
          throw new RequestError(`This consignment is already ${consignment.status!.toLowerCase()}`, 409);
        }
        await assertOwned(tx, companyId, { destinationLocationId });

        const wanted = new Map<number, number>();
        for (const item of items) wanted.set(item.purchaseOrderItemId, (wanted.get(item.purchaseOrderItemId) ?? 0) + item.receivedQuantity);
        const lines = wanted.size ? await tx.select({ line: purchaseOrderItems, order: purchaseOrders })
          .from(purchaseOrderItems)
          .innerJoin(purchaseOrders, eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id))
          .innerJoin(consignmentPurchaseOrders, and(
            eq(consignmentPurchaseOrders.purchaseOrderId, purchaseOrders.id),
            eq(consignmentPurchaseOrders.consignmentId, consignmentId),
          ))
          .where(and(inArray(purchaseOrderItems.id, Array.from(wanted.keys())), eq(purchaseOrders.companyId, companyId)))
          .orderBy(purchaseOrders.id, purchaseOrderItems.id) : [];
        if (new Set(lines.map(({ line }) => line.id)).size !== wanted.size) {
          throw new RequestError("One of the items is not on a purchase order of this consignment", 404);
        }

        const [company] = await tx.select({ currency: companies.currency }).from(companies).where(eq(companies.id, companyId));
        for (const orderId of Array.from(new Set(lines.map(({ order }) => order.id)))) {
          const orderLines = lines.filter(({ order }) => order.id === orderId);
          const { order } = orderLines[0];
          if (order.status !== "SENT") throw new RequestError(`Purchase order ${order.poNumber} is ${order.status.toLowerCase()} and cannot be received`, 409);
          // Stock is valued in the company's own currency.
          const rate = order.currency === (company?.currency || "USD") ? 1 : await documentRate(tx, companyId, order.currency);
          await recordBatchStockIn(
            companyId,
            orderLines.map(({ line }) => {
              const quantity = wanted.get(line.id)!;
              const tax = Number(line.taxAmount || 0) * quantity / Number(line.quantity) / rate;
              const net = Number(line.unitCost) / rate - (order.taxInclusive ? tax / quantity : 0);
              return {
                productId: line.productId, description: line.description, accountCode: line.accountCode,
                quantity, unitCost: net, taxAmount: Number(tax.toFixed(2)), isRecoverable: line.isRecoverable !== false,
              };
            }),
            order.supplierId ?? undefined,
            `Consignment ${consignment.referenceNumber}`,
            0,
            "value",
            `CONS-${consignment.id}-${order.poNumber}`,
            req.user.id,
            order.id,
            undefined,
            undefined,
            tx,
            destinationLocationId,
          );
        }

        await tx.update(consignments)
          .set({ status: "RECEIVED", actualArrivalDate: new Date(), destinationLocationId })
          .where(eq(consignments.id, consignmentId));
      });

      res.json({ success: true });
    } catch (error: any) {
      if (/exceeds the remaining quantity/.test(error?.message ?? "")) error.statusCode = 409;
      respond(res, error, "Failed to receive consignment");
    }
  });

  return router;
}
