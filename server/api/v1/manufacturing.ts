import { aggregateMaterialDemand } from "../../../shared/manufacturing-planning.js";
import { bomSchema } from "../../../shared/manufacturing.js";
import { alias } from "drizzle-orm/pg-core";
import { postManufacturingStock } from "../../lib/manufacturingStock.js";
import { Router } from "express";
import { z } from "zod";
import { storage } from "../../storage.js";
import { db } from "../../db.js";
import { eq, and, desc, lte, isNull, or, sql, inArray, gte } from "drizzle-orm";
import {
  billOfMaterials, bomItems, productionRuns, productionRunConsumptions, products,
  manufacturingWorkCenters, manufacturingMachines, manufacturingRoutings,
  manufacturingRoutingOperations, manufacturingMaterialTransactions,
  manufacturingProductionNotes, manufacturingProductionAttachments,
  manufacturingProductionSchedules, manufacturingProductionScheduleLines,
  manufacturingMaterialReservations, manufacturingMrpRuns,
  manufacturingMaterialShortages, manufacturingMrpRecommendations,
  purchaseOrders, purchaseOrderItems, suppliers, stockTransfers, inventoryTransactions,
  timeConfirmations, standardCosts,
  inventoryLocations, inventoryLocationStocks, customerProducts, salesOrders,
  customerStock, goodsIssues, goodsReceipts, companyUsers,
} from "../../../shared/schema.js";
import {
  snapshotPlannedCosts,
  accumulateMaterialCost,
  accumulateLaborCost,
  calculateVariances,
  buildCostSummary,
} from "../../lib/productionCosting.js";
import { userHasPermission } from "../../lib/permissions.js";

const router = Router({ mergeParams: true });

// ==========================================================================
// AUTHZ: company scope + permission enforcement
// ==========================================================================

const MFG_ACCESS_ROLES = new Set(["owner", "admin", "manufacturing"]);

async function getCompanyId(req: any): Promise<number> {
  const raw = (req.params as any).companyId ?? req.apiKeyCompanyId;
  const id = Number(raw);
  if (Number.isNaN(id)) throw new Error("Missing or invalid company context");
  return id;
}

async function resolveMfgRole(req: any, companyId: number): Promise<string | null> {
  if (req.user?.isSuperAdmin) return "owner";
  const userId = req.user?.id;
  if (!userId) return null;
  const [membership] = await db
    .select({ role: companyUsers.role })
    .from(companyUsers)
    .where(and(eq(companyUsers.companyId, companyId), eq(companyUsers.userId, userId)))
    .limit(1);
  return membership?.role || null;
}

