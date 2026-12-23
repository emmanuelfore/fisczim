import { and, desc, eq, ne } from "drizzle-orm";
import {
  approvalRequests,
  invoices,
  insertExpenseSchema,
  insertPaymentSchema,
  insertPurchaseOrderSchema,
  insertPurchaseOrderItemSchema,
  insertQuotationSchema,
  insertQuotationItemSchema,
  insertSupplierPaymentSchema,
  insertSupplierSchema,
  leaveBalances,
  leaveRequests,
  purchaseOrderItems,
  purchaseOrders,
  purchaseRequisitions,
  quotations,
  salesOrderItems,
  salesOrders,
  salesPickListItems,
  salesPickLists,
  supplierBillMatches,
  supplierInvoices,
  supplierPaymentAllocations,
} from "../../shared/schema.js";
import { type ApprovalType } from "../../shared/permissions.js";
import { db } from "../db.js";
import { storage } from "../storage.js";
import { requireDepartmentalDimensions, resolveDepartmentalDimensions, resolveInvoiceAnalytics } from "./departmental.js";
import { enqueueApprovedInvoiceFiscalization } from "./approved-invoice-fiscalization.js";

type Payload = Record<string, unknown>;

function obj(value: unknown, field: string): Payload {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Approval payload.${field} is required`);
  }
  return value as Payload;
}

function arr(value: unknown, field: string): Payload[] {
  if (!Array.isArray(value)) throw new Error(`Approval payload.${field} must be an array`);
  return value as Payload[];
}

function dateOrNull(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

const PAYABLE_MATCH_STATUSES = new Set(["MATCHED", "NO_PO", "WAIVED"]);
const SETTLED_MATCH_APPROVALS = new Set(["NOT_REQUIRED", "APPROVED"]);

/**
 * A bill can only carry cash once it is a live, approved, payable supplier
 * invoice. Both the payment route and the deferred payment executor call this
 * so a bill that is cancelled, voided, still awaiting approval or carrying a
 * failed three-way match cannot be paid while an approval is in flight.
 */
export async function assertSupplierBillPayable(companyId: number, supplierInvoiceId: unknown): Promise<void> {
  const id = Number(supplierInvoiceId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("A supplier bill is required for this allocation");
  }

  const [bill] = await db
    .select()
    .from(supplierInvoices)
    .where(and(eq(supplierInvoices.id, id), eq(supplierInvoices.companyId, companyId)))
    .limit(1);
  if (!bill) throw new Error(`Supplier bill ${id} was not found for this company`);

  const billStatus = String(bill.status || "").toLowerCase();
  if (["cancelled", "void", "voided"].includes(billStatus)) {
    throw new Error(`Supplier bill ${bill.invoiceNumber || id} is ${billStatus} and cannot be paid`);
  }
  if (String(bill.transactionType || "Invoice").toLowerCase() === "creditnote") {
    throw new Error(`Supplier credit note ${bill.invoiceNumber || id} cannot be paid as a bill`);
  }
  if (Number(bill.paidAmount || 0) >= Number(bill.totalAmount || 0) - 0.005) {
    throw new Error(`Supplier bill ${bill.invoiceNumber || id} is already fully paid`);
  }

  const [approval] = await db
    .select({ status: approvalRequests.status })
    .from(approvalRequests)
    .where(and(
      eq(approvalRequests.companyId, companyId),
      eq(approvalRequests.referenceType, "supplier_invoice"),
      eq(approvalRequests.referenceId, String(id)),
    ))
    .orderBy(desc(approvalRequests.createdAt))
    .limit(1);
  const approvalStatus = String(approval?.status || "").toLowerCase();
  if (approvalStatus === "pending" || approvalStatus === "rejected" || approvalStatus === "cancelled") {
    throw new Error(`Supplier bill ${bill.invoiceNumber || id} is not approved for payment`);
  }

  const [match] = await db
    .select({ status: supplierBillMatches.status, approvalStatus: supplierBillMatches.approvalStatus })
    .from(supplierBillMatches)
    .where(and(
      eq(supplierBillMatches.companyId, companyId),
      eq(supplierBillMatches.supplierInvoiceId, id),
    ))
    .limit(1);
  if (match) {
    if (!PAYABLE_MATCH_STATUSES.has(String(match.status || "").toUpperCase())) {
      throw new Error(`Supplier bill ${bill.invoiceNumber || id} has a ${match.status} match and cannot be paid`);
    }
    if (!SETTLED_MATCH_APPROVALS.has(String(match.approvalStatus || "").toUpperCase())) {
      throw new Error(`Supplier bill ${bill.invoiceNumber || id} match is not approved for payment`);
    }
  }
}

async function finalizeQuotation(companyId: number, payload: Payload, referenceId?: string) {
  if (referenceId) {
    const [updated] = await db.update(quotations)
      .set({ status: "approved" })
      .where(and(eq(quotations.id, Number(referenceId)), eq(quotations.companyId, companyId), eq(quotations.status, "draft")))
      .returning();
    if (!updated) throw new Error("Quotation not found");
    return { quotationId: updated.id, quotationNumber: updated.quotationNumber, message: "Quotation approved" };
  }

  const data = obj(payload.quotationData, "quotationData");
  const items = arr(payload.items, "items");
  // Re-resolve at execution time with the same product/warehouse fallback used
  // at capture, then let the validated dimensions override any payload values.
  const analytics = await resolveInvoiceAnalytics(companyId, data as any, items as any);
  const quotation = await storage.createQuotation({
    ...insertQuotationSchema.parse({ ...data, companyId, ...(analytics || {}), locationId: data.locationId ?? null, status: "approved" }),
    items: items.map((item) => insertQuotationItemSchema.parse(item)),
  } as any);
  return { quotationId: quotation.id, quotationNumber: quotation.quotationNumber, message: "Quotation created" };
}

async function finalizeSalesOrder(companyId: number, payload: Payload, referenceId?: string, userId?: string) {
  const quotationId = Number(payload.sourceQuotationId) || null;
  if (referenceId && !quotationId) {
    const [updated] = await db.update(salesOrders)
      .set({
        status: "confirmed",
        approvalStatus: "approved",
        approvedBy: userId || null,
        approvedAt: new Date(),
        approvalNotes: typeof payload.reviewNotes === "string" ? payload.reviewNotes : null,
      })
      .where(and(eq(salesOrders.id, Number(referenceId)), eq(salesOrders.companyId, companyId)))
      .returning();
    if (!updated) throw new Error("Sales order not found");
    return { salesOrderId: updated.id, orderNumber: updated.orderNumber, message: "Sales order approved" };
  }

  const orderData = obj(payload.orderData, "orderData");
  const items = arr(payload.items, "items");
  // The capturing route has already resolved these; re-running the fallback
  // keeps older payloads and API-created approvals consistent, and the parsed
  // values override anything a client may have placed in the payload.
  const analytics = await resolveInvoiceAnalytics(companyId, orderData as any, items as any);
  const orderCustomerId = orderData.customerId ? Number(orderData.customerId) : undefined;
  const orderTotal = Number(orderData.total || 0);
  if (Number.isFinite(orderCustomerId) && orderTotal > 0) {
    await storage.assertCustomerCreditWithinLimit(companyId, orderCustomerId!, orderTotal);
  }
  const created = await db.transaction(async (tx) => {
    if (quotationId) {
      const [quote] = await tx.select().from(quotations)
        .where(and(eq(quotations.id, quotationId), eq(quotations.companyId, companyId))).for("update");
      if (!quote || !["approved", "accepted"].includes(quote.status || "")) {
        throw new Error("Quotation is no longer available for conversion");
      }
      const existing = await tx.query.salesOrders.findFirst({
        where: and(eq(salesOrders.companyId, companyId), eq(salesOrders.quotationId, quotationId)),
      });
      if (existing) return existing;
    }
    const [order] = await tx.insert(salesOrders).values({
      ...orderData,
      quotationId,
      ...(analytics || {}),
      companyId,
      locationId: orderData.locationId ?? null,
      orderNumber: String(orderData.orderNumber || `SO-${Date.now()}`),
      status: "confirmed",
      approvalStatus: "approved",
      approvedBy: userId || null,
      approvedAt: new Date(),
    } as any).returning();
    if (items.length) {
      await tx.insert(salesOrderItems).values(items.map((item) => ({ ...item, salesOrderId: order.id })) as any);
    }
    if (quotationId) {
      await tx.update(quotations).set({ status: "accepted", convertedAt: new Date(), salesOrderId: order.id })
        .where(and(eq(quotations.id, quotationId), eq(quotations.companyId, companyId)));
    }
    return order;
  });
  return { salesOrderId: created.id, orderNumber: created.orderNumber, message: "Sales order created" };
}

async function finalizePurchaseOrder(companyId: number, payload: Payload, referenceId?: string, userId?: string) {
  const purchaseOrderId = Number(referenceId);
  const requisitionId = payload.requisitionId == null ? null : Number(payload.requisitionId);
  if (requisitionId !== null && (!Number.isInteger(requisitionId) || requisitionId <= 0)) {
    throw new Error("Invalid purchase requisition reference");
  }

  const existingOrder = Number.isInteger(purchaseOrderId) && purchaseOrderId > 0;
  const data = existingOrder ? null : obj(payload.purchaseOrderData, "purchaseOrderData");
  const items = data ? arr(payload.items, "items") : [];
  const analytics = data ? (requisitionId !== null
    ? await resolveDepartmentalDimensions(companyId, data, { optional: true })
    : await requireDepartmentalDimensions(companyId, data)) : null;

  const order = await db.transaction(async (tx) => {
    if (requisitionId !== null) {
      const [requisition] = await tx.select().from(purchaseRequisitions)
        .where(and(eq(purchaseRequisitions.id, requisitionId), eq(purchaseRequisitions.companyId, companyId)))
        .for("update");
      if (!requisition) throw new Error("Purchase requisition not found");
      if (requisition.purchaseOrderId) {
        const [linked] = await tx.select().from(purchaseOrders)
          .where(and(eq(purchaseOrders.id, requisition.purchaseOrderId), eq(purchaseOrders.companyId, companyId)));
        if (!linked) throw new Error("The requisition's purchase order could not be found");
        return linked;
      }
      if (!["QUOTE_SELECTED", "PO_PENDING_APPROVAL"].includes(requisition.status) ||
          (payload.selectedQuoteId != null && Number(payload.selectedQuoteId) !== requisition.selectedQuoteId)) {
        throw new Error("The requisition or selected quote has changed since approval was requested");
      }
    }

    let order: typeof purchaseOrders.$inferSelect | undefined;
    if (data) {
      [order] = await tx.insert(purchaseOrders).values(insertPurchaseOrderSchema.parse({
        ...data,
        ...(analytics || {}),
        companyId,
        createdBy: userId,
        status: "SENT",
        expectedDate: dateOrNull(data.expectedDate),
        poNumber: String(data.poNumber || "PO-" + Date.now()),
      })).returning();
      await tx.insert(purchaseOrderItems).values(items.map(item => insertPurchaseOrderItemSchema.parse({
        ...item,
        purchaseOrderId: order!.id,
      })));
    } else {
      const [current] = await tx.select().from(purchaseOrders)
        .where(and(eq(purchaseOrders.id, purchaseOrderId), eq(purchaseOrders.companyId, companyId)))
        .for("update");
      if (!current || !["DRAFT", "SENT"].includes(current.status)) {
        throw new Error("Purchase order is no longer available for approval");
      }
      order = current;
      if (current.status === "DRAFT") {
        [order] = await tx.update(purchaseOrders).set({ status: "SENT", updatedAt: new Date() })
          .where(and(eq(purchaseOrders.id, purchaseOrderId), eq(purchaseOrders.companyId, companyId))).returning();
      }
    }

    if (requisitionId !== null) {
      await tx.update(purchaseRequisitions)
        .set({ status: "CONVERTED", purchaseOrderId: order!.id, updatedAt: new Date() })
        .where(and(eq(purchaseRequisitions.id, requisitionId), eq(purchaseRequisitions.companyId, companyId)));
    }
    return order!;
  });
  return { purchaseOrderId: order.id, poNumber: order.poNumber, message: "Purchase order approved" };
}

async function registerSupplier(companyId: number, payload: Payload) {
  const data = obj(payload.supplierData, "supplierData");
  const supplier = await storage.createSupplier(insertSupplierSchema.parse({ ...data, companyId }) as any);
  return { supplierId: supplier.id, message: "Supplier registered" };
}

/**
 * The capture route checks that the sales order is dispatched before it asks
 * for approval. Approval payloads are persisted and can be approved later, so
 * the executor has to prove the source is still in a fulfiable state before it
 * posts stock and GL rows. Any change here makes the approval fail cleanly;
 * approvals.ts marks the request terminal-failed and never retries it.
 */
async function assertSalesOrderFulfilmentStillValid(
  companyId: number,
  payload: Payload,
  data: Payload,
  items: Payload[],
) {
  const salesOrderId = Number(data.salesOrderId);
  if (!Number.isInteger(salesOrderId) || salesOrderId <= 0) {
    throw new Error("The approval payload has an invalid sales order reference");
  }

  const [order] = await db
    .select()
    .from(salesOrders)
    .where(and(eq(salesOrders.id, salesOrderId), eq(salesOrders.companyId, companyId)))
    .limit(1);
  if (!order) throw new Error(`Sales order ${salesOrderId} no longer exists`);

  const orderApproval = String(order.approvalStatus ?? "none").toLowerCase();
  if (orderApproval === "pending" || orderApproval === "rejected" || orderApproval === "cancelled") {
    throw new Error(`Sales order ${order.orderNumber} is ${orderApproval} and cannot be invoiced`);
  }
  if (String(order.status || "").toLowerCase() === "cancelled") {
    throw new Error(`Sales order ${order.orderNumber} is cancelled and cannot be invoiced`);
  }

  const snapshot: Payload = payload.fulfilmentSnapshot && typeof payload.fulfilmentSnapshot === "object"
    ? payload.fulfilmentSnapshot as Payload
    : {};
  const snapshotPickListId = Number(snapshot.pickListId);
  let pickList;
  if (Number.isInteger(snapshotPickListId) && snapshotPickListId > 0) {
    [pickList] = await db
      .select()
      .from(salesPickLists)
      .where(and(
        eq(salesPickLists.id, snapshotPickListId),
        eq(salesPickLists.companyId, companyId),
        eq(salesPickLists.salesOrderId, salesOrderId),
      ))
      .limit(1);
  } else {
    [pickList] = await db
      .select()
      .from(salesPickLists)
      .where(and(
        eq(salesPickLists.companyId, companyId),
        eq(salesPickLists.salesOrderId, salesOrderId),
        eq(salesPickLists.status, "DISPATCHED"),
      ))
      .orderBy(desc(salesPickLists.id))
      .limit(1);
  }
  if (!pickList) {
    throw new Error(`Sales order ${order.orderNumber} has no active pick list to invoice`);
  }
  if (String(pickList.status || "").toUpperCase() !== "DISPATCHED") {
    throw new Error(`Sales order ${order.orderNumber} pick list is ${pickList.status}, not DISPATCHED`);
  }

  const [pickItems, orderItems] = await Promise.all([
    db.select().from(salesPickListItems).where(eq(salesPickListItems.pickListId, pickList.id)),
    db.select().from(salesOrderItems).where(eq(salesOrderItems.salesOrderId, salesOrderId)),
  ]);

  for (const line of items) {
    const orderItemId = Number(line.salesOrderItemId);
    if (!Number.isInteger(orderItemId) || orderItemId <= 0) continue;
    const quantity = Number(line.quantity ?? 0);
    const pickItem = pickItems.find((row) => Number(row.salesOrderItemId) === orderItemId);
    if (!pickItem) {
      throw new Error(`Order line ${orderItemId} is no longer on the dispatched pick list`);
    }
    if (Number(pickItem.pickedQuantity || 0) + 0.001 < quantity) {
      throw new Error(`Only ${pickItem.pickedQuantity} of order line ${orderItemId} is picked/dispatched; ${quantity} cannot be invoiced`);
    }
    const orderItem = orderItems.find((row) => Number(row.id) === orderItemId);
    if (!orderItem) {
      throw new Error(`Order line ${orderItemId} no longer exists on sales order ${order.orderNumber}`);
    }
    const remaining = Number(orderItem.quantity || 0) - Number(orderItem.invoicedQuantity || 0);
    if (remaining + 0.001 < quantity) {
      throw new Error(`Only ${remaining} of order line ${orderItemId} remains to be invoiced`);
    }
  }
}

export async function createInvoiceFromApproval(
  companyId: number,
  payload: Payload,
  userId?: string,
  transactionType?: string,
) {
  const data = obj(payload.invoiceData, "invoiceData");
  const items = Array.isArray(payload.items) && payload.items.length > 0
    ? payload.items as Payload[]
    : Array.isArray(data.items) ? data.items as Payload[] : [];

  const isImmediateCashSale = data.isPos === true && String(data.paymentMethod || "").toUpperCase() !== "CREDIT";
  const customerId = data.customerId ? Number(data.customerId) : undefined;
  const invoiceTotal = Number(data.total || 0);
  if (!isImmediateCashSale && (transactionType || data.transactionType) !== "CreditNote" && Number.isFinite(customerId) && invoiceTotal > 0) {
    await storage.assertCustomerCreditWithinLimit(companyId, customerId!, invoiceTotal);
  }

  const issuingDeliveryDraft = Boolean(data.sourcePickListId && payload.draftNoteId);
  // A saved draft already holds its place on the sales order; only a new invoice has to claim one.
  if (!payload.draftNoteId && data.salesOrderId !== undefined && data.salesOrderId !== null && data.salesOrderId !== "") {
    const salesOrderId = Number(data.salesOrderId);
    if (!Number.isInteger(salesOrderId) || salesOrderId <= 0) {
      throw new Error("The approval payload has an invalid sales order reference");
    }
    const [existing] = await db
      .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber })
      .from(invoices)
      .where(and(
        eq(invoices.companyId, companyId),
        eq(invoices.salesOrderId, salesOrderId),
        ne(invoices.status, "cancelled"),
      ))
      .limit(1);
    if (existing) {
      throw new Error(`An active invoice (${existing.invoiceNumber}) already exists for this sales order`);
    }
    await assertSalesOrderFulfilmentStillValid(companyId, payload, data, items);
  }

  const analytics = await resolveInvoiceAnalytics(companyId, data as any, items as any, { optional: true });
  const invoiceData = {
    ...data,
    ...(analytics || {}),
    companyId,
    createdBy: userId,
    status: "issued",
    transactionType: transactionType || data.transactionType || undefined,
    issueDate: dateOrNull(data.issueDate) || new Date(),
    dueDate: dateOrNull(data.dueDate) || new Date(),
    items,
  } as any;

  const quotationId = Number(payload.quotationId ?? (payload.referenceType === "quotation_conversion" ? payload.referenceId : null));
  const invoice = quotationId > 0
    ? await db.transaction(async (tx) => {
        const [quote] = await tx.select().from(quotations)
          .where(and(eq(quotations.id, quotationId), eq(quotations.companyId, companyId))).for("update");
        if (!quote || quote.salesOrderId || !["approved", "accepted"].includes(quote.status || "")) {
          throw new Error("Quotation has already been converted or is unavailable");
        }
        const created = await storage.createInvoice({ ...invoiceData, sourceQuotationId: quotationId, status: "draft" }, tx);
        await tx.update(quotations).set({ status: "invoiced", convertedAt: new Date() })
          .where(and(eq(quotations.id, quotationId), eq(quotations.companyId, companyId)));
        return created;
      })
    : payload.draftNoteId === undefined
      ? await storage.createInvoice(invoiceData)
      : await storage.createInvoice(invoiceData, undefined, Number(payload.draftNoteId));
  if (!(quotationId > 0) && !issuingDeliveryDraft) await enqueueApprovedInvoiceFiscalization(invoice.id, companyId, userId);

  return {
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    message: quotationId > 0 ? "Draft invoice created from quotation" : issuingDeliveryDraft ? "Delivery invoice issued" : "Invoice issued and queued for fiscalization",
  };
}

async function createCreditNote(companyId: number, payload: Payload, userId?: string) {
  const invoice = await createInvoiceFromApproval(companyId, payload, userId, "CreditNote");
  return { creditNoteId: invoice.invoiceId, invoiceNumber: invoice.invoiceNumber, message: "Credit note issued" };
}

async function executePayment(companyId: number, payload: Payload, userId?: string) {
  const data = obj(payload.paymentData, "paymentData");
  const analytics = await requireDepartmentalDimensions(companyId, data);
  const payment = await storage.createPayment({
    ...insertPaymentSchema.parse({ ...data, ...(analytics || {}) }),
    companyId,
    createdBy: userId,
    paymentDate: dateOrNull(data.paymentDate) || new Date(),
    amount: String(data.amount),
    exchangeRate: data.exchangeRate ? String(data.exchangeRate) : "1.000000",
  } as any);
  return { paymentId: payment.id, message: "Payment executed" };
}

import { assertAllocation } from "../../shared/settlement.js";
import type { AppliedAmount } from "./settlement-fx.js";

async function executeSupplierPayment(companyId: number, payload: Payload, userId?: string) {
  const data = obj(payload.supplierPaymentData, "supplierPaymentData");
  const allocations = Array.isArray(payload.allocations) ? payload.allocations as Payload[] : [];

  // Approval can happen long after capture. Re-prove every bill is still
  // payable at execution time before any cash or GL row is posted.
  for (const allocation of allocations) {
    const supplierInvoiceId = Number(allocation.supplierInvoiceId);
    if (!Number.isInteger(supplierInvoiceId) || supplierInvoiceId <= 0 || Number(allocation.amount || 0) <= 0) continue;
    await assertSupplierBillPayable(companyId, supplierInvoiceId);
  }

  const analytics = await requireDepartmentalDimensions(companyId, data);
  const payment = await storage.createSupplierPayment(
    insertSupplierPaymentSchema.parse({
      ...data,
      ...(analytics || {}),
      companyId,
      paymentDate: dateOrNull(data.paymentDate) || new Date(),
      createdBy: userId || null,
    }) as any,
    allocations.length > 0
      ? {
          supplierVersion: Number(payload.supplierVersion ?? 0),
          // The payment row keeps the primary bill as its reference, but the
          // legacy single-bill update must be skipped: the callback below
          // applies every allocation once, inside the same payment transaction.
          skipInvoiceUpdate: true,
          onAfterInsert: async (tx: any, paymentId: number) => {
            const applications: AppliedAmount[] = [];
            for (const allocation of allocations) {
              const supplierInvoiceId = Number(allocation.supplierInvoiceId);
              const amount = Number(allocation.amount || 0);
              if (!Number.isInteger(supplierInvoiceId) || supplierInvoiceId <= 0 || amount <= 0) continue;

              const [bill] = await tx.select()
                .from(supplierInvoices)
                .where(and(
                  eq(supplierInvoices.id, supplierInvoiceId),
                  eq(supplierInvoices.companyId, companyId),
                  eq(supplierInvoices.supplierId, Number(data.supplierId || 0)),
                ))
                .limit(1).for("no key update");
              if (!bill) throw new Error(`Supplier bill ${supplierInvoiceId} was not found for this supplier`);

              assertAllocation(bill, amount, data.currency || "USD");
              applications.push({amount, rate: bill.exchangeRate, previouslyPaid: Number(bill.paidAmount || 0)});
              await tx.insert(supplierPaymentAllocations).values({
                companyId,
                supplierPaymentId: paymentId,
                supplierInvoiceId,
                amount: amount.toFixed(2),
              });

              const newPaidAmount = (Number(bill.paidAmount || 0) + amount).toFixed(2);
              await tx.update(supplierInvoices)
                .set({
                  paidAmount: newPaidAmount,
                  status: Number(newPaidAmount) >= Number(bill.totalAmount || 0) ? "paid" : "partial",
                })
                .where(and(
                  eq(supplierInvoices.id, supplierInvoiceId),
                  eq(supplierInvoices.companyId, companyId),
                ));
            }
            return applications;
          },
        }
      : {supplierVersion: Number(payload.supplierVersion ?? 0)},
  );

  return { supplierPaymentId: payment.id, message: "Supplier payment executed" };
}

async function postExpense(companyId: number, payload: Payload) {
  const data = obj(payload.expenseData, "expenseData");
  const analytics = await requireDepartmentalDimensions(companyId, data);
  const expense = await storage.createExpense(insertExpenseSchema.parse({
    ...data,
    ...(analytics || {}),
    companyId,
    expenseDate: dateOrNull(data.expenseDate) || new Date(),
    amount: String(data.amount),
  }) as any);
  return { expenseId: expense.id, message: "Expense posted" };
}

async function approveLeave(companyId: number, payload: Payload, referenceId?: string, userId?: string) {
  const leaveId = Number(referenceId || payload.leaveRequestId);
  if (!leaveId) throw new Error("The approval request has no leave request attached");
  const [request] = await db.select().from(leaveRequests)
    .where(and(eq(leaveRequests.id, leaveId), eq(leaveRequests.companyId, companyId)))
    .limit(1);
  if (!request) throw new Error("Leave request not found");

  return await db.transaction(async (tx) => {
    const [updated] = await tx.update(leaveRequests)
      .set({ status: "APPROVED", approvedBy: userId || null, approvedAt: new Date() })
      .where(and(eq(leaveRequests.id, leaveId), eq(leaveRequests.companyId, companyId)))
      .returning();
    const [balance] = await tx.select().from(leaveBalances)
      .where(and(eq(leaveBalances.employeeId, request.employeeId), eq(leaveBalances.leaveType, request.leaveType)))
      .limit(1);
    if (balance) {
      const used = Number(balance.usedDays) + request.totalDays;
      const available = Number(balance.accruedDays) - used;
      await tx.update(leaveBalances)
        .set({ usedDays: used.toFixed(2), availableDays: available.toFixed(2) })
        .where(eq(leaveBalances.id, balance.id));
    }
    return { leaveRequestId: updated.id, status: updated.status, message: "Leave approved" };
  });
}

async function requisitionIdFrom(payload: Payload, referenceId?: string): Promise<number> {
  const id = Number(referenceId || payload.requisitionId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Purchase requisition not found in approval payload");
  return id;
}

async function decidePurchaseRequisition(
  companyId: number,
  payload: Payload,
  referenceId: string | undefined,
  userId: string,
  decision: "APPROVED" | "REJECTED",
  reviewNotes?: string,
) {
  const id = await requisitionIdFrom(payload, referenceId);
  const [updated] = await db.update(purchaseRequisitions)
    .set({
      status: decision,
      approvedBy: decision === "APPROVED" ? userId : null,
      approvedAt: decision === "APPROVED" ? new Date() : null,
      rejectionReason: decision === "REJECTED" ? reviewNotes || "Rejected by approver" : null,
      updatedAt: new Date(),
    })
    .where(and(eq(purchaseRequisitions.id, id), eq(purchaseRequisitions.companyId, companyId)))
    .returning();
  if (!updated) throw new Error("Purchase requisition not found");
  return {
    requisitionId: updated.id,
    requisitionNumber: updated.requisitionNumber,
    status: updated.status,
    message: decision === "APPROVED" ? "Purchase requisition approved" : "Purchase requisition rejected",
  };
}

export async function approvePurchaseRequisition(
  companyId: number,
  payload: Payload,
  referenceId: string | undefined,
  userId: string,
) {
  return decidePurchaseRequisition(companyId, payload, referenceId, userId, "APPROVED");
}

export async function rejectPurchaseRequisition(
  companyId: number,
  payload: Payload,
  referenceId: string | undefined,
  userId: string,
  reviewNotes?: string,
) {
  return decidePurchaseRequisition(companyId, payload, referenceId, userId, "REJECTED", reviewNotes);
}

export async function resetRequisitionAfterPoRejection(
  companyId: number,
  payload: Payload,
  reviewNotes?: string,
) {
  const id = Number(payload.requisitionId);
  if (!Number.isInteger(id) || id <= 0) return;
  await db.update(purchaseRequisitions)
    .set({ status: "QUOTE_SELECTED", rejectionReason: reviewNotes || "Purchase order approval rejected", updatedAt: new Date() })
    .where(and(eq(purchaseRequisitions.id, id), eq(purchaseRequisitions.companyId, companyId)));
}

/**
 * Executes the side effect for approval types that are not handled by the
 * original workflow executors in approvals.ts.
 */
export async function executeDeferredApprovalAction(
  type: ApprovalType,
  companyId: number,
  payload: Payload,
  userId: string,
  _reviewNotes?: string,
  _requestId?: number,
): Promise<Payload> {
  const referenceId = typeof payload.referenceId === "string" ? payload.referenceId : undefined;

  switch (type) {
    case "quotation":
      return finalizeQuotation(companyId, payload, referenceId);
    case "sales_order":
      return finalizeSalesOrder(companyId, payload, referenceId, userId);
    case "purchase_order":
      return finalizePurchaseOrder(companyId, payload, referenceId, userId);
    case "supplier_registration":
      return registerSupplier(companyId, payload);
    case "requisition":
      return approvePurchaseRequisition(companyId, payload, referenceId, userId);
    case "credit_note":
      return createCreditNote(companyId, payload, userId);
    case "payment_execution":
      if (payload.supplierPaymentData) {
        return executeSupplierPayment(companyId, payload, userId);
      }
      return executePayment(companyId, payload, userId);
    case "leave":
      return approveLeave(companyId, payload, referenceId, userId);
    case "expense":
      return postExpense(companyId, payload);
    case "discount": {
      if (!payload.invoiceData) return { message: "Discount approved", approvedBy: userId };
      const invoice = await createInvoiceFromApproval(companyId, payload, userId);
      return { ...invoice, message: "Discount approved and invoice issued" };
    }
    default:
      throw new Error(`No executor registered for approval type: ${type}`);
  }
}