router.use(async (req: any, res: any, next: any) => {
  try {
    const companyId = await getCompanyId(req);

    if (req.user?.isApiKey) {
      if (req.apiKeyCompanyId !== companyId) {
        return res.status(403).json({ message: "Forbidden: API key does not belong to this company" });
      }
      return next();
    }

    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized: Authentication required" });
    }

    const hasView = req.user?.isSuperAdmin || await userHasPermission(userId, companyId, "manufacturing.view", false);
    const role = await resolveMfgRole(req, companyId);
    if (!hasView && !(role && MFG_ACCESS_ROLES.has(role))) {
      return res.status(403).json({ message: "Forbidden: Manufacturing access required for this company" });
    }
    (req as any).mfgRole = role;
    next();
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

async function requireMfgWrite(req: any, res: any, next: any, permission: "manufacturing.bom" | "manufacturing.work_orders") {
  try {
    if (req.user?.isApiKey || req.user?.isSuperAdmin) return next();
    const role = (req as any).mfgRole;
    if (role && MFG_ACCESS_ROLES.has(role)) return next();
    const companyId = await getCompanyId(req);
    const hasPerm = await userHasPermission(req.user?.id, companyId, permission, false);
    if (!hasPerm) {
      return res.status(403).json({ message: "Forbidden: Insufficient manufacturing permissions" });
    }
    next();
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
}

const requireBomWrite = (req: any, res: any, next: any) => requireMfgWrite(req, res, next, "manufacturing.bom");
const requireRunWrite = (req: any, res: any, next: any) => requireMfgWrite(req, res, next, "manufacturing.work_orders");

// ==========================================================================
// INPUT VALIDATION
// ==========================================================================

const idParam = z.coerce.number().int().positive();

function validate<T>(schema: z.ZodType<T>, body: unknown): { ok: true; data: T } | { ok: false; error: string } {
  const result = schema.safeParse(body);
  if (!result.success) {
    return { ok: false, error: result.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ") };
  }
  return { ok: true, data: result.data };
}


const productionRunSchema = z.object({
  type: z.enum(["RECIPE", "SIMPLE"]).default("RECIPE"),
  bomId: z.coerce.number().int().positive().nullable().optional(),
  status: z.literal("PLANNED").default("PLANNED"),
  plannedQuantity: z.coerce.number().positive(),
  customerId: z.coerce.number().int().positive().nullable().optional(),
  salesOrderId: z.coerce.number().int().positive().nullable().optional(),
  artworkVersionSnapshot: z.string().nullable().optional(),
  plannedStart: z.string().nullable().optional(),
  plannedCompletion: z.string().nullable().optional(),
  routingId: z.coerce.number().int().positive().nullable().optional(),
  routingOperationId: z.coerce.number().int().positive().nullable().optional(),
  machineId: z.coerce.number().int().positive().nullable().optional(),
  operatorId: z.coerce.number().int().positive().nullable().optional(),
  shift: z.string().nullable().optional(),
  downtimeMinutes: z.coerce.number().min(0).optional(),
  notes: z.string().nullable().optional(),
});

const completeRunSchema = z.object({
  goodQuantity: z.coerce.number().min(0).optional(),
  rejectedQuantity: z.coerce.number().min(0).optional(),
  completedQuantity: z.coerce.number().min(0).optional(),
});

const goodsMovementSchema = z.object({
  productId: z.coerce.number().int().positive(),
  locationId: z.coerce.number().int().positive().nullable().optional(),
  quantity: z.coerce.number().positive(),
  unitCost: z.coerce.number().min(0).optional(),
  notes: z.string().nullable().optional(),
});

const timeConfirmationSchema = z.object({
  workCenterId: z.coerce.number().int().positive(),
  employeeId: z.coerce.number().int().positive().nullable().optional(),
  hours: z.coerce.number().min(0).positive(),
  hourlyRate: z.coerce.number().min(0).optional(),
  notes: z.string().nullable().optional(),
});

const standardCostSchema = z.object({
  productId: z.coerce.number().int().positive(),
  materialCost: z.coerce.number().min(0).default(0),
  laborCost: z.coerce.number().min(0).default(0),
  overheadCost: z.coerce.number().min(0).default(0),
  effectiveFrom: z.string().optional(),
  effectiveTo: z.string().nullable().optional(),
});

const workCenterSchema = z.object({
  name: z.string().min(1).max(255),
  code: z.string().min(1).max(50),
  description: z.string().nullable().optional(),
  costPerHour: z.coerce.number().min(0).default(0),
  overheadRate: z.coerce.number().min(0).default(0),
  capacityHoursPerDay: z.coerce.number().min(0).default(8),
  isActive: z.boolean().default(true),
});

const routingSchema = z.object({
  productId: z.coerce.number().int().positive(),
  name: z.string().min(1).max(255),
  version: z.string().default("1.0"),
  isActive: z.boolean().default(true),
});

const scheduleSchema = z.object({
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
});

const mrpApproveSchema = z.object({
  supplierId: z.coerce.number().int().positive().optional(),
});

// ==========================================================================
// BOM
// ==========================================================================

router.get("/bom", async (req, res) => {
  try {
    const companyId = Number((req.params as any).companyId);
    const boms = await db.select().from(billOfMaterials)
      .where(eq(billOfMaterials.companyId, companyId))
      .orderBy(desc(billOfMaterials.createdAt));
    res.json(boms);
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/bom/:id", async (req, res) => {
  try {
    const bomId = Number(req.params.id);
    const companyId = Number((req.params as any).companyId);

    const [bom] = await db.select().from(billOfMaterials)
      .where(and(eq(billOfMaterials.id, bomId), eq(billOfMaterials.companyId, companyId)));
    if (!bom) return res.status(404).json({ message: "BOM not found" });

    const linesRows = await db.select({ line: bomItems, product: products })
      .from(bomItems)
      .leftJoin(products, eq(bomItems.componentProductId, products.id))
      .where(eq(bomItems.bomId, bomId));

    res.json({
      ...bom,
      lines: linesRows.map((r: any) => ({ ...r.line, componentProduct: r.product }))
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/bom", requireBomWrite, async (req, res) => {
  try {
    const data = bomSchema.parse(req.body);
    const companyId = await getCompanyId(req);
    await validateBomProducts(db, companyId, data);
    const created = await storage.createBillOfMaterial({ ...data, companyId });
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

async function validateBomProducts(tx: any, companyId: number, data: z.infer<typeof bomSchema>) {
  const ids = [...new Set([data.productId, ...data.lines.map(line => line.componentProductId)])];
  const owned = await tx.select({ id: products.id }).from(products)
    .where(and(eq(products.companyId, companyId), inArray(products.id, ids)));
  if (owned.length !== ids.length) throw new Error("All BOM products must belong to this company");
}

router.put("/bom/:id", requireBomWrite, async (req, res) => {
  try {
    const id = idParam.parse(req.params.id);
    const companyId = await getCompanyId(req);
    const data = bomSchema.parse(req.body);
    const result = await db.transaction(async tx => {
      const [bom] = await tx.select().from(billOfMaterials)
        .where(and(eq(billOfMaterials.id, id), eq(billOfMaterials.companyId, companyId))).for("update");
      if (!bom) return { status: 404, body: { message: "BOM not found" } };
      const [used] = await tx.select({ id: productionRuns.id }).from(productionRuns)
        .where(eq(productionRuns.bomId, id)).limit(1);
      if (used) return { status: 409, body: { message: "This BOM is used by production runs. Create a new BOM version instead, or deactivate it." } };
      await validateBomProducts(tx, companyId, data);
      const { lines, ...header } = data;
      const [updated] = await tx.update(billOfMaterials).set(header).where(eq(billOfMaterials.id, id)).returning();
      await tx.delete(bomItems).where(eq(bomItems.bomId, id));
      await tx.insert(bomItems).values(lines.map(line => ({ ...line, bomId: id,
        quantity: String(line.quantity), scrapPercentage: String(line.scrapPercentage) })));
      return { status: 200, body: updated };
    });
    res.status(result.status).json(result.body);
  } catch (err: any) { res.status(400).json({ message: err.message }); }
});

router.patch("/bom/:id/status", requireBomWrite, async (req, res) => {
  try {
    const id = idParam.parse(req.params.id);
    const companyId = await getCompanyId(req);
    const data = z.object({ isActive: z.boolean() }).parse(req.body);
    const [updated] = await db.update(billOfMaterials).set(data)
      .where(and(eq(billOfMaterials.id, id), eq(billOfMaterials.companyId, companyId))).returning();
    if (!updated) return res.status(404).json({ message: "BOM not found" });
    res.json(updated);
  } catch (err: any) { res.status(400).json({ message: err.message }); }
});

router.delete("/bom/:id", requireBomWrite, async (req, res) => {
  try {
    const id = idParam.parse(req.params.id);
    const companyId = await getCompanyId(req);
    const result = await db.transaction(async tx => {
      const [bom] = await tx.select().from(billOfMaterials)
        .where(and(eq(billOfMaterials.id, id), eq(billOfMaterials.companyId, companyId))).for("update");
      if (!bom) return { status: 404, message: "BOM not found" };
      const [used] = await tx.select({ id: productionRuns.id }).from(productionRuns)
        .where(eq(productionRuns.bomId, id)).limit(1);
      if (used) return { status: 409, message: "This BOM is used by production runs and cannot be deleted. Deactivate it instead." };
      await tx.delete(bomItems).where(eq(bomItems.bomId, id));
      await tx.delete(billOfMaterials).where(eq(billOfMaterials.id, id));
      return { status: 200, message: "BOM deleted" };
    });
    res.status(result.status).json({ message: result.message });
  } catch (err: any) { res.status(400).json({ message: err.message }); }
});

// ==========================================================================
// PRODUCTION RUNS (primary entity, replaces /work-orders)
// ==========================================================================

router.get("/production-runs", async (req, res) => {
  try {
    const companyId = Number((req.params as any).companyId);
    const rows = await db
      .select({
        run: productionRuns,
        bom: billOfMaterials,
        product: products,
        plannedMaterialCost: productionRuns.plannedMaterialCost,
        plannedLaborCost: productionRuns.plannedLaborCost,
        plannedOverheadCost: productionRuns.plannedOverheadCost,
        actualMaterialCost: productionRuns.actualMaterialCost,
        actualLaborCost: productionRuns.actualLaborCost,
        actualOverheadCost: productionRuns.actualOverheadCost,
        varianceMaterial: productionRuns.varianceMaterial,
        varianceLabor: productionRuns.varianceLabor,
        varianceOverhead: productionRuns.varianceOverhead,
      })
      .from(productionRuns)
      .leftJoin(billOfMaterials, eq(productionRuns.bomId, billOfMaterials.id))
      .leftJoin(products, eq(billOfMaterials.productId, products.id))
      .where(eq(productionRuns.companyId, companyId))
      .orderBy(desc(productionRuns.createdAt));

    res.json(rows.map((r: any) => ({ ...r.run, bom: r.bom, product: r.product })));
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/production-runs/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const companyId = Number((req.params as any).companyId);

    const [runRow] = await db
      .select({ run: productionRuns, bom: billOfMaterials, product: products })
      .from(productionRuns)
      .leftJoin(billOfMaterials, eq(productionRuns.bomId, billOfMaterials.id))
      .leftJoin(products, eq(billOfMaterials.productId, products.id))
      .where(and(eq(productionRuns.id, id), eq(productionRuns.companyId, companyId)));

    if (!runRow) return res.status(404).json({ message: "Production run not found" });

    const consumptionsRow = await db
      .select({ consumption: productionRunConsumptions, product: products })
      .from(productionRunConsumptions)
      .leftJoin(products, eq(productionRunConsumptions.productId, products.id))
      .where(eq(productionRunConsumptions.productionRunId, id));

    const issuesRow = await db
      .select({ issue: goodsIssues, product: products })
      .from(goodsIssues)
      .leftJoin(products, eq(goodsIssues.productId, products.id))
      .where(eq(goodsIssues.productionRunId, id))
      .orderBy(desc(goodsIssues.postedAt));

    const receiptsRow = await db.select().from(goodsReceipts)
      .where(eq(goodsReceipts.productionRunId, id))
      .orderBy(desc(goodsReceipts.postedAt));

    const tcRow = await db.select().from(timeConfirmations)
      .where(eq(timeConfirmations.productionRunId, id))
      .orderBy(desc(timeConfirmations.postedAt));

    const costSummary = buildCostSummary(runRow.run);

    res.json({
      ...runRow.run,
      bom: runRow.bom,
      product: runRow.product,
      consumptions: consumptionsRow.map((r: any) => ({ ...r.consumption, product: r.product })),
      goodsIssues: issuesRow.map((r: any) => ({ ...r.issue, product: r.product })),
      goodsReceipts: receiptsRow,
      timeConfirmations: tcRow,
      costSummary,
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/production-runs", requireRunWrite, async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const parsed = validate(productionRunSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const data = parsed.data;
    if (data.type === "RECIPE" || data.bomId) {
      const [bom] = await db.select().from(billOfMaterials).where(and(
        eq(billOfMaterials.id, data.bomId || 0),
        eq(billOfMaterials.companyId, await getCompanyId(req)), eq(billOfMaterials.isActive, true)));
      if (!bom) return res.status(400).json({ message: "Select an active BOM belonging to this company" });
    }
    const body: any = { ...data, companyId };

    // Auto-set customerId from salesOrder if provided
    if (body.salesOrderId && !body.customerId) {
      const [so] = await db.select().from(salesOrders).where(eq(salesOrders.id, body.salesOrderId));
      if (so) body.customerId = so.customerId;
    }

    // Auto-fill artworkVersionSnapshot from customerProducts if not provided
    if (body.customerId && body.bomId && !body.artworkVersionSnapshot) {
      const bom = await db.query.billOfMaterials.findFirst({
        where: eq(billOfMaterials.id, body.bomId),
      });
      if (bom?.productId) {
        const cp = await db.query.customerProducts.findFirst({
          where: and(
            eq(customerProducts.customerId, body.customerId),
            eq(customerProducts.productId, bom.productId)
          ),
        });
        if (cp?.artworkVersion) body.artworkVersionSnapshot = cp.artworkVersion;
      }
    }

    const [created] = await db.insert(productionRuns).values(body).returning();

    // Snapshot planned costs (handles both RECIPE and SIMPLE types internally)
    await snapshotPlannedCosts(
      created.id,
      created.bomId!,
      created.routingId ?? undefined,
      parseFloat(created.plannedQuantity)
    );

    // Return with fresh costs
    const [updated] = await db.select().from(productionRuns).where(eq(productionRuns.id, created.id));
    res.status(201).json(updated);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

// --- State transitions ---

router.post("/production-runs/:id/release", requireRunWrite, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const [run] = await db.select().from(productionRuns)
      .where(and(eq(productionRuns.id, id), eq(productionRuns.companyId, companyId)));
    if (!run) return res.status(404).json({ message: "Production run not found" });
    if (run.status !== "PLANNED") return res.status(400).json({ message: `Cannot release from status: ${run.status}` });

    const [updated] = await db.update(productionRuns)
      .set({ status: "RELEASED", updatedAt: new Date() })
      .where(eq(productionRuns.id, id))
      .returning();
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/production-runs/:id/start", requireRunWrite, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const [run] = await db.select().from(productionRuns)
      .where(and(eq(productionRuns.id, id), eq(productionRuns.companyId, companyId)));
    if (!run) return res.status(404).json({ message: "Production run not found" });
    if (!["PLANNED", "RELEASED"].includes(run.status)) {
      return res.status(400).json({ message: `Cannot start from status: ${run.status}` });
    }

    const [updated] = await db.update(productionRuns)
      .set({ status: "IN_PROGRESS", plannedStart: new Date(), updatedAt: new Date() })
      .where(eq(productionRuns.id, id))
      .returning();
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/production-runs/:id/complete", requireRunWrite, async (req, res) => {
  try {
    const userId = (req.user as any)?.id || "0";
    const productionRunId = Number(req.params.id);
    const companyId = await getCompanyId(req);

    const [run] = await db.select().from(productionRuns)
      .where(and(eq(productionRuns.id, productionRunId), eq(productionRuns.companyId, companyId)));
    if (!run) return res.status(404).json({ message: "Production run not found" });

    const parsed = validate(completeRunSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const data = parsed.data;

    const goodQty = data.goodQuantity !== undefined
      ? Number(data.goodQuantity)
      : (data.completedQuantity !== undefined ? Number(data.completedQuantity) : Number(run.plannedQuantity));
      
    const rejectedQty = data.rejectedQuantity !== undefined
      ? Number(data.rejectedQuantity)
      : 0;

    const result = await storage.completeWorkOrder(productionRunId, goodQty, rejectedQty, userId);

    // Calculate and store variances
    await calculateVariances(productionRunId);

    res.json(result);
  } catch (err: any) {
    console.error("completeProductionRun error:", err);
    res.status(400).json({ message: err.message });
  }
});

router.post("/production-runs/:id/settle", requireRunWrite, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const [run] = await db.select().from(productionRuns)
      .where(and(eq(productionRuns.id, id), eq(productionRuns.companyId, companyId)));
    if (!run) return res.status(404).json({ message: "Production run not found" });
    if (run.status !== "COMPLETED") {
      return res.status(400).json({ message: `Cannot settle from status: ${run.status}` });
    }

    // Finalise variances before settling
    const variances = await calculateVariances(id);

    const [updated] = await db.update(productionRuns)
      .set({ status: "SETTLED", updatedAt: new Date() })
      .where(eq(productionRuns.id, id))
      .returning();

    res.json({ ...updated, variances });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

// --- Goods Issues ---

router.post("/production-runs/:id/goods-issues", requireRunWrite, async (req, res) => {
  try {
    const productionRunId = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const createdBy = (req.user as any)?.id || null;

    const parsed = validate(goodsMovementSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const body = parsed.data;

    const issue = await db.transaction(async tx => {
      const [run] = await tx.select().from(productionRuns)
        .where(and(eq(productionRuns.id, productionRunId), eq(productionRuns.companyId, companyId))).for("update");
      if (!run) throw new Error("Production run not found");
      if (!["RELEASED", "IN_PROGRESS"].includes(run.status)) {
        throw new Error(`Cannot issue materials in status: ${run.status}`);
      }

      const qty = body.quantity;
      const [material] = await tx.select().from(products).where(and(eq(products.id, body.productId), eq(products.companyId, companyId)));
      if (!material) throw new Error("Product does not belong to this company");
      const unitCost = body.unitCost ?? Number(material.costPrice || 0);
      const totalCost = qty * unitCost;

      // Insert goods issue record
      const [issue] = await tx.insert(goodsIssues).values({
        productionRunId,
        productId: body.productId,
        locationId: body.locationId ?? null,
        quantity: qty.toString(),
        unitCost: unitCost.toString(),
        totalCost: totalCost.toString(),
        type: "ISSUE",
        createdBy,
        notes: body.notes ?? null,
      }).returning();

      await postManufacturingStock(tx, { companyId, productionRunId, productId: body.productId,
        quantity: -qty, locationId: body.locationId, userId: createdBy, unitCost });
      const [cost] = await tx.select({ total: sql<string>`coalesce(sum(case when ${goodsIssues.type} = 'RETURN' then -${goodsIssues.totalCost} else ${goodsIssues.totalCost} end), 0)` })
        .from(goodsIssues).where(eq(goodsIssues.productionRunId, productionRunId));
      await tx.update(productionRuns).set({ actualMaterialCost: String(cost?.total || 0) }).where(eq(productionRuns.id, productionRunId));
      return issue;
    });


    res.status(201).json(issue);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

router.post("/production-runs/:id/goods-returns", requireRunWrite, async (req, res) => {
  try {
    const productionRunId = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const createdBy = (req.user as any)?.id || null;

    const parsed = validate(goodsMovementSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const body = parsed.data;

    const issue = await db.transaction(async tx => {
      const [run] = await tx.select().from(productionRuns)
        .where(and(eq(productionRuns.id, productionRunId), eq(productionRuns.companyId, companyId))).for("update");
      if (!run) throw new Error("Production run not found");
      if (!["RELEASED", "IN_PROGRESS"].includes(run.status)) {
        throw new Error(`Cannot return materials in status: ${run.status}`);
      }

      const [net] = await tx.select({ quantity: sql<string>`coalesce(sum(case when ${goodsIssues.type} = 'RETURN' then -${goodsIssues.quantity} else ${goodsIssues.quantity} end), 0)` })
        .from(goodsIssues).where(and(eq(goodsIssues.productionRunId, productionRunId), eq(goodsIssues.productId, body.productId)));
      if (body.quantity > Number(net?.quantity || 0)) throw new Error("Cannot return more material than has been issued");

      const qty = body.quantity;
      const [material] = await tx.select().from(products).where(and(eq(products.id, body.productId), eq(products.companyId, companyId)));
      if (!material) throw new Error("Product does not belong to this company");
      const unitCost = body.unitCost ?? Number(material.costPrice || 0);
      const totalCost = qty * unitCost;

      const [issue] = await tx.insert(goodsIssues).values({
        productionRunId,
        productId: body.productId,
        locationId: body.locationId ?? null,
        quantity: qty.toString(),
        unitCost: unitCost.toString(),
        totalCost: totalCost.toString(),
        type: "RETURN",
        createdBy,
        notes: body.notes ?? null,
      }).returning();

      await postManufacturingStock(tx, { companyId, productionRunId, productId: body.productId,
        quantity: qty, locationId: body.locationId, userId: createdBy, unitCost });
      const [cost] = await tx.select({ total: sql<string>`coalesce(sum(case when ${goodsIssues.type} = 'RETURN' then -${goodsIssues.totalCost} else ${goodsIssues.totalCost} end), 0)` })
        .from(goodsIssues).where(eq(goodsIssues.productionRunId, productionRunId));
      await tx.update(productionRuns).set({ actualMaterialCost: String(cost?.total || 0) }).where(eq(productionRuns.id, productionRunId));
      return issue;
    });

    res.status(201).json(issue);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

// --- Time Confirmations ---

router.get("/production-runs/:id/time-confirmations", async (req, res) => {
  try {
    const productionRunId = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const [run] = await db.select().from(productionRuns)
      .where(and(eq(productionRuns.id, productionRunId), eq(productionRuns.companyId, companyId)));
    if (!run) return res.status(404).json({ message: "Production run not found" });
    const data = await db.select().from(timeConfirmations)
      .where(eq(timeConfirmations.productionRunId, productionRunId))
      .orderBy(desc(timeConfirmations.postedAt));
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/production-runs/:id/time-confirmations", requireRunWrite, async (req, res) => {
  try {
    const productionRunId = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const createdBy = (req.user as any)?.id || null;

    const parsed = validate(timeConfirmationSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const body = parsed.data;

    const [run] = await db.select().from(productionRuns)
      .where(and(eq(productionRuns.id, productionRunId), eq(productionRuns.companyId, companyId)));
    if (!run) return res.status(404).json({ message: "Production run not found" });

    if (!["RELEASED", "IN_PROGRESS"].includes(run.status)) return res.status(400).json({ message: "Time can only be posted to released or in-progress runs" });

    // Look up work center for rates
    const [wc] = await db.select().from(manufacturingWorkCenters)
      .where(and(eq(manufacturingWorkCenters.id, body.workCenterId), eq(manufacturingWorkCenters.companyId, companyId)));
    if (!wc) return res.status(400).json({ message: "Work center does not belong to this company" });

    const hours = body.hours;
    const hourlyRate = body.hourlyRate ?? Number(wc?.costPerHour ?? "0");
    const overheadRate = Number(wc?.overheadRate ?? "0");
    const laborCost = hours * hourlyRate;
    const overheadCost = hours * overheadRate;

    const [tc] = await db.insert(timeConfirmations).values({
      productionRunId,
      workCenterId: body.workCenterId,
      employeeId: body.employeeId ?? null,
      hours: hours.toString(),
      hourlyRate: hourlyRate.toString(),
      laborCost: laborCost.toString(),
      overheadCost: overheadCost.toString(),
      createdBy,
      notes: body.notes ?? null,
    }).returning();

    // Accumulate labor cost on production run
    await accumulateLaborCost(productionRunId);

    res.status(201).json(tc);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

// --- Cost Summary ---

router.get("/production-runs/:id/cost-summary", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const [run] = await db.select().from(productionRuns)
      .where(and(eq(productionRuns.id, id), eq(productionRuns.companyId, companyId)));
    if (!run) return res.status(404).json({ message: "Production run not found" });
    res.json(buildCostSummary(run));
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

// --- Manufacturing Reports (aggregated) ---

// Production performance report
router.get("/reports/production-performance", async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const { from, to, status } = req.query;
    const dateFrom = from ? new Date(from as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const dateTo = to ? new Date(to as string) : new Date();

    const runs = await db
      .select({
        run: productionRuns,
        bom: billOfMaterials,
        product: products,
      })
      .from(productionRuns)
      .leftJoin(billOfMaterials, eq(productionRuns.bomId, billOfMaterials.id))
      .leftJoin(products, eq(billOfMaterials.productId, products.id))
      .where(and(
        eq(productionRuns.companyId, companyId),
        gte(productionRuns.createdAt, dateFrom),
        lte(productionRuns.createdAt, dateTo),
        status ? eq(productionRuns.status, status as string) : sql`true`,
      ))
      .orderBy(desc(productionRuns.createdAt));

    const completed = runs.filter((r: any) => r.run.status === "COMPLETED");
    const totalPlannedQty = completed.reduce((sum: number, r: any) => sum + Number(r.run.plannedQuantity || 0), 0);
    const totalCompletedQty = completed.reduce((sum: number, r: any) => sum + Number(r.run.completedQuantity || 0), 0);
    const yieldRate = totalPlannedQty > 0 ? (totalCompletedQty / totalPlannedQty) * 100 : 0;

    res.json({
      period: { from: dateFrom.toISOString(), to: dateTo.toISOString() },
      summary: {
        totalRuns: runs.length,
        completedRuns: completed.length,
        inProgressRuns: runs.filter((r: any) => r.run.status === "IN_PROGRESS").length,
        plannedQuantity: totalPlannedQty,
        completedQuantity: totalCompletedQty,
        yieldRate: Number(yieldRate.toFixed(2)),
      },
      runs: completed.map((r: any) => ({
        id: r.run.id,
        product: r.product?.name || (r.bom ? `BOM #${r.bom.id}` : "Manual production"),
        plannedQuantity: Number(r.run.plannedQuantity || 0),
        completedQuantity: Number(r.run.completedQuantity || 0),
        yieldPct: Number(r.run.plannedQuantity) > 0 
          ? Number(((Number(r.run.completedQuantity) / Number(r.run.plannedQuantity)) * 100).toFixed(1))
          : 0,
        status: r.run.status,
        completedAt: r.run.updatedAt,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

// Cost variance report
router.get("/reports/cost-variance", async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const { from, to } = req.query;
    const dateFrom = from ? new Date(from as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const dateTo = to ? new Date(to as string) : new Date();

    const runs = await db
      .select({
        run: productionRuns,
        bom: billOfMaterials,
        product: products,
      })
      .from(productionRuns)
      .leftJoin(billOfMaterials, eq(productionRuns.bomId, billOfMaterials.id))
      .leftJoin(products, eq(billOfMaterials.productId, products.id))
      .where(and(
        eq(productionRuns.companyId, companyId),
        eq(productionRuns.status, "COMPLETED"),
        gte(productionRuns.updatedAt, dateFrom),
        lte(productionRuns.updatedAt, dateTo),
      ))
      .orderBy(desc(productionRuns.updatedAt));

    const totalPlannedMaterial = runs.reduce((sum: number, r: any) => sum + Number(r.run.plannedMaterialCost || 0), 0);
    const totalActualMaterial = runs.reduce((sum: number, r: any) => sum + Number(r.run.actualMaterialCost || 0), 0);
    const totalPlannedLabor = runs.reduce((sum: number, r: any) => sum + Number(r.run.plannedLaborCost || 0), 0);
    const totalActualLabor = runs.reduce((sum: number, r: any) => sum + Number(r.run.actualLaborCost || 0), 0);
    const totalPlannedOverhead = runs.reduce((sum: number, r: any) => sum + Number(r.run.plannedOverheadCost || 0), 0);
    const totalActualOverhead = runs.reduce((sum: number, r: any) => sum + Number(r.run.actualOverheadCost || 0), 0);

    res.json({
      period: { from: dateFrom.toISOString(), to: dateTo.toISOString() },
      summary: {
        runsAnalyzed: runs.length,
        plannedMaterialCost: Number(totalPlannedMaterial.toFixed(2)),
        actualMaterialCost: Number(totalActualMaterial.toFixed(2)),
        materialVariance: Number((totalPlannedMaterial - totalActualMaterial).toFixed(2)),
        plannedLaborCost: Number(totalPlannedLabor.toFixed(2)),
        actualLaborCost: Number(totalActualLabor.toFixed(2)),
        laborVariance: Number((totalPlannedLabor - totalActualLabor).toFixed(2)),
        plannedOverheadCost: Number(totalPlannedOverhead.toFixed(2)),
        actualOverheadCost: Number(totalActualOverhead.toFixed(2)),
        overheadVariance: Number((totalPlannedOverhead - totalActualOverhead).toFixed(2)),
        totalVariance: Number(((totalPlannedMaterial + totalPlannedLabor + totalPlannedOverhead) - 
          (totalActualMaterial + totalActualLabor + totalActualOverhead)).toFixed(2)),
      },
      runs: runs.map((r: any) => ({
        id: r.run.id,
        product: r.product?.name || (r.bom ? `BOM #${r.bom.id}` : "Manual production"),
        plannedMaterialCost: Number(r.run.plannedMaterialCost || 0),
        actualMaterialCost: Number(r.run.actualMaterialCost || 0),
        materialVariance: Number(((r.run.plannedMaterialCost || 0) - (r.run.actualMaterialCost || 0)).toFixed(2)),
        plannedLaborCost: Number(r.run.plannedLaborCost || 0),
        actualLaborCost: Number(r.run.actualLaborCost || 0),
        laborVariance: Number(((r.run.plannedLaborCost || 0) - (r.run.actualLaborCost || 0)).toFixed(2)),
        plannedOverheadCost: Number(r.run.plannedOverheadCost || 0),
        actualOverheadCost: Number(r.run.actualOverheadCost || 0),
        overheadVariance: Number(((r.run.plannedOverheadCost || 0) - (r.run.actualOverheadCost || 0)).toFixed(2)),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

// Work center utilization report
router.get("/reports/work-center-utilization", async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const { from, to } = req.query;
    const dateFrom = from ? new Date(from as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const dateTo = to ? new Date(to as string) : new Date();

    const workCenters = await db
      .select()
      .from(manufacturingWorkCenters)
      .where(eq(manufacturingWorkCenters.companyId, companyId));

    const timeConfirmationsData = await db
      .select({
        tc: timeConfirmations,
        run: productionRuns,
        wc: manufacturingWorkCenters,
      })
      .from(timeConfirmations)
      .innerJoin(productionRuns, eq(timeConfirmations.productionRunId, productionRuns.id))
      .innerJoin(manufacturingWorkCenters, eq(timeConfirmations.workCenterId, manufacturingWorkCenters.id))
      .where(and(
        eq(productionRuns.companyId, companyId),
        gte(timeConfirmations.postedAt, dateFrom),
        lte(timeConfirmations.postedAt, dateTo),
      ));

    const byWorkCenter = workCenters.map((wc: any) => {
      const tcs = timeConfirmationsData.filter((t: any) => t.wc.id === wc.id);
      const totalHours = tcs.reduce((sum: number, t: any) => sum + Number(t.tc.hours || 0), 0);
      const totalLaborCost = tcs.reduce((sum: number, t: any) => sum + Number(t.tc.laborCost || 0), 0);
      const totalOverheadCost = tcs.reduce((sum: number, t: any) => sum + Number(t.tc.overheadCost || 0), 0);
      const runsProcessed = new Set(tcs.map((t: any) => t.run.id)).size;

      return {
        id: wc.id,
        name: wc.name,
        description: wc.description,
        costPerHour: Number(wc.costPerHour || 0),
        totalHours: Number(totalHours.toFixed(2)),
        totalLaborCost: Number(totalLaborCost.toFixed(2)),
        totalOverheadCost: Number(totalOverheadCost.toFixed(2)),
        runsProcessed,
        utilization: totalHours > 0 ? "Active" : "Idle",
      };
    });

    res.json({
      period: { from: dateFrom.toISOString(), to: dateTo.toISOString() },
      workCenters: byWorkCenter,
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

// WIP (Work in Progress) report
router.get("/reports/wip", async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const runs = await db
      .select({
        run: productionRuns,
        bom: billOfMaterials,
        product: products,
      })
      .from(productionRuns)
      .leftJoin(billOfMaterials, eq(productionRuns.bomId, billOfMaterials.id))
      .leftJoin(products, eq(billOfMaterials.productId, products.id))
      .where(and(
        eq(productionRuns.companyId, companyId),
        inArray(productionRuns.status, ["RELEASED", "IN_PROGRESS", "COMPLETED"]),
      ))
      .orderBy(desc(productionRuns.createdAt));

    res.json({
      runs: runs.map((r: any) => ({
        id: r.run.id,
        product: r.product?.name || (r.bom ? `BOM #${r.bom.id}` : "Manual production"),
        status: r.run.status,
        plannedQuantity: Number(r.run.plannedQuantity || 0),
        completedQuantity: Number(r.run.completedQuantity || 0),
        progressPct: Number(r.run.plannedQuantity) > 0
          ? Number(((Number(r.run.completedQuantity) / Number(r.run.plannedQuantity)) * 100).toFixed(1))
          : 0,
        plannedStart: r.run.plannedStart,
        plannedCompletion: r.run.plannedCompletion,
        daysInProgress: r.run.plannedStart
          ? Math.floor((new Date().getTime() - new Date(r.run.plannedStart).getTime()) / (1000 * 60 * 60 * 24))
          : 0,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

// BOM cost breakdown report
router.get("/reports/bom-costs", async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const component = alias(products, "bom_component");
    const boms = await db
      .select({
        bom: billOfMaterials,
        product: products,
        lines: bomItems,
        componentProduct: component,
      })
      .from(billOfMaterials)
      .leftJoin(products, eq(billOfMaterials.productId, products.id))
      .leftJoin(bomItems, eq(bomItems.bomId, billOfMaterials.id))
      .leftJoin(component, eq(bomItems.componentProductId, component.id))
      .where(eq(billOfMaterials.companyId, companyId));

    // Group by BOM
    const bomMap = new Map();
    for (const row of boms) {
      if (!bomMap.has(row.bom.id)) {
        bomMap.set(row.bom.id, {
          id: row.bom.id,
          name: row.bom.name,
          product: row.product?.name || "-",
          version: row.bom.version || "1.0",
          lines: [],
          materialCost: 0,
        });
      }
      if (row.lines?.id && row.lines.type === "COMPONENT") {
        const lineCost = Number(row.lines.quantity) * (1 + Number(row.lines.scrapPercentage || 0) / 100) * Number(row.componentProduct?.costPrice || 0);
        bomMap.get(row.bom.id).lines.push({
          component: row.componentProduct?.name || `Product #${row.lines.componentProductId}`,
          quantity: Number(row.lines.quantity),
          unitCost: Number(row.componentProduct?.costPrice || 0),
          lineCost: Number(lineCost.toFixed(2)),
        });
        bomMap.get(row.bom.id).materialCost += lineCost;
      }
    }

    res.json({
      boms: Array.from(bomMap.values()).map((b: any) => ({
        ...b,
        materialCost: Number(b.materialCost.toFixed(2)),
        componentCount: b.lines.length,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

// Material consumption report (goods issues)
router.get("/reports/material-consumption", async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const { from, to, type } = req.query;
    const dateFrom = from ? new Date(from as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const dateTo = to ? new Date(to as string) : new Date();

    const issues = await db
      .select({
        issue: goodsIssues,
        run: productionRuns,
        product: products,
      })
      .from(goodsIssues)
      .innerJoin(productionRuns, eq(goodsIssues.productionRunId, productionRuns.id))
      .leftJoin(products, eq(goodsIssues.productId, products.id))
      .where(and(
        eq(productionRuns.companyId, companyId),
        gte(goodsIssues.postedAt, dateFrom),
        lte(goodsIssues.postedAt, dateTo),
        type ? eq(goodsIssues.type, type as string) : sql`true`,
      ))
      .orderBy(desc(goodsIssues.postedAt));

    const totalIssued = issues
      .filter((i: any) => i.issue.type === "ISSUE")
      .reduce((sum: number, i: any) => sum + Number(i.issue.totalCost || 0), 0);
    const totalReturned = issues
      .filter((i: any) => i.issue.type === "RETURN")
      .reduce((sum: number, i: any) => sum + Number(i.issue.totalCost || 0), 0);

    res.json({
      period: { from: dateFrom.toISOString(), to: dateTo.toISOString() },
      summary: {
        totalIssues: issues.filter((i: any) => i.issue.type === "ISSUE").length,
        totalReturns: issues.filter((i: any) => i.issue.type === "RETURN").length,
        totalIssuedCost: Number(totalIssued.toFixed(2)),
        totalReturnedCost: Number(totalReturned.toFixed(2)),
        netCost: Number((totalIssued - totalReturned).toFixed(2)),
      },
      transactions: issues.map((i: any) => ({
        id: i.issue.id,
        type: i.issue.type,
        runId: i.run.id,
        product: i.product?.name || `Product #${i.issue.productId}`,
        quantity: Number(i.issue.quantity),
        unitCost: Number(i.issue.unitCost || 0),
        totalCost: Number(i.issue.totalCost || 0),
        date: i.issue.postedAt,
        reason: i.issue.notes,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

// --- Backward-compat: /work-orders aliases ---
// These forward to the new /production-runs endpoints

router.get("/work-orders", async (req, res) => {
  try {
    const companyId = Number((req.params as any).companyId);
    const rows = await db
      .select({ run: productionRuns, bom: billOfMaterials, product: products })
      .from(productionRuns)
      .leftJoin(billOfMaterials, eq(productionRuns.bomId, billOfMaterials.id))
      .leftJoin(products, eq(billOfMaterials.productId, products.id))
      .where(eq(productionRuns.companyId, companyId))
      .orderBy(desc(productionRuns.createdAt));
    res.json(rows.map((r: any) => ({ ...r.run, bom: r.bom, product: r.product })));
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/work-orders/:id", (req, res) => {
  req.params.id = req.params.id;
  res.redirect(307, req.originalUrl.replace("/work-orders/", "/production-runs/"));
});

router.post("/work-orders", requireRunWrite, async (req, res) => {
  try {
    const parsed = validate(productionRunSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const data = parsed.data;
    if (data.type === "RECIPE" || data.bomId) {
      const [bom] = await db.select().from(billOfMaterials).where(and(
        eq(billOfMaterials.id, data.bomId || 0),
        eq(billOfMaterials.companyId, await getCompanyId(req)), eq(billOfMaterials.isActive, true)));
      if (!bom) return res.status(400).json({ message: "Select an active BOM belonging to this company" });
    }
    const created = await storage.createWorkOrder({
      ...data,
      companyId: Number((req.params as any).companyId)
    });
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

for (const [legacy, action] of [["start", "start"], ["complete", "complete"], ["issue-materials", "goods-issues"], ["return-materials", "goods-returns"]]) {
  router.post(`/work-orders/:id/${legacy}`, requireRunWrite, (req, res) => {
    res.redirect(307, req.originalUrl.replace(`/work-orders/${req.params.id}/${legacy}`, `/production-runs/${req.params.id}/${action}`));
  });
}

// ==========================================================================
// STANDARD COSTS
// ==========================================================================

router.get("/standard-costs", async (req, res) => {
  try {
    const companyId = Number((req.params as any).companyId);
    const today = new Date().toISOString().split("T")[0];
    const data = await db
      .select({ sc: standardCosts, product: products })
      .from(standardCosts)
      .leftJoin(products, eq(standardCosts.productId, products.id))
      .where(and(
        eq(standardCosts.companyId, companyId),
        lte(standardCosts.effectiveFrom, today),
        or(isNull(standardCosts.effectiveTo), gte(standardCosts.effectiveTo, today))
      ))
      .orderBy(desc(standardCosts.effectiveFrom));
    res.json(data.map((r: any) => ({ ...r.sc, product: r.product })));
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/standard-costs", requireRunWrite, async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const parsed = validate(standardCostSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const body = parsed.data;
    const materialCost = (body.materialCost ?? 0).toFixed(2);
    const laborCost = (body.laborCost ?? 0).toFixed(2);
    const overheadCost = (body.overheadCost ?? 0).toFixed(2);
    const total = (
      parseFloat(materialCost) +
      parseFloat(laborCost) +
      parseFloat(overheadCost)
    ).toFixed(2);

    const [created] = await db.insert(standardCosts).values({
      ...body,
      materialCost,
      laborCost,
      overheadCost,
      companyId,
      totalCost: total,
    }).returning();
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

router.put("/standard-costs/:id", requireRunWrite, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const parsed = validate(standardCostSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const body = parsed.data;
    const materialCost = (body.materialCost ?? 0).toFixed(2);
    const laborCost = (body.laborCost ?? 0).toFixed(2);
    const overheadCost = (body.overheadCost ?? 0).toFixed(2);
    const total = (
      parseFloat(materialCost) +
      parseFloat(laborCost) +
      parseFloat(overheadCost)
    ).toFixed(2);

    const [updated] = await db.update(standardCosts)
      .set({ ...body, materialCost, laborCost, overheadCost, totalCost: total, updatedAt: new Date() })
      .where(and(eq(standardCosts.id, id), eq(standardCosts.companyId, companyId)))
      .returning();
    if (!updated) return res.status(404).json({ message: "Standard cost not found" });
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

// ==========================================================================
// WORK CENTERS, MACHINES, ROUTINGS
// ==========================================================================

router.get("/work-centers", async (req, res) => {
  try {
    const companyId = Number((req.params as any).companyId);
    const data = await db.select().from(manufacturingWorkCenters)
      .where(eq(manufacturingWorkCenters.companyId, companyId))
      .orderBy(desc(manufacturingWorkCenters.createdAt));
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/work-centers", requireRunWrite, async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const parsed = validate(workCenterSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const data = parsed.data;
    const [created] = await db.insert(manufacturingWorkCenters)
      .values({
        ...data,
        costPerHour: (data.costPerHour ?? 0).toFixed(2),
        overheadRate: (data.overheadRate ?? 0).toFixed(2),
        capacityHoursPerDay: (data.capacityHoursPerDay ?? 8).toFixed(2),
        companyId,
      }).returning();
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

router.get("/machines", async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const data = await db
      .select({ machine: manufacturingMachines, workCenter: manufacturingWorkCenters })
      .from(manufacturingMachines)
      .innerJoin(manufacturingWorkCenters, eq(manufacturingMachines.workCenterId, manufacturingWorkCenters.id))
      .where(eq(manufacturingWorkCenters.companyId, companyId))
      .orderBy(desc(manufacturingMachines.createdAt));
    res.json(data.map((r: any) => ({ ...r.machine, workCenter: r.workCenter })));
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/machines", requireRunWrite, async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const [wc] = await db.select().from(manufacturingWorkCenters)
      .where(and(eq(manufacturingWorkCenters.id, req.body.workCenterId), eq(manufacturingWorkCenters.companyId, companyId)));
    if (!wc) return res.status(400).json({ message: "Work center does not belong to this company" });
    const [created] = await db.insert(manufacturingMachines).values(req.body).returning();
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

router.get("/routings", async (req, res) => {
  try {
    const companyId = Number((req.params as any).companyId);
    const data = await db.select().from(manufacturingRoutings)
      .where(eq(manufacturingRoutings.companyId, companyId))
      .orderBy(desc(manufacturingRoutings.createdAt));
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/routings", requireRunWrite, async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const parsed = validate(routingSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const data = parsed.data;
    const [created] = await db.insert(manufacturingRoutings)
      .values({ ...data, companyId }).returning();
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

router.post("/routings/:id/operations", requireRunWrite, async (req, res) => {
  try {
    const routingId = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const [routing] = await db.select().from(manufacturingRoutings)
      .where(and(eq(manufacturingRoutings.id, routingId), eq(manufacturingRoutings.companyId, companyId)));
    if (!routing) return res.status(404).json({ message: "Routing not found" });
    const [created] = await db.insert(manufacturingRoutingOperations)
      .values({ ...req.body, routingId }).returning();
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

// ==========================================================================
// SCHEDULES & MRP
// ==========================================================================

router.get("/schedules", async (req, res) => {
  try {
    const companyId = Number((req.params as any).companyId);
    const data = await db.select().from(manufacturingProductionSchedules)
      .where(eq(manufacturingProductionSchedules.companyId, companyId))
      .orderBy(desc(manufacturingProductionSchedules.createdAt));
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/schedules", requireRunWrite, async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const parsed = validate(scheduleSchema, req.body); if (!parsed.ok) return res.status(400).json({ message: parsed.error }); const data = parsed.data;
    const [created] = await db.insert(manufacturingProductionSchedules)
      .values({ ...data, companyId }).returning();
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

router.post("/schedules/:id/lines", requireRunWrite, async (req, res) => {
  try {
    const scheduleId = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const [schedule] = await db.select().from(manufacturingProductionSchedules)
      .where(and(eq(manufacturingProductionSchedules.id, scheduleId), eq(manufacturingProductionSchedules.companyId, companyId)));
    if (!schedule) return res.status(404).json({ message: "Schedule not found" });
    const [created] = await db.insert(manufacturingProductionScheduleLines)
      .values({ ...req.body, scheduleId }).returning();
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ message: err.message });
  }
});

router.post("/mrp/run", requireRunWrite, async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const result = await db.transaction(async tx => {
      const plannedRuns = await tx.select().from(productionRuns)
        .where(and(eq(productionRuns.companyId, companyId), eq(productionRuns.status, "PLANNED")));
      const inputs = [];
      for (const run of plannedRuns) {
        if (!run.bomId) continue;
        const lines = await tx.select().from(bomItems).where(eq(bomItems.bomId, run.bomId));
        inputs.push({ plannedQuantity: run.plannedQuantity, lines });
      }
      const demand = aggregateMaterialDemand(inputs);
      const [mrpRun] = await tx.insert(manufacturingMrpRuns).values({
        companyId, status: "COMPLETED", notes: "Aggregated planned-run component demand against current stock",
      }).returning();
      let count = 0;
      for (const [productId, quantity] of demand) {
        const [product] = await tx.select().from(products)
          .where(and(eq(products.id, productId), eq(products.companyId, companyId)));
        if (!product) throw new Error("BOM component does not belong to this company");
        const [stock] = await tx.select({ quantity: sql<string>`coalesce(sum(${inventoryTransactions.quantity}), 0)` })
          .from(inventoryTransactions).where(and(eq(inventoryTransactions.companyId, companyId), eq(inventoryTransactions.productId, productId)));
        const available = product.isTracked ? Number(stock?.quantity || 0) : Number(product.stockLevel || 0);
        const shortage = Math.max(0, quantity - available);
        if (shortage <= 0) continue;
        await tx.insert(manufacturingMaterialShortages).values({
          mrpRunId: mrpRun.id, productId, shortageQuantity: String(shortage), status: "UNRESOLVED",
        });
        const [subBom] = await tx.select().from(billOfMaterials).where(and(
          eq(billOfMaterials.companyId, companyId), eq(billOfMaterials.productId, productId), eq(billOfMaterials.isActive, true)))
          .orderBy(desc(billOfMaterials.createdAt)).limit(1);
        await tx.insert(manufacturingMrpRecommendations).values({
          mrpRunId: mrpRun.id, productId, type: subBom ? "PRODUCTION_RUN" : "PURCHASE",
          quantity: String(shortage), status: "PENDING",
        });
        count++;
      }
      return { run: mrpRun, message: `MRP complete. Generated ${count} recommendations.` };
    }, { isolationLevel: "repeatable read" });
    res.status(201).json(result);
  } catch (err: any) { res.status(400).json({ message: err.message }); }
});

router.get("/mrp/runs", async (req, res) => {
  try {
    const companyId = Number((req.params as any).companyId);
    const data = await db.select().from(manufacturingMrpRuns)
      .where(eq(manufacturingMrpRuns.companyId, companyId))
      .orderBy(desc(manufacturingMrpRuns.date));
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/mrp/runs/:id/recommendations", async (req, res) => {
  try {
    const mrpRunId = Number(req.params.id);
    const companyId = await getCompanyId(req);
    const [run] = await db.select().from(manufacturingMrpRuns)
      .where(and(eq(manufacturingMrpRuns.id, mrpRunId), eq(manufacturingMrpRuns.companyId, companyId)));
    if (!run) return res.status(404).json({ message: "MRP run not found" });
    const data = await db.select({ recommendation: manufacturingMrpRecommendations, product: products })
      .from(manufacturingMrpRecommendations).leftJoin(products, eq(products.id, manufacturingMrpRecommendations.productId))
      .where(eq(manufacturingMrpRecommendations.mrpRunId, mrpRunId));
    res.json(data.map(row => ({ ...row.recommendation, product: row.product })));

  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/mrp/runs/:id/shortages", async (req, res) => {
  try {
    const companyId = await getCompanyId(req);
    const id = idParam.parse(req.params.id);
    const [run] = await db.select().from(manufacturingMrpRuns)
      .where(and(eq(manufacturingMrpRuns.id, id), eq(manufacturingMrpRuns.companyId, companyId)));
    if (!run) return res.status(404).json({ message: "MRP run not found" });
    const rows = await db.select({ shortage: manufacturingMaterialShortages, product: products })
      .from(manufacturingMaterialShortages).leftJoin(products, eq(products.id, manufacturingMaterialShortages.productId))
      .where(eq(manufacturingMaterialShortages.mrpRunId, id));
    res.json(rows.map(row => ({ ...row.shortage, product: row.product })));
  } catch (err: any) { res.status(400).json({ message: err.message }); }
});

router.post("/mrp/recommendations/:id/approve", requireRunWrite, async (req, res) => {
  try {
    const recommendationId = idParam.parse(req.params.id);
    const companyId = await getCompanyId(req);
    const body = mrpApproveSchema.parse(req.body || {});
    const result = await db.transaction(async tx => {
      const [rec] = await tx.select().from(manufacturingMrpRecommendations)
        .where(eq(manufacturingMrpRecommendations.id, recommendationId)).for("update");
      if (!rec) throw new Error("Recommendation not found");
      const [mrpRun] = await tx.select().from(manufacturingMrpRuns)
        .where(and(eq(manufacturingMrpRuns.id, rec.mrpRunId), eq(manufacturingMrpRuns.companyId, companyId)));
      if (!mrpRun) throw new Error("Recommendation does not belong to this company");
      if (rec.status !== "PENDING") throw new Error("Recommendation has already been processed");
      const [product] = await tx.select().from(products)
        .where(and(eq(products.id, rec.productId), eq(products.companyId, companyId)));
      if (!product) throw new Error("Product does not belong to this company");
      let referenceId: number;
      if (rec.type === "PURCHASE") {
        if (!body.supplierId) throw new Error("Choose a supplier before approving this purchase");
        const [supplier] = await tx.select().from(suppliers)
          .where(and(eq(suppliers.id, body.supplierId), eq(suppliers.companyId, companyId)));
        if (!supplier) throw new Error("Supplier does not belong to this company");
        const [po] = await tx.insert(purchaseOrders).values({
          companyId, supplierId: supplier.id, poNumber: `PO-MRP-${rec.id}`, status: "DRAFT",
        }).returning();
        await tx.insert(purchaseOrderItems).values({
          purchaseOrderId: po.id, productId: product.id, description: product.name,
          quantity: rec.quantity, unitCost: product.costPrice || "0",
        });
        referenceId = po.id;
      } else if (rec.type === "PRODUCTION_RUN") {
        const [bom] = await tx.select().from(billOfMaterials).where(and(
          eq(billOfMaterials.companyId, companyId), eq(billOfMaterials.productId, product.id), eq(billOfMaterials.isActive, true)))
          .orderBy(desc(billOfMaterials.createdAt)).limit(1);
        if (!bom) throw new Error("No active BOM is available for this product");
        const [run] = await tx.insert(productionRuns).values({
          companyId, bomId: bom.id, type: "RECIPE", plannedQuantity: rec.quantity, status: "PLANNED",
        }).returning();
        await snapshotPlannedCosts(run.id, bom.id, null, Number(rec.quantity), tx as unknown as typeof db);
        referenceId = run.id;
      } else {
        throw new Error("Transfer recommendations require source and destination selection in Stock Transfers");
      }
      const [updated] = await tx.update(manufacturingMrpRecommendations)
        .set({ status: "APPROVED", referenceId }).where(eq(manufacturingMrpRecommendations.id, rec.id)).returning();
      return updated;
    });
    res.json(result);
  } catch (err: any) { res.status(400).json({ message: err.message }); }
});

export default router;
