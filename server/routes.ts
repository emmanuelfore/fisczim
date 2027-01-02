import { bookCompany } from "./lib/active-books.js";
import { businessRoutes } from "./routes/business.js";
import { isNotVatRegistered } from "./lib/vat-status.js";
import * as accountingOps from "./lib/accounting-operations.js";
import { documentRate } from "./lib/document-rate.js";
import { assertAllocation, isMoney } from "../shared/settlement.js";
import { getAdjustmentNoteReasonError } from "../shared/adjustment-note.js";

import express, { type Express } from "express";
import * as XLSX from "xlsx";
import multer from "multer";
import path from "path";
import fs from "fs";
import os from "os";
import { createServer, type Server } from "http";
// Path resolution helper
const rootDir = process.cwd();
import { storage } from "./storage.js";
import { calculatePurchaseOrderLineTax, purchaseOrderApprovalTotal } from "./lib/purchase-order-amounts.js";
import { parseAsOfDate, parseOptionalRange, parseReportRange, throughEndOfDay } from "../shared/report-dates.js";
import { setupAuth } from "./auth.js";
import authRouter from "./routes/auth.js";
import { api } from "../shared/routes.js";
import { z } from "zod";
import { ZimraDevice, type ReceiptData, ZimraApiError, getZimraBaseUrl, type ZimraConfigResponse, type ZimraTax } from "./zimra.js";
import { sendInvoiceEmail } from './email.js';
import bcrypt from "bcrypt";
import { generateTokens } from "./lib/jwt.js";
import { parse } from "csv-parse/sync";
import { parseStringPromise } from "xml2js";
import crypto from "crypto";
import { logAction } from "./audit.js";
import { startPosShift, endPosShift, addPosTransaction, getOpenShift, getShiftTransactions, getCompanyPosTransactions, shiftInCompany, SHIFT_USER_COLUMNS } from "./lib/pos.js";
import { resolveAuthenticatedCompanyId, resolveShiftCompanyId } from "./lib/pos-scope.js";
import { encryptField } from "./lib/vault.js";
import { seedCompanyDefaults } from "./lib/seeding.js";
import { processInvoiceFiscalization, getCompanyZimraConfig, getZimraLogger, FiscalDeviceBusyError } from "./lib/fiscalization.js";
import { classifyProduct } from "./utils/productClassifier.js";
import { ZimraPreflightError } from "./lib/zimra-preflight.js";
import { buildCompanyTaxMapping } from "./lib/tax-mapping.js";
import {
  DRAFT_INVOICE_STATUSES,
  invoiceFiscalEvidence,
  invoiceEditLevel,
  mayEditField,
  sameInvoiceLines,
  sameInvoiceValue,
} from "./lib/invoice-lifecycle.js";
import { hasInvoiceJournal } from "./lib/invoice-journal.js";
import { takeTurn } from "./lib/one-at-a-time.js";
import sageWebhookRouter from "./lib/sage-webhook.js";
import sageOAuthRouter from "./lib/sage-oauth.js";
import zohoWebhookRouter from "./lib/zoho-webhook.js";
import socialWebhookRouter from "./lib/social-webhook.js";
import publicFiscalRouter from "./api/public-fiscal.js";
import {
  checkCompanyAccess,
  createRequireAuthOrApiKey,
  createRequireOwner,
} from "./lib/company-auth.js";
import { guardMiddleware } from "./lib/guard-middleware.js";
import { requireAccountingPermission, sanitizeBankStatementLines, sanitizeManualJournalPayload } from "./lib/accounting-guards.js";
import {
  getFiscalStateCarrier,
  hasDedicatedBranchFiscalDevice,
} from "./lib/fiscal-state.js";
import v1Router from "./api/v1/index.js";
import busTicketingRouter from "./api/v1/bus-ticketing.js";
import payrollRouter from "./api/v1/payroll.js";
import publicPayrollRouter from "./api/public-payroll.js";
import manufacturingRouter from "./api/v1/manufacturing.js";
import { createRolesPermissionsRouter } from "./routes/roles-permissions.js";
import { createPartnershipsRouter } from "./routes/partnerships.js";
import { createRoutePermissions, PERMISSION_SETS } from "./lib/route-permissions.js";
import { listWithoutSecrets, roleMayHoldSigningKey, secretAccessFor, keepHiddenEmailSecrets, withoutSecrets } from "./lib/company-secrets.js";
import { quotations } from "../shared/schema.js";
import { createCustomerFlowRouter, isApprovedQuotationStatus, resolveCustomerFlowCompany } from "./routes/customer-flow.js";
import { salesOrders, salesPickLists } from "@shared/schema";
import { LekukaDevice, LekukaApiError, generateLekukaKeypair } from "./lekuka.js";
import { LEKUKA_DEFAULT_GATEWAY, getLekukaGatewayUrl } from "../shared/lekuka.js";
import {
  certificateExpiry,
  closeLekukaFiscalDay,
  companyUsesLekuka,
  confirmCompanyCertificate,
  FiscalDayStateError,
  issueCompanyCertificate,
  lekukaDeviceFromCompany,
  openLekukaFiscalDay,
} from "./lib/fiscal-provider.js";
import { createFreightRouter } from "./routes/freight.js";
import { createCrmRouter, createPublicLeadRouter } from "./routes/crm.js";
import { createSocialRouter } from "./routes/social.js";
import { createVehiclesRouter } from "./routes/vehicles.js";
import { createBudgetsRouter } from "./routes/budgets.js";
import { createPriceListsRouter } from "./routes/price-lists.js";
import { createProcurementRouter } from "./routes/procurement.js";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { userHasAnyPermission, userHasPermission } from "./lib/permissions.js";
import { assertCanApproveType, assertNotSelfApproval, deriveApprovalAmount, resolveActionAccess } from "./lib/approval-policies.js";
import { createApprovalRequest } from "./lib/approvals.js";
import { requireApprovalOrContinue } from "./lib/approval-gate.js";
import { assertSupplierBillPayable } from "./lib/approval-executors.js";
import { requireDepartmentalDimensions, resolveInvoiceAnalytics } from "./lib/departmental.js";
import { resolveSalesUnitPrice } from "./lib/pricing.js";
import { confirmGdnReceipt } from "./lib/gdn-confirmation.js";
import {
  APPROVAL_TYPES,
  ALL_PERMISSION_KEYS,
  LEGACY_ROLE_PERMISSIONS,
  REQUEST_ACTION_PERMISSION,
  type ApprovalType,
} from "../shared/permissions.js";
import { db, transactionWithRetry, withDbRetry } from "./db";
import { eq, and, gt, gte, lte, ne, desc, asc, sql, or, ilike, isNull, isNotNull, inArray, like, notInArray } from "drizzle-orm";
import { format } from "date-fns";
import {
  invoices,
  invoiceItems,
  accounts,
  journalEntries,
  ledgerEntries,
  costCenters,
  departments,
  accountingSegments,
  cashbookEntries,
  cashbookEntryLines,
  withholdingTaxRates,
  withholdingTaxCertificates,
  inventoryValuationSnapshots,
  approvalRequests,
  taxObligations,
  mobileMoneyTransactions,
  provisions,
  revenueContracts,
  paymentAllocations,
  validationErrors,
  payments,
  posShifts,
  posShiftTransactions,
  posHolds,
  idempotencyKeys,
  companies,
  companyUsers,
  companyAccessRoles,
  companyRoles,
  companyRolePermissions,
  customers,
  currencies,
  taxTypes,
  productTaxLevies,
  products,
  branches,
  branchUsers,
  branchStocks,
  inventoryLocations,
  inventoryLocationStocks,
  inventoryTransactions,
  inventoryCostComponents,
  productSerialNumbers,
  goodsDeliveryNotes,
  goodsDeliveryNoteItems,
  stockTransfers,
  stockTransferItems,
  purchaseOrders,
  purchaseOrderItems,
  suppliers,
  supplierInvoices,
  supplierInvoiceItems,
  supplierPayments,
  supplierPaymentAllocations,
  financialPeriods,
  bankStatements,
  bankStatementLines,
  expenses,
  zimraLogs,
  auditLogs,
  users,
  insertQuotationSchema,
  insertCompanyAccessRoleSchema,
  insertQuotationItemSchema,
  insertRecurringInvoiceSchema,
  insertPosShiftSchema,
  insertPosHoldSchema,
  insertProductCategorySchema,
  insertSupplierSchema,
  insertPurchaseOrderSchema,
  insertPurchaseOrderItemSchema,
  insertSupplierInvoiceSchema,
  insertSupplierPaymentSchema,
  insertExpenseSchema,
  insertTaxTypeSchema,
  insertInvoiceSchema,
  insertInvoiceItemSchema,
  insertCustomerSchema,
  insertBranchSchema,
  insertBranchStockSchema,
  insertCostCenterSchema,
  type InsertQuotation,
  type InsertRecurringInvoice,
  type Branch,
  type BranchStock,
  priceAdjustments,
  insertPriceAdjustmentSchema,
  insertProductSerialNumberSchema,
  insertWarrantyClaimSchema,
  insertLaybySchema,
  insertLaybyItemSchema,
  insertLaybyPaymentSchema,
  purchaseReturns,
  purchaseReturnItems,
  insertPurchaseReturnSchema,
  insertPurchaseReturnItemSchema,
  fiscalizationJobs,
  recurringInvoices,
  supplierBillMatches,
  refreshTokens,
  restaurantSections,
  restaurantTables,
} from "@shared/schema";
import { paynowService } from "./paynow.js";
import {
  assertNewSupplierInvoiceNumber,
  assertNoOpenReceivingDocument,
  assertPurchaseOrderAvailable,
  assertPurchaseOrderEditable,
  assertReceiptWithinPurchaseOrder,
  getPersistedSupplierBillMatch,
  persistSupplierBillMatch,
  resolveSupplierBillMatch,
} from "./lib/supplier-bill-match.js";
import { threeWayMatchStatus } from "./lib/three-way-match.js";
import { baseCurrencyOf, isLotiFiscalAccount } from "@shared/currency";
import { resolveProductScope } from "@shared/product-scope";
import { isQuotationDocument } from "@shared/quotation-document";
import { allocateOrderDiscount, linesWithOrderDiscount } from "@shared/order-discount";
import { currentVatRate, standardVatRate } from "@shared/vat-rate";
import { NON_OPERATIONAL, isNonOperational, statusOnReturn } from "@shared/client-status";
import { refreshPlatformCustomers } from "./lib/platform-customers.js";
import { OFFLINE_RECEIPT_FIELDS, asCreatedAt, isPhoneSaleNumber, offlineNumbersStillNext, queuedSaleTime, salesOfShift, shiftForQueuedSale } from "./lib/queued-sales.js";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  const POS_VERBOSE_LOGS = process.env.POS_VERBOSE_LOGS === "1";
  const vLog = (...args: any[]) => { if (POS_VERBOSE_LOGS) console.log(...args); };
  const vWarn = (...args: any[]) => { if (POS_VERBOSE_LOGS) console.warn(...args); };
  const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
  const idempotencyCache = new Map<string, { status: number; payload: any; expiresAt: number }>();
  const idempotencyInFlight = new Map<string, Promise<void>>();

  const getIdempotencyKey = (req: any) => {
    const key = req.header?.("Idempotency-Key") || req.header?.("X-Idempotency-Key");
    if (!key) return null;
    return `${req.user?.id || "anonymous"}:${req.method}:${req.originalUrl}:${key}`;
  };

  const sendIdempotentHit = async (req: any, res: any) => {
    const key = getIdempotencyKey(req);
    if (!key) return null;
    // A repeat that arrives while the first attempt is still working waits for its answer.
    for (;;) {
      const cached = idempotencyCache.get(key);
      if (cached && cached.expiresAt >= Date.now()) {
        res.status(cached.status).json({ ...cached.payload, idempotentReplay: true });
        return false;
      }
      if (cached) idempotencyCache.delete(key);
      const running = idempotencyInFlight.get(key);
      if (!running) break;
      await running;
    }
    idempotencyInFlight.set(key, new Promise<void>((resolve) => {
      const release = () => { idempotencyInFlight.delete(key); resolve(); };
      res.once("finish", release);
      res.once("close", release);
    }));

    let stored: any;
    try {
      [stored] = await db
        .select()
        .from(idempotencyKeys)
        .where(eq(idempotencyKeys.key, key))
        .limit(1);
    } catch (err: any) {
      if (err?.code === "42P01") {
        console.warn("[Idempotency] idempotency_keys table is missing; falling back to in-memory request protection.");
        return key;
      }
      throw err;
    }
    if (!stored) return key;
    if (stored.expiresAt < new Date()) {
      await db.delete(idempotencyKeys).where(eq(idempotencyKeys.key, key));
      return key;
    }
    const payload = stored.responseBody as any;
    idempotencyCache.set(key, { status: stored.statusCode, payload, expiresAt: stored.expiresAt.getTime() });
    res.status(stored.statusCode).json({ ...payload, idempotentReplay: true });
    return false;
  };

  const sendIdempotent = (req: any, res: any, key: string | null | false, status: number, payload: any) => {
    if (key) {
      const expiresAt = new Date(Date.now() + IDEMPOTENCY_TTL_MS);
      idempotencyCache.set(key, { status, payload, expiresAt: expiresAt.getTime() });
      db.insert(idempotencyKeys)
        .values({
          key,
          userId: req.user?.id || null,
          method: req.method,
          path: req.originalUrl,
          statusCode: status,
          responseBody: payload,
          expiresAt,
        })
        .onConflictDoUpdate({
          target: idempotencyKeys.key,
          set: { statusCode: status, responseBody: payload, expiresAt },
        })
        .catch((err) => console.error("[Idempotency] Failed to persist key:", err));
    }
    return res.status(status).json(payload);
  };

  const normalizeInvoiceLine = (item: any) => ({
    productId: item.productId ?? null,
    description: item.description || "",
    quantity: Number(item.quantity || 0).toFixed(4),
    unitPrice: Number(item.unitPrice || 0).toFixed(4),
    discountAmount: Number(item.discountAmount || 0).toFixed(4),
    // A text line of an old sale may carry 15% in one copy and today's 15.5% in the other.
    taxRate: (!item.productId && Number(item.taxRate) === 15 ? 15.5 : Number(item.taxRate || 0)).toFixed(4),
    lineTotal: Number(item.lineTotal || 0).toFixed(4),
    taxTypeId: item.taxTypeId ?? null,
    batchId: item.batchId ?? null,
  });

  const findDuplicatePosInvoice = async (input: any, companyId: number, userId: string, shiftId?: number | null, branchId?: number | null, hasIdempotencyKey = false, reader: any = db) => {
    if (!input.isPos || !input.issueDate || !input.items?.length) return null;
    const issueDate = input.issueDate instanceof Date ? input.issueDate : new Date(input.issueDate);
    // A till that sends an Idempotency-Key replays a queued sale with the exact checkout
    // timestamp it was first created with. Matching that instant catches a replay however
    // late it arrives, and does not mistake the next customer buying the same item a few
    // seconds later for one. Callers without a key keep the wider content-based window.
    const windowMs = hasIdempotencyKey ? 0 : 10 * 1000;
    const windowStart = new Date(issueDate.getTime() - windowMs);
    const windowEnd = new Date(issueDate.getTime() + windowMs);

    const conditions = [
      eq(invoices.companyId, companyId),
      eq(invoices.isPos, true),
      or(eq(invoices.status, "paid"), eq(invoices.status, "issued")),
      eq(invoices.transactionType, input.transactionType || "FiscalInvoice"),
      eq(invoices.createdBy, userId),
      gte(invoices.issueDate, windowStart),
      lte(invoices.issueDate, windowEnd),
      eq(invoices.total, String(input.total)),
      eq(invoices.paymentMethod, input.paymentMethod || "CASH"),
      input.customerId ? eq(invoices.customerId, input.customerId) : isNull(invoices.customerId),
    ];
    // The shift may have been closed (or changed) between the first attempt and the replay.
    if (!hasIdempotencyKey) {
      conditions.push(
        shiftId ? eq(invoices.shiftId, shiftId) : isNull(invoices.shiftId),
        branchId ? eq(invoices.branchId, branchId) : isNull(invoices.branchId),
      );
    }

    const candidates = await reader
      .select()
      .from(invoices)
      .where(and(...conditions))
      .orderBy(desc(invoices.createdAt))
      .limit(10);

    const requestedFingerprint = JSON.stringify(input.items.map(normalizeInvoiceLine));
    for (const candidate of candidates) {
      const existingItems = await reader
        .select()
        .from(invoiceItems)
        .where(eq(invoiceItems.invoiceId, candidate.id))
        .orderBy(asc(invoiceItems.id));

      if (JSON.stringify(existingItems.map(normalizeInvoiceLine)) === requestedFingerprint) {
        return candidate;
      }
    }

    return null;
  };

  const findOfflineSyncShift = async (companyId: number, userId: string, issueDate: Date, branchId?: number | null) => {
    const conditions: any[] = [
      eq(posShifts.companyId, companyId),
      eq(posShifts.userId, userId),
      lte(posShifts.startTime, issueDate),
      or(isNull(posShifts.endTime), gte(posShifts.endTime, issueDate)),
    ];
    if (branchId) conditions.push(eq(posShifts.branchId, branchId));

    const [shift] = await db
      .select()
      .from(posShifts)
      .where(and(...conditions))
      .orderBy(desc(posShifts.startTime))
      .limit(1);

    return shift || null;
  };

  /**
   * Server-owned invoice state. Commercial edits are only allowed while the
   * document is still a draft/quote with no fiscal or ledger consequences.
   */
  const INVOICE_SERVER_OWNED_FIELDS = new Set([
    "id", "companyId", "createdAt", "createdBy", "updatedBy", "updatedAt",
    "isFiscalized", "fiscalCode", "fiscalSignature", "qrCodeData",
    "verificationCode", "syncedWithFdms", "fdmsStatus", "submissionId",
    "fiscalDayNo", "receiptCounter", "receiptGlobalNo", "validationStatus",
    "lastValidationAttempt", "paidAmount", "journalEntryId", "shiftId",
    "salesOrderId", "sourcePickListId", "sourceQuotationId", "lockedBy", "lockedAt", "orderStatus", "orderNumber",
    "partnerId", "partnerSnapshot", "revenueSharePercent", "partnerShareAmount",
    "issuerShareAmount", "externalRef", "offlinePreviousHash", "offlineDate",
    "isPos", "tableId", "waiterId", "items",
  ]);

  const invoiceDeletionReasons = (invoice: any): string[] => {
    const reasons: string[] = [];
    const status = String(invoice?.status || "").toLowerCase();
    if (!DRAFT_INVOICE_STATUSES.has(status)) {
      reasons.push(`status is ${invoice?.status || "unknown"}`);
    }
    reasons.push(...invoiceFiscalEvidence(invoice));
    return reasons;
  };

  const validationFailure = (message: string, statusCode = 400): Error & { statusCode: number } =>
    Object.assign(new Error(message), { statusCode });

  const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

  const getInvoicePriceExchangeRate = async (companyId: number, currency: string) => {
    const [configuredCurrency] = await db.select({ exchangeRate: currencies.exchangeRate })
      .from(currencies)
      .where(and(eq(currencies.companyId, companyId), eq(currencies.code, currency)))
      .limit(1);
    const rate = Number(configuredCurrency?.exchangeRate ?? (currency === "USD" ? 1 : NaN));
    if (!Number.isFinite(rate) || rate <= 0) {
      throw validationFailure(`No valid exchange rate is configured for ${currency}`);
    }
    return rate;
  };

  type ResolvedLinePrice = {
    productId: number;
    variationId: number | null;
    unitPrice: number;
    source: "price_list" | "default";
    priceListId: number | null;
    priceListItemId: number | null;
    priceListCode: string | null;
  };

  type ComputedInvoiceAmounts = {
    subtotal: number;
    taxAmount: number;
    total: number;
    /** Total before any order-level discount — used for approval thresholds. */
    grossTotal: number;
    discountAmount: number;
    lineDiscountAmount: number;
    headerDiscountAmount: number;
    items: any[];
    /** Price-list provenance for approval payloads; not persisted as line columns. */
    pricing: ResolvedLinePrice[];
  };

  /**
   * A till sale can reach the server after its products were deleted, for example when the
   * catalogue was loaded again. The customer has paid, so the line is kept as plain text with
   * what the till charged, and no stock moves. Only a product that no longer exists anywhere
   * counts: one that belongs to another company is still refused.
   */
  const detachDeletedProducts = async (company: any, input: any) => {
    const companyId = Number(company.id);
    const items: any[] = input.items;
    const idsOf = (field: string) => Array.from(new Set(items.map((item) => Number(item?.[field])).filter((id) => Number.isInteger(id) && id > 0)));
    const productIds = idsOf("productId");
    if (!productIds.length) return [];
    const existing = new Set((await db.select({ id: products.id }).from(products).where(inArray(products.id, productIds))).map((row) => Number(row.id)));
    const gone = items.filter((item) => item?.productId && !existing.has(Number(item.productId)) &&
      String(item.description || "").trim() && Number(item.quantity) > 0 && Number(item.unitPrice) >= 0);
    if (!gone.length) return [];
    const taxIds = idsOf("taxTypeId");
    const ownTaxIds = new Set(taxIds.length
      ? (await db.select({ id: taxTypes.id }).from(taxTypes)
          .where(and(or(eq(taxTypes.companyId, companyId), isNull(taxTypes.companyId)), inArray(taxTypes.id, taxIds)))).map((row) => Number(row.id))
      : []);
    const companyTaxes = await storage.getTaxTypes(companyId);
    return gone.map((item) => {
      const line = { productId: Number(item.productId), description: String(item.description) };
      item.productId = null;
      if (!ownTaxIds.has(Number(item.taxTypeId))) {
        item.taxTypeId = null;
        // The till may still have charged at the old VAT rate. Only an inclusive price stays
        // what the customer paid when the rate is brought up to date.
        if (input.taxInclusive ?? company.taxInclusive) item.taxRate = String(currentVatRate(company, item.taxRate, companyTaxes));
      }
      return line;
    });
  };

  /**
   * Recomputes invoice money from line items and company-owned product/tax data.
   * Calculated amounts drive storage and approval.
   */
  const computeInvoiceAmountsServer = async (
    companyId: number,
    rawItems: any[],
    options: {
      taxInclusive?: boolean;
      departmentId?: number | string | null;
      customerId?: number | string | null;
      asOf?: Date;
      priceExchangeRate?: number;
      preserveSubmittedUnitPrice?: boolean;
      vatRegistered?: boolean;
      /** Set for new sales: the old 15% on a line without a tax type becomes this company's current rate. */
      currentVatFor?: Parameters<typeof currentVatRate>[0];
      allowManualPriceOverride?: boolean;
      declared?: { discountAmount?: unknown };
      /** Quotation lines cannot store a discount, so theirs stays on the header. */
      keepOrderDiscountOnHeader?: boolean;
    } = {},
  ): Promise<ComputedInvoiceAmounts> => {
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      throw validationFailure("At least one invoice line is required");
    }

    const productIds = rawItems
      .map((item) => Number(item?.productId))
      .filter((id) => Number.isInteger(id) && id > 0);
    const taxTypeIds = Array.from(new Set(rawItems
      .map((item) => Number(item?.taxTypeId))
      .filter((id) => Number.isInteger(id) && id > 0)));

    const productRows = productIds.length
      ? await db.select({
          id: products.id,
          price: products.price,
          taxRate: products.taxRate,
          taxTypeId: products.taxTypeId,
        }).from(products).where(and(eq(products.companyId, companyId), inArray(products.id, productIds)))
      : [];
    const allTaxTypeIds = Array.from(new Set([
      ...taxTypeIds,
      ...productRows.map((product) => Number(product.taxTypeId)).filter((id) => Number.isInteger(id) && id > 0),
    ]));
    const taxTypeRows = allTaxTypeIds.length
      ? await db.select({ id: taxTypes.id, rate: taxTypes.rate })
          .from(taxTypes)
          .where(and(or(eq(taxTypes.companyId, companyId), isNull(taxTypes.companyId)), inArray(taxTypes.id, allTaxTypeIds)))
      : [];

    const productById = new Map(productRows.map((row) => [Number(row.id), row]));
    const taxRateById = new Map(taxTypeRows.map((row) => [Number(row.id), Number(row.rate || 0)]));

    let subtotal = 0;
    let taxAmount = 0;
    let lineDiscountAmount = 0;
    const lineAmounts: Array<{ amount: number; taxRate: number; discount: number }> = [];
    const serverItems: any[] = [];
    const pricing: ResolvedLinePrice[] = [];
    const asOf = options.asOf || new Date();

    for (const raw of rawItems) {
      const quantity = Number(raw?.quantity);
      if (!Number.isFinite(quantity) || !Number.isFinite(Number(raw?.unitPrice))) {
        throw validationFailure("Invoice lines must have a valid quantity and unit price");
      }
      const product = productById.get(Number(raw?.productId));
      if (raw?.productId != null && !product) {
        throw validationFailure(`Product ${raw.productId} does not belong to this company`);
      }
      // Returns go through a credit note, which checks the original sale. Only a freetext
      // line may be negative, as the discount line the invoice form offers.
      if (product && (quantity <= 0 || Number(raw.unitPrice) < 0)) {
        throw validationFailure("Product lines need a quantity above zero and a price that is not negative. Use a credit note for returns.");
      }

      // Store the price resolved from the department or customer price list.
      let unitPrice = roundMoney(Number(raw.unitPrice));
      if (product) {
        const resolved = await resolveSalesUnitPrice({
          companyId,
          productId: Number(product.id),
          departmentId: options.departmentId,
          customerId: options.customerId,
          variationId: raw?.variationId,
          quantity,
          asOf,
          fallbackUnitPrice: product.price,
        });
        const resolvedDocumentUnitPrice = roundMoney(
          resolved.unitPrice * (options.priceExchangeRate ?? 1),
        );
        const requestedUnitPrice = Number(raw?.unitPrice);
        const hasRequestedUnitPrice = raw?.unitPrice !== undefined &&
          raw?.unitPrice !== null && raw?.unitPrice !== "";
        const isManualPriceOverride = options.allowManualPriceOverride &&
          hasRequestedUnitPrice && Number.isFinite(requestedUnitPrice) &&
          (options.preserveSubmittedUnitPrice || Math.abs(requestedUnitPrice - resolvedDocumentUnitPrice) > 0.01);
        // The invoice form supports editable line prices. Keep those entered
        // document-currency prices while still computing every total on-server.
        unitPrice = roundMoney(isManualPriceOverride ? requestedUnitPrice : resolvedDocumentUnitPrice);
        pricing.push({
          productId: Number(product.id),
          variationId: raw?.variationId != null ? Number(raw.variationId) : null,
          unitPrice,
          source: resolved.source,
          priceListId: resolved.priceListId,
          priceListItemId: resolved.priceListItemId,
          priceListCode: resolved.priceListCode,
        });
      }

      let taxTypeId = raw?.taxTypeId != null ? Number(raw.taxTypeId) : product?.taxTypeId ?? null;
      // An explicit, company-valid tax type on the line wins; otherwise use
      // the company product's tax data. Client-supplied rates are a last
      // resort for freetext lines only.
      let taxRate = taxTypeId != null && taxRateById.has(taxTypeId)
        ? Number(taxRateById.get(taxTypeId))
        : product ? Number(product.taxRate ?? 0)
        : Number(raw?.taxRate ?? 0);
      if (options.currentVatFor && taxRate === 15 && !(taxTypeId != null && taxRateById.has(taxTypeId))) {
        taxRate = currentVatRate(options.currentVatFor, taxRate, await storage.getTaxTypes(companyId));
      }
      // A company without VAT registration must not charge VAT from a stale
      // product/tax-type default.
      if (options.vatRegistered === false && taxRate > 0) {
        taxRate = 0;
        taxTypeId = null;
      }
      if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
        throw validationFailure("Invoice line tax rate must be between 0 and 100");
      }

      const lineDiscount = Math.max(0, Number(raw?.discountAmount ?? 0));
      if (!Number.isFinite(lineDiscount)) {
        throw validationFailure("Invoice line discount must be a valid amount");
      }
      const grossLine = quantity * unitPrice;
      if (lineDiscount > Math.abs(grossLine) + 0.01) {
        throw validationFailure("A line discount cannot exceed the line value");
      }

      // Negative freetext lines are the existing client representation of a
      // stand-alone discount. Count them as discount exposure; product lines
      // already use the authoritative price above.
      if (!product && grossLine < 0) lineDiscountAmount += Math.abs(grossLine);
      lineDiscountAmount += lineDiscount;

      const netLine = grossLine - lineDiscount;
      if (options.taxInclusive) {
        const net = netLine / (1 + taxRate / 100);
        subtotal += net;
        taxAmount += netLine - net;
      } else {
        subtotal += netLine;
        taxAmount += netLine * (taxRate / 100);
      }

      lineAmounts.push({ amount: roundMoney(netLine), taxRate, discount: lineDiscount });
      serverItems.push({
        ...raw,
        productId: raw?.productId ?? null,
        taxTypeId: taxTypeId ?? null,
        taxRate: taxRate.toFixed(2),
        quantity: String(quantity),
        unitPrice: roundMoney(unitPrice).toFixed(2),
        discountAmount: lineDiscount.toFixed(2),
        lineTotal: roundMoney(netLine).toFixed(2),
      });
    }

    subtotal = roundMoney(subtotal);
    taxAmount = roundMoney(taxAmount);
    const grossTotal = roundMoney(subtotal + taxAmount);
    if (grossTotal < 0) throw validationFailure("The discounts are larger than the items being sold.");
    const declared = options.declared || {};
    let headerDiscountAmount = 0;
    if (declared.discountAmount !== undefined && declared.discountAmount !== null && declared.discountAmount !== "") {
      const declaredDiscount = Number(declared.discountAmount);
      if (!Number.isFinite(declaredDiscount) || declaredDiscount < 0) {
        throw validationFailure("Client-supplied discountAmount must be a non-negative amount");
      }
      if (declaredDiscount > grossTotal + 0.01) {
        throw validationFailure("A discount cannot exceed the invoice total");
      }
      headerDiscountAmount = roundMoney(declaredDiscount);
    }
    let total = roundMoney(grossTotal - headerDiscountAmount);

    // The discount lowers the taxable value, so the lines carry it. Tax, ledger postings,
    // fiscal receipts and later credit notes all follow from the line amounts.
    if (headerDiscountAmount > 0 && !options.keepOrderDiscountOnHeader) {
      const reductions = allocateOrderDiscount(lineAmounts, headerDiscountAmount, Boolean(options.taxInclusive));
      subtotal = 0;
      taxAmount = 0;
      lineAmounts.forEach((line, index) => {
        const amount = roundMoney(line.amount - reductions[index]);
        const net = options.taxInclusive ? amount / (1 + line.taxRate / 100) : amount;
        subtotal += net;
        taxAmount += options.taxInclusive ? amount - net : amount * (line.taxRate / 100);
        serverItems[index].discountAmount = roundMoney(line.discount + reductions[index]).toFixed(2);
        serverItems[index].lineTotal = amount.toFixed(2);
      });
      subtotal = roundMoney(subtotal);
      taxAmount = roundMoney(taxAmount);
      total = roundMoney(subtotal + taxAmount);
    }

    return {
      subtotal,
      taxAmount,
      total,
      grossTotal,
      discountAmount: roundMoney(lineDiscountAmount + headerDiscountAmount),
      lineDiscountAmount: roundMoney(lineDiscountAmount),
      headerDiscountAmount,
      items: serverItems,
      pricing,
    };
  };

  /**
   * Quotations use the same tenant-owned product/tax recomputation as invoices.
   * Persist the computed lines and totals when an approval defers the write.
   */
  const computeQuotationAmountsServer = async (
    companyId: number,
    quotationData: any,
    rawItems: any[],
  ) => {
    const declared = quotationData.discountAmount !== undefined
      ? { ...quotationData, discountAmount: quotationData.discountAmount }
      : quotationData;
    const company = await storage.getCompany(companyId);
    const priceExchangeRate = await getInvoicePriceExchangeRate(companyId, quotationData.currency || "USD");
    const computed = await computeInvoiceAmountsServer(companyId, rawItems, {
      taxInclusive: Boolean(quotationData.taxInclusive),
      vatRegistered: Boolean(company?.vatRegistered),
      currentVatFor: company,
      // Quotations support editable line prices (including products whose catalogue price is 0).
      // All totals and tax rates are still strictly recomputed server-side.
      allowManualPriceOverride: true,
      preserveSubmittedUnitPrice: true,
      priceExchangeRate,
      departmentId: quotationData.departmentId,
      customerId: quotationData.customerId,
      asOf: quotationData.issueDate instanceof Date ? quotationData.issueDate : new Date(),
      declared,
      keepOrderDiscountOnHeader: true,
    });
    const items = computed.items.map((item) => insertQuotationItemSchema.parse({
      productId: item.productId ?? null,
      description: item.description ?? "",
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      taxRate: item.taxRate,
      taxTypeId: item.taxTypeId ?? null,
      lineTotal: item.lineTotal,
      cogsAmount: item.cogsAmount ?? null,
    }));
    return { ...computed, items };
  };

  /** Picks a real company admin/owner to attribute API-initiated approvals to. */
  const resolveApiApprovalPrincipal = async (companyId: number): Promise<string | null> => {
    const rows = await db
      .select({ userId: companyUsers.userId, role: companyUsers.role, legacyRole: companyRoles.legacyRole })
      .from(companyUsers)
      .leftJoin(companyRoles, eq(companyUsers.companyRoleId, companyRoles.id))
      .where(eq(companyUsers.companyId, companyId))
      .limit(100);
    const isAdminRow = (row: (typeof rows)[number]) => {
      const role = String(row.role || row.legacyRole || "").toLowerCase();
      return role === "owner" || role === "admin";
    };
    const ranked = rows
      .filter((row) => row.userId && isAdminRow(row))
      .sort((a, b) => {
        const role = (row: (typeof rows)[number]) => String(row.role || row.legacyRole || "").toLowerCase();
        return (role(a) === "owner" ? 0 : 1) - (role(b) === "owner" ? 0 : 1);
      });
    return ranked[0]?.userId || null;
  };

  const getLocationLabel = (branchId?: number | null) =>
    branchId ? `Branch ${branchId}` : "Warehouse";

  const ensureBranchBelongsToCompany = async (
    tx: any,
    branchId: number | null | undefined,
    companyId: number,
  ) => {
    if (!branchId) return;
    const [branch] = await tx
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.companyId, companyId)))
      .limit(1);
    if (!branch) throw new Error(`Branch ${branchId} does not belong to this company.`);
  };

  const getStockAtLocation = async (
    tx: any,
    productId: number,
    branchId?: number | null,
  ) => {
    if (branchId) {
      const [stock] = await tx
        .select()
        .from(branchStocks)
        .where(and(eq(branchStocks.branchId, branchId), eq(branchStocks.productId, productId)))
        .limit(1);
      return Number(stock?.stockLevel || 0);
    }

    const [product] = await tx
      .select({ stockLevel: products.stockLevel })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    return Number(product?.stockLevel || 0);
  };

  const adjustStockAtLocation = async (
    tx: any,
    productId: number,
    quantityDelta: number,
    branchId?: number | null,
  ) => {
    // 1. If branchId is specified, sum all location stock levels for this branch and update branchStocks
    if (branchId) {
      const branchLocations = await tx
        .select({ id: inventoryLocations.id })
        .from(inventoryLocations)
        .where(eq(inventoryLocations.branchId, branchId));
      
      const locationIds = branchLocations.map((l: any) => l.id);
      
      let totalBranchStock = 0;
      if (locationIds.length > 0) {
        const [sumRow] = await tx
          .select({
            total: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric), 0)`
          })
          .from(inventoryLocationStocks)
          .where(and(
            inArray(inventoryLocationStocks.locationId, locationIds),
            eq(inventoryLocationStocks.productId, productId)
          ));
        totalBranchStock = Number(sumRow?.total || 0);
      }

      const [stock] = await tx
        .select()
        .from(branchStocks)
        .where(and(eq(branchStocks.branchId, branchId), eq(branchStocks.productId, productId)))
        .limit(1);

      if (stock) {
        await tx.update(branchStocks).set({ stockLevel: totalBranchStock.toString() }).where(eq(branchStocks.id, stock.id));
      } else {
        await tx.insert(branchStocks).values({
          branchId,
          productId,
          stockLevel: totalBranchStock.toString(),
        });
      }
    }

    // 2. Sum all locations for the company to update products.stockLevel (Global Product Stock)
    const [productRow] = await tx
      .select({ companyId: products.companyId })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    
    if (productRow) {
      const companyLocations = await tx
        .select({ id: inventoryLocations.id })
        .from(inventoryLocations)
        .where(eq(inventoryLocations.companyId, productRow.companyId));
      
      const companyLocIds = companyLocations.map((l: any) => l.id);
      let totalCompanyStock = 0;
      if (companyLocIds.length > 0) {
        const [sumRow] = await tx
          .select({
            total: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric), 0)`
          })
          .from(inventoryLocationStocks)
          .where(and(
            inArray(inventoryLocationStocks.locationId, companyLocIds),
            eq(inventoryLocationStocks.productId, productId)
          ));
        totalCompanyStock = Number(sumRow?.total || 0);
      }

      await tx.update(products).set({ stockLevel: totalCompanyStock.toString() }).where(eq(products.id, productId));
    }

    return 0;
  };

  const resolveInventoryLocation = async (
    tx: any,
    companyId: number,
    input: { locationId?: number | null; branchId?: number | null; defaultWarehouse?: boolean },
  ) => {
    const locations = await ensureCompanyInventoryLocations(tx, companyId);
    let location = input.locationId
      ? locations.find((item: any) => item.id === Number(input.locationId))
      : undefined;

    if (!location && input.branchId) {
      location = locations.find((item: any) => item.branchId === Number(input.branchId));
    }

    if (!location && input.defaultWarehouse) {
      location =
        locations.find((item: any) => item.type === "WAREHOUSE" && item.isDefaultDispatch) ||
        locations.find((item: any) => item.type === "WAREHOUSE" && !item.branchId);
    }

    if (!location || !location.isActive || location.code==="IN-TRANSIT") throw new Error("Choose an active stock location outside transit.");
    if (location.companyId !== companyId) throw new Error("Inventory location does not belong to this company.");
    return location;
  };

  const getStockAtInventoryLocation = async (
    tx: any,
    productId: number,
    locationId: number,
  ) => {
    const [stock] = await tx
      .select()
      .from(inventoryLocationStocks)
      .where(and(eq(inventoryLocationStocks.locationId, locationId), eq(inventoryLocationStocks.productId, productId)))
      .limit(1);
    return Number(stock?.stockLevel || 0);
  };

  const { adjustLocationStock: adjustStockAtInventoryLocation, lockProducts, ensureCompanyInventoryLocations, resolveReceivingLocation, followLocationStock } = await import("./lib/location-stock.js");

  const ensureTransitLocation = async (tx: any, companyId: number) => {
    let [location] = await tx
      .select()
      .from(inventoryLocations)
      .where(and(eq(inventoryLocations.companyId, companyId), eq(inventoryLocations.code, "IN-TRANSIT")))
      .limit(1);
    
    if (!location) {
      const [created] = await tx.insert(inventoryLocations).values({
        companyId,
        type: "VAN",
        name: "In-Transit Goods",
        code: "IN-TRANSIT",
        isActive: true,
      }).returning();
      location = created;
    }
    return location;
  };

  const locationDisplayName = (location: any) =>
    location?.name || (location?.branchId ? `Branch ${location.branchId}` : "Main Warehouse");

  const shiftNotFound = (res: any) =>
    res.status(404).json({ message: "Shift not found for the company you are acting on." });

  /** Closing a shift only signs it off when the person closing it may approve reconciliations. */
  const shiftApprover = async (req: any, companyId: number): Promise<string | undefined> =>
    req.body?.reconciledBy && await userHasPermission(req.user.id, companyId, "pos.reconcile", !!req.user.isSuperAdmin)
      ? req.user.id
      : undefined;

  /** A shift belongs to whoever opened it; a supervisor may act on it for them. */
  const mayActOnShift = async (req: any, shiftId: number, companyId: number): Promise<boolean> => {
    const shift = await db.query.posShifts.findFirst({ where: shiftInCompany(shiftId, companyId), columns: { userId: true } });
    if (!shift || shift.userId === req.user?.id) return true;
    return userHasAnyPermission(req.user?.id, companyId, ["pos.void", "pos.reconcile"], !!req.user?.isSuperAdmin);
  };

  const buildShiftSummary = async (shiftId: number, companyId: number) => {
    const shift = await db.query.posShifts.findFirst({ where: shiftInCompany(shiftId, companyId) });
    if (!shift) return null;

    const shiftInvoices = await db.select().from(invoices)
      .where(and(eq(invoices.shiftId, shiftId), eq(invoices.companyId, companyId), ne(invoices.status, "draft")));
    const transactions = await getShiftTransactions(shiftId, companyId);
    const companyBaseCurrency = await db.query.currencies.findFirst({
      where: and(eq(currencies.companyId, shift.companyId), eq(currencies.isBase, true))
    });

    const invoiceSign = (inv: any) => inv.transactionType === "CreditNote" ? -1 : 1;
    const totalSales = shiftInvoices.reduce((sum, inv: any) => sum + invoiceSign(inv) * Number(inv.total || 0), 0);
    const refundTotal = shiftInvoices
      .filter((inv: any) => inv.transactionType === "CreditNote")
      .reduce((sum, inv: any) => sum + Number(inv.total || 0), 0);
    const totalPayouts = transactions.filter((t: any) => t.type === "PAYOUT").reduce((sum: number, t: any) => sum + Number(t.amount || 0), 0);
    const totalDrops = transactions.filter((t: any) => t.type === "DROP").reduce((sum: number, t: any) => sum + Number(t.amount || 0), 0);
    const cashSales = shiftInvoices
      .filter((inv: any) => String(inv.paymentMethod || "CASH").toUpperCase() === "CASH")
      .reduce((sum, inv: any) => sum + invoiceSign(inv) * Number(inv.total || 0), 0);
    const expectedCash = Number(shift.openingBalance || 0) + cashSales - totalPayouts - totalDrops;
    const actualCash = shift.actualCash == null ? null : Number(shift.actualCash);
    const variance = actualCash == null ? null : actualCash - expectedCash;
    const salesByPaymentMethod = shiftInvoices.reduce((acc: Record<string, number>, inv: any) => {
      const method = String(inv.paymentMethod || "CASH").toUpperCase();
      acc[method] = (acc[method] || 0) + invoiceSign(inv) * Number(inv.total || 0);
      return acc;
    }, {});
    const lastTx = transactions[0];
    const lastTxTime = lastTx ? new Date(lastTx.createdAt!) : new Date(shift.startTime!);
    const cashSinceLastTx = shiftInvoices
      .filter((inv: any) => String(inv.paymentMethod || "CASH").toUpperCase() === "CASH" && new Date(inv.issueDate) > lastTxTime)
      .reduce((sum, inv: any) => sum + invoiceSign(inv) * Number(inv.total || 0), 0);
    const totalsByCurrency: Record<string, any> = {};

    const baseCurr = companyBaseCurrency?.code || "USD";
    totalsByCurrency[baseCurr] = {
      currency: baseCurr,
      totalSales: 0,
      cashSales: 0,
      refundTotal: 0,
      salesByPaymentMethod: {},
      totalPayouts,
      totalDrops,
      openingBalance: Number(shift.openingBalance || 0),
      expectedCash: Number(shift.openingBalance || 0) - totalPayouts - totalDrops
    };

    shiftInvoices.forEach((inv: any) => {
      const curr = inv.currency || companyBaseCurrency?.code || "USD";
      if (!totalsByCurrency[curr]) {
        totalsByCurrency[curr] = {
          currency: curr,
          totalSales: 0,
          cashSales: 0,
          refundTotal: 0,
          salesByPaymentMethod: {},
          totalPayouts: 0,
          totalDrops: 0,
          openingBalance: 0,
          expectedCash: 0
        };
      }
      const isRefund = inv.transactionType === "CreditNote";
      const sign = isRefund ? -1 : 1;
      const amount = Number(inv.total || 0);

      totalsByCurrency[curr].totalSales += sign * amount;
      if (isRefund) totalsByCurrency[curr].refundTotal += amount;
      if (String(inv.paymentMethod || "CASH").toUpperCase() === "CASH") {
        totalsByCurrency[curr].cashSales += sign * amount;
        totalsByCurrency[curr].expectedCash += sign * amount;
      }
      const method = String(inv.paymentMethod || "CASH").toUpperCase();
      totalsByCurrency[curr].salesByPaymentMethod[method] = (totalsByCurrency[curr].salesByPaymentMethod[method] || 0) + sign * amount;
    });

    return {
      shiftId,
      status: shift.status,
      openedAt: shift.startTime,
      closedAt: shift.endTime,
      openingBalance: Number(shift.openingBalance || 0).toFixed(2),
      actualCash: actualCash == null ? null : actualCash.toFixed(2),
      totalSales: totalSales.toFixed(2),
      refundTotal: refundTotal.toFixed(2),
      transactionCount: shiftInvoices.length,
      totalPayouts: totalPayouts.toFixed(2),
      totalDrops: totalDrops.toFixed(2),
      cashSales: cashSales.toFixed(2),
      expectedCash: expectedCash.toFixed(2),
      variance: variance == null ? null : variance.toFixed(2),
      cashSinceLastTx: cashSinceLastTx.toFixed(2),
      lastTxTime: lastTx ? lastTx.createdAt : null,
      salesByPaymentMethod,
      currency: shiftInvoices[0]?.currency || companyBaseCurrency?.code || "USD",
      totalsByCurrency

    };
  };

  setupAuth(app);

  // Custom authentication routes
  app.use("/api/auth", authRouter);

  // Force route to be kept in bundle
  app.get("/api/user", (req: any, res: express.Response) => {
    if (!req.isAuthenticated()) return res.json({ user: null });
    const { password: _password, pin: _pin, ...safeUser } = req.user;
    res.json({ user: safeUser });
  });

  app.patch("/api/user", (req: any, res: express.Response, next: express.NextFunction) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    next();
  }, async (req: any, res: express.Response) => {
    try {
      const { name } = req.body;
      if (!name) return res.status(400).json({ message: "Name cannot be empty" });
      const updatedUser = await storage.updateUser(req.user!.id, { name });
      const { password: _password, pin: _pin, ...safeUser } = updatedUser as any;
      res.json(safeUser);
    } catch (err: any) {
      console.error("Update User Error:", err);
      res.status(500).json({ message: "Failed to update profile", error: err.message });
    }
  });

  const requireAuth = async (req: any, res: any, next: any) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: "Unauthorized: Authentication required" });
    }
    next();
  };

  const requireCompanyAuth = async (req: any, res: any, next: any) => {
    try {
      if (!req.isAuthenticated()) {
        return res.status(401).json({ message: "Unauthorized: Authentication required" });
      }
      const rawId = req.params?.companyId ?? req.params?.id ?? req.query?.companyId ?? req.body?.companyId ?? req.user?.companyId;
      const companyId = Number(rawId);
      if (!Number.isInteger(companyId) || companyId <= 0) {
        return res.status(400).json({ message: "Invalid company ID" });
      }
      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) {
        return res.status(403).json({
          code: "COMPANY_ACCESS_DENIED",
          message: "Forbidden: You do not have access to this company",
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };

  const assertSafeGatewayUrl = (rawUrl: string): string => {
    const trimmed = String(rawUrl || "").trim();
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw Object.assign(new Error("Invalid gateway URL"), { statusCode: 400 });
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw Object.assign(new Error("Gateway URL must use http or https"), { statusCode: 400 });
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const blockedHost =
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^f[cd][0-9a-f]{2}:/i.test(host) ||
      /^fe[89ab][0-9a-f]:/i.test(host);
    if (blockedHost) {
      throw Object.assign(new Error("Gateway URL cannot target private or loopback addresses"), { statusCode: 400 });
    }
    return trimmed;
  };

  const getBranchId = (req: any): number | undefined => {
    const header = req.headers["x-branch-id"];
    if (!header) return undefined;
    const bid = parseInt(header as string);
    return isNaN(bid) ? undefined : bid;
  };

  const getCatalogCashierBranchIds = async (user: any, companyId: number, companyBranches: Branch[]) => {
    if (!user?.id || user.isSuperAdmin || !companyBranches.some(branch => branch.productCatalogEnabled)) {
      return undefined;
    }
    if (await storage.getCompanyUserRole(user.id, companyId) !== "cashier") return undefined;
    const assigned = await storage.getUserBranches(user.id);
    const activeBranchIds = new Set(companyBranches.filter(branch => branch.isActive !== false).map(branch => branch.id));
    return new Set(assigned.filter(branch => activeBranchIds.has(branch.id)).map(branch => branch.id));
  };

  /**
   * Cost-center report filter. Accepts `costCenterId` (and the `costCenter`
   * alias used by the daily sales screens). The ID is validated against the
   * resolved company so a crafted query cannot read another tenant's centers.
   */
  const getCostCenterId = async (req: any, companyId: number): Promise<number | undefined> => {
    const raw = req.query?.costCenterId ?? req.query?.costCenter;
    if (raw === undefined || raw === null || raw === "" || raw === "all") return undefined;
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [center] = await db.select({ id: costCenters.id })
      .from(costCenters)
      .where(and(eq(costCenters.id, id), eq(costCenters.companyId, companyId)))
      .limit(1);
    return center?.id;
  };

  const getUserOwnerGroupScope = async (userId?: string): Promise<string | undefined> => {
    if (!userId) return undefined;
    const user = await storage.getUser(userId);
    const scope = user?.ownerGroupScope?.trim();
    return scope || undefined;
  };

  app.get("/api/health", (_req, res) => {
    console.log(`[HEALTH] Health check from ${_req.ip}`);
    res.json({ ok: true });
  });

  // Public config endpoint — tells the client which country/brand this deployment is
  app.get("/api/config", (_req, res) => {
    const countryScope = (process.env.COUNTRY_SCOPE || "").trim().toLowerCase();
    res.json({
      countryScope: countryScope || "zimbabwe",
      fiscalProvider: countryScope === "lesotho" ? "LEKUKA" : "ZIMRA",
      // The client bakes its surface in at build time (VITE_PRODUCT_SCOPE); this
      // only reports what the server was started with, so ops can tell the two
      // apart when they disagree.
      productScope: resolveProductScope(process.env.PRODUCT_SCOPE),
    });
  });

  // CSV Upload Configuration
  const csvUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: (_req, file, cb) => {
      if (file.mimetype === 'text/csv' || file.mimetype === 'application/vnd.ms-excel') {
        cb(null, true);
      } else {
        cb(null, false);
      }
    }
  });

  // Image Upload Configuration
  const uploadsDir = path.join(process.cwd(), "uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const ALLOWED_IMAGE_MIME_TO_EXT: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
  };

  const imageStorage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, uploadsDir);
    },
    filename: (_req, file, cb) => {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      const ext = ALLOWED_IMAGE_MIME_TO_EXT[file.mimetype] || ".bin";
      cb(null, uniqueSuffix + ext);
    },
  });

  const imageUpload = multer({
    storage: imageStorage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: (_req, file, cb) => {
      if (Object.prototype.hasOwnProperty.call(ALLOWED_IMAGE_MIME_TO_EXT, file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error("Invalid file type. Only JPEG, PNG, WebP, and GIF images are allowed."));
      }
    }
  });

  app.use("/uploads", (_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  }, express.static(uploadsDir));

  app.post("/api/upload", requireAuth, (req, res, next) => {
    imageUpload.single("image")(req, res, (err) => {
      if (err) {
        return res.status(400).json({ message: "Upload failed: " + err.message });
      }
      next();
    });
  }, (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded or invalid format" });
      }
      const url = `/uploads/${req.file.filename}`;
      res.json({ url });
    } catch (error: any) {
      console.error("Upload Error:", error);
      res.status(500).json({ message: "Upload failed: " + error.message });
    }
  });




  const requireOwner = createRequireOwner(storage);

  const requireAuthOrApiKey = createRequireAuthOrApiKey(storage);

  // Accounting writes are interactive-only and require an explicit permission. API keys
  // may read reconciliations but must never post bills, receipts or GL entries.
  const assertAccountingAccess = async (
    req: any,
    res: any,
    companyId: number,
    permission: string,
  ): Promise<boolean> => {
    const user = req.user as any;
    if (user?.isApiKey) {
      res.status(403).json({ message: "API keys cannot post accounting documents." });
      return false;
    }
    if (!user?.id) {
      res.status(401).json({ message: "Authentication required" });
      return false;
    }
    if (!(await checkCompanyAccess(storage, user, companyId))) {
      res.status(403).json({ message: "Access denied" });
      return false;
    }
    if (!(await userHasPermission(user.id, companyId, permission, !!user.isSuperAdmin))) {
      res.status(403).json({ message: `You do not have permission for this accounting action (${permission}).` });
      return false;
    }
    return true;
  };

  app.use("/api/companies/:companyId/business", requireAuth, businessRoutes(assertAccountingAccess));
  const apiLogger = async (req: any, res: any, next: any) => {
    const startTime = Date.now();
    
    // We will extract companyId later, either from params or req.company
    // We need to wait until the request finishes to have accurate status codes
    
    const originalSend = res.send;

    res.send = function (body: any) {
      const responseTime = Date.now() - startTime;
      const companyId = req.params?.id ? Number(req.params.id) : (req.company?.id || null);
      
      let responseBody = body;
      try {
        if (typeof body === 'string') {
          responseBody = JSON.parse(body);
        }
      } catch (e) {
        // Leave as string if not JSON
      }

      originalSend.call(this, body);

      if (companyId) {
        storage.createApiLog({
          companyId,
          endpoint: req.originalUrl || req.url,
          method: req.method,
          requestPayload: req.body || null,
          responsePayload: responseBody,
          statusCode: res.statusCode
        }).catch(err => console.error("Failed to log API request:", err));
      }
    };

    next();
  };

  // Alias /api/zimra/* routes to auto-inject companyId for API key users
  app.use("/api/zimra", requireAuthOrApiKey, (req, res, next) => {
    if ((req as any).apiKeyCompanyId) {
      // In app.use('/prefix'), req.url is the remaining path
      req.url = `/api/companies/${(req as any).apiKeyCompanyId}/zimra${req.url}`;
      return (app as any).handle(req, res);
    }
    next();
  });

  // Universal alias for fiscal endpoints (provider-agnostic: ZIMRA + LEKUKA)
  app.use("/api/fiscal", requireAuthOrApiKey, (req, res, next) => {
    if ((req as any).apiKeyCompanyId) {
      req.url = `/api/companies/${(req as any).apiKeyCompanyId}/zimra${req.url}`;
      return (app as any).handle(req, res);
    }
    next();
  });

  // Role permissions for endpoints that only check company membership themselves.
  // After the aliases above, so a rewritten path is checked as what it became.
  app.use("/api", createRoutePermissions((req) => resolveCustomerFlowCompany(req)));

  const requireSuperAdmin = async (req: any, res: any, next: any) => {
    if (!req.isAuthenticated()) return res.sendStatus(401);
    if (!req.user.isSuperAdmin) return res.status(403).json({ message: "SuperAdmin access required" });
    next();
  };

  const requireSystemAdmin = async (req: any, res: any, next: any) => {
    if (!req.isAuthenticated()) return res.sendStatus(401);
    if (!req.user?.isSuperAdmin) {
      return res.status(403).json({ message: "System admin access required" });
    }
    next();
  };

  app.get("/api/system/mac-address", requireAuth, (req, res) => {
    try {
      const interfaces = os.networkInterfaces();
      const addresses: string[] = [];

      for (const name of Object.keys(interfaces)) {
        const networkInterface = interfaces[name];
        if (!networkInterface) continue;

        for (const iface of networkInterface) {
          // Skip internal (loopback) and non-ipv4/ipv6 addresses
          // We want physical MACs, which usually have a colon-separated format
          if (!iface.internal && iface.mac && iface.mac !== '00:00:00:00:00:00') {
            addresses.push(iface.mac.toUpperCase());
          }
        }
      }

      // Return unique MAC addresses
      res.json({ macAddresses: [...new Set(addresses)] });
    } catch (err: any) {
      res.status(500).json({ message: "Failed to detect MAC addresses: " + err.message });
    }
  });


  // Helper to ensure active subscription for production use
  const ensureSubscription = async (company: any, res: any) => {
    if (company.zimraEnvironment === 'production') {
      const activeSub = await storage.getActiveSubscriptionByDevice(
        company.id,
        company.fdmsDeviceSerialNo || "UNKNOWN",
        company.registeredMacAddress || ""
      );
      if (!activeSub) {
        res.status(402).json({
          message: "Active subscription required for PRODUCTION fiscalization",
          suggestion: "Please subscribe your device to enable production mode.",
          deviceSerialNo: company.fdmsDeviceSerialNo,
          macAddress: company.registeredMacAddress
        });
        return false;
      }
    }
    return true;
  };

  // TEMPORARY DEBUG ENDPOINT
  app.get("/api/debug/logs", requireSystemAdmin, async (_req, res) => {
    try {
      const { db } = await import("./db.js");
      const { zimraLogs } = await import("../shared/schema.js");

      const logs = await db.select().from(zimraLogs).limit(20);
      res.json({ count: logs.length, logs });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // --- Job Logs & Reporting ---
  
  // Get all job logs with optional filters
  app.get("/api/jobs/logs", requireAuth, async (req, res) => {
    try {
      const jobName = req.query.jobName as string | undefined;
      const status = req.query.status as string | undefined;
      const companyId = req.query.companyId ? Number(req.query.companyId) : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : undefined;

      // IDOR check: if companyId is provided, verify access
      if (companyId) {
        const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
        if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      } else if (!req.user?.isSuperAdmin) {
        // Non-admin users must scope to their company
        return res.status(400).json({ message: "companyId is required" });
      }

      const logs = await storage.getJobLogs({ jobName, status, companyId, limit });
      res.json(logs);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Get specific job log by ID
  app.get("/api/jobs/logs/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const log = await storage.getJobLogById(id);
      if (!log) return res.status(404).json({ message: "Job log not found" });
      if (log.companyId) {
        const hasAccess = await checkCompanyAccess(storage, req.user, log.companyId);
        if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      } else if (!req.user?.isSuperAdmin) {
        return res.status(403).json({ message: "Forbidden" });
      }
      res.json(log);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Get job report with statistics
  app.get("/api/jobs/report", requireAuth, async (req, res) => {
    try {
      if (!req.user?.isSuperAdmin) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const jobName = req.query.jobName as string | undefined;
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;

      const report = await storage.getJobReport(jobName, startDate, endDate);
      res.json(report);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Scheduler status: schedules + latest run outcomes (in-memory)
  app.get("/api/jobs/status", requireAuth, async (_req, res) => {
    try {
      const { getJobsStatus } = await import("./jobs.js");
      res.json({ serverTime: new Date().toISOString(), jobs: getJobsStatus() });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Health Check (Public)
  app.get("/api/health", async (_req, res) => {
    let internet = false;
    try {
      const probeOnce = async (url: string): Promise<boolean> => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1500);

        try {
          const r = await fetch(url, {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
            headers: {
              // Some endpoints behave differently without a UA
              "user-agent": "FiscalStackHealthProbe/1.0",
            },
          });
          // Any HTTP response means we reached the internet (even if blocked/403)
          return r.status >= 200 && r.status < 500;
        } catch {
          return false;
        } finally {
          clearTimeout(timeoutId);
        }
      };

      const results = await Promise.all([
        probeOnce("https://www.cloudflare.com/cdn-cgi/trace"),
      ]);

      internet = true;
    } catch {
      internet = false;
    }

    try {
      const { pool } = await import("./db.js");
      await pool.query("SELECT 1");
      res.status(200).json({
        status: "ok",
        database: "connected",
        internet,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error("Health Check Failed:", err);
      res.status(503).json({
        status: "error",
        database: "disconnected",
        internet,
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Mobile App Version Check (Public – no auth required)
  app.get("/api/mobile/version", (_req, res) => {
    const latestVersion = (process.env.MOBILE_LATEST_VERSION ?? "0.1.0").trim();
    const downloadUrl   = (process.env.MOBILE_APK_URL ?? "").trim();
    const releaseNotes  = (process.env.MOBILE_RELEASE_NOTES ?? "").trim();
    res.json({ latestVersion, downloadUrl, releaseNotes });
  });

  // Logo Upload Configuration (local disk storage)
  const logoUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: (_req, file, cb) => {
      if (Object.prototype.hasOwnProperty.call(ALLOWED_IMAGE_MIME_TO_EXT, file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error("Invalid file type. Only JPEG, PNG, WebP, and GIF images are allowed."));
      }
    }
  });

  app.post("/api/companies/:id/logo", requireAuthOrApiKey, (req, res, next) => {
    logoUpload.single("logo")(req, res, (err) => {
      if (err) {
        return res.status(400).json({ message: "Upload failed", error: err.message });
      }
      next();
    });
  }, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }

      const file = req.file;
      const fileExt = ALLOWED_IMAGE_MIME_TO_EXT[file.mimetype] || ".png";
      const fileName = `company-${companyId}-logo-${Date.now()}${fileExt}`;

      // Local File Storage
      const uploadDir = path.join(rootDir, 'uploads', 'logos');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }

      const localPath = path.join(uploadDir, fileName);
      await fs.promises.writeFile(localPath, file.buffer);

      // Store a host-relative path. Baking in req.get('host') locks the logo
      // to whichever domain/brand uploaded it and, behind a proxy without
      // trust proxy, produces an http:// URL that browsers block as mixed
      // content. Clients resolve this against the API origin as needed.
      const publicUrl = `/uploads/logos/${fileName}`;

      // Update Company Logo URL in DB
      await storage.updateCompany(companyId, { logoUrl: publicUrl });

      res.json({ url: publicUrl });
    } catch (error: any) {
      console.error("Logo Upload Error:", error);
      res.status(500).json({ message: error.message || "Failed to upload logo" });
    }
  });

  // --- Fiscalization Offline Context ---
  app.get("/api/companies/:companyId/fiscal-context", requireAuthOrApiKey, async (req, res) => {
    const companyId = parseInt(req.params.companyId);
    try {
      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) {
        return res.status(403).json({ message: "Forbidden" });
      }

      const company = await storage.getCompany(companyId);
      if (!company) {
        return res.status(404).json({ message: "Company not found" });
      }

      const branchId = getBranchId(req);
      const branch = branchId ? await storage.getBranch(branchId) : null;
      const contextSource: any =
        branch && branch.companyId === companyId && hasDedicatedBranchFiscalDevice(branch)
          ? { ...company, ...branch }
          : company;

      const userCompaniesForCtx = req.user?.id ? await storage.getCompanies(req.user.id) : [];
      const userRoleForCtx = userCompaniesForCtx.find((c: any) => c.id === companyId)?.role;
      const canAccessSigningKey = roleMayHoldSigningKey(req.user, userRoleForCtx);

      let applicableTaxes: Array<{ taxID: number; taxName: string; taxPercent: number }> = [];
      try {
        const companyTaxRows = await storage.getTaxTypes(companyId);
        applicableTaxes = (companyTaxRows || [])
          .filter((t: any) => t.fdmsTaxId != null || t.id != null)
          .map((t: any) => ({
            taxID: Number(t.fdmsTaxId ?? t.id),
            taxName: String(t.name || ""),
            taxPercent: Number(t.rate ?? 0),
          }));
      } catch {
        applicableTaxes = [];
      }

      res.json({
        fdmsDeviceId: contextSource.fdmsDeviceId,
        fdmsDeviceSerialNo: contextSource.fdmsDeviceSerialNo,
        // Restricted to owner/admin/manager/superadmin so low-privilege members cannot exfiltrate signing keys.
        zimraPrivateKey: canAccessSigningKey ? (contextSource.zimraPrivateKey ?? null) : null,
        zimraCertificate: canAccessSigningKey ? (contextSource.zimraCertificate ?? null) : null,
        offlineSigningAllowed: canAccessSigningKey,
        applicableTaxes,
        zimraEnvironment: contextSource.zimraEnvironment,
        currentFiscalDayNo: contextSource.currentFiscalDayNo,
        fiscalDayOpen: contextSource.fiscalDayOpen,
        fiscalDayOpenedAt: contextSource.fiscalDayOpenedAt,
        lastReceiptGlobalNo: contextSource.lastReceiptGlobalNo,
        dailyReceiptCount: contextSource.dailyReceiptCount,
        // The day's first receipt has no previous one to follow.
        lastFiscalHash: contextSource.dailyReceiptCount ? contextSource.lastFiscalHash : null,
        qrUrl: contextSource.qrUrl,
      });
    } catch (error: any) {
      console.error("[Fiscal Context] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // --- CSV Import Endpoints ---

  // --- Quotations ---
  app.get("/api/companies/:companyId/quotations", requireAuthOrApiKey, async (req, res) => {
    const companyId = parseInt(req.params.companyId);
    try {
      const results = await storage.getQuotations(companyId);
      res.json(results);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/quotations/:id", requireAuth, async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const result = await storage.getQuotation(id);
      if (!result) return res.status(404).json({ message: "Quotation not found" });

      // IDOR check
      const hasAccess = await checkCompanyAccess(storage, req.user, result.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });

      const [linkedInvoice] = await db.select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, status: invoices.status })
        .from(invoices).where(and(eq(invoices.companyId, result.companyId), eq(invoices.sourceQuotationId, id)))
        .orderBy(desc(invoices.id)).limit(1);
      res.json({ ...result, linkedInvoice });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  const QUOTATION_TERMINAL_STATUSES = new Set(["approved", "accepted", "invoiced"]);

  app.post("/api/quotations", requireAuth, async (req, res) => {
    try {
      const data = insertQuotationSchema.extend({ items: z.array(insertQuotationItemSchema) }).parse(req.body);
      const hasAccess = await checkCompanyAccess(storage, req.user, data.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      const analytics = await requireDepartmentalDimensions(data.companyId, data as any);
      const computed = await computeQuotationAmountsServer(data.companyId, data, data.items);

      const enrichedData = {
        ...data,
        ...(analytics || {}),
        status: "draft",
        subtotal: computed.subtotal.toFixed(2),
        taxAmount: computed.taxAmount.toFixed(2),
        total: computed.total.toFixed(2),
        items: computed.items,
      };
      if (data.status === "draft") {
        const actor = req.user as any;
        if (!await userHasPermission(actor.id, data.companyId, "crm.quotation.create", !!actor.isSuperAdmin)) {
          return res.status(403).json({ message: "You do not have permission to create quotations" });
        }
        return res.status(201).json(await storage.createQuotation(enrichedData));
      }
      const { items, ...quotationData } = enrichedData as any;
      const gate = await requireApprovalOrContinue({
        userId: (req.user as any).id,
        companyId: data.companyId,
        isSuperAdmin: !!(req.user as any)?.isSuperAdmin,
        type: APPROVAL_TYPES.QUOTATION,
        amount: computed.total,
        title: `Approve quotation ${data.quotationNumber || ""}`.trim(),
        description: "Quotations must be authorised before they are sent or accepted.",
        payload: { quotationData, items, amount: computed.total },
        referenceType: "quotation",
      });
      if (gate.requiresApproval) {
        return res.status(202).json({
          message: "Quotation submitted for approval",
          approval: gate.request,
        });
      }

      const result = await storage.createQuotation({ ...enrichedData, status: "approved" } as any);
      res.status(201).json(result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors.map(e => e.message).join(", ") });
      }
      res.status(error?.statusCode || 500).json({ message: error.message });
    }
  });

  app.patch("/api/quotations/:id", requireAuth, async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const existing = await storage.getQuotation(id);
      if (!existing) return res.status(404).json({ message: "Quotation not found" });
      const hasAccess = await checkCompanyAccess(storage, req.user, existing.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      const actor = req.user as any;
      if (!await userHasPermission(actor.id, existing.companyId, "crm.quotation.create", !!actor.isSuperAdmin)) {
        return res.status(403).json({ message: "You do not have permission to modify quotations" });
      }
      const reviseIssued = req.body.reviseIssued === true;
      if (!reviseIssued && QUOTATION_TERMINAL_STATUSES.has(String(existing.status || "").toLowerCase())) {
        return res.status(409).json({ message: `Quotation is ${existing.status} and can no longer be edited` });
      }
      if (reviseIssued) {
        const pending = await storage.getApprovalRequests(existing.companyId, "pending");
        if (pending.some(request => request.referenceId === String(id) &&
          ["quotation_conversion", "quotation_sales_order"].includes(request.referenceType ?? ""))) {
          return res.status(409).json({ message: "Resolve the pending conversion before revising this quotation." });
        }
      }

      const data = insertQuotationSchema.extend({ items: z.array(insertQuotationItemSchema) }).partial().parse(req.body);
      // Status transitions and tenant ownership are server-owned properties.
      delete (data as any).status;
      delete (data as any).companyId;
      delete (data as any).convertedAt;

      const sourceItems = data.items && data.items.length > 0 ? data.items : existing.items;
      const merged = { ...existing, ...data, companyId: existing.companyId };
      const computed = await computeQuotationAmountsServer(existing.companyId, merged, sourceItems as any[]);
      const result = await storage.updateQuotation(id, {
        ...data,
        subtotal: computed.subtotal.toFixed(2),
        taxAmount: computed.taxAmount.toFixed(2),
        total: computed.total.toFixed(2),
        items: computed.items,
      } as any, reviseIssued);
      res.json(result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors.map(e => e.message).join(", ") });
      }
      res.status(error?.statusCode || 500).json({ message: error.message });
    }
  });

  app.delete("/api/quotations/:id", requireAuth, async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const existing = await storage.getQuotation(id);
      if (!existing) return res.status(404).json({ message: "Quotation not found" });
      const hasAccess = await checkCompanyAccess(storage, req.user, existing.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      const actor = req.user as any;
      if (!await userHasPermission(actor.id, existing.companyId, "crm.quotation.create", !!actor.isSuperAdmin)) {
        return res.status(403).json({ message: "You do not have permission to modify quotations" });
      }
      if (QUOTATION_TERMINAL_STATUSES.has(String(existing.status || "").toLowerCase())) {
        return res.status(409).json({ message: `Quotation is ${existing.status} and cannot be deleted` });
      }
      await storage.deleteQuotation(id);
      res.status(204).end();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/quotations/:id/authorize", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const quote = await storage.getQuotation(id);
      if (!quote) return res.status(404).json({ message: "Quotation not found" });
      const actor = req.user as any;
      if (!await checkCompanyAccess(storage, actor, quote.companyId)) {
        return res.status(403).json({ message: "Forbidden" });
      }
      if (quote.status !== "draft") return res.status(409).json({ message: "Only draft quotations can be authorized" });
      if (!await userHasPermission(actor.id, quote.companyId, "crm.quotation.create", !!actor.isSuperAdmin) &&
          !await userHasPermission(actor.id, quote.companyId, "crm.quotation.approve", !!actor.isSuperAdmin)) {
        return res.status(403).json({ message: "You do not have permission to authorize quotations" });
      }
      const pending = (await storage.getApprovalRequests(quote.companyId, "pending")).find(
        request => request.type === "quotation" && request.referenceId === String(id),
      );
      if (pending) return res.status(202).json({ message: "Quotation already awaits approval", approval: pending });
      const computed = await computeQuotationAmountsServer(quote.companyId, quote, quote.items);
      const gate = await requireApprovalOrContinue({
        userId: actor.id,
        companyId: quote.companyId,
        isSuperAdmin: !!actor.isSuperAdmin,
        type: APPROVAL_TYPES.QUOTATION,
        amount: computed.total,
        title: "Authorize " + quote.quotationNumber,
        payload: { referenceId: String(id) },
        referenceType: "quotation",
        referenceId: String(id),
      });
      if (gate.requiresApproval) return res.status(202).json({ message: "Quotation submitted for approval", approval: gate.request });
      const [approved] = await db.update(quotations).set({ status: "approved" })
        .where(and(eq(quotations.id, id), eq(quotations.companyId, quote.companyId), eq(quotations.status, "draft")))
        .returning();
      if (!approved) return res.status(409).json({ message: "Quotation status changed" });
      res.json(approved);
    } catch (error: any) {
      res.status(error?.statusCode || 500).json({ message: error.message });
    }
  });

  app.post("/api/quotations/:id/convert", requireAuth, async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const quote = await storage.getQuotation(id);
      if (!quote) return res.status(404).json({ message: "Quotation not found" });
      const hasAccess = await checkCompanyAccess(storage, req.user, quote.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      if (quote.salesOrderId || quote.convertedAt) {
        return res.status(409).json({ message: "This quotation has already been converted." });
      }
      if (!isApprovedQuotationStatus(quote.status)) {
        return res.status(400).json({
          message: `Quotation is ${quote.status || "draft"} and must be approved before conversion`,
        });
      }

      // Legacy quotes may still carry client-supplied header totals. The invoice
      // and the approval threshold must both use amounts recomputed from the
      // persisted lines and the tenant's own catalogue.
      const computed = await computeQuotationAmountsServer(quote.companyId, quote, quote.items || []);

      const invoiceData = {
        companyId: quote.companyId,
        branchId: quote.branchId ?? null,
        departmentId: quote.departmentId ?? null,
        costCenterId: quote.costCenterId ?? null,
        locationId: quote.locationId ?? null,
        customerId: quote.customerId,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        currency: quote.currency || "USD",
        exchangeRate: "1.00",
        taxInclusive: quote.taxInclusive || false,
        subtotal: computed.subtotal.toFixed(2),
        taxAmount: computed.taxAmount.toFixed(2),
        total: computed.total.toFixed(2),
        status: "draft",
        transactionType: "FiscalInvoice",
        notes: `Converted from Quotation ${quote.quotationNumber}. ${quote.notes || ""}`,
        items: computed.items,
      };

      const gate = await requireApprovalOrContinue({
        userId: (req.user as any).id,
        companyId: quote.companyId,
        isSuperAdmin: !!(req.user as any)?.isSuperAdmin,
        type: APPROVAL_TYPES.INVOICE_ISSUE,
        amount: computed.total,
        title: `Convert quotation ${quote.quotationNumber} to invoice`,
        description: "Converting an approved quotation into an invoice must be authorised.",
        payload: {
          invoiceData,
          items: invoiceData.items,
          quotationId: id,
          referenceType: "quotation_conversion",
        },
        referenceType: "quotation_conversion",
        referenceId: String(id),
      });
      if (gate.requiresApproval) {
        return res.status(202).json({
          message: "Quotation conversion submitted for approval",
          approval: gate.request,
        });
      }

      const invoice = await db.transaction(async tx => {
        const [current] = await tx.select().from(quotations)
          .where(and(eq(quotations.id, id), eq(quotations.companyId, quote.companyId))).for("update");
        if (!current || current.salesOrderId || current.convertedAt || !isApprovedQuotationStatus(current.status)) {
          throw Object.assign(new Error("This quotation is no longer available for conversion."), { statusCode: 409 });
        }
        const created = await storage.createInvoice({ ...invoiceData, sourceQuotationId: id } as any, tx);
        await tx.update(quotations).set({ status: "invoiced", convertedAt: new Date() }).where(eq(quotations.id, id));
        return created;
      });
      res.status(201).json(invoice);
    } catch (error: any) {
      res.status(error?.statusCode || 500).json({ message: error.message });
    }
  });

  // --- Recurring Invoices ---
  app.get("/api/companies/:companyId/recurring-invoices", requireAuthOrApiKey, async (req, res) => {
    const companyId = parseInt(req.params.companyId);
    try {
      const results = await storage.getRecurringInvoices(companyId);
      res.json(results);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/recurring-invoices", requireAuth, async (req, res) => {
    try {
      const data = insertRecurringInvoiceSchema.parse(req.body);
      const hasAccess = await checkCompanyAccess(storage, req.user, data.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      const result = await storage.createRecurringInvoice(data);
      res.status(201).json(result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors.map(e => e.message).join(", ") });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/recurring-invoices/:id", requireAuth, async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const [existing] = await db.select({ companyId: recurringInvoices.companyId }).from(recurringInvoices).where(eq(recurringInvoices.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Recurring invoice not found" });
      const hasAccess = await checkCompanyAccess(storage, req.user, existing.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      const data = insertRecurringInvoiceSchema.omit({ companyId: true }).partial().parse(req.body);
      const result = await storage.updateRecurringInvoice(id, data);
      res.json(result);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors.map(e => e.message).join(", ") });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/recurring-invoices/:id", requireAuth, async (req, res) => {
    const id = parseInt(req.params.id);
    try {
      const [existing] = await db.select({ companyId: recurringInvoices.companyId }).from(recurringInvoices).where(eq(recurringInvoices.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Recurring invoice not found" });
      const hasAccess = await checkCompanyAccess(storage, req.user, existing.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      await storage.deleteRecurringInvoice(id);
      res.status(204).end();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Import Customers
  app.post("/api/import/customers", requireAuth, csvUpload.single("file"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "No CSV file uploaded" });

      const targetCompanyId = parseInt(req.body.companyId) || (req as any).user?.companyId;
      if (!targetCompanyId) return res.status(400).json({ message: "Target Company ID required" });

      // Permission: must be a member of the target company with nav.customers
      const importUserId = (req as any).user?.id;
      const importIsSuperAdmin = !!(req as any).user?.isSuperAdmin;
      if (!importIsSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canImport = await userHasPermission(importUserId, targetCompanyId, "nav.customers");
        if (!canImport) {
          return res.status(403).json({ message: "You do not have permission to import customers" });
        }
      }

      const fileContent = req.file.buffer.toString("utf-8");
      const records = parse(fileContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true
      });

      const results = {
        success: 0,
        failed: 0,
        errors: [] as string[]
      };


      const findHeader = (row: any, options: string[]) => {
        const keys = Object.keys(row);
        for (const opt of options) {
          const match = keys.find(k => k.toLowerCase().replace(/[\s_-]/g, '') === opt.toLowerCase().replace(/[\s_-]/g, ''));
          if (match) return match;
        }
        return null;
      };

      for (const [index, row] of records.entries()) {
        try {
          // Expected Columns: Name, Email, Phone, Address, TIN, VAT Number
          const nameHeader = findHeader(row, ['Name', 'Customer Name', 'Client Name', 'Business Name']);
          const emailHeader = findHeader(row, ['Email', 'Email Address']);
          const phoneHeader = findHeader(row, ['Phone', 'Telephone', 'Mobile', 'Phone Number']);
          const addressHeader = findHeader(row, ['Address', 'Billing Address', 'Location']);
          const tinHeader = findHeader(row, ['TIN', 'Tax ID', 'Tax Number']);
          const vatHeader = findHeader(row, ['VAT Number', 'VAT NO', 'VAT']);
          const typeHeader = findHeader(row, ['Type', 'Customer Type', 'Client Type']);
          const balanceHeader = findHeader(row, ['Balance', 'Opening Balance', 'Account Balance']);

          const name = nameHeader ? (row as any)[nameHeader] : null;
          if (!name) throw new Error("Missing 'Name' column");

          const customerData = {
            companyId: targetCompanyId,
            name: name,
            email: emailHeader ? (row as any)[emailHeader] : undefined,
            phone: phoneHeader ? (row as any)[phoneHeader] : undefined,
            address: addressHeader ? (row as any)[addressHeader] : undefined,
            tin: tinHeader ? (row as any)[tinHeader] : undefined,
            vatNumber: vatHeader ? (row as any)[vatHeader] : undefined,
            customerType: typeHeader ? ((row as any)[typeHeader] || 'individual').toLowerCase() : 'individual',
            openingBalance: balanceHeader ? (row as any)[balanceHeader]?.toString().replace(/[^0-9.-]/g, '') || "0.00" : "0.00",
            isActive: true
          };

          // Validate via Zod
          const validated = api.customers.create.input.parse(customerData);

          await storage.createCustomer({
            ...validated,
            companyId: targetCompanyId
          });
          results.success++;
        } catch (err: any) {
          results.failed++;
          let msg = err.message;
          if (err instanceof z.ZodError) {
            msg = err.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
          }
          results.errors.push(`Row ${index + 2}: ${msg}`);
        }
      }

      res.json({ message: "Import completed", ...results });

    } catch (error: any) {
      console.error("Import Customers Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Import Suppliers
  app.post("/api/import/suppliers", requireAuth, csvUpload.single("file"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "No CSV file uploaded" });
      const targetCompanyId = parseInt(req.body.companyId) || (req as any).user?.companyId;
      if (!targetCompanyId) return res.status(400).json({ message: "Target Company ID required" });

      // Permission: must be a member of the target company with nav.inventory
      const suppImportUserId = (req as any).user?.id;
      const suppImportIsSuperAdmin = !!(req as any).user?.isSuperAdmin;
      if (!suppImportIsSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canImport = await userHasPermission(suppImportUserId, targetCompanyId, "purchasing.supplier.approve.direct");
        if (!canImport) {
          return res.status(403).json({ message: "You do not have permission to import suppliers" });
        }
      }

      const fileContent = req.file.buffer.toString("utf-8");
      const records = parse(fileContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true
      });

      const results = {
        success: 0,
        failed: 0,
        errors: [] as string[]
      };

      const findHeader = (row: any, options: string[]) => {
        const keys = Object.keys(row);
        for (const opt of options) {
          const match = keys.find(k => k.toLowerCase().replace(/[\s_-]/g, '') === opt.toLowerCase().replace(/[\s_-]/g, ''));
          if (match) return match;
        }
        return null;
      };

      for (const [index, row] of records.entries()) {
        try {
          const nameHeader = findHeader(row, ['Name', 'Supplier Name', 'Vendor Name', 'Business Name']);
          const emailHeader = findHeader(row, ['Email', 'Email Address']);
          const phoneHeader = findHeader(row, ['Phone', 'Telephone', 'Mobile', 'Phone Number']);
          const addressHeader = findHeader(row, ['Address', 'Location']);
          const tinHeader = findHeader(row, ['TIN', 'Tax ID', 'Tax Number']);
          const vatHeader = findHeader(row, ['VAT Number', 'VAT NO', 'VAT']);
          const contactPersonHeader = findHeader(row, ['Contact Person', 'Contact']);
          const balanceHeader = findHeader(row, ['Balance', 'Opening Balance', 'Account Balance']);

          const name = nameHeader ? (row as any)[nameHeader] : null;
          if (!name) throw new Error("Missing 'Name' column");

          const supplierData = {
            companyId: targetCompanyId,
            name: name,
            email: emailHeader ? (row as any)[emailHeader] : undefined,
            phone: phoneHeader ? (row as any)[phoneHeader] : undefined,
            address: addressHeader ? (row as any)[addressHeader] : undefined,
            tin: tinHeader ? (row as any)[tinHeader] : undefined,
            vatNumber: vatHeader ? (row as any)[vatHeader] : undefined,
            contactPerson: contactPersonHeader ? (row as any)[contactPersonHeader] : undefined,
            openingBalance: balanceHeader ? (row as any)[balanceHeader]?.toString().replace(/[^0-9.-]/g, '') || "0.00" : "0.00",
            isActive: true
          };

          const validated = api.suppliers.create.input.parse(supplierData);

          await storage.createSupplier({
            ...validated,
            companyId: targetCompanyId
          },suppImportUserId);
          results.success++;
        } catch (err: any) {
          results.failed++;
          let msg = err.message;
          if (err instanceof z.ZodError) {
            msg = err.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
          }
          results.errors.push(`Row ${index + 2}: ${msg}`);
        }
      }

      res.json({ message: "Import completed", ...results });

    } catch (error: any) {
      console.error("Import Suppliers Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Import Products
  app.post("/api/import/products", requireAuth, csvUpload.single("file"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "No CSV file uploaded" });
      const targetCompanyId = parseInt(req.body.companyId) || (req.user as any).companyId;

      // Permission: stock.adjust.direct required (bulk product import affects stock levels)
      const prodImportUserId = (req as any).user?.id;
      const prodImportIsSuperAdmin = !!(req as any).user?.isSuperAdmin;
      if (!prodImportIsSuperAdmin && targetCompanyId) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canImport = await userHasPermission(prodImportUserId, targetCompanyId, "stock.adjust.direct");
        if (!canImport) {
          return res.status(403).json({ message: "You do not have permission to import products" });
        }
      }
      if (!targetCompanyId) return res.status(400).json({ message: "Target Company ID required" });

      const fileContent = req.file.buffer.toString("utf-8");
      const records = parse(fileContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true
      });

      const results = {
        success: 0,
        failed: 0,
        errors: [] as string[]
      };

      const cleanNum = (val: any) => {
        if (val === undefined || val === null || val === "") return 0;
        return parseFloat(val.toString().replace(/[^0-9.]/g, '')) || 0;
      };

      const findHeader = (row: any, options: string[]) => {
        const keys = Object.keys(row);
        for (const opt of options) {
          const match = keys.find(k => k.toLowerCase().replace(/[\s_-]/g, '') === opt.toLowerCase().replace(/[\s_-]/g, ''));
          if (match) return match;
        }
        return null;
      };

      const taxTypesList = await storage.getTaxTypes(targetCompanyId);
      const importVatRate = standardVatRate(await storage.getCompany(targetCompanyId), taxTypesList).toFixed(2);
      const categoriesList = await storage.getProductCategories(targetCompanyId);
      const costCentersList = await storage.getCostCenters(targetCompanyId);

      for (const [index, row] of records.entries()) {
        try {
          const nameHeader = findHeader(row, ['Name', 'Product Name', 'Item Name', 'Title']);
          const descHeader = findHeader(row, ['Description', 'Notes', 'Details']);
          const skuHeader = findHeader(row, ['Code', 'SKU', 'Item Code', 'ID']);
          const barcodeHeader = findHeader(row, ['Barcode', 'EAN', 'UPC']);
          const priceHeader = findHeader(row, ['Price', 'Unit Price', 'Rate', 'Retail Price']);
          const costHeader = findHeader(row, ['Cost Price', 'Cost', 'Unit Cost', 'Purchase Price']);
          // taxRateHeader ignored as requested
          const taxTypeHeader = findHeader(row, ['Tax Type', 'Tax Code', 'VAT Code', 'Tax']);
          const typeHeader = findHeader(row, ['Type', 'Product Type', 'Item Type']);
          const stockHeader = findHeader(row, ['Stock', 'Quantity', 'Qty', 'Inventory', 'Stock Level']);
          const hsHeader = findHeader(row, ['HS Code', 'HSCode', 'Harmonized Code']);
          const categoryHeader = findHeader(row, ['Category', 'Cat', 'Product Category', 'Group']);
          const trackHeader = findHeader(row, ['Track Inventory', 'Track', 'Inventory Tracking']);
          const costCenterHeader = findHeader(row, ['Cost Center', 'Cost Centre', 'Owner Group', 'Owner']);
          const brandHeader = findHeader(row, ['Brand', 'Brand Name']);
          const oemPartHeader = findHeader(row, ['OEM Part No', 'OEM Part Number', 'OEM', 'Original Part Number']);
          const supplierPartHeader = findHeader(row, ['Supplier Part No', 'Supplier Part Number', 'Supplier Code']);
          const fitmentHeader = findHeader(row, ['Vehicle Fitment', 'Fitment', 'Compatible Vehicles', 'Vehicle Compatibility']);
          const serialTrackingHeader = findHeader(row, ['Serial Tracking', 'Track Serial', 'Serial Number Tracking']);
          const warrantyHeader = findHeader(row, ['Warranty Months', 'Warranty']);
          const originalNameHeader = findHeader(row, ['Original Name', 'Foreign Name', 'Supplier Name']);
          const originalLanguageHeader = findHeader(row, ['Original Language', 'Foreign Language']);

          let name = nameHeader ? (row as any)[nameHeader] : null;
          let originalLanguageName = originalNameHeader ? (row as any)[originalNameHeader] : null;
          let originalLanguageCode = originalLanguageHeader ? (row as any)[originalLanguageHeader] : null;
          let translationVerified = false;

          // Mock translation logic if original name provided but no English name
          if (originalLanguageName && !name) {
            name = `[EN] ${originalLanguageName}`;
            translationVerified = true;
          } else if (originalLanguageName && name) {
            translationVerified = true;
          }

          if (!name) throw new Error("Missing 'Name' column");

          const typeValue = typeHeader ? (row as any)[typeHeader].toLowerCase() : 'good';
          const type = typeValue.includes('service') ? 'service' : 'good';

          // Parse Track Inventory: "Yes", "True", "1" -> true
          const trackValue = trackHeader ? (row as any)[trackHeader].toString().toLowerCase() : "";
          const isTracked = ["yes", "true", "1", "on"].includes(trackValue);
          const serialTrackingValue = serialTrackingHeader ? (row as any)[serialTrackingHeader]?.toString().toLowerCase() : "";
          const serialTrackingEnabled = ["yes", "true", "1", "on"].includes(serialTrackingValue);
          const warrantyMonths = warrantyHeader ? Math.max(0, Math.round(cleanNum((row as any)[warrantyHeader]))) : 0;

          // Run auto-classifier on product name
          const classification = classifyProduct(name || "");

          // Filter ZIMRA taxes (prefer those with zimraTaxId)
          const activeTaxes = taxTypesList.filter(t => t.isActive !== false);
          const zimraTaxes = activeTaxes.filter(t => t.zimraTaxId != null);
          const searchTaxes = zimraTaxes.length > 0 ? zimraTaxes : activeTaxes;
          
          // Find system default tax IDs based on FDMS sync if available
          const defaultStandardTaxObj = searchTaxes.find(t => Number(t.rate) === Number(importVatRate) && Number(t.rate) > 0) || searchTaxes.find(t => t.zimraTaxId === '3' || t.zimraCode === 'C' || t.rate.toString() === "15.00" || t.rate.toString() === "15.5" || t.rate.toString() === "15.50");
          const defaultZeroTaxObj = searchTaxes.find(t => t.zimraTaxId === '2' || t.zimraTaxId === '1' || t.zimraCode === 'A' || t.zimraCode === 'E' || t.rate.toString() === "0" || t.rate.toString() === "0.00");
          
          const defaultStandardTax = defaultStandardTaxObj?.id || 188;
          const defaultZeroTax = defaultZeroTaxObj?.id || 175;

          const defaultTaxObj = classification.isZeroRated ? (defaultZeroTaxObj || activeTaxes.find(t => t.id === defaultZeroTax)) : (defaultStandardTaxObj || activeTaxes.find(t => t.id === defaultStandardTax));
          
          let taxTypeId = defaultTaxObj?.id;
          let taxRateValue = defaultTaxObj?.rate?.toString() || (classification.isZeroRated ? "0.00" : importVatRate);

          if (taxTypeHeader && (row as any)[taxTypeHeader]) {
            const rawTaxType = (row as any)[taxTypeHeader]?.toString().trim().toUpperCase();
            
            // Map standardized types to internal codes
            let lookupCode = rawTaxType;
            if (rawTaxType === 'EXEMPT' || rawTaxType === 'NON' || rawTaxType === 'ZERO') lookupCode = 'EXE';
            if (rawTaxType === 'VAT') lookupCode = 'STD';
            
            const matchedTax = searchTaxes.find(t => t.code.toUpperCase() === lookupCode || t.name.toUpperCase() === rawTaxType)
              || activeTaxes.find(t => t.code.toUpperCase() === lookupCode || t.name.toUpperCase() === rawTaxType);
              
            if (matchedTax) {
              taxTypeId = matchedTax.id;
              taxRateValue = matchedTax.rate.toString();
            } else if (rawTaxType === 'VAT' || rawTaxType === 'STD') {
              taxTypeId = defaultStandardTax;
              if (defaultStandardTaxObj) taxRateValue = defaultStandardTaxObj.rate.toString();
            } else if (rawTaxType === 'EXEMPT' || rawTaxType === 'NON' || rawTaxType === 'ZERO') {
              taxTypeId = defaultZeroTax;
              if (defaultZeroTaxObj) taxRateValue = defaultZeroTaxObj.rate.toString();
            }
          }

          // Handle Category Auto-Creation
          const categoryName = (categoryHeader && (row as any)[categoryHeader]) ? (row as any)[categoryHeader]?.toString().trim() : classification.category;
          const ownerGroupValueRaw = costCenterHeader ? (row as any)[costCenterHeader] : null;
          const ownerGroupValue = ownerGroupValueRaw !== null && ownerGroupValueRaw !== undefined
            ? ownerGroupValueRaw.toString().trim()
            : "";

          if (ownerGroupValue.length > 0) {
            const existingCostCenter = costCentersList.find(c => c.name.toLowerCase() === ownerGroupValue.toLowerCase());
            if (!existingCostCenter) {
              const newCostCenter = await storage.createCostCenter({
                name: ownerGroupValue,
                code: ownerGroupValue.substring(0, 5).toUpperCase() + Math.floor(Math.random() * 1000).toString(),
                companyId: targetCompanyId,
                isActive: true
              });
              costCentersList.push(newCostCenter);
            }
          }

          if (categoryName && categoryName !== "") {
            const existingCat = categoriesList.find(c => c.name.toLowerCase() === categoryName.toLowerCase());
            if (!existingCat) {
              const newCat = await storage.createProductCategory({
                name: categoryName,
                companyId: targetCompanyId,
                isActive: true
              });
              categoriesList.push(newCat);
            }
          }

          const productData = {
            companyId: targetCompanyId,
            name: name,
            description: descHeader ? (row as any)[descHeader] : "",
            sku: skuHeader ? (row as any)[skuHeader] : `IMP-${Date.now()}-${index}`,
            barcode: barcodeHeader ? (row as any)[barcodeHeader]?.toString() : undefined,
            price: priceHeader ? cleanNum((row as any)[priceHeader]).toString() : "0.00",
            costPrice: costHeader ? cleanNum((row as any)[costHeader]).toString() : "0.00",
            taxRate: taxRateValue,
            taxTypeId: taxTypeId,
            productType: type,
            hsCode: (hsHeader && (row as any)[hsHeader]) ? (row as any)[hsHeader] : classification.hsCode,
            category: (categoryHeader && (row as any)[categoryHeader]) ? (row as any)[categoryHeader]?.toString().trim() : classification.category,
            ownerGroup: ownerGroupValue.length > 0 ? ownerGroupValue : null,
            brandName: brandHeader ? (row as any)[brandHeader]?.toString() : undefined,
            oemPartNumber: oemPartHeader ? (row as any)[oemPartHeader]?.toString() : undefined,
            supplierPartNumber: supplierPartHeader ? (row as any)[supplierPartHeader]?.toString() : undefined,
            fitmentNotes: fitmentHeader ? (row as any)[fitmentHeader]?.toString() : undefined,
            originalLanguageName,
            originalLanguageCode,
            translationVerified,
            serialTrackingEnabled,
            warrantyTrackingEnabled: warrantyMonths > 0,
            warrantyMonths,
            isActive: true,
            stockLevel: stockHeader ? cleanNum((row as any)[stockHeader]).toString() : "0.00",
            isTracked: trackHeader ? isTracked : (!!stockHeader && type === 'good')
          };

          // Validate via Zod
          const validated = api.products.create.input.parse(productData);

          // Upsert Logic: Check if product with SKU exists
          let product;
          const existing = await storage.getProductBySku(targetCompanyId, validated.sku);
          const isNew = !existing;

          if (existing) {
            // Preserve existing critical fields if not provided in the CSV
            const updateData = { ...validated, companyId: targetCompanyId };
            if (!hsHeader) updateData.hsCode = existing.hsCode;
            if (!typeHeader) updateData.productType = existing.productType;
            if (!taxTypeHeader) {
              updateData.taxTypeId = existing.taxTypeId;
              updateData.taxRate = existing.taxRate;
            }
            if (!categoryHeader) updateData.category = existing.category;
            if (!costHeader) updateData.costPrice = existing.costPrice;
            if (!stockHeader) updateData.stockLevel = existing.stockLevel;

            product = costHeader
              ? await storage.updateProductCostWithLedger(existing.id, updateData, (req.user as any)?.id)
              : await storage.updateProduct(existing.id, updateData);
          } else {
            product = await storage.createProduct({
              ...validated,
              companyId: targetCompanyId
            });
          }

          // If stock is provided and product is tracked, create initial inventory transaction (NEW PRODUCTS ONLY)
          const initialStock = cleanNum(productData.stockLevel);
          if (isNew && initialStock > 0 && product.isTracked) {
            await storage.recordInitialProductStock(
              product,
              initialStock,
              cleanNum(productData.costPrice),
              (req.user as any)?.id,
            );
          }
          results.success++;
        } catch (err: any) {
          results.failed++;
          let msg = err.message;
          if (err instanceof z.ZodError) {
            msg = err.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
          }
          results.errors.push(`Row ${index + 2}: ${msg}`);
        }
      }

      res.json({ message: "Import completed", ...results });

    } catch (error: any) {
      console.error("Import Products Error:", error);
      res.status(500).json({ message: error.message });
    }
  });


  // Export Products
  app.get("/api/export/products", requireAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.query.companyId as string) || (req.user as any).companyId;
      if (!companyId) return res.status(400).json({ message: "Company ID required" });

      // Permission: stock.view required to export product data
      const exportUserId = (req as any).user?.id;
      const exportIsSuperAdmin = !!(req as any).user?.isSuperAdmin;
      if (!exportIsSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canExport = await userHasPermission(exportUserId, companyId, "stock.view");
        if (!canExport) {
          return res.status(403).json({ message: "You do not have permission to export products" });
        }
      }

      const products = await storage.getProductsForExport(companyId);

      // Construct CSV
      const headers = ["Name", "Description", "SKU", "Barcode", "Brand", "OEM Part No", "Supplier Part No", "Vehicle Fitment", "Serial Tracking", "Warranty Months", "Price", "Cost Price", "Tax Rate", "Tax Type", "Type", "Stock", "HS Code", "Category", "Cost Center", "Track Inventory"];
      const rows = products.map(p => [
        p.name,
        p.description || "",
        p.sku || "",
        p.barcode || "",
        p.brandName || "",
        p.oemPartNumber || "",
        p.supplierPartNumber || "",
        p.fitmentNotes || "",
        p.serialTrackingEnabled ? "Yes" : "No",
        p.warrantyMonths || 0,
        p.price,
        p.costPrice || "0.00",
        p.taxRate,
        p.taxCode || "",
        p.productType,
        p.stockLevel || "0.00",
        p.hsCode || "0000.00.00",
        p.category || "General",
        p.ownerGroup || "",
        p.isTracked ? "Yes" : "No"
      ]);

      const csvContent = [
        headers.join(","),
        ...rows.map(r => r.map(cell => {
          const val = String(cell).replace(/"/g, '""');
          return val.includes(",") ? `"${val}"` : val;
        }).join(","))
      ].join("\n");

      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename=products_export_${format(new Date(), "yyyy-MM-dd")}.csv`);
      res.send(csvContent);

    } catch (error: any) {
      console.error("Export Products Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // --- Maintenance / Data Clearing ---
  app.post("/api/companies/:companyId/maintenance/clear-data", requireOwner, async (req, res) => {
    const companyId = parseInt(req.params.companyId);
    if (isNaN(companyId)) return res.status(400).json({ message: "Invalid company ID" });

    try {
      console.log(`[MAINTENANCE] Clearing all sales and transactions for company ${companyId}...`);

      // ── Step 1: Gather dependent IDs ──
      const companyInvoices = await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.companyId, companyId));
      const invoiceIds = companyInvoices.map(inv => inv.id);

      const companyShifts = await db.select({ id: posShifts.id }).from(posShifts).where(eq(posShifts.companyId, companyId));
      const shiftIds = companyShifts.map(s => s.id);

      await db.transaction(async (tx) => {
        // ── Step 2: Delete child/dependent records first (Foreign Key Safety) ──
        
        // Delete ZIMRA logs (references invoices)
        await tx.delete(zimraLogs).where(eq(zimraLogs.companyId, companyId));
        
        // Delete invoice-linked records
        if (invoiceIds.length > 0) {
          await tx.delete(validationErrors).where(sql`${validationErrors.invoiceId} IN ${invoiceIds}`);
          await tx.delete(payments).where(sql`${payments.invoiceId} IN ${invoiceIds}`);
          await tx.delete(invoiceItems).where(sql`${invoiceItems.invoiceId} IN ${invoiceIds}`);
          await tx.delete(fiscalizationJobs).where(sql`${fiscalizationJobs.invoiceId} IN ${invoiceIds}`);
        }

        // Delete POS Shift Transactions
        if (shiftIds.length > 0) {
          await tx.delete(posShiftTransactions).where(sql`${posShiftTransactions.shiftId} IN ${shiftIds}`);
        }

        // ── Step 3: Delete parent records ──
        await tx.delete(invoices).where(eq(invoices.companyId, companyId));
        await tx.delete(posShifts).where(eq(posShifts.companyId, companyId));
        await tx.delete(posHolds).where(eq(posHolds.companyId, companyId));
        await tx.delete(inventoryTransactions).where(eq(inventoryTransactions.companyId, companyId));
        await tx.delete(expenses).where(eq(expenses.companyId, companyId));
        await tx.delete(auditLogs).where(eq(auditLogs.companyId, companyId));

        // ── Step 4: Reset stateful fields ──
        await tx.update(products).set({ stockLevel: "0.00" }).where(eq(products.companyId, companyId));

        await tx.update(companies).set({
          lastReceiptGlobalNo: 0,
          dailyReceiptCount: 0,
          fiscalDayOpen: false,
          currentFiscalDayNo: 0,
          fiscalDayOpenedAt: null,
          lastReceiptAt: null,
          lastFiscalHash: null
        }).where(eq(companies.id, companyId));
      });

      console.log(`[MAINTENANCE] Data cleared successfully for company ${companyId}`);
      
      await logAction(
        companyId,
        (req.user as any).id,
        "DATA_CLEAR",
        "MAINTENANCE",
        undefined,
        { message: "Owner cleared all sales and transaction data" },
        req.ip
      );

      res.json({ message: "All sales and transaction data have been cleared successfully." });
    } catch (error: any) {
      console.error("[MAINTENANCE] Error clearing data:", error);
      res.status(500).json({ message: "Failed to clear data: " + error.message });
    }
  });


  // Export Customers
  app.get("/api/export/customers", requireAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.query.companyId as string) || (req as any).user?.companyId;
      if (!companyId) return res.status(400).json({ message: "Company ID required" });

      // Permission: nav.customers required to export customer data
      const custExportUserId = (req as any).user?.id;
      const custExportIsSuperAdmin = !!(req as any).user?.isSuperAdmin;
      if (!custExportIsSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canExport = await userHasPermission(custExportUserId, companyId, "nav.customers");
        if (!canExport) {
          return res.status(403).json({ message: "You do not have permission to export customers" });
        }
      }

      const customers = await storage.getCustomers(companyId);

      // Construct CSV
      const headers = ["Name", "Email", "Phone", "Address", "TIN", "VAT Number", "Customer Type", "Balance"];
      const rows = customers.map(c => [
        c.name,
        c.email || "",
        c.phone || "",
        c.address || "",
        c.tin || "",
        c.vatNumber || "",
        c.customerType || "individual",
        c.balance ?? "0.00"
      ]);

      const csvContent = [
        headers.join(","),
        ...rows.map(r => r.map(cell => {
          const val = String(cell).replace(/"/g, '""');
          return val.includes(",") ? `"${val}"` : val;
        }).join(","))
      ].join("\n");

      res.setHeader("Content-Disposition", `attachment; filename=customers_${Date.now()}.csv`);
      res.setHeader("Content-Type", "text/csv");
      res.send(csvContent);

    } catch (error: any) {
      console.error("Export Customers Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Export Suppliers
  app.get("/api/export/suppliers", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.query.companyId as string) || (req.user as any).companyId;
      if (!companyId) return res.status(400).json({ message: "Company ID required" });

      const suppliers = await storage.getSuppliers(companyId);

      // Construct CSV
      const headers = ["Name", "Contact Person", "Email", "Phone", "Address", "TIN", "VAT Number", "Balance"];
      const rows = suppliers.map(s => [
        s.name,
        s.contactPerson || "",
        s.email || "",
        s.phone || "",
        s.address || "",
        s.tin || "",
        s.vatNumber || "",
        s.openingBalance || "0.00"
      ]);

      const csvContent = [
        headers.join(","),
        ...rows.map(r => r.map(cell => {
          const val = String(cell).replace(/"/g, '""');
          return val.includes(",") ? `"${val}"` : val;
        }).join(","))
      ].join("\n");

      res.setHeader("Content-Disposition", `attachment; filename=suppliers_${Date.now()}.csv`);
      res.setHeader("Content-Type", "text/csv");
      res.send(csvContent);

    } catch (error: any) {
      console.error("Export Suppliers Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Product Categories
  app.get("/api/product-categories", requireAuth, async (req: any, res) => {
    try {
      const companyId = req.query.companyId ? Number(req.query.companyId) : req.user?.companyId;
      if (!companyId) return res.status(400).json({ message: "Company ID required" });
      if (!(await checkCompanyAccess(storage, req.user, companyId))) {
        return res.status(403).json({ message: "Forbidden: You do not have access to this company" });
      }
      const categories = await storage.getProductCategories(companyId);
      res.json(categories);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/product-categories", requireAuth, async (req: any, res) => {
    try {
      const result = insertProductCategorySchema.safeParse(req.body);

      if (!result.success) {
        console.error(`[ROUTES] Category validation failed:`, result.error.format());
        return res.status(400).json({
          message: "Validation failed",
          errors: result.error.format()
        });
      }

      const companyId = req.user?.companyId || result.data.companyId;
      if (!(await checkCompanyAccess(storage, req.user, companyId))) {
        return res.status(403).json({ message: "Forbidden: You do not have access to this company" });
      }

      const category = await storage.createProductCategory({
        ...result.data,
        companyId
      });

      res.status(201).json(category);
    } catch (err: any) {
      console.error(`[ROUTES] Category creation error: ${err.message}`, err);
      if (err.code === "23505") {
        return res.status(409).json({ message: "Category already exists" });
      }
      res.status(500).json({ message: err.message || "Internal server error" });
    }
  });

  app.delete("/api/product-categories/:id", requireAuth, async (req: any, res) => {
    try {
      // Users belong to companies through memberships, so the session has no company of its
      // own: the client names one (X-Company-ID) and it is checked against the memberships.
      const companyId = await resolveAuthenticatedCompanyId(req);
      if (!companyId) return res.status(403).json({ message: "Select a company you have access to" });
      await storage.deleteProductCategory(Number(req.params.id), companyId);
      res.sendStatus(204);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Company Routes
  app.get(api.companies.list.path, requireAuth, async (req, res) => {
    try {
      // The auth middleware already resolved (and cached) this request's user.
      // Reusing it avoids a second multi-second DB checkout on a route that
      // runs during every login.
      const user = (req as any).user;
      const companies = await withDbRetry(() => req.query.view === "summary"
        ? storage.getCompanies(user?.id, user, "summary")
        : storage.getCompanies(user?.id, user));
      res.json(req.query.view === "summary" ? companies : await listWithoutSecrets(companies as any[], user, (company) => company.id));
    } catch (err: any) {
      console.error("List Companies Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list companies" });
    }
  });

  app.get("/api/system/c-cfg", requireSystemAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: companies.id,
          name: companies.name,
          tradingName: companies.tradingName,
          email: companies.email,
          tin: companies.tin,
          phone: companies.phone,
          country: companies.country,
          fiscalProvider: companies.fiscalProvider,
          cfg1: companies.cfg1,
          _x: companies._x,
        })
        .from(companies)
        .orderBy(asc(companies.name));

      // Deployment scoping (lekuka branch): country-scoped deployments
      // only list that country's clients. See COUNTRY_SCOPE.
      const countryScope = (process.env.COUNTRY_SCOPE || "").trim().toLowerCase();
      let scoped = countryScope
        ? rows.filter((r: any) => {
            if ((r.country || "").toLowerCase() === countryScope) return true;
            if (countryScope === "lesotho" && r.fiscalProvider === "LEKUKA") return true;
            return false;
          })
        : rows;

      // Decrypt for UI
      const decrypted = scoped.map((c: any) => {
        if (!c.cfg1 && c._x) {
          return {
            ...c,
            name: c._x.name || c.name,
            tradingName: c._x.tradingName || c.tradingName,
            email: c._x.email || c.email,
            tin: c._x.tin || c.tin,
            phone: c._x.phone || c.phone,
          };
        }
        return c;
      });

      res.json(decrypted);
    } catch (err: any) {
      console.error("List SuperAdmin Visibility Error:", err);
      res.status(500).json({ message: "Failed to list company visibility" });
    }
  });

  app.patch("/api/system/c-cfg/:companyId", requireSystemAdmin, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isFinite(companyId)) return res.status(400).json({ message: "Invalid company ID" });

      const visible = z.boolean().parse(req.body?.cfg1);
      
      const comp = await storage.getCompany(companyId);
      if (!comp) return res.status(404).json({ message: "Company not found" });

      let updateData: any = { cfg1: visible };

      if (!visible && comp.cfg1 !== false) {
        // Hiding: Encrypt fields
        const _x = {
          name: comp.name,
          tradingName: comp.tradingName,
          email: comp.email,
          tin: comp.tin,
          phone: comp.phone,
        };
        updateData = {
          cfg1: false,
          _x,
          name: comp.name ? encryptField(comp.name) : comp.name,
          tradingName: comp.tradingName ? encryptField(comp.tradingName) : comp.tradingName,
          email: comp.email ? encryptField(comp.email) : comp.email,
          tin: comp.tin ? encryptField(comp.tin) : comp.tin,
          phone: comp.phone ? encryptField(comp.phone) : comp.phone,
        };
      } else if (visible && comp.cfg1 === false) {
        // Unhiding: Restore from _x if available
        if ((comp as any)._x) {
          const _x = (comp as any)._x;
          updateData = {
            cfg1: true,
            _x: null,
            name: _x.name || comp.name,
            tradingName: _x.tradingName || comp.tradingName,
            email: _x.email || comp.email,
            tin: _x.tin || comp.tin,
            phone: _x.phone || comp.phone,
          };
        } else {
          updateData = { cfg1: true };
        }
      }

      await db.update(companies).set(updateData).where(eq(companies.id, companyId));
      
      const [updated] = await db.select().from(companies).where(eq(companies.id, companyId));

      res.json({
        id: updated.id,
        name: updateData._x?.name || updated.name, // Return original visually
        cfg1: updated.cfg1,
      });
    } catch (err: any) {
      if (err instanceof z.ZodError) return res.status(400).json({ message: "cfg1 must be true or false" });
      console.error("Update System Config Error:", err);
      res.status(500).json({ message: "Failed to update company config" });
    }
  });

  app.post("/api/companies/:companyId/api-key", requireOwner, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      // Generate a secure random API key
      const apiKey = await import("crypto").then(c => c.randomBytes(32).toString("hex"));

      const updatedCompany = await storage.updateCompany(companyId, { apiKey });
      // Log the action for security audit
      await logAction(
        companyId,
        req.user!.id,
        "UPDATE_COMPANY_SETTINGS",
        "Using Settings",
        undefined,
        { action: "generated_api_key" }
      );

      res.json({ apiKey });
    } catch (err: any) {
      console.error("Generate API Key Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to generate API key" });
    }
  });

  app.post(api.companies.create.path, requireAuth, async (req, res) => {
    try {
      const input = api.companies.create.input.parse(req.body);
      const company = await storage.createCompany(input, (req as any).user?.id);
      refreshPlatformCustomers();

      // Seed default data (Tax Types, Products, Customer, Draft Invoices)
      // We don't await this to keep response fast, but logging errors inside
      seedCompanyDefaults(company.id).catch(err => console.error("Seeding Failed:", err));

      res.status(201).json(withoutSecrets(company, { organization: true, fiscal: true }));
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error("Create Company Error:", err);
      if (err.code === "23505" && err.constraint === "companies_tin_unique") {
        return res.status(409).json({ message: "A company with this TIN already exists. Please use a unique TIN." });
      }
      res.status(500).json({ message: "Failed to create company: " + (err instanceof Error ? err.message : "Internal Error") });
    }
  });

  app.get(api.companies.get.path, requireAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.id);
      if (!Number.isInteger(companyId) || companyId <= 0) {
        return res.status(400).json({ message: "Invalid company ID" });
      }
      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) {
        return res.status(403).json({
          code: "COMPANY_ACCESS_DENIED",
          message: "Forbidden: You do not have access to this company",
        });
      }
      let company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });

      // ZIMRA Auto-Repair: QR URL
      // If QR URL is missing but we have ZIMRA credentials, fetch it now.
      if (req.query.repairQrUrl !== "false" && !company.qrUrl && company.fdmsDeviceId && company.zimraPrivateKey && company.zimraCertificate) {
        try {
          console.log(`[ZIMRA] Auto-fetching missing QR URL for Company ${company.id}`);
          const device = new ZimraDevice({
            deviceId: company.fdmsDeviceId,
            deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
            activationKey: company.fdmsApiKey || "",
            privateKey: company.zimraPrivateKey,
            certificate: company.zimraCertificate,
            baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
          }, getZimraLogger(company.id));

          const config = await device.getConfig();
          if (config && config.qrUrl) {
            await storage.updateCompany(company.id, { qrUrl: config.qrUrl });
            company.qrUrl = config.qrUrl; // Update local instance
            console.log(`[ZIMRA] QR URL Updated: ${config.qrUrl}`);
          }
        } catch (e: any) {
          console.warn(`[ZIMRA] Auto-Repair Failed: ${e.message}`);
          // Non-fatal, return company as is
        }
      }

      res.json(withoutSecrets(company, await secretAccessFor(req.user, companyId)));
    } catch (err: any) {
      console.error("Get Company Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to get company" });
    }
  });

  app.patch("/api/companies/:id", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;

      // API-key requests are already scoped to their company — allow through.
      // Session-based requests must verify the user belongs to this company and
      // holds the settings.organization permission (or is owner/superadmin).
      if (!(req as any).apiKeyCompanyId) {
        const userId = (req as any).user?.id;
        const isSuperAdmin = !!(req as any).user?.isSuperAdmin;
        if (!isSuperAdmin) {
          const membership = await storage.getCompanyMembership(userId, companyId);
          if (!membership) {
            return res.status(403).json({ message: "Forbidden: You are not a member of this company" });
          }
          const { userHasPermission } = await import("./lib/permissions.js");
          const canEdit = await userHasPermission(userId, companyId, "settings.organization");
          if (!canEdit) {
            return res.status(403).json({ message: "Forbidden: You do not have permission to edit company settings" });
          }
        }
      }

      // Accounting setup is a separate capability from ordinary organization settings.
      if ("accountingSettings" in req.body) {
        if (!(await requireAccountingPermission(req, res, companyId, "settings.accounting"))) return;
      }

      // Transform empty strings to null to avoid unique constraint violations
      if (req.body.tin === "") req.body.tin = null;
      if (req.body.vatNumber === "") req.body.vatNumber = null;
      if (req.body.bpNumber === "") req.body.bpNumber = null;
      if (typeof req.body.lekukaGatewayUrl === "string" && req.body.lekukaGatewayUrl.trim()) {
        req.body.lekukaGatewayUrl = assertSafeGatewayUrl(req.body.lekukaGatewayUrl);
      }

      // MEDIUM #14: Only allow safe fields to be updated via this endpoint.
      // Must stay in sync with client/src/pages/settings.tsx formData plus
      // organization-profile logo updates (logoUrl). Sensitive/operational
      // fields (apiKey, fdms keys/certs, zimraEnvironment, fiscal counters,
      // subscription, registeredMacAddress, superadminVisible, etc.) stay
      // blocked and have dedicated endpoints.
      const ALLOWED_COMPANY_FIELDS = [
        "name", "tradingName", "tin", "vatNumber", "bpNumber", "vendorNumber", "nssaEmployerNumber",
        "vatRegistered", "vatEnabled",
        "address", "city", "country", "currency", "phone", "email",
        "website", "logoUrl", "logo", "primaryColor", "branchName", "invoiceTemplate",
        "bankName", "accountName", "accountNumber", "branchCode", "bankDetails",
        "defaultPaymentTerms", "invoiceTerms", "defaultInvoiceNotes",
        "fiscalProvider", "lekukaGatewayUrl",
        "emailSettings", "posSettings", "accountingSettings",
        "inventoryValuationMethod", "allowNegativeStock", "restaurantSettings", "pharmacySettings",
        "busSettings", "appMode", "featureSettings",
        // legacy aliases still accepted by old clients
        "invoicePrefix", "quotationPrefix", "receiptPrefix",
        "salesOrderPrefix", "paymentTerms", "notes", "bankAccount", "bankBranch",
        "swiftCode", "defaultTaxRate", "invoiceFooter", "invoiceHeader", "theme",
        "vatRegistered", "vatEnabled",
      ];
      const safeData: Record<string, any> = {};
      for (const key of ALLOWED_COMPANY_FIELDS) {
        if (key in req.body) safeData[key] = req.body[key];
      }
      // Map legacy aliases to real columns
      if (safeData.logo !== undefined && safeData.logoUrl === undefined) {
        safeData.logoUrl = safeData.logo;
      }
      delete safeData.logo;
      if (safeData.bankAccount !== undefined && safeData.accountNumber === undefined) {
        safeData.accountNumber = safeData.bankAccount;
      }
      delete safeData.bankAccount;
      if (safeData.bankBranch !== undefined && safeData.branchCode === undefined) {
        safeData.branchCode = safeData.bankBranch;
      }
      delete safeData.bankBranch;

      const access = await secretAccessFor(req.user, companyId);
      if (safeData.emailSettings && !access.organization) {
        safeData.emailSettings = keepHiddenEmailSecrets(safeData.emailSettings, (await storage.getCompany(companyId))?.emailSettings);
      }
      const updated = await storage.updateCompany(companyId, safeData);
      refreshPlatformCustomers();
      res.json(withoutSecrets(updated, access));
    } catch (err: any) {
      console.error("Update Company Error:", err);
      if (err.code === "23505" && err.constraint === "companies_tin_unique") {
        return res.status(409).json({ message: "A company with this TIN already exists. Please use a unique TIN." });
      }
      res.status(500).json({ message: "Failed to update company" });
    }
  });
  // Duplicate restaurant and recipe routes removed (moved to later in the file)
  
  // --- Branches ---
  // Older mobile builds use the query-string form of the branch list.
  app.get("/api/branches", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.query.companyId);
      const companyBranches = await storage.getBranches(companyId);
      const allowed = await getCatalogCashierBranchIds(req.user, companyId, companyBranches);
      const visible = allowed ? companyBranches.filter(branch => allowed.has(branch.id)) : companyBranches;
      res.json(await listWithoutSecrets(visible, req.user, () => companyId));
    } catch (err: any) {
      res.status(500).json({ message: err.message || "Failed to list branches" });
    }
  });

  app.get("/api/companies/:companyId/branches", requireAuthOrApiKey, async (req, res) => {
    const companyId = parseInt(req.params.companyId);
    if (isNaN(companyId)) return res.status(400).json({ message: "Invalid company ID" });
    try {
      const branches = await storage.getBranches(companyId);
      const allowed = await getCatalogCashierBranchIds(req.user, companyId, branches);
      const visible = allowed ? branches.filter(branch => allowed.has(branch.id)) : branches;
      res.json(await listWithoutSecrets(visible, req.user, () => companyId));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/companies/:companyId/branches", requireAuthOrApiKey, async (req, res) => {
    const companyId = parseInt(req.params.companyId);
    if (isNaN(companyId)) return res.status(400).json({ message: "Invalid company ID" });
    try {
      const branchData = insertBranchSchema.omit({ companyId: true }).parse(req.body);
      const branch = await storage.createBranch({ ...branchData, companyId });
      res.status(201).json(withoutSecrets(branch, await secretAccessFor(req.user, companyId)));
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.get("/api/branches/:id", requireAuth, async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid branch ID" });
    try {
      const branch = await storage.getBranch(id);
      if (!branch) return res.status(404).json({ message: "Branch not found" });

      // IDOR check
      const hasAccess = await checkCompanyAccess(storage, req.user, branch.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });

      res.json(branch);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/branches/:id", requireAuth, async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid branch ID" });
    try {
      const branch = await storage.getBranch(id);
      if (!branch) return res.status(404).json({ message: "Branch not found" });
      // Verify the requesting user belongs to the same company as this branch
      const userId = (req as any).user?.id;
      const isSuperAdmin = !!(req as any).user?.isSuperAdmin;
      if (!isSuperAdmin) {
        const membership = await storage.getCompanyMembership(userId, branch.companyId);
        if (!membership) return res.status(403).json({ message: "Forbidden: Branch does not belong to your company" });
        const { userHasPermission } = await import("./lib/permissions.js");
        const canEdit = await userHasPermission(userId, branch.companyId, "settings.organization");
        if (!canEdit) return res.status(403).json({ message: "Forbidden: You do not have permission to edit branches" });
      }
      const branchData = insertBranchSchema.omit({ companyId: true }).partial().parse(req.body);
      const updated = await storage.updateBranch(id, branchData);
      res.json(withoutSecrets(updated, await secretAccessFor(req.user, branch.companyId)));
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete("/api/branches/:id", requireAuth, async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid branch ID" });
    try {
      const branch = await storage.getBranch(id);
      if (!branch) return res.status(404).json({ message: "Branch not found" });
      // Verify the requesting user belongs to the same company as this branch
      const userId = (req as any).user?.id;
      const isSuperAdmin = !!(req as any).user?.isSuperAdmin;
      if (!isSuperAdmin) {
        const membership = await storage.getCompanyMembership(userId, branch.companyId);
        if (!membership) return res.status(403).json({ message: "Forbidden: Branch does not belong to your company" });
        const { userHasPermission } = await import("./lib/permissions.js");
        const canEdit = await userHasPermission(userId, branch.companyId, "settings.organization");
        if (!canEdit) return res.status(403).json({ message: "Forbidden: You do not have permission to delete branches" });
      }
      await storage.deleteBranch(id);
      res.sendStatus(204);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/companies/:companyId/branches/:id", requireAuthOrApiKey, async (req, res) => {
    const id = parseInt(req.params.id);
    const companyId = Number(req.params.companyId);
    if (isNaN(id) || isNaN(companyId)) return res.status(400).json({ message: "Invalid branch ID" });
    try {
      const existing = await storage.getBranch(id);
      if (!existing || existing.companyId !== companyId) return res.status(404).json({ message: "Branch not found" });
      if (!(req as any).apiKeyCompanyId && !(req as any).user?.isSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canEdit = await userHasPermission((req as any).user?.id, companyId, "settings.organization");
        if (!canEdit) return res.status(403).json({ message: "Forbidden: You do not have permission to edit branches" });
      }
      const branchData = insertBranchSchema.omit({ companyId: true }).partial().parse(req.body);
      const branch = await storage.updateBranch(id, branchData);
      res.json(withoutSecrets(branch, await secretAccessFor(req.user, companyId)));
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete("/api/companies/:companyId/branches/:id", requireAuthOrApiKey, async (req, res) => {
    const id = parseInt(req.params.id);
    const companyId = Number(req.params.companyId);
    if (isNaN(id) || isNaN(companyId)) return res.status(400).json({ message: "Invalid branch ID" });
    try {
      const existing = await storage.getBranch(id);
      if (!existing || existing.companyId !== companyId) return res.status(404).json({ message: "Branch not found" });
      if (!(req as any).apiKeyCompanyId && !(req as any).user?.isSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canEdit = await userHasPermission((req as any).user?.id, companyId, "settings.organization");
        if (!canEdit) return res.status(403).json({ message: "Forbidden: You do not have permission to delete branches" });
      }
      await storage.deleteBranch(id);
      res.sendStatus(204);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // --- Branch Product Catalog ---
  app.get("/api/branches/:branchId/catalog", requireAuth, async (req, res) => {
    const branchId = parseInt(req.params.branchId);
    if (isNaN(branchId)) return res.status(400).json({ message: "Invalid branch ID" });
    try {
      const branch = await storage.getBranch(branchId);
      if (!branch) return res.status(404).json({ message: "Branch not found" });
      if (!(await checkCompanyAccess(storage, req.user, branch.companyId))) {
        return res.status(403).json({ message: "Forbidden" });
      }

      const productIds = await storage.getBranchProductIds(branchId);
      res.json({ enabled: branch.productCatalogEnabled, productIds });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/branches/:branchId/catalog/products", requireAuth, async (req, res) => {
    const branchId = parseInt(req.params.branchId);
    if (isNaN(branchId)) return res.status(400).json({ message: "Invalid branch ID" });
    try {
      const branch = await storage.getBranch(branchId);
      if (!branch) return res.status(404).json({ message: "Branch not found" });
      if (!(await checkCompanyAccess(storage, req.user, branch.companyId))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      if (!(req as any).user?.isSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canEdit = await userHasPermission((req as any).user?.id, branch.companyId, "settings.organization");
        if (!canEdit) {
          return res.status(403).json({ message: "Forbidden: You do not have permission to edit branch catalogues" });
        }
      }

      const productId = Number(req.body?.productId);
      if (!Number.isFinite(productId)) {
        return res.status(400).json({ message: "productId is required" });
      }
      const companyProducts = await storage.getProducts(branch.companyId);
      if (!companyProducts.some((product) => product.id === productId)) {
        return res.status(404).json({ message: "Product not found in this company" });
      }

      await storage.addBranchProduct(branchId, productId);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/branches/:branchId/catalog", requireAuth, async (req, res) => {
    const branchId = parseInt(req.params.branchId);
    if (isNaN(branchId)) return res.status(400).json({ message: "Invalid branch ID" });
    try {
      const branch = await storage.getBranch(branchId);
      if (!branch) return res.status(404).json({ message: "Branch not found" });
      if (!(await checkCompanyAccess(storage, req.user, branch.companyId))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      if (!(req as any).user?.isSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canEdit = await userHasPermission((req as any).user?.id, branch.companyId, "settings.organization");
        if (!canEdit) {
          return res.status(403).json({ message: "Forbidden: You do not have permission to edit branch catalogues" });
        }
      }

      const requestedIds = Array.isArray(req.body?.productIds) ? req.body.productIds : [];
      const companyProducts = await storage.getProducts(branch.companyId);
      const validIds = new Set(companyProducts.map((product) => product.id));
      const productIds = Array.from(new Set<number>(
        requestedIds
          .map((id: unknown) => Number(id))
          .filter((id: number) => Number.isFinite(id) && validIds.has(id)),
      ));
      const catalogEnabled = req.body?.enabled !== false;

      await storage.setBranchProductIds(branchId, productIds, catalogEnabled);
      res.json({ enabled: catalogEnabled, productIds });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // --- Cost Centers ---
  app.get("/api/companies/:companyId/departments", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const rows = await db.select().from(departments).where(eq(departments.companyId, companyId));
      res.json(rows);
    } catch (err: any) {
      console.error("List Departments Error:", err);
      res.status(500).json({ message: err.message || "Failed to list departments" });
    }
  });

  app.get("/api/companies/:companyId/cost-centers", requireAuthOrApiKey, async (req, res) => {
    const companyId = parseInt(req.params.companyId);
    if (isNaN(companyId)) return res.status(400).json({ message: "Invalid company ID" });
    try {
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.view"))) return;
      const centers = await storage.getCostCenters(companyId);
      res.json(centers);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/companies/:companyId/cost-centers", requireAuthOrApiKey, async (req, res) => {
    const companyId = parseInt(req.params.companyId);
    if (isNaN(companyId)) return res.status(400).json({ message: "Invalid company ID" });
    try {
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.coa.manage"))) return;
      const data = insertCostCenterSchema.omit({ companyId: true }).parse(req.body);
      if (data.parentId) {
        const parent = await storage.getCostCenter(Number(data.parentId));
        if (!parent || parent.companyId !== companyId) {
          return res.status(400).json({ message: "Parent cost center does not belong to this company" });
        }
      }
      const center = await storage.createCostCenter({ ...data, companyId });
      res.status(201).json(center);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.patch("/api/companies/:companyId/cost-centers/:id", requireAuthOrApiKey, async (req, res) => {
    const id = parseInt(req.params.id);
    const companyId = Number(req.params.companyId);
    if (isNaN(id) || isNaN(companyId)) return res.status(400).json({ message: "Invalid ID" });
    try {
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.coa.manage"))) return;
      const existing = await storage.getCostCenter(id);
      if (!existing || existing.companyId !== companyId) return res.status(404).json({ message: "Cost center not found" });
      const data = insertCostCenterSchema.omit({ companyId: true }).partial().parse(req.body);
      if (data.parentId) {
        if (Number(data.parentId) === id) return res.status(400).json({ message: "A cost center cannot be its own parent" });
        const parent = await storage.getCostCenter(Number(data.parentId));
        if (!parent || parent.companyId !== companyId) {
          return res.status(400).json({ message: "Parent cost center does not belong to this company" });
        }
      }
      const center = await storage.updateCostCenter(id, data);
      res.json(center);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete("/api/companies/:companyId/cost-centers/:id", requireAuthOrApiKey, async (req, res) => {
    const id = parseInt(req.params.id);
    const companyId = Number(req.params.companyId);
    if (isNaN(id) || isNaN(companyId)) return res.status(400).json({ message: "Invalid ID" });
    try {
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.coa.manage"))) return;
      const existing = await storage.getCostCenter(id);
      if (!existing || existing.companyId !== companyId) return res.status(404).json({ message: "Cost center not found" });
      await storage.deleteCostCenter(id);
      res.sendStatus(204);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/branches/:branchId/stock", requireAuth, async (req, res) => {
    const branchId = parseInt(req.params.branchId);
    if (isNaN(branchId)) return res.status(400).json({ message: "Invalid branch ID" });
    try {
      const branch = await storage.getBranch(branchId);
      if (!branch) return res.status(404).json({ message: "Branch not found" });
      if (!(await checkCompanyAccess(storage, req.user, branch.companyId))) return res.status(403).json({ message: "Forbidden" });
      const stock = await storage.getBranchStocks(branchId);
      res.json(stock);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/branches/:branchId/stock", requireAuth, async (req, res) => {
    const branchId = parseInt(req.params.branchId);
    if (isNaN(branchId)) return res.status(400).json({ message: "Invalid branch ID" });
    const { productId, quantity, type } = req.body;
    try {
      const branch = await storage.getBranch(branchId);
      if (!branch) return res.status(404).json({ message: "Branch not found" });
      if (!(await checkCompanyAccess(storage, req.user, branch.companyId))) return res.status(403).json({ message: "Forbidden" });
      const [product] = await db.select({ id: products.id, companyId: products.companyId }).from(products).where(eq(products.id, Number(productId))).limit(1);
      if (!product || product.companyId !== branch.companyId) return res.status(404).json({ message: "Product not found" });
      const result = await storage.updateBranchStock(branchId, Number(productId), quantity.toString());
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/companies/:companyId/inventory/locations", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      let locations = await db.transaction(async (tx) =>
        ensureCompanyInventoryLocations(tx, companyId),
      );

      // Enterprise Branch Isolation:
      // Filter locations by the active branch (X-Branch-ID) OR global locations (branchId is null)
      // unless "?all=true" is passed (e.g. for cross-branch stock transfers).
      const showAll = req.query.all === "true";
      if (!showAll) {
        const activeBranchId = getBranchId(req);
        if (activeBranchId !== undefined) {
          locations = locations.filter(
            (location: any) => location.branchId === activeBranchId || location.branchId === null
          );
        }
      }

      const locationIds = locations.map((location: any) => location.id);
      const stockRows = locationIds.length
        ? await db
            .select({
              locationId: inventoryLocationStocks.locationId,
              stockQuantity: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric), 0)`,
              stockValue: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric * coalesce(${products.costPrice}::numeric, 0)), 0)`,
            })
            .from(inventoryLocationStocks)
            .innerJoin(products, eq(products.id, inventoryLocationStocks.productId))
            .where(inArray(inventoryLocationStocks.locationId, locationIds))
            .groupBy(inventoryLocationStocks.locationId)
        : [];
      const stockByLocation = new Map(stockRows.map((row) => [row.locationId, row]));
      res.json(
        locations.map((location: any) => {
          const stock = stockByLocation.get(location.id);
          return {
            ...location,
            stockQuantity: Number(stock?.stockQuantity || 0),
            stockValue: Number(stock?.stockValue || 0),
          };
        }),
      );
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch inventory locations" });
    }
  });

  // Per-location stock levels — used by the transfer dispatch form to check availability
  app.get("/api/companies/:companyId/inventory/location-stocks", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const locationId = req.query.locationId ? Number(req.query.locationId) : null;

      if (!locationId) {
        return res.status(400).json({ message: "locationId query param is required." });
      }

      // Verify the location belongs to this company
      const [location] = await db
        .select({ id: inventoryLocations.id })
        .from(inventoryLocations)
        .where(and(eq(inventoryLocations.id, locationId), eq(inventoryLocations.companyId, companyId)))
        .limit(1);

      if (!location) return res.status(404).json({ message: "Location not found." });

      const stocks = await db
        .select({
          productId: inventoryLocationStocks.productId,
          stockLevel: inventoryLocationStocks.stockLevel,
          availableQuantity: inventoryLocationStocks.availableQuantity,
        })
        .from(inventoryLocationStocks)
        .where(eq(inventoryLocationStocks.locationId, locationId));

      res.json(stocks);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch location stocks" });
    }
  });


  app.post("/api/companies/:companyId/inventory/locations", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const role = await storage.getCompanyUserRole((req.user as any)?.id, companyId);

      if (role !== "owner" && role !== "admin" && !(req.user as any)?.isSuperAdmin) {
        return res.status(403).json({ message: "Only owner/admin can create inventory locations." });
      }
      const type = String(req.body?.type || "WAREHOUSE").toUpperCase();
      const allowedTypes = new Set(["WAREHOUSE", "BRANCH", "VAN", "SHOP_FLOOR"]);
      if (!allowedTypes.has(type)) return res.status(400).json({ message: "Invalid location type." });
      const name = String(req.body?.name || "").trim();
      if (!name) return res.status(400).json({ message: "Location name is required." });
      
      // Default to active branch if not explicitly provided
      let branchId = req.body?.branchId ? Number(req.body.branchId) : null;
      if (!branchId) {
        const activeBranchId = getBranchId(req);
        if (activeBranchId !== undefined) {
          branchId = activeBranchId;
        }
      }

      if (branchId) await ensureBranchBelongsToCompany(db, branchId, companyId);
      const [created] = await db.insert(inventoryLocations).values({
        companyId,
        type,
        name,
        code: req.body?.code ? String(req.body.code).trim() : null,
        address: req.body?.address || null,
        branchId,
        isDefaultReceiving: !!req.body?.isDefaultReceiving,
        isDefaultDispatch: !!req.body?.isDefaultDispatch,
        isActive: req.body?.isActive !== false,
      }).returning();
      res.status(201).json(created);
    } catch (error: any) {
      res.status(400).json({ message: error.message || "Failed to create inventory location" });
    }
  });

  app.patch("/api/companies/:companyId/inventory/locations/:id", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const id = Number(req.params.id);
      const role = await storage.getCompanyUserRole((req.user as any)?.id, companyId);
      if (role !== "owner" && role !== "admin" && !(req.user as any)?.isSuperAdmin) {
        return res.status(403).json({ message: "Only owner/admin can update inventory locations." });
      }

      const [existing] = await db
        .select()
        .from(inventoryLocations)
        .where(and(eq(inventoryLocations.id, id), eq(inventoryLocations.companyId, companyId)))
        .limit(1);

      if (!existing) {
        return res.status(404).json({ message: "Inventory location not found." });
      }

      const updates: any = {};
      if (req.body?.type !== undefined) {
        const type = String(req.body.type).toUpperCase();
        const allowedTypes = new Set(["WAREHOUSE", "BRANCH", "VAN", "SHOP_FLOOR"]);
        if (!allowedTypes.has(type)) return res.status(400).json({ message: "Invalid location type." });
        updates.type = type;
      }
      if (req.body?.name !== undefined) {
        const name = String(req.body.name).trim();
        if (!name) return res.status(400).json({ message: "Location name is required." });
        updates.name = name;
      }
      if (req.body?.code !== undefined) {
        updates.code = req.body.code ? String(req.body.code).trim() : null;
      }
      if (req.body?.address !== undefined) {
        updates.address = req.body.address || null;
      }
      if (req.body?.branchId !== undefined) {
        const branchId = req.body.branchId ? Number(req.body.branchId) : null;
        if (branchId) await ensureBranchBelongsToCompany(db, branchId, companyId);
        updates.branchId = branchId;
      }
      if (req.body?.isDefaultReceiving !== undefined) {
        updates.isDefaultReceiving = !!req.body.isDefaultReceiving;
      }
      if (req.body?.isDefaultDispatch !== undefined) {
        updates.isDefaultDispatch = !!req.body.isDefaultDispatch;
      }
      if (req.body?.isActive !== undefined) {
        updates.isActive = !!req.body.isActive;
      }

      if (updates.isDefaultReceiving) {
        await db
          .update(inventoryLocations)
          .set({ isDefaultReceiving: false })
          .where(eq(inventoryLocations.companyId, companyId));
      }
      if (updates.isDefaultDispatch) {
        await db
          .update(inventoryLocations)
          .set({ isDefaultDispatch: false })
          .where(eq(inventoryLocations.companyId, companyId));
      }

      const [updated] = await db
        .update(inventoryLocations)
        .set(updates)
        .where(eq(inventoryLocations.id, id))
        .returning();

      res.json(updated);
    } catch (error: any) {
      res.status(400).json({ message: error.message || "Failed to update inventory location" });
    }
  });

  // ZIMRA Environment Switching
  app.post("/api/companies/:id/zimra/environment", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const { environment } = req.body;

      // Validate environment value
      if (!environment || !['test', 'production'].includes(environment)) {
        return res.status(400).json({
          message: "Invalid environment. Must be 'test' or 'production'"
        });
      }

      const company = await storage.getCompany(companyId);
      if (!company) {
        return res.status(404).json({ message: "Company not found" });
      }

      // Safety check: Don't allow switching if fiscal day is open
      if (company.fiscalDayOpen) {
        return res.status(400).json({
          message: "Cannot switch environment while fiscal day is open",
          suggestion: "Close the current fiscal day before switching environments",
          currentEnvironment: company.zimraEnvironment,
          fiscalDayNo: company.currentFiscalDayNo
        });
      }

      // Warning if switching to production
      if (environment === 'production' && company.zimraEnvironment !== 'production') {
        console.warn(`[ZIMRA] Company ${companyId} switching to PRODUCTION environment`);
      }

      // Update environment
      if (environment === 'production') {
        const macAddress = company.registeredMacAddress || "";
        const hasSub = await storage.hasActiveSubscriptionByMac(companyId, macAddress);

        if (!hasSub) {
          return res.status(402).json({
            message: "Active subscription required for PRODUCTION environment",
            suggestion: "Please subscribe your device to enable production mode.",
            macAddress: macAddress
          });
        }
      }

      // Update environment
      await storage.updateCompany(companyId, {
        zimraEnvironment: environment
      });

      // LEKUKA companies: taxIDs differ per gateway env — same best-effort
      // re-sync + remap as the /lekuka/environment endpoint.
      let lekukaTaxResync: any = undefined;
      if (company.fiscalProvider === "LEKUKA" || company.country === "Lesotho") {
        try {
          const fresh: any = await storage.getCompany(companyId);
          const { getLekukaGatewayUrl } = await import("../shared/lekuka.js");
          const syncDevice = new LekukaDevice({
            baseUrl: (fresh.lekukaGatewayUrl || getLekukaGatewayUrl(environment)).trim(),
            deviceId: String(fresh.fdmsDeviceId || "").trim(),
            privateKey: fresh.zimraPrivateKey || undefined,
            certificate: fresh.zimraCertificate || undefined,
          });
          const cfg = await syncDevice.getConfig();
          const taxes = cfg?.applicableTaxes || [];
          if (taxes.length) {
            const sync = await storage.syncLekukaTaxes(companyId, taxes, environment as "test" | "production");
            const remap = await storage.remapLekukaTaxesForEnv(companyId, environment as "test" | "production");
            lekukaTaxResync = { attempted: true, ok: true, ...sync, remap };
          } else lekukaTaxResync = { attempted: true, ok: false, reason: "gateway returned no applicableTaxes" };
        } catch (syncErr: any) {
          lekukaTaxResync = { attempted: true, ok: false, reason: syncErr.message || "re-sync failed" };
        }
      }

      console.log(`[ZIMRA] Company ${companyId} environment changed: ${company.zimraEnvironment} → ${environment}`);

      res.json({
        success: true,
        message: `ZIMRA environment switched to ${environment}`,
        previousEnvironment: company.zimraEnvironment,
        currentEnvironment: environment,
        baseUrl: getZimraBaseUrl(environment as "test" | "production"),
        ...(lekukaTaxResync ? { lekukaTaxResync } : {}),
        warning: environment === 'production'
          ? 'You are now using the PRODUCTION ZIMRA environment. All transactions will be real and reported to ZIMRA.'
          : null
      });

    } catch (err: any) {
      console.error("Switch Environment Error:", err);
      res.status(500).json({ message: "Failed to switch environment: " + err.message });
    }
  });

  // LEKUKA alias — lekuka branch uses RSL gateway for *all* fiscal calls.
  // Mirrors /zimra/environment but hits LEKUKA gateway (via getZimraBaseUrl
  // override when COUNTRY_SCOPE=Lesotho). Keeps /zimra path working too.
  app.post("/api/companies/:id/lekuka/environment", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const { environment } = req.body;
      if (!environment || !['test', 'production'].includes(environment)) {
        return res.status(400).json({ message: "Invalid environment. Must be 'test' or 'production'" });
      }
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (company.fiscalDayOpen) {
        return res.status(400).json({ message: "Cannot switch environment while fiscal day is open", currentEnvironment: company.zimraEnvironment, fiscalDayNo: company.currentFiscalDayNo });
      }
      if (environment === 'production') {
        const macAddress = company.registeredMacAddress || "";
        const hasSub = await storage.hasActiveSubscriptionByMac(companyId, macAddress);
        if (!hasSub) return res.status(402).json({ message: "Active subscription required for PRODUCTION environment", macAddress });
      }
      await storage.updateCompany(companyId, { zimraEnvironment: environment } as any);
      console.log(`[LEKUKA] Company ${companyId} environment changed: ${company.zimraEnvironment} → ${environment}`);

      // TaxIDs differ between test and production gateways. Best-effort:
      // re-sync the new env's applicableTaxes and remap products/levies.
      // If the device isn't registered on the new env yet, mappings stay
      // stale and tax-health will flag them — the switch itself is not blocked.
      let taxResync: any = { attempted: false };
      try {
        const fresh: any = await storage.getCompany(companyId);
        const { getLekukaGatewayUrl } = await import("../shared/lekuka.js");
        const syncDevice = new LekukaDevice({
          baseUrl: (fresh.lekukaGatewayUrl || getLekukaGatewayUrl(environment)).trim(),
          deviceId: String(fresh.fdmsDeviceId || "").trim(),
          privateKey: fresh.zimraPrivateKey || undefined,
          certificate: fresh.zimraCertificate || undefined,
        });
        const cfg = await syncDevice.getConfig();
        const taxes = cfg?.applicableTaxes || [];
        if (taxes.length) {
          const sync = await storage.syncLekukaTaxes(companyId, taxes, environment as "test" | "production");
          const remap = await storage.remapLekukaTaxesForEnv(companyId, environment as "test" | "production");
          taxResync = { attempted: true, ok: true, ...sync, remap };
        } else taxResync = { attempted: true, ok: false, reason: "gateway returned no applicableTaxes" };
      } catch (syncErr: any) {
        taxResync = { attempted: true, ok: false, reason: syncErr.message || "re-sync failed — re-register the device, then Sync Tax Config" };
      }
      res.json({ success: true, message: `LEKUKA environment switched to ${environment}`, previousEnvironment: company.zimraEnvironment, currentEnvironment: environment, baseUrl: getZimraBaseUrl(environment as "test" | "production"), taxResync });
    } catch (err: any) {
      console.error("Switch LEKUKA Environment Error:", err);
      res.status(500).json({ message: "Failed to switch environment: " + err.message });
    }
  });

  app.put("/api/companies/:id/users/:userId/pin", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);

      // Verify admin/owner permission
      if (!req.user?.isSuperAdmin) {
        const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
        if (!hasAccess) return res.status(403).json({ message: "Forbidden" });

        // Only owners and admins can change PINs
        const userCompanies = await storage.getCompanies(req.user!.id);
        const userCompany = userCompanies.find((c: any) => c.id === companyId);
        if (!userCompany || (userCompany.role !== "owner" && userCompany.role !== "admin")) {
          return res.status(403).json({ message: "Forbidden: Owner or admin access required" });
        }
      }

      const { pin } = req.body;
      if (!pin || pin.length < 4) {
        return res.status(400).json({ message: "PIN must be at least 4 digits" });
      }

      const userId = req.params.userId;

      const targetMembership = await storage.getCompanyMembership(userId, companyId);
      if (!targetMembership) {
        return res.status(404).json({ message: "User does not belong to this company" });
      }
      if (!req.user?.isSuperAdmin) {
        const targetUser = await storage.getUser(userId);
        const requesterMembership = await storage.getCompanyMembership(req.user!.id, companyId);
        if (targetUser?.isSuperAdmin || (targetMembership.legacyRole === "owner" && requesterMembership?.legacyRole !== "owner")) {
          return res.status(403).json({ message: "Forbidden: Cannot modify PIN for this user" });
        }
      }

      // Hash PIN
      await storage.setUserPin(userId, pin);

      // Log action
      await logAction(
        companyId,
        req.user!.id,
        "UPDATE_USER_PIN",
        "User Management",
        userId
      );

      res.json({ message: "PIN updated successfully" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });


  // Audit Logs
  app.get("/api/companies/:id/audit-logs", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const limit = req.query.limit ? Number(req.query.limit) : 50;

      // Verify user has access to company (owner/admin)
      // For now, we assume requireAuth + company scoping is sufficient for MVP
      // In production, add strict role check here

      const logs = await storage.getAuditLogs(companyId, limit);
      res.json(logs);
    } catch (err: any) {
      res.status(500).json({ message: "Failed to fetch audit logs" });
    }
  });

  // ZIMRA Transaction Logs
  app.get("/api/companies/:id/zimra/logs", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const limit = req.query.limit ? Number(req.query.limit) : 100;
      const logs = await storage.getCompanyZimraLogs(companyId, limit);
      res.json(logs);
    } catch (err: any) {
      console.error("Get ZIMRA Logs Error:", err);
      res.status(500).json({ message: "Failed to fetch ZIMRA logs" });
    }
  });

  // Incoming API Logs
  app.get("/api/companies/:companyId/api-logs", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const limit = req.query.limit ? Number(req.query.limit) : 100;
      const logs = await storage.getApiLogs(companyId, limit);
      res.json(logs);
    } catch (err: any) {
      console.error("Get API Logs Error:", err);
      res.status(500).json({ message: "Failed to fetch API logs" });
    }
  });

  // ZIMRA Sequence Report — shows receipt global/counter chain with gap detection
  app.get("/api/companies/:id/zimra/sequence-report", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const { db } = await import("./db.js");
      const { zimraLogs, invoices } = await import("../shared/schema.js");
      const { eq, and, isNotNull, desc, asc, inArray } = await import("drizzle-orm");

      // Pull all SubmitReceipt logs for this company, oldest first
      // Endpoint is stored as the human-readable description from getEndpointDescription()
      const submitEndpoints = ['Invoice Submission', 'Credit Note Submission', 'Debit Note Submission'];
      const rows = await db
        .select({
          logId: zimraLogs.id,
          invoiceId: zimraLogs.invoiceId,
          endpoint: zimraLogs.endpoint,
          requestPayload: zimraLogs.requestPayload,
          responsePayload: zimraLogs.responsePayload,
          statusCode: zimraLogs.statusCode,
          errorMessage: zimraLogs.errorMessage,
          createdAt: zimraLogs.createdAt,
          // Invoice fields
          invoiceNumber: invoices.invoiceNumber,
          fiscalDayNo: invoices.fiscalDayNo,
          receiptGlobalNo: invoices.receiptGlobalNo,
          receiptCounter: invoices.receiptCounter,
          fdmsStatus: invoices.fdmsStatus,
          syncedWithFdms: invoices.syncedWithFdms,
          transactionType: invoices.transactionType,
        })
        .from(zimraLogs)
        .leftJoin(invoices, eq(zimraLogs.invoiceId, invoices.id))
        .where(
          and(
            eq(zimraLogs.companyId, companyId),
            inArray(zimraLogs.endpoint, submitEndpoints)
          )
        )
        .orderBy(asc(zimraLogs.createdAt));

      // Build sequence entries, extracting numbers from request payload
      // Only include successful submissions — failed ones never reached ZIMRA so don't affect the chain
      const entries = rows
        .map((row: any) => {
          const req: any = row.requestPayload || {};
          const resp: any = row.responsePayload || {};

          const globalNo: number | null = req.receiptGlobalNo ?? req.receipt?.receiptGlobalNo ?? null;
          const counter: number | null = req.receiptCounter ?? req.receipt?.receiptCounter ?? null;
          const dayNo: number | null = req.fiscalDayNo ?? req.receipt?.fiscalDayNo ?? row.fiscalDayNo ?? null;
          const success = row.statusCode >= 200 && row.statusCode < 300;

          // Extract ZIMRA validation errors from response
          // Raw ZIMRA response uses: resp.validationErrors[].validationErrorCode / validationErrorColor / validationErrorMessage
          const KNOWN_ERRORS: Record<string, string> = {
            'RCPT010': 'Wrong currency code',
            'RCPT011': 'Receipt counter not sequential',
            'RCPT012': 'Receipt global number not sequential',
            'RCPT013': 'Invoice number not unique',
            'RCPT014': 'Receipt date before fiscal day opening',
            'RCPT015': 'Credited/debited invoice data missing',
            'RCPT016': 'No receipt lines provided',
            'RCPT017': 'Taxes information missing',
            'RCPT018': 'Payment information missing',
            'RCPT020': 'Previous receipt hash mismatch',
            'RCPT031': 'Buyer data incomplete',
            'RCPT041': 'HS code issue',
          };
          const validationErrors: string[] = [];
          const rawErrors = resp.validationErrors || resp.validationResult?.errors || [];
          for (const e of rawErrors) {
            const code = e.validationErrorCode || e.errorCode || 'UNKNOWN';
            const color = e.validationErrorColor || e.errorColor || 'Red';
            // If ZIMRA sends the code as the message (e.g. "RCPT012"), fall back to our lookup
            const rawMsg = e.validationErrorMessage || e.errorMessage || e.message || '';
            const msg = (rawMsg && rawMsg !== code) ? rawMsg : (KNOWN_ERRORS[code] || code);
            validationErrors.push(`[${color}] ${code}: ${msg}`);
          }
          if (row.errorMessage) validationErrors.push(`[Error] ${row.errorMessage}`);

          return {
            logId: row.logId,
            invoiceId: row.invoiceId,
            invoiceNumber: row.invoiceNumber,
            transactionType: row.transactionType,
            fiscalDayNo: dayNo,
            globalNo,
            counter,
            success,
            synced: row.syncedWithFdms,
            fdmsStatus: row.fdmsStatus,
            validationErrors,
            timestamp: row.createdAt,
          };
        })
        .filter((e: any) => e.success); // exclude failed HTTP calls — they never touched ZIMRA's counter

      // Gap detection — walk the list sorted by globalNo ascending (oldest first) to detect breaks,
      // then reverse for display (newest first)
      const sorted = [...entries].sort((a, b) => (a.globalNo ?? 0) - (b.globalNo ?? 0));
      let prevGlobal: number | null = null;
      let prevCounter: number | null = null;
      let prevDay: number | null = null;

      const annotated = sorted.map((e) => {
        const issues: string[] = [];

        if (prevGlobal !== null && e.globalNo !== null) {
          const expectedGlobal = prevGlobal + 1;
          if (e.globalNo > expectedGlobal) {
            issues.push(`GAP: expected globalNo ${expectedGlobal}, got ${e.globalNo} (skipped ${e.globalNo - expectedGlobal})`);
          } else if (e.globalNo < expectedGlobal) {
            issues.push(`DUPLICATE/REUSE: globalNo ${e.globalNo} already seen (prev was ${prevGlobal})`);
          }
        }

        if (prevDay !== null && e.fiscalDayNo !== null && e.fiscalDayNo === prevDay) {
          // Same day — counter should be prevCounter + 1
          if (prevCounter !== null && e.counter !== null) {
            const expectedCounter = prevCounter + 1;
            if (e.counter > expectedCounter) {
              issues.push(`COUNTER GAP: expected counter ${expectedCounter}, got ${e.counter}`);
            } else if (e.counter < expectedCounter) {
              if (e.counter === prevCounter) {
                issues.push(`DUPLICATE COUNTER: counter ${e.counter} repeated on same fiscal day (possible retry)`);
              } else if (e.counter === 1) {
                issues.push(`COUNTER RESET TO 1 (mid-day): counter reset from ${prevCounter} to 1 on same fiscal day — this causes RCPT012`);
              } else {
                issues.push(`COUNTER WENT BACKWARDS: expected ${expectedCounter}, got ${e.counter} (prev was ${prevCounter})`);
              }
            }
          }
        } else if (e.fiscalDayNo !== prevDay && e.fiscalDayNo !== null && e.counter !== null && e.counter !== 1) {
          // New day — counter should reset to 1
          issues.push(`NEW DAY COUNTER: day changed to ${e.fiscalDayNo} but counter is ${e.counter} (expected 1)`);
        }

        if (e.globalNo !== null) prevGlobal = e.globalNo;
        if (e.counter !== null) prevCounter = e.counter;
        if (e.fiscalDayNo !== null) prevDay = e.fiscalDayNo;

        return { ...e, issues };
      });

      res.json({
        total: annotated.length,
        gaps: annotated.filter((e: any) => e.issues.length > 0).length,
        entries: annotated.reverse(), // newest first for display
      });
    } catch (err: any) {
      console.error("Sequence Report Error:", err);
      res.status(500).json({ message: "Failed to generate sequence report" });
    }
  });

  // Lightweight live fiscal sequence — the POS refreshes its offline
  // sequence cache from this endpoint so offline claims never go stale.
  app.get("/api/companies/:id/zimra/sequence", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      const branchId = getBranchId(req);
      const branch = branchId ? await storage.getBranch(branchId) : null;
      const stateSource: any =
        branch && branch.companyId === companyId && hasDedicatedBranchFiscalDevice(branch)
          ? getFiscalStateCarrier(company as any, branch as any)
          : company;

      res.json({
        lastReceiptGlobalNo: stateSource.lastReceiptGlobalNo || 0,
        dailyReceiptCount: stateSource.dailyReceiptCount || 0,
        lastFiscalHash: (stateSource.dailyReceiptCount && stateSource.lastFiscalHash) || null,
        currentFiscalDayNo: stateSource.currentFiscalDayNo || 0,
        fiscalDayOpen: stateSource.fiscalDayOpen,
      });
    } catch (err: any) {
      console.error("Fiscal Sequence Error:", err);
      res.status(500).json({ message: "Failed to fetch fiscal sequence" });
    }
  });


  // Get current ZIMRA environment status
  app.get("/api/companies/:id/zimra/environment", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company) {
        return res.status(404).json({ message: "Company not found" });
      }

      const environment = company.zimraEnvironment || 'test';

      res.json({
        environment,
        baseUrl: getZimraBaseUrl(environment as "test" | "production"),
        isProduction: environment === 'production',
        canSwitch: !company.fiscalDayOpen,
        fiscalDayOpen: company.fiscalDayOpen,
        currentFiscalDayNo: company.currentFiscalDayNo
      });

    } catch (err: any) {

      console.error("Get Environment Error:", err);
      res.status(500).json({ message: "Failed to get environment: " + err.message });
    }
  });

  // ============================================================================
  // POS (SHIFTS & HOLDS)
  // ============================================================================

  app.get("/api/pos/holds", requireAuth, async (req, res) => {
    try {
      const targetCompanyId = req.query.companyId ? parseInt(req.query.companyId as string) : (req as any).user?.companyId;
      const branchId = getBranchId(req);

      const holds = await storage.getPosHolds(targetCompanyId, (req.user as any).id, branchId);
      res.json(holds);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/pos/holds", requireAuth, async (req, res) => {
    try {
      const data = insertPosHoldSchema.parse({
        ...req.body,
        userId: (req.user as any).id
      });
      if (!(await checkCompanyAccess(storage, req.user as any, data.companyId))) {
        return res.status(403).json({ message: "Forbidden: You do not have access to this company" });
      }
      const hold = await storage.createPosHold(data);
      res.status(201).json(hold);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete("/api/pos/holds/:id", requireAuth, async (req, res) => {
    try {
      await storage.deletePosHold(parseInt(req.params.id), (req.user as any).id);
      res.sendStatus(204);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // --- RESTAURANT SECTIONS ---
  app.get("/api/companies/:companyId/restaurant/sections", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const sections = await storage.getRestaurantSections(companyId);
      res.json(sections);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/companies/:companyId/restaurant/sections", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const section = await storage.createRestaurantSection({
        ...req.body,
        companyId
      });
      res.status(201).json(section);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // --- RESTAURANT TABLES ---
  app.get("/api/restaurant/sections/:sectionId/tables", requireAuth, async (req, res) => {
    try {
      const sectionId = parseInt(req.params.sectionId);
      const [section] = await db.select({ companyId: restaurantSections.companyId }).from(restaurantSections).where(eq(restaurantSections.id, sectionId)).limit(1);
      if (!section) return res.status(404).json({ message: "Section not found" });
      if (!(await checkCompanyAccess(storage, req.user, section.companyId))) return res.status(403).json({ message: "Forbidden" });
      const tables = await storage.getRestaurantTables(sectionId);
      res.json(tables);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/restaurant/sections/:sectionId/tables", requireAuth, async (req, res) => {
    try {
      const sectionId = parseInt(req.params.sectionId);
      const [section] = await db.select({ companyId: restaurantSections.companyId }).from(restaurantSections).where(eq(restaurantSections.id, sectionId)).limit(1);
      if (!section) return res.status(404).json({ message: "Section not found" });
      if (!(await checkCompanyAccess(storage, req.user, section.companyId))) return res.status(403).json({ message: "Forbidden" });
      const table = await storage.createRestaurantTable({
        ...req.body,
        sectionId
      });
      res.status(201).json(table);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/restaurant/tables/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const [tableRow] = await db.select({ companyId: restaurantSections.companyId })
        .from(restaurantTables)
        .innerJoin(restaurantSections, eq(restaurantTables.sectionId, restaurantSections.id))
        .where(eq(restaurantTables.id, id))
        .limit(1);
      if (!tableRow) return res.status(404).json({ message: "Table not found" });
      if (!(await checkCompanyAccess(storage, req.user, tableRow.companyId))) return res.status(403).json({ message: "Forbidden" });
      const changes: Record<string, any> = {};
      for (const field of ["tableName", "capacity", "status", "posX", "posY", "width", "height", "shape", "currentInvoiceId"]) {
        if (req.body?.[field] !== undefined) changes[field] = req.body[field];
      }
      if (!Object.keys(changes).length) return res.status(400).json({ message: "There is nothing to update." });
      if (changes.currentInvoiceId != null) {
        const ticket = await storage.getInvoice(Number(changes.currentInvoiceId));
        if (!ticket || ticket.companyId !== tableRow.companyId) return res.status(404).json({ message: "Order not found" });
      }
      const table = await storage.updateRestaurantTable(id, changes);
      res.json(table);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // --- ORDER STATUS TRACKING ---
  app.get(api.invoices.orderStatus.path, requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const orders = await storage.getActiveOrders(companyId);
      res.json(orders.map(o => ({
        id: o.id,
        orderNumber: o.orderNumber,
        orderStatus: o.orderStatus,
        issueDate: o.issueDate,
        createdAt: o.createdAt,
        items: o.items
      })));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch(api.invoices.updateOrderStatus.path, requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const inv = await storage.getInvoice(id);
      if (!inv) return res.status(404).json({ message: "Invoice not found" });
      if (!(await checkCompanyAccess(storage, req.user, inv.companyId))) return res.status(403).json({ message: "Forbidden" });
      const { status } = api.invoices.updateOrderStatus.input.parse(req.body);
      await storage.updateInvoice(id, { orderStatus: status });
      res.json({ success: true, status });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  const requireProductAccess = async (req: any, res: any, productId: number) => {
    const [product] = await db.select({ id: products.id, companyId: products.companyId, price: products.price }).from(products).where(eq(products.id, productId)).limit(1);
    if (!product) {
      res.status(404).json({ message: "Product not found" });
      return null;
    }
    if (!(await checkCompanyAccess(storage, req.user, product.companyId))) {
      res.status(403).json({ message: "Forbidden" });
      return null;
    }
    return product;
  };

  // --- PRODUCT RECIPES (BOM) ---
  app.get("/api/products/:productId/recipe", requireAuth, async (req, res) => {
    try {
      const productId = parseInt(req.params.productId);
      if (!(await requireProductAccess(req, res, productId))) return;
      const items = await storage.getRecipeItems(productId);
      res.json(items);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/products/:productId/recipe", requireAuth, async (req, res) => {
    try {
      const productId = parseInt(req.params.productId);
      if (!(await requireProductAccess(req, res, productId))) return;
      await storage.setRecipeItems(productId, req.body);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // --- PHARMACY / BATCHES / VARIATIONS ---
  app.get("/api/products/:productId/variations", requireAuth, async (req, res) => {
    try {
      const productId = parseInt(req.params.productId);
      if (!(await requireProductAccess(req, res, productId))) return;
      const variations = await storage.getProductVariations(productId);
      res.json(variations);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/products/:productId/variations", requireAuth, async (req, res) => {
    try {
      const productId = parseInt(req.params.productId);
      if (!(await requireProductAccess(req, res, productId))) return;
      const variation = await storage.createProductVariation({ ...req.body, productId });
      res.status(201).json(variation);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/products/:productId/batches", requireAuth, async (req, res) => {
    try {
      const productId = parseInt(req.params.productId);
      if (!(await requireProductAccess(req, res, productId))) return;
      const batches = await storage.getProductBatches(productId);
      res.json(batches);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/products/:productId/active-batches", requireAuth, async (req, res) => {
    try {
      const productId = parseInt(req.params.productId);
      if (!(await requireProductAccess(req, res, productId))) return;
      const batches = await storage.getActiveBatches(productId);
      res.json(batches);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/products/:productId/batches", requireAuth, async (req, res) => {
    try {
      const productId = parseInt(req.params.productId);
      if (!(await requireProductAccess(req, res, productId))) return;
      const batch = await storage.createProductBatch({ ...req.body, productId });
      res.status(201).json(batch);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/companies/:companyId/inventory/expiring-batches", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const days = req.query.days ? parseInt(req.query.days as string) : 90;
      const batches = await storage.getExpiringBatches(companyId, days);
      res.json(batches);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // --- PRICE MANAGEMENT ---
  const requirePriceAccess = async (req: any, res: any, companyId: number) => {
    if (await userHasPermission(req.user.id, companyId, "sales.price-lists.manage", !!req.user.isSuperAdmin)) return true;
    res.status(403).json({ message: "Changing prices needs the Manage Price Lists permission." });
    return false;
  };

  app.get(api.products.priceHistory.path, requireAuth, async (req, res) => {
    try {
      const productId = parseInt(req.params.id);
      if (!(await requireProductAccess(req, res, productId))) return;
      const history = await storage.getPriceHistory(productId);
      res.json(history);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post(api.products.adjustPrice.path, requireAuth, async (req, res) => {
    try {
      const productId = parseInt(req.params.id);
      const { newPrice, reason, effectiveFrom } = api.products.adjustPrice.input.parse(req.body);
      const target = await requireProductAccess(req, res, productId);
      if (!target || !(await requirePriceAccess(req, res, target.companyId))) return;
      const price = Number(newPrice);
      if (String(newPrice).trim() === "" || !Number.isFinite(price) || price < 0) {
        return res.status(400).json({ message: "Enter a valid price" });
      }

      
      const [existing] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
      
      if (!existing) return res.status(404).json({ message: "Product not found" });

      // Record adjustment
      await storage.recordPriceAdjustment({
        companyId: existing.companyId,
        productId,
        oldPrice: existing.price.toString(),
        newPrice: String(newPrice),
        reason: reason || "Price Update",
        effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : new Date(),
        createdBy: (req.user as any).id
      });

      // Update product price
      const updated = await storage.updateProduct(productId, { price: String(newPrice) });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post(api.products.bulkAdjustPrice.path, requireAuth, async (req, res) => {
    try {
      const { companyId, reason, effectiveFrom, adjustments } = api.products.bulkAdjustPrice.input.parse(req.body);
      if (!(await checkCompanyAccess(storage, req.user as any, companyId))) {
        return res.status(403).json({ message: "Forbidden: You do not have access to this company" });
      }
      if (!(await requirePriceAccess(req, res, companyId))) return;

      if (!adjustments || adjustments.length === 0) {
        return res.status(400).json({ message: "No adjustments provided" });
      }

      const normalizedAdjustments = adjustments.map((adjustment) => {
        const newPrice = Number(adjustment.newPrice);
        if (!Number.isFinite(newPrice) || newPrice < 0) {
          throw Object.assign(new Error(`Invalid price for product ${adjustment.productId}`), { statusCode: 400 });
        }

        return {
          productId: adjustment.productId,
          newPrice: newPrice.toFixed(2),
        };
      });

      const productIds = Array.from(new Set(normalizedAdjustments.map(a => a.productId)));
      const updatedProducts: Array<typeof products.$inferSelect> = [];

      // Perform transaction
      await db.transaction(async (tx) => {
        // Fetch all current products
        const existingProducts = await tx
          .select()
          .from(products)
          .where(and(eq(products.companyId, companyId), inArray(products.id, productIds)));

        const productMap = new Map(existingProducts.map(p => [p.id, p]));

        for (const adj of normalizedAdjustments) {
          const product = productMap.get(adj.productId);
          if (!product) {
            throw Object.assign(new Error(`Product with ID ${adj.productId} not found or does not belong to this company`), { statusCode: 404 });
          }

          // Record adjustment history
          await tx.insert(priceAdjustments).values({
            companyId,
            productId: adj.productId,
            oldPrice: product.price.toString(),
            newPrice: adj.newPrice,
            reason: reason || "Bulk Price Update",
            effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : new Date(),
            createdBy: (req.user as any).id
          });

          // Update product price
          const [updatedProduct] = await tx
            .update(products)
            .set({ price: adj.newPrice })
            .where(and(eq(products.id, adj.productId), eq(products.companyId, companyId)))
            .returning();

          if (!updatedProduct) {
            throw Object.assign(new Error(`Product with ID ${adj.productId} was not updated`), { statusCode: 500 });
          }

          updatedProducts.push(updatedProduct);
        }
      });

      res.json({ success: true, count: updatedProducts.length, updatedProducts });
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  // --- INVENTORY ADJUSTMENTS ---
  app.post(api.inventory.adjust.path, requireAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const userId = (req.user as any).id;
      const isSuperAdmin = !!(req.user as any)?.isSuperAdmin;
      const { productId, variationId, branchId, quantity, type, notes } = api.inventory.adjust.input.parse(req.body);
      if (!notes || notes.trim().length < 5) {
        return res.status(400).json({ message: "Stock adjustments require a clear reason or reference." });
      }
      if (!Number.isFinite(Number(quantity)) || Number(quantity) === 0) {
        return res.status(400).json({ message: "Adjustment quantity must be a non-zero number." });
      }

      const access = await resolveActionAccess(
        userId,
        companyId,
        APPROVAL_TYPES.STOCK_ADJUSTMENT,
        isSuperAdmin
      );
      if (!access.allowed) {
        return res.status(403).json({ message: "You do not have permission to adjust stock." });
      }

      if (access.requiresApproval) {
        const approval = await createApprovalRequest({
          companyId,
          type: APPROVAL_TYPES.STOCK_ADJUSTMENT,
          title: `Stock adjustment: ${type}`,
          description: notes,
          payload: { productId, variationId, branchId, quantity, type, notes },
          referenceType: "product",
          referenceId: String(productId),
          requestedBy: userId,
        });
        return res.status(202).json({
          message: "Stock adjustment submitted for approval",
          requiresApproval: true,
          approvalId: approval.id,
        });
      }
      
      await storage.adjustInventory(companyId, {
        productId,
        variationId,
        branchId,
        quantity,
        type,
        notes,
        userId,
      });

      res.status(201).json({ message: "Inventory adjusted successfully" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/pos/shifts/current", requireAuth, async (req, res) => {
    try {
      const companyId = req.query.companyId ? parseInt(req.query.companyId as string) : (req as any).user?.companyId;
      const branchId = getBranchId(req);
      const shift = await storage.getActivePosShift(companyId, (req.user as any).id, branchId);
      res.json(shift || null);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/pos/shifts/open", requireAuth, async (req, res) => {
    try {
      const idempotencyKey = await sendIdempotentHit(req, res);
      if (idempotencyKey === false) return;
      const companyId = await resolveAuthenticatedCompanyId(req);
      if (!companyId) return res.status(403).json({ message: "No company associated with request" });
      const branchId = getBranchId(req);
      const existing = await storage.getActivePosShift(companyId, (req.user as any).id, branchId);
      if (existing) {
        return sendIdempotent(req, res, idempotencyKey, 200, existing);
      }
      const data = insertPosShiftSchema.parse({
        ...req.body,
        companyId,
        branchId,
        userId: (req.user as any).id,
        // The database's own clock runs in local time, unlike the time a shift is closed.
        startTime: new Date(),
        status: "open"
      });
      const shift = await storage.createPosShift(data);
      sendIdempotent(req, res, idempotencyKey, 201, shift);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post("/api/pos/shifts/:id/close", requireAuth, async (req, res) => {
    try {
      const idempotencyKey = await sendIdempotentHit(req, res);
      if (idempotencyKey === false) return;
      const shiftId = parseInt(req.params.id);
      const companyId = await resolveShiftCompanyId(req, shiftId);
      if (!companyId) return shiftNotFound(res);
      if (!(await mayActOnShift(req, shiftId, companyId))) return res.status(403).json({ message: "Only a supervisor can close another person's shift." });
      const { actualCash, closingBalance, notes } = req.body;

      // Support both naming conventions for compatibility
      const cashAmount = actualCash !== undefined ? actualCash : closingBalance;

      const parsedCash = cashAmount === undefined || cashAmount === null ? Number.NaN : Number(cashAmount);
      const shift = await endPosShift(shiftId, companyId, parsedCash, notes, await shiftApprover(req, companyId));
      if (!shift) return shiftNotFound(res);
      const summary = await buildShiftSummary(shiftId, companyId);
      sendIdempotent(req, res, idempotencyKey, 200, { shift, summary });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/pos/shifts/:id/transactions", requireAuth, async (req, res) => {
    try {
      const shiftId = parseInt(req.params.id);
      const companyId = await resolveShiftCompanyId(req, shiftId);
      if (!companyId) return shiftNotFound(res);
      if (!(await mayActOnShift(req, shiftId, companyId))) return res.status(403).json({ message: "Only a supervisor can record cash on another person's shift." });
      const { type, amount, reason, items } = req.body;
      const userId = (req.user as any).id;

      const transaction = await addPosTransaction(shiftId, companyId, userId, type, amount, reason, items || []);
      res.status(201).json(transaction);
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  app.get("/api/pos/shifts/:id/summary", requireAuth, async (req, res) => {
    try {
      const shiftId = parseInt(req.params.id);
      const companyId = await resolveShiftCompanyId(req, shiftId);
      if (!companyId) return shiftNotFound(res);
      const summary = await buildShiftSummary(shiftId, companyId);
      if (!summary) return res.status(404).json({ message: "Shift not found" });
      res.json(summary);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/pos/all-sales", requireCompanyAuth, async (req, res) => {
    try {
      const user = req.user as any;
      const companyId = parseInt(req.query.companyId as string) || user.companyId;
      const branchId = getBranchId(req);
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : new Date(new Date().setDate(new Date().getDate() - 30));
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : new Date();
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);

      let cashierId = req.query.cashierId as string | undefined;
      const role = await storage.getCompanyUserRole(user.id, companyId);
      if (role === 'cashier' || (!user.isSuperAdmin && role !== 'owner' && role !== 'admin')) {
        cashierId = user.id;
      }

      const sales = await storage.getPosSales(
        companyId,
        startDate,
        endDate,
        cashierId,
        req.query.paymentMethod as string,
        req.query.status as string,
        req.query.search as string,
        branchId,
        ownerGroup
      );
      res.json(sales);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/companies/:companyId/export/:kind", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const kind = String(req.params.kind || "").toLowerCase();
      const rows =
        kind === "sales"
          ? await db.select().from(invoices).where(eq(invoices.companyId, companyId)).orderBy(desc(invoices.createdAt))
          : kind === "inventory"
            ? await db.select().from(inventoryTransactions).where(eq(inventoryTransactions.companyId, companyId)).orderBy(desc(inventoryTransactions.createdAt))
            : kind === "expenses"
              ? await db.select().from(expenses).where(eq(expenses.companyId, companyId)).orderBy(desc(expenses.expenseDate))
              : null;

      if (!rows) {
        return res.status(400).json({ message: "Unsupported export. Use sales, inventory, or expenses." });
      }

      const csv = rows.length === 0
        ? ""
        : [
            Object.keys(rows[0] as any).join(","),
            ...rows.map((row: any) => Object.values(row).map((value) => {
              const text = value == null ? "" : value instanceof Date ? value.toISOString() : String(value);
              return `"${text.replace(/"/g, '""')}"`;
            }).join(","))
          ].join("\n");

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${kind}-export-${companyId}.csv"`);
      res.send(csv);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to export data" });
    }
  });

  app.post("/api/pos/inventory/adjust", requireAuth, async (req, res) => {
    try {
      const idempotencyKey = await sendIdempotentHit(req, res);
      if (idempotencyKey === false) return;
      const { productId, variationId, type = "ADJUSTMENT", quantityChange, unitCost, referenceId, notes } = req.body;
      const companyId = await resolveAuthenticatedCompanyId(req);
      if (!companyId) return res.status(403).json({ message: "No company associated with request" });
      const amount = Number(quantityChange);

      if (!Number.isFinite(amount)) {
        return res.status(400).json({ message: "Invalid quantity change" });
      }
      if (amount === 0) {
        return res.status(400).json({ message: "Quantity change must not be zero" });
      }
      if (!notes || String(notes).trim().length < 5) {
        return res.status(400).json({ message: "Stock adjustments require a clear reason or reference." });
      }
      const allowedTypes = new Set(["ADJUSTMENT", "DAMAGE", "LOSS", "FOUND", "COUNT_CORRECTION"]);
      if (!allowedTypes.has(String(type))) {
        return res.status(400).json({ message: "Invalid stock adjustment type" });
      }

      const branchId = getBranchId(req);
      const productList = await storage.getProducts(companyId);
      const product = productList.find((p: any) => p.id === Number(productId));
      if (!product) return res.status(404).json({ message: "Product not found" });

      // Reuse the standard stock-adjustment gate. Direct adjustments go through
      // adjustInventory so stock, ledger and audit rows stay in one transaction;
      // requested ones are executed by the central approval executor later.
      const gate = await requireApprovalOrContinue({
        userId: (req.user as any).id,
        companyId,
        isSuperAdmin: !!(req.user as any)?.isSuperAdmin,
        type: APPROVAL_TYPES.STOCK_ADJUSTMENT,
        amount: Math.abs(amount),
        title: `POS stock adjustment: ${type}`,
        description: String(notes),
        payload: {
          productId: Number(productId),
          variationId: variationId ? Number(variationId) : undefined,
          branchId,
          quantity: amount.toFixed(2),
          type: String(type),
          notes: String(notes),
          referenceId: referenceId ?? null,
          unitCost: unitCost ?? product.costPrice ?? 0,
          amount: Math.abs(amount),
        },
        referenceType: "product",
        referenceId: String(productId),
      });
      if (gate.requiresApproval) {
        return res.status(202).json({
          message: "Stock adjustment submitted for approval",
          requiresApproval: true,
          approval: gate.request,
        });
      }

      await storage.adjustInventory(companyId, {
        productId: Number(productId),
        variationId: variationId ? Number(variationId) : undefined,
        branchId,
        quantity: amount,
        type: String(type),
        notes: String(notes),
        userId: (req.user as any).id,
      });

      const refreshed = await storage.getProducts(companyId);
      const updatedProduct = refreshed.find((p: any) => p.id === Number(productId)) || product;
      sendIdempotent(req, res, idempotencyKey, 200, updatedProduct);
    } catch (error: any) {
      console.error("[Inventory Adjust]", error);
      res.status(500).json({ message: "Failed to adjust stock", details: error.message });
    }
  });

  const productionLineSchema = z.object({
    productId: z.number().int().positive(),
    quantity: z.union([z.string(), z.number()]).transform((value) => Number(value)),
  });

  const productionPostSchema = z.object({
    branchId: z.number().int().positive().optional().nullable(),
    reference: z.string().trim().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
    inputs: z.array(productionLineSchema).min(1),
    outputs: z.array(productionLineSchema).min(1),
  });

  app.post("/api/companies/:companyId/production-runs", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const parsed = productionPostSchema.parse(req.body);
      const branchId = parsed.branchId || getBranchId(req);
      const referenceId = parsed.reference?.trim() || `PROD-${Date.now()}`;
      const notes = parsed.notes?.trim() || "Production run";
      const aggregateLines = (lines: Array<{ productId: number; quantity: number }>) =>
        Array.from(
          lines.reduce((acc, line) => {
            acc.set(line.productId, (acc.get(line.productId) || 0) + line.quantity);
            return acc;
          }, new Map<number, number>()),
          ([productId, quantity]) => ({ productId, quantity }),
        );
      const inputLines = aggregateLines(parsed.inputs);
      const outputLines = aggregateLines(parsed.outputs);

      const allLines = [...inputLines, ...outputLines];
      if (allLines.some((line) => !Number.isFinite(line.quantity) || line.quantity <= 0)) {
        return res.status(400).json({ message: "Production quantities must be greater than zero." });
      }

      const productIds = Array.from(new Set(allLines.map((line) => line.productId)));
      const productRows = await db
        .select()
        .from(products)
        .where(and(eq(products.companyId, companyId), inArray(products.id, productIds)));
      const productMap = new Map(productRows.map((product) => [product.id, product]));

      if (productMap.size !== productIds.length) {
        return res.status(404).json({ message: "One or more production products were not found." });
      }

      const branchStockRows = branchId
        ? await db.select().from(branchStocks).where(eq(branchStocks.branchId, branchId))
        : [];
      const branchStockMap = new Map(branchStockRows.map((stock) => [stock.productId, stock]));

      const getAvailableStock = (productId: number) => {
        if (branchId) return Number(branchStockMap.get(productId)?.stockLevel || 0);
        return Number(productMap.get(productId)?.stockLevel || 0);
      };

      const insufficient = inputLines
        .map((line) => ({
          ...line,
          product: productMap.get(line.productId),
          available: getAvailableStock(line.productId),
        }))
        .filter((line) => line.quantity > line.available);

      if (insufficient.length > 0) {
        return res.status(400).json({
          message: `Insufficient input stock for ${insufficient[0].product?.name || "selected product"}. Available: ${insufficient[0].available}`,
        });
      }

      await db.transaction(async (tx) => {
        // Stock may have been sold since it was checked above, so look again once it is held.
        await lockProducts(tx, companyId, productIds);
        for (const product of await tx.select().from(products).where(and(eq(products.companyId, companyId), inArray(products.id, productIds)))) {
          productMap.set(product.id, product);
        }
        if (branchId) {
          for (const stock of await tx.select().from(branchStocks).where(and(eq(branchStocks.branchId, branchId), inArray(branchStocks.productId, productIds)))) {
            branchStockMap.set(stock.productId, stock);
          }
        }
        const short = inputLines.find((line) => line.quantity > getAvailableStock(line.productId));
        if (short) throw new Error(`Insufficient input stock for ${productMap.get(short.productId)?.name || "selected product"}. Available: ${getAvailableStock(short.productId)}`);

        const location = await resolveReceivingLocation(tx, companyId, branchId);
        const updateStock = async (productId: number, delta: number) => {
          const product = productMap.get(productId)!;
          const currentGlobal = Number(product.stockLevel || 0);
          await followLocationStock(tx, productId, delta, branchId ? Number(branchStockMap.get(productId)?.stockLevel || 0) : currentGlobal, location);
          const nextGlobal = currentGlobal + delta;
          await tx
            .update(products)
            .set({ stockLevel: nextGlobal.toString() })
            .where(eq(products.id, productId));
          productMap.set(productId, { ...product, stockLevel: nextGlobal.toString() });

          if (branchId) {
            const currentBranchStock = branchStockMap.get(productId);
            const currentBranch = Number(currentBranchStock?.stockLevel || 0);
            const nextBranch = currentBranch + delta;
            await tx
              .insert(branchStocks)
              .values({
                branchId,
                productId,
                stockLevel: nextBranch.toString(),
              })
              .onConflictDoUpdate({
                target: [branchStocks.branchId, branchStocks.productId],
                set: { stockLevel: nextBranch.toString() },
              });
            branchStockMap.set(productId, {
              ...(currentBranchStock || { id: 0, branchId, productId, lowStockThreshold: "10" }),
              stockLevel: nextBranch.toString(),
            } as any);
          }
        };

        let totalInputCost = 0;
        for (const line of inputLines) {
          const product = productMap.get(line.productId)!;
          const unitCost = Number(product.costPrice || 0);
          const lineCost = line.quantity * unitCost;
          totalInputCost += lineCost;

          await updateStock(line.productId, -line.quantity);
          await tx.insert(inventoryTransactions).values({
            companyId,
            branchId: branchId || null,
            productId: line.productId,
            locationId: location.id,
            type: "PRODUCTION_OUT",
            quantity: (-line.quantity).toString(),
            unitCost: unitCost.toString(),
            totalCost: (-lineCost).toString(),
            referenceType: "PRODUCTION",
            referenceId,
            notes: `${notes} - input consumed`,
            createdBy: (req.user as any).id,
          });
        }

        let totalOutputCostWeights = 0;
        for (const line of outputLines) {
          const product = productMap.get(line.productId)!;
          totalOutputCostWeights += line.quantity * Number(product.costPrice || 1);
        }

        for (const line of outputLines) {
          const product = productMap.get(line.productId)!;
          const weight = totalOutputCostWeights > 0 
            ? (line.quantity * Number(product.costPrice || 1)) / totalOutputCostWeights 
            : (1 / outputLines.length);
            
          const allocatedCost = totalInputCost * weight;
          const unitCost = allocatedCost / line.quantity;

          await updateStock(line.productId, line.quantity);
          
          await tx.insert(inventoryTransactions).values({
            companyId,
            branchId: branchId || null,
            productId: line.productId,
            locationId: location.id,
            type: "PRODUCTION_IN",
            quantity: line.quantity.toString(),
            unitCost: unitCost.toFixed(4),
            totalCost: allocatedCost.toFixed(2),
            referenceType: "PRODUCTION",
            referenceId,
            notes: `${notes} - output produced`,
            createdBy: (req.user as any).id,
          });

          const newGlobalStock = Number(productMap.get(line.productId)!.stockLevel || 0);
          const oldStock = Math.max(0, newGlobalStock - line.quantity);
          const oldCost = Number(product.costPrice || 0);
          const oldTotalValue = oldStock * oldCost;
          
          const newCostPrice = newGlobalStock > 0 
            ? (oldTotalValue + allocatedCost) / newGlobalStock 
            : unitCost;

          await tx.update(products).set({ costPrice: newCostPrice.toFixed(4) }).where(eq(products.id, line.productId));
        }
      });

      res.status(201).json({ message: "Production run posted successfully", referenceId });
    } catch (error: any) {
      console.error("[Production]", error);
      res.status(400).json({ message: error.message || "Failed to post production run" });
    }
  });

  // ============================================================================
  // API KEY MANAGEMENT ENDPOINTS
  // ============================================================================

  // Utility: Generate API Key
  const generateApiKey = (environment: 'test' | 'production'): string => {
    const prefix = environment === 'production' ? 'sk_live_' : 'sk_test_';
    const randomBytes = crypto.randomBytes(32).toString('hex');
    return prefix + randomBytes;
  };

  // Utility: Get API Key Prefix (for display)
  const getApiKeyPrefix = (apiKey: string): string => {
    return apiKey.substring(0, 12) + '...';
  };

  // 1. POST /api/companies/:id/api-keys/generate - Generate New API Key
  app.post("/api/companies/:id/api-keys/generate", requireOwner, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company) {
        return res.status(404).json({ message: "Company not found" });
      }

      // Check if company already has an API key
      if (company.apiKey) {
        return res.status(400).json({
          message: "Company already has an API key. Use rotate endpoint to generate a new one.",
          hasExistingKey: true
        });
      }

      const environment = (company.zimraEnvironment || 'test') as 'test' | 'production';
      const apiKey = generateApiKey(environment);

      // Save API key to database
      await storage.updateCompany(companyId, {
        apiKey: apiKey,
        apiKeyCreatedAt: new Date()
      });

      // Log the action
      await logAction(
        companyId,
        (req.user as any)?.id || 'system',
        'api_key_generated',
        'company',
        companyId.toString(),
        { environment }
      );

      res.json({
        success: true,
        apiKey: apiKey, // ONLY time the full key is shown
        prefix: getApiKeyPrefix(apiKey),
        environment,
        createdAt: new Date(),
        warning: "Store this key securely. You won't be able to see it again."
      });

    } catch (err: any) {
      console.error("Generate API Key Error:", err);
      res.status(500).json({ message: "Failed to generate API key: " + err.message });
    }
  });

  // 2. POST /api/companies/:id/api-keys/rotate - Rotate API Key
  app.post("/api/companies/:id/api-keys/rotate", requireOwner, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company) {
        return res.status(404).json({ message: "Company not found" });
      }

      if (!company.apiKey) {
        return res.status(400).json({
          message: "No existing API key to rotate. Use generate endpoint first."
        });
      }

      const environment = (company.zimraEnvironment || 'test') as 'test' | 'production';
      const newApiKey = generateApiKey(environment);

      // Update with new key
      await storage.updateCompany(companyId, {
        apiKey: newApiKey,
        apiKeyCreatedAt: new Date()
      });

      // Log the action
      await logAction(
        companyId,
        (req.user as any)?.id || 'system',
        'api_key_rotated',
        'company',
        companyId.toString(),
        { environment }
      );

      res.json({
        success: true,
        apiKey: newApiKey, // ONLY time the full key is shown
        prefix: getApiKeyPrefix(newApiKey),
        environment,
        createdAt: new Date(),
        warning: "Old API key has been invalidated. Update your integrations with the new key."
      });

    } catch (err: any) {
      console.error("Rotate API Key Error:", err);
      res.status(500).json({ message: "Failed to rotate API key: " + err.message });
    }
  });

  // 3. GET /api/companies/:id/api-keys - List API Keys (metadata only)
  app.get("/api/companies/:id/api-keys", requireOwner, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company) {
        return res.status(404).json({ message: "Company not found" });
      }

      if (!company.apiKey) {
        return res.json({
          hasApiKey: false,
          message: "No API key generated yet"
        });
      }

      res.json({
        hasApiKey: true,
        prefix: getApiKeyPrefix(company.apiKey),
        environment: company.zimraEnvironment || 'test',
        createdAt: company.apiKeyCreatedAt,
        lastUsed: null
      });

    } catch (err: any) {
      console.error("List API Keys Error:", err);
      res.status(500).json({ message: "Failed to list API keys: " + err.message });
    }
  });

  // 4. DELETE /api/companies/:id/api-keys - Revoke API Key
  app.delete("/api/companies/:id/api-keys", requireOwner, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company) {
        return res.status(404).json({ message: "Company not found" });
      }

      if (!company.apiKey) {
        return res.status(400).json({
          message: "No API key to revoke"
        });
      }

      // Revoke the key
      await storage.updateCompany(companyId, {
        apiKey: null,
        apiKeyCreatedAt: null
      });

      // Log the action
      await logAction(
        companyId,
        (req.user as any)?.id || 'system',
        'api_key_revoked',
        'company',
        companyId.toString(),
        {}
      );

      res.json({
        success: true,
        message: "API key has been revoked successfully"
      });

    } catch (err: any) {
      console.error("Revoke API Key Error:", err);
      res.status(500).json({ message: "Failed to revoke API key: " + err.message });
    }
  });

  // ============================================================================
  // END API KEY MANAGEMENT
  // ============================================================================

  // Company Zimra Registration
  app.post("/api/companies/:id/zimra/register", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const { deviceId, activationKey, deviceSerialNo, environment: envOverride } = req.body;

      if (!deviceId || !activationKey || !deviceSerialNo) {
        return res.status(400).json({ message: "Missing required ZIMRA fields: deviceId, activationKey, deviceSerialNo" });
      }

      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });

      // Allow environment override from request body; fallback to DB value, then 'test'
      const resolvedEnv: 'test' | 'production' =
        (envOverride === 'production' || envOverride === 'test')
          ? envOverride
          : ((company.zimraEnvironment as 'test' | 'production') || 'test');

      const baseUrl = getZimraBaseUrl(resolvedEnv);

      console.log(`[ZIMRA] Register device ${deviceId} against ${resolvedEnv} environment: ${baseUrl}`);

      // Instantiate device just for registration (no keys yet)
      const device = new ZimraDevice({
        deviceId,
        deviceSerialNo,
        activationKey,
        baseUrl: baseUrl
      }, getZimraLogger(companyId));

      const keys = await device.registerDevice();

      // Save keys, device info, and confirmed environment to DB
      await storage.updateCompany(companyId, {
        fdmsDeviceId: deviceId,
        fdmsDeviceSerialNo: deviceSerialNo, // ZIMRA Field [21]
        fdmsApiKey: activationKey,
        zimraPrivateKey: keys.privateKey,
        zimraCertificate: keys.certificate,
        zimraEnvironment: resolvedEnv  // persist the environment used for registration
      });

      // Auto-sync tax configuration
      try {
        // Initialize device with new credentials to fetch config
        const syncedDevice = new ZimraDevice({
          deviceId,
          deviceSerialNo,
          activationKey,
          privateKey: keys.privateKey,
          certificate: keys.certificate,
          baseUrl: baseUrl
        }, getZimraLogger(companyId));

        const config = await syncedDevice.getConfig();
        const taxes = config.applicableTaxes || config.taxLevels || [];

        if (taxes.length > 0) {
          await storage.syncTaxTypes(companyId, taxes);
          console.log(`[AutoSync] Synced ${taxes.length} tax types for company ${companyId}`);
        }
      } catch (syncErr: any) {
        console.warn(`[AutoSync] Failed to auto-sync taxes:`, syncErr.message);
        // Continue to return success for registration even if sync fails
      }

      res.json({ message: "Device registered successfully", certificate: keys.certificate });
    } catch (err: any) {
      console.error("Zimra Registration Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Registration failed" });
    }
  });

  // Verify Taxpayer Information Route
  app.post("/api/companies/:id/zimra/verify-taxpayer", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const { deviceId, activationKey, deviceSerialNo, environment: envOverride } = req.body;

      if (!deviceId || !activationKey || !deviceSerialNo) {
        return res.status(400).json({ message: "Missing required ZIMRA fields: deviceId, activationKey, deviceSerialNo" });
      }

      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });

      // Allow environment override from request body; fallback to DB value, then 'test'
      const resolvedEnv: 'test' | 'production' =
        (envOverride === 'production' || envOverride === 'test')
          ? envOverride
          : ((company.zimraEnvironment as 'test' | 'production') || 'test');

      const baseUrl = getZimraBaseUrl(resolvedEnv);

      console.log(`[ZIMRA] Verify taxpayer for device ${deviceId} against ${resolvedEnv} environment: ${baseUrl}`);

      // Instantiate device with provided credentials (not yet saved)
      const device = new ZimraDevice({
        deviceId,
        deviceSerialNo,
        activationKey,
        baseUrl: baseUrl
      }, getZimraLogger(companyId));

      const taxpayerInfo = await device.verifyTaxpayerInformation();
      res.json({ ...taxpayerInfo, _environment: resolvedEnv }); // echo back which env was used

    } catch (err: any) {
      console.error("Zimra Verification Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details, _environment: req.body.environment || 'check-db' });
      }
      res.status(500).json({ message: err.message || "Verification failed" });
    }
  });

  // Certificate renewal for the company's own fiscal provider.
  app.post("/api/companies/:id/zimra/issue-certificate", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company: any = await storage.getCompany(companyId);
      if (!company || !company.fdmsDeviceId) return res.status(400).json({ message: "Not registered" });

      const issued = await issueCompanyCertificate(company);

      // The dashboard has no second step, and the server holds both halves of
      // the pair — so a two-step gateway is confirmed here rather than left
      // pending, which would block every receipt until someone confirms it.
      let confirmed = false;
      if (issued.confirmationRequired && issued.certificate) {
        // Confirm the certificate just issued: `company` still holds the old
        // one, and its thumbprint is what the gateway matches on.
        await confirmCompanyCertificate({ ...company, zimraCertificate: issued.certificate });
        confirmed = true;
      }

      res.json({
        message: confirmed
          ? "Certificate issued and confirmed successfully"
          : "Certificate issued successfully",
        certificate: issued.certificate,
      });
    } catch (err: any) {
      console.error("Issue Certificate Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details });
      }
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Certificate issuance failed" });
    }
  });

  app.get("/api/companies/:id/zimra/server-certificate", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const thumbprint = req.query.thumbprint as string;

      // We don't strictly need auth company for public endpoint, 
      // but we use it to construct a device instance if we want to reuse logic, 
      // or just make a generic call. 
      // Let's use the company config to be safe if we need to fall back to authenticated calls later.
      const company = await storage.getCompany(companyId);

      // Even if company not found, we can try generic access, but we need deviceId to init class.
      // Let's assume we need a valid company context.
      if (!company) return res.status(404).json({ message: "Company not found" });

      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId || "0",
        deviceSerialNo: "UNKNOWN",
        activationKey: "",
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      const certs = await device.getServerCertificate(thumbprint);
      res.json(certs);
    } catch (err: any) {
      console.error("Get Server Certificate Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message });
    }
  });

  // User Management
  // 1. List Users
  app.get("/api/companies/:companyId/users", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const userId = (req as any).user.id;

      const args = await storage.getCompanyUsers(companyId);
      // Check if current user belongs to company OR is SuperAdmin
      const user = (req as any).user;
      const isMember = args.find(u => u.id === user.id);

      if (!isMember && !user.isSuperAdmin) {
        return res.status(403).json({ message: "Forbidden" });
      }

      const userIds = args.map((user: any) => user.id);
      const assignments = userIds.length
        ? await db
            .select({
              userId: branchUsers.userId,
              branchId: branchUsers.branchId,
              branchName: branches.name,
            })
            .from(branchUsers)
            .innerJoin(branches, eq(branches.id, branchUsers.branchId))
            .where(and(inArray(branchUsers.userId, userIds), eq(branches.companyId, companyId)))
        : [];
      const roleAssignments = userIds.length
        ? await db
            .select({
              userId: companyUsers.userId,
              accessRoleId: companyUsers.accessRoleId,
              accessRoleName: companyAccessRoles.name,
              accessRolePermissions: companyAccessRoles.permissions,
            })
            .from(companyUsers)
            .leftJoin(companyAccessRoles, eq(companyAccessRoles.id, companyUsers.accessRoleId))
            .where(and(eq(companyUsers.companyId, companyId), inArray(companyUsers.userId, userIds)))
        : [];
      const accessRoleByUser = new Map(roleAssignments.map((row) => [row.userId, row]));
      const branchMap = new Map<string, Array<{ id: number; name: string }>>();
      for (const assignment of assignments) {
        const list = branchMap.get(assignment.userId) || [];
        list.push({ id: assignment.branchId, name: assignment.branchName });
        branchMap.set(assignment.userId, list);
      }

      res.json(args.map((companyUser: any) => {
        const { password: _password, pin: rawPin, ...safeCompanyUser } = companyUser;
        const assignedBranches = branchMap.get(companyUser.id) || [];
        const roleAssignment = accessRoleByUser.get(companyUser.id);
        return {
          ...safeCompanyUser,
          hasPin: Boolean(rawPin),
          branches: assignedBranches,
          branchIds: assignedBranches.map((branch) => branch.id),
          accessRoleId: roleAssignment?.accessRoleId || null,
          accessRole: roleAssignment?.accessRoleId
            ? {
                id: roleAssignment.accessRoleId,
                name: roleAssignment.accessRoleName,
                permissions: roleAssignment.accessRolePermissions || [],
              }
            : null,
        };
      }));
    } catch (err: any) {
      console.error("List Users Error:", err);
      res.status(500).json({ message: "Failed to list users" });
    }
  });

  // 2. Add User
  app.post("/api/companies/:companyId/users", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const userId = (req as any).user.id;
      const { email, role, name, username, password, roleId } = req.body;

      if (!email) return res.status(400).json({ message: "Email is required" });

      // Validate role
      const validRoles = ['owner', 'admin', 'member', 'cashier', 'manufacturing'];
      if (role && !validRoles.includes(role)) {
        return res.status(400).json({ message: "Invalid role" });
      }

      // Permission check
      const companyUsersList = await storage.getCompanyUsers(companyId);
      const me = companyUsersList.find(u => u.id === userId);
      const isSuperAdmin = (req as any).user?.isSuperAdmin;

      if (!isSuperAdmin && (!me || (me.role !== 'owner' && me.role !== 'admin'))) {
        return res.status(403).json({ message: "Insufficient permissions" });
      }

      // Check if user exists in system
      let userToAdd = await storage.getUserByEmail(email);

      if (!userToAdd) {
        if (!password || String(password).length < 6) {
          return res.status(400).json({ message: "Password is required and must be at least 6 characters" });
        }
        const defaultPassword = String(password);
        const hashedPassword = await bcrypt.hash(defaultPassword, 10);
        const newUserId = crypto.randomUUID();

        // Create directly in our DB using the JWT-based auth
        userToAdd = await storage.createUser({
          id: newUserId,
          email: email.trim(),
          name: name || email.split('@')[0],
          username: username || email.split('@')[0],
          password: hashedPassword,
          passwordChanged: false,
        });
      }

      // Check if already in company
      if (companyUsersList.find(u => u.id === userToAdd.id)) {
        return res.status(409).json({ message: "User already in company" });
      }

      let finalRole = role || 'member';
      let finalRoleId = roleId ? Number(roleId) : undefined;

      if (finalRoleId) {
        const [roleObj] = await db
          .select()
          .from(companyRoles)
          .where(and(eq(companyRoles.id, finalRoleId), eq(companyRoles.companyId, companyId)))
          .limit(1);
        if (roleObj) {
          finalRole = roleObj.legacyRole || 'member';
        } else {
          finalRoleId = undefined;
        }
      }

      await storage.addUserToCompany(userToAdd.id, companyId, finalRole, finalRoleId);
      const { password: _password, pin: rawPin, ...safeUser } = userToAdd as any;
      res.status(201).json({ message: "User added successfully", user: { ...safeUser, hasPin: Boolean(rawPin) } });

    } catch (err: any) {
      console.error("Add User Error:", err);
      let errMsg = err.message || "An unknown error occurred";
      if (errMsg.includes("duplicate key value violates unique constraint")) {
        if (errMsg.includes("email")) {
          errMsg = "A user with this email address already exists.";
        } else if (errMsg.includes("username")) {
          errMsg = "This username is already taken.";
        } else {
          errMsg = "A record with this information already exists.";
        }
      } else if (errMsg.includes("users_username_unique")) {
        errMsg = "This username is already taken.";
      } else if (errMsg.includes("users_email_unique")) {
        errMsg = "A user with this email address already exists.";
      }
      res.status(500).json({ message: errMsg });
    }
  });

  // 2.1 Change Password (Local & Supabase sync)
  app.post("/api/user/password", requireAuth, async (req, res) => {
    try {
      const { newPassword } = req.body;
      if (!newPassword) return res.status(400).json({ message: "New password is required" });
      if (newPassword.length < 6) return res.status(400).json({ message: "Password must be at least 6 characters" });

      const userId = (req as any).user.id;

      // Hash and update password directly in our DB
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      await storage.updateUser(userId, { password: hashedPassword, passwordChanged: true });
      await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId));

      res.json({ message: "Password updated successfully" });
    } catch (err: any) {
      console.error("Change Password Error:", err);
      res.status(500).json({ message: "Failed to update password" });
    }
  });

  // 3. Update User Role
  // Superadmin list behind the "All System Users" tab.
  app.get("/api/system/users", requireAuth, requireSuperAdmin, async (_req, res) => {
    const rows = await db
      .select({ id: users.id, name: users.name, email: users.email, username: users.username, isSuperAdmin: users.isSuperAdmin })
      .from(users)
      .orderBy(users.email);
    res.json(rows);
  });

  app.patch("/api/companies/:companyId/users/:userId", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const targetUserId = req.params.userId;
      const requesterId = (req as any).user?.id;
      const isSuperAdmin = !!(req as any).user?.isSuperAdmin;
      const { role, ownerGroupScope, branchIds, accessRoleId, name, password } = req.body;

      // Keep this in sync with the built-in role templates used by the UI.
      const validRoles = Object.keys(LEGACY_ROLE_PERMISSIONS);
      if (role && !validRoles.includes(role)) {
        return res.status(400).json({ message: "Invalid role" });
      }

      const targetMembership = await storage.getCompanyMembership(targetUserId, companyId);
      if (!targetMembership) {
        return res.status(404).json({ message: "User does not belong to this company" });
      }

      if (!isSuperAdmin) {
        // Must have users.manage permission
        const { userHasPermission } = await import("./lib/permissions.js");
        const canManage = await userHasPermission(requesterId, companyId, "users.manage");
        if (!canManage) {
          return res.status(403).json({ message: "Insufficient permissions: users.manage required" });
        }

        const requesterMembership = await storage.getCompanyMembership(requesterId, companyId);
        const targetUser = await storage.getUser(targetUserId);
        if (targetUser?.isSuperAdmin || (targetMembership.legacyRole === "owner" && requesterMembership?.legacyRole !== "owner")) {
          return res.status(403).json({ message: "Only company owners can modify an owner account" });
        }

        // Only owners can grant the owner role
        if (role === 'owner') {
          if (!requesterMembership || requesterMembership.legacyRole !== 'owner') {
            return res.status(403).json({ message: "Only company owners can grant the owner role" });
          }
        }

        // Users cannot change their own role or access role (prevents self-escalation)
        if ((role || accessRoleId !== undefined) && targetUserId === requesterId) {
          return res.status(403).json({ message: "You cannot change your own role" });
        }
      }

      if (ownerGroupScope !== undefined) {
        const normalizedScope = typeof ownerGroupScope === "string" && ownerGroupScope.trim().length > 0
          ? ownerGroupScope.trim()
          : null;
        await storage.updateUser(targetUserId, { ownerGroupScope: normalizedScope as any });
      }

      if (accessRoleId !== undefined) {
        const normalizedRoleId = accessRoleId ? Number(accessRoleId) : null;
        if (normalizedRoleId) {
          const [roleObj] = await db
            .select()
            .from(companyRoles)
            .where(and(eq(companyRoles.id, normalizedRoleId), eq(companyRoles.companyId, companyId)))
            .limit(1);
          if (!roleObj) return res.status(400).json({ message: "Role does not belong to this company" });

          await db
            .update(companyUsers)
            .set({ companyRoleId: normalizedRoleId, role: roleObj.legacyRole || "member" })
            .where(and(eq(companyUsers.userId, targetUserId), eq(companyUsers.companyId, companyId)));
        } else {
          await db
            .update(companyUsers)
            .set({ companyRoleId: null, role: "member" })
            .where(and(eq(companyUsers.userId, targetUserId), eq(companyUsers.companyId, companyId)));
        }
      } else if (role) {
        await storage.updateUserRole(targetUserId, companyId, role);
      }

      if (branchIds !== undefined) {
        if (!Array.isArray(branchIds)) {
          return res.status(400).json({ message: "branchIds must be an array" });
        }
        const normalizedBranchIds = Array.from(
          new Set(
            branchIds
              .map((id: any) => Number(id))
              .filter((id: number) => Number.isInteger(id) && id > 0),
          ),
        );

        const companyBranchRows = await db
          .select({ id: branches.id })
          .from(branches)
          .where(eq(branches.companyId, companyId));
        const companyBranchIds = companyBranchRows.map((branch) => branch.id);

        if (normalizedBranchIds.length) {
          const validBranches = companyBranchRows.filter((branch) =>
            normalizedBranchIds.includes(branch.id),
          );
          if (validBranches.length !== normalizedBranchIds.length) {
            return res.status(400).json({ message: "One or more branches do not belong to this company" });
          }
        }

        await db.transaction(async (tx) => {
          if (companyBranchIds.length) {
            await tx
              .delete(branchUsers)
              .where(and(eq(branchUsers.userId, targetUserId), inArray(branchUsers.branchId, companyBranchIds)));
          }
          if (normalizedBranchIds.length) {
            await tx.insert(branchUsers).values(
              normalizedBranchIds.map((branchId) => ({
                userId: targetUserId,
                branchId,
                role: "staff",
              })),
            );
          }
        });
      }

      if (name) {
        await storage.updateUser(targetUserId, { name: name.trim() });
      }

      if (password) {
        if (password.length < 6) {
          return res.status(400).json({ message: "Password must be at least 6 characters" });
        }
        const hashedPassword = await bcrypt.hash(password, 10);
        await storage.updateUser(targetUserId, { password: hashedPassword, passwordChanged: true });
        await db.delete(refreshTokens).where(eq(refreshTokens.userId, targetUserId));
      }

      res.json({ message: "User details and access updated" });
    } catch (err: any) {
      console.error("Update Role Error:", err);
      res.status(500).json({ message: "Failed to update role" });
    }
  });

  // 4. Remove User
  app.delete("/api/companies/:companyId/users/:userId", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const targetUserId = req.params.userId;
      const userId = (req as any).user.id;

      const users = await storage.getCompanyUsers(companyId);
      const me = users.find(u => u.id === userId);
      const isSuperAdmin = (req as any).user?.isSuperAdmin;

      if (!isSuperAdmin && (!me || (me.role !== 'owner' && me.role !== 'admin'))) {
        return res.status(403).json({ message: "Insufficient permissions" });
      }

      if (targetUserId === userId) {
        return res.status(400).json({ message: "Cannot remove yourself" });
      }

      await storage.removeUserFromCompany(targetUserId, companyId);
      res.json({ message: "User removed" });
    } catch (err: any) {
      console.error("Remove User Error:", err);
      res.status(500).json({ message: "Failed to remove user" });
    }
  });




  // Analytics Routes
  app.get("/api/companies/:companyId/stats/summary", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      // Check permission if needed
      const stats = await storage.getCompanyStats(companyId);
      res.json(stats);
    } catch (err: any) {
      console.error("Stats Error:", err);
      res.status(500).json({ message: "Failed to fetch stats" });
    }
  });

  app.get("/api/companies/:companyId/stats/revenue-over-time", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const days = req.query.days ? Number(req.query.days) : 30;
      const data = await storage.getRevenueOverTime(companyId, days);
      res.json(data);
    } catch (err: any) {
      console.error("Revenue Stats Error:", err);
      res.status(500).json({ message: "Failed to fetch revenue stats" });
    }
  });

  // ZIMRA Fiscal Day Management
  app.get("/api/companies/:id/zimra/status", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const branchId = getBranchId(req);
      const company = await storage.getCompany(companyId);
      if (!company) {
        return res.status(404).json({ message: "Company not found" });
      }

      let activeBranch = null;
      if (branchId) {
        activeBranch = await storage.getBranch(branchId);
      }
      
      const configSource = activeBranch || company;

      // Provide more specific feedback about what's missing
      const missingFields = [];
      if (!configSource.fdmsDeviceId) missingFields.push("Device ID");
      if (!configSource.zimraPrivateKey) missingFields.push("Private Key");
      if (!configSource.zimraCertificate) missingFields.push("Certificate");

      if (missingFields.length > 0) {
        return res.status(400).json({
          message: "Device is not fully registered with ZIMRA",
          details: `Missing: ${missingFields.join(", ")}. Please complete registration in ZIMRA settings.`,
          isRegistered: false
        });
      }

      const device = new ZimraDevice({
        deviceId: configSource.fdmsDeviceId || "0",
        deviceSerialNo: "UNKNOWN",
        activationKey: configSource.fdmsApiKey || "",
        privateKey: configSource.zimraPrivateKey || "",
        certificate: configSource.zimraCertificate || "",
        baseUrl: getZimraBaseUrl((configSource.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      const status = await device.getStatus();

      // Update local state. CRITICAL: never regress the local counters.
      // ZIMRA's getStatus.lastReceiptGlobalNo / lastReceiptCounter describe
      // the CURRENT fiscal day, while the local lastReceiptGlobalNo is the
      // device-lifetime sequence. Blindly copying ZIMRA's values (as this
      // endpoint once did) reset the lifetime counter after every day
      // rollover, producing duplicate/regressed receipt numbers.
      const updateData: any = {
        currentFiscalDayNo: status.lastFiscalDayNo,
        lastFiscalDayStatus: status.fiscalDayStatus,
        fiscalDayOpen: ['FiscalDayOpened', 'FiscalDayCloseFailed', 'FiscalDayCloseInitiated'].includes(status.fiscalDayStatus)
      };

      if (status.lastReceiptGlobalNo !== undefined && status.lastReceiptGlobalNo > (company.lastReceiptGlobalNo || 0)) {
        updateData.lastReceiptGlobalNo = status.lastReceiptGlobalNo;
      }

      if (status.lastReceiptCounter !== undefined && status.lastReceiptCounter > (company.dailyReceiptCount || 0)) {
        updateData.dailyReceiptCount = status.lastReceiptCounter;
      }

      if (activeBranch) {
        await storage.updateBranch(activeBranch.id, updateData);
      } else {
        await storage.updateCompany(companyId, updateData);
      }

      res.json({ ...status, certificateValidTill: certificateExpiry(configSource.zimraCertificate) });
    } catch (err: any) {
      console.error("Zimra Status Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/companies/:id/zimra/config/sync", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);
      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json({ message: "Company not registered with ZIMRA" });
      }

      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || undefined,
        certificate: company.zimraCertificate || undefined,
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      // Get Config from ZIMRA
      const config = await device.getConfig();

      // Use applicableTaxes (spec-compliant) or fallback to taxLevels (legacy)
      const taxes = config.applicableTaxes || config.taxLevels || [];

      if (!config || taxes.length === 0) {
        throw new Error("Invalid config response from ZIMRA: Missing tax information");
      }

      // Sync with DB
      const syncedTaxes = await storage.syncTaxTypes(companyId, taxes);

      // Update company with qrUrl from config
      if (config.qrUrl) {
        await storage.updateCompany(companyId, { qrUrl: config.qrUrl });
      }

      res.json({
        message: "Configuration synced successfully",
        taxLevels: syncedTaxes,
        config: {
          operationID: config.operationID,
          taxPayerName: config.taxPayerName,
          taxPayerTIN: config.taxPayerTIN,
          vatNumber: config.vatNumber,
          deviceSerialNo: config.deviceSerialNo,
          deviceBranchName: config.deviceBranchName,
          deviceOperatingMode: config.deviceOperatingMode,
          certificateValidTill: config.certificateValidTill,
          qrUrl: config.qrUrl,
          taxPayerDayMaxHrs: config.taxPayerDayMaxHrs
        }
      });

    } catch (err: any) {
      console.error("ZIMRA Config Sync Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: "Failed to sync configuration: " + err.message });
    }
  });

  // Tax mapping health: validates local tax types against the live ZIMRA
  // device config so invalid tax is fixed before invoices turn Red.
  app.get("/api/companies/:id/zimra/tax-health", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);
      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json({ message: "Company not registered with ZIMRA" });
      }

      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || undefined,
        certificate: company.zimraCertificate || undefined,
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      const config = await device.getConfig();
      const dbTaxTypes = await storage.getTaxTypes(companyId);
      const mapping = buildCompanyTaxMapping(dbTaxTypes, config);

      const issues = [...mapping.issues].sort((a, b) =>
        a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1
      );

      res.json({
        liveAvailable: mapping.liveAvailable,
        liveTaxes: mapping.liveTaxes.map((t) => ({
          taxID: t.taxID,
          taxName: t.taxName,
          taxPercent: t.taxPercent,
        })),
        localTaxes: mapping.localTaxes,
        issues
      });
    } catch (err: any) {
      console.error("ZIMRA Tax Health Check Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: "Failed to check tax mapping: " + err.message });
    }
  });

  app.get("/api/companies/:id/zimra/applicable-taxes", requireAuthOrApiKey, async (req, res) => {    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);
      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json({ message: "Company not registered with ZIMRA" });
      }

      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || undefined,
        certificate: company.zimraCertificate || undefined,
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      const config = await device.getConfig();
      const taxes = config.applicableTaxes || config.taxLevels || [];

      res.json({
        applicableTaxes: taxes
      });

    } catch (err: any) {
      console.error("ZIMRA Applicable Taxes Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: "Failed to fetch applicable taxes: " + err.message });
    }
  });

  app.post("/api/companies/:id/zimra/ping", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);
      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json({ message: "Company not registered with ZIMRA" });
      }

      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || "",
        certificate: company.zimraCertificate || "",
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      const response = await device.ping();

      // Update ping time and frequency
      await storage.updateCompany(companyId, {
        lastPing: new Date(),
        deviceReportingFrequency: response.reportingFrequency
      });

      res.json(response);

    } catch (err: any) {
      console.error("ZIMRA Ping Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: "Failed to ping ZIMRA: " + err.message });
    }
  });

  app.post("/api/companies/:id/zimra/connectivity-test", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);
      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json({ message: "Company not registered with ZIMRA" });
      }

      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || "",
        certificate: company.zimraCertificate || "",
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      const checks: any[] = [];
      let overallStatus = "Online";

      // 1. Ping Test
      try {
        const pingRes = await device.ping();
        checks.push({
          name: "Server Reachability",
          status: "success",
          message: `Ping successful (Frequency: ${pingRes.reportingFrequency}m)`
        });
      } catch (e: any) {
        console.error("Connectivity Test - Ping Failed", e);
        overallStatus = "Offline";
        checks.push({
          name: "Server Reachability",
          status: "error",
          message: e.message || "Failed to reach ZIMRA server"
        });
      }

      // 2. Status Check
      if (overallStatus !== "Offline") {
        try {
          const statusRes = await device.getStatus();
          checks.push({
            name: "Device Status",
            status: "success",
            message: `Status: ${statusRes.fiscalDayStatus}`
          });

          // Update DB with latest status while we are at it
          await storage.updateCompany(companyId, {
            currentFiscalDayNo: statusRes.lastFiscalDayNo,
            lastFiscalDayStatus: statusRes.fiscalDayStatus,
            fiscalDayOpen: ['FiscalDayOpened', 'FiscalDayCloseFailed', 'FiscalDayCloseInitiated'].includes(statusRes.fiscalDayStatus)
          });

        } catch (e: any) {
          console.error("Connectivity Test - Status Failed", e);
          overallStatus = "Degraded";
          checks.push({
            name: "Device Status",
            status: "error",
            message: e.message || "Failed to retrieve device status"
          });
        }
      }

      // 3. Certificate Check (Local)
      if (company.zimraCertificate) {
        checks.push({
          name: "Certificate",
          status: "success",
          message: "Valid certificate present"
        });
      } else {
        overallStatus = "Offline";
        checks.push({
          name: "Certificate",
          status: "error",
          message: "No certificate found"
        });
      }

      res.json({
        overallStatus,
        checks,
        timestamp: new Date().toISOString()
      });

    } catch (err: any) {
      console.error("Connectivity Test Error:", err);
      res.status(500).json({ message: "Failed to run connectivity test: " + err.message });
    }
  });

  app.post("/api/companies/:id/zimra/day/open", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json({ message: "Company not registered with ZIMRA" });
      }

      if (companyUsesLekuka(company)) {
        return openLekukaDay(company, res);
      }

      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || "",
        certificate: company.zimraCertificate || "",
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      // 1. Subscription Check
      if (!await ensureSubscription(company, res)) return;

      // 2. Check current status first
      const status = await device.getStatus() as any;
      if (status.fiscalDayStatus === 'FiscalDayOpened') {
        const fiscalDayNo = status.lastFiscalDayNo;
        // Sync local state if needed
        if (!company.fiscalDayOpen) {
          await storage.updateCompany(companyId, {
            currentFiscalDayNo: fiscalDayNo,
            fiscalDayOpen: true,
            lastFiscalDayStatus: 'FiscalDayOpened'
          });
        }
        return res.json({ message: "Fiscal day is already open", fiscalDayNo });
      }

      const nextDayNo = (status.lastFiscalDayNo || 0) + 1;
      const result = await device.openDay(nextDayNo) as any;

      await storage.updateCompany(companyId, {
        currentFiscalDayNo: result.fiscalDayNo || nextDayNo,
        fiscalDayOpen: true,
        lastFiscalDayStatus: 'FiscalDayOpened',
        fiscalDayOpenedAt: new Date(), // Critical for RCPT014 validation
        dailyReceiptCount: 0, // Reset daily counter
        lastFiscalHash: null  // Clear hash chain for new day
      });

      res.json(result);
    } catch (err: any) {
      console.error("Open Day Error:", err);
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: "Failed to open fiscal day: " + err.message });
    }
  });

  app.post("/api/companies/:id/zimra/day/close", requireAuthOrApiKey, async (req, res) => {
    const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
    const maxRetries = 3;
    const retryDelay = 2000; // 2 seconds between retries

    try {
      const company = await storage.getCompany(companyId);
      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json({ message: "Company not registered with ZIMRA" });
      }

      if (companyUsesLekuka(company)) {
        return closeLekukaDay(company, res, req.body || {});
      }

      // Manual close is always allowed when a fiscal day exists; ZIMRA is the authority.
      // Local flags (fiscalDayOpen/lastFiscalDayStatus) can drift from ZIMRA's actual state.
      if (!company.currentFiscalDayNo) {
        return res.status(400).json({
          message: "No fiscal day has been opened yet",
          suggestion: "Open a fiscal day before attempting to close it"
        });
      }

      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || "",
        certificate: company.zimraCertificate || "",
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      const fiscalDayNo = company.currentFiscalDayNo || 0;

      // Get all invoices for this fiscal day and find the max receipt counter
      // Note: We can't use company.dailyReceiptCount because it gets reset to 0 after closing the day
      const dayInvoices = await storage.getInvoicesByFiscalDay(companyId, fiscalDayNo);
      const maxReceiptCounter = dayInvoices.reduce((max, inv) => {
        return Math.max(max, inv.receiptCounter || 0);
      }, 0);
      const receiptCounter = maxReceiptCounter;

      console.log(`[CloseDay] Starting closure for Fiscal Day ${fiscalDayNo}, Company ${companyId}`);
      console.log(`[CloseDay] Receipt Counter: ${receiptCounter} (from ${dayInvoices.length} invoices)`);

      // Calculate Counters from DB transactions for this day
      const counters = await storage.calculateFiscalCounters(companyId, fiscalDayNo);
      console.log(`[CloseDay] Calculated ${counters.length} fiscal counters`);

      const formatHarareDateOnly = (date: Date) => {
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Africa/Harare',
          year: 'numeric', month: '2-digit', day: '2-digit'
        }).formatToParts(date);
        const p = (t: string) => parts.find(x => x.type === t)?.value;
        return `${p('year')}-${p('month')}-${p('day')}`;
      };

      // Spec 13.3.1: fiscalDayDate must be the "date when fiscal day was opened".
      let fiscalDayDate = formatHarareDateOnly(new Date());
      if (company.fiscalDayOpenedAt) {
        fiscalDayDate = formatHarareDateOnly(new Date(company.fiscalDayOpenedAt));
      }

      // Check for Red or Grey receipts (Log as warning but don't block closure as requested)
      const invalidReceipts = dayInvoices.filter(inv =>
        inv.validationStatus === 'red' || inv.validationStatus === 'grey' || inv.validationStatus === 'invalid'
      );
      if (invalidReceipts.length > 0) {
        console.warn(`[CloseDay] Proceeding with closure for Fiscal Day ${fiscalDayNo} despite ${invalidReceipts.length} receipts with validation issues.`);
      }

      // Retry mechanism for fiscal day closure
      let lastError: any = null;
      let result: any = null;

      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          console.log(`[CloseDay] Attempt ${attempt}/${maxRetries} to close fiscal day ${fiscalDayNo}`);

          result = await device.closeDay(
            fiscalDayNo,
            fiscalDayDate, // Use the OPENING date
            receiptCounter,
            counters
          );

          // Success! Break out of retry loop
          console.log(`[CloseDay] ✓ Successfully closed fiscal day ${fiscalDayNo} on attempt ${attempt}`);
          lastError = null;
          break;

        } catch (err: any) {
          lastError = err;
          console.error(`[CloseDay] ✗ Attempt ${attempt}/${maxRetries} failed:`, {
            error: err.message,
            statusCode: err.statusCode,
            endpoint: err.endpoint,
            details: err.details
          });

          // If this is not the last attempt, wait before retrying
          if (attempt < maxRetries) {
            console.log(`[CloseDay] Waiting ${retryDelay}ms before retry...`);
            await new Promise(resolve => setTimeout(resolve, retryDelay));
          }
        }
      }

      // If all retries failed, handle the error
      if (lastError) {
        console.error(`[CloseDay] ✗ All ${maxRetries} attempts failed for fiscal day ${fiscalDayNo}`);

        // Preserve the open day and its dailyReceiptCount so closure can be retried.
        await storage.updateCompany(companyId, {
          fiscalDayOpen: true,
          lastFiscalDayStatus: 'FiscalDayCloseFailed'
        });

        // Provide detailed error response with recovery instructions
        const errorResponse: any = {
          message: "Failed to close fiscal day after multiple attempts",
          fiscalDayNo,
          attempts: maxRetries,
          lastError: lastError.message,
          recovery: {
            options: [
              "Review and correct the fiscal counters data",
              "Verify all receipts for the day are properly recorded",
              "Verify there are no 'Red' or 'Grey' validation status receipts",
              "Try closing the day again via this endpoint",
              "If issue persists, manually close via ZIMRA Public Portal",
              "Contact ZIMRA support if manual closure is also failing"
            ],
            manualClosureUrl: "https://portal.zimra.co.zw"
          }
        };

        if (lastError instanceof ZimraApiError) {
          errorResponse.statusCode = lastError.statusCode;
          errorResponse.endpoint = lastError.endpoint;
          errorResponse.details = lastError.details;

          // Check if ZIMRA returned specific error code
          if (lastError.details?.fiscalDayClosingErrorCode) {
            errorResponse.zimraErrorCode = lastError.details.fiscalDayClosingErrorCode;
          }
        }

        return res.status(errorResponse.statusCode || 500).json(errorResponse);
      }


      // ------------------------------------------------------------------
      // CRITICAL VERIFICATION: ZIMRA processes day closure asynchronously —
      // a 200 response only means the request was accepted, not that the day
      // is closed. Poll getStatus until the day is CONFIRMED closed (or the
      // close is confirmed failed). Never report success from the response
      // body alone, or the UI will show "closed" while ZIMRA is still
      // processing / failed (observed: CloseInitiated -> later CloseFailed).
      // ------------------------------------------------------------------
      console.log(`[CloseDay] Verifying closure status with ZIMRA (polling)...`);
      const closeVerifyStarted = Date.now();
      const CLOSE_VERIFY_TIMEOUT_MS = Number(process.env.CLOSE_DAY_VERIFY_TIMEOUT_MS) || 90_000;
      const CLOSE_VERIFY_INTERVAL_MS = 3000;
      let verificationStatus: any = null;
      let closeConfirmed = false;

      try {
        while (Date.now() - closeVerifyStarted < CLOSE_VERIFY_TIMEOUT_MS) {
          await new Promise(resolve => setTimeout(resolve, CLOSE_VERIFY_INTERVAL_MS));
          verificationStatus = await device.getStatus() as any;
          console.log(`[CloseDay] Verification poll: ${JSON.stringify(verificationStatus)}`);

          if (verificationStatus.fiscalDayStatus === 'FiscalDayClosed') {
            closeConfirmed = true;
            break;
          }

          if (verificationStatus.fiscalDayStatus === 'FiscalDayCloseFailed') {
            break;
          }

          // FiscalDayOpened / FiscalDayCloseInitiated / unknown -> keep polling
        }
      } catch (verifyErr) {
        console.warn(`[CloseDay] ⚠️ Verification poll failed (Network issue?):`, verifyErr);
        verificationStatus = null;
      }

      if (!closeConfirmed && verificationStatus?.fiscalDayStatus === 'FiscalDayCloseFailed') {
        console.error(`[CloseDay] ✗ ZIMRA reported FiscalDayCloseFailed even after API returned success.`);

        // Preserve the open day and its dailyReceiptCount so closure can be retried.
        await storage.updateCompany(companyId, {
          fiscalDayOpen: true,
          lastFiscalDayStatus: 'FiscalDayCloseFailed'
        });

        // Map specific error codes to user-friendly messages
        const errorCode = verificationStatus.fiscalDayClosingErrorCode || "UnknownError";
        const errorMessages: Record<string, string> = {
          "BadCertificateSignature": "ZIMRA rejected closure: Invalid certificate signature detected.",
          "MissingReceipts": "ZIMRA rejected closure: One or more receipts are missing from the sequence (Grey Error).",
          "ReceiptsWithValidationErrors": "ZIMRA rejected closure: There are receipts with validation errors (Red Error).",
          "CountersMismatch": "ZIMRA rejected closure: Internal device counters do not match submitted totals."
        };

        const userMessage = errorMessages[errorCode] || `Fiscal day closure failed with error: ${errorCode}`;
        const detailedDesc = "ZIMRA rejected the closure request during verification.";

        return res.status(400).json({
          message: userMessage,
          fiscalDayStatus: verificationStatus.fiscalDayStatus,
          fiscalDayClosingErrorCode: errorCode,
          details: detailedDesc,
          recovery: "Please resolve the specific validation error above before retrying closure."
        });
      }

      if (!closeConfirmed) {
        console.error(`[CloseDay] ✗ Closure not confirmed within ${CLOSE_VERIFY_TIMEOUT_MS}ms (last status: ${verificationStatus?.fiscalDayStatus || 'unknown'}).`);

        // Day is still open or close is still processing — do NOT mark it closed.
        await storage.updateCompany(companyId, {
          fiscalDayOpen: true,
          lastFiscalDayStatus: verificationStatus?.fiscalDayStatus || 'FiscalDayCloseFailed'
        });

        return res.status(202).json({
          message: "Fiscal day closure was submitted to ZIMRA but is not yet confirmed. Please check the fiscal day status and try again if it failed.",
          fiscalDayStatus: verificationStatus?.fiscalDayStatus || "unknown",
          fiscalDayNo,
          success: false
        });
      }

      // Success! Update company state
      console.log(`[CloseDay] Updating company state after successful verified closure`);

      await storage.updateCompany(companyId, {
        fiscalDayOpen: false,
        lastFiscalDayStatus: 'FiscalDayClosed',
        dailyReceiptCount: 0 // Explicitly reset on success too
      });

      // Log successful closure
      console.log(`[CloseDay] ✓ Fiscal Day ${fiscalDayNo} closed successfully`, {
        companyId,
        fiscalDayNo,
        receiptCounter,
        countersCount: counters.length,
        timestamp: new Date().toISOString()
      });

      // Pre-generate Z-Report data for the response
      const reportData = await storage.getZReportData(companyId, fiscalDayNo);

      res.json({
        success: true,
        message: `Fiscal day ${fiscalDayNo} closed successfully`,
        fiscalDayNo,
        receiptCounter,
        countersSubmitted: counters.length,
        result,
        reportData
      });


    } catch (err: any) {
      console.error("[CloseDay] Unexpected error:", err);

      // Try to update status even if there's an unexpected error
      try {
        await storage.updateCompany(companyId, {
          fiscalDayOpen: true,
          lastFiscalDayStatus: 'FiscalDayCloseFailed'
        });
      } catch (updateErr) {
        console.error("[CloseDay] Failed to update company status:", updateErr);
      }

      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json({
          message: err.message,
          details: err.details,
          endpoint: err.endpoint
        });
      }

      res.status(500).json({
        message: "Failed to close fiscal day: " + err.message,
        error: err.toString()
      });
    }
  });

  app.get("/api/companies/:id/zimra/day/z-report", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.id);
      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.currentFiscalDayNo) {
        return res.status(400).json({ message: "No fiscal day has been opened yet" });
      }

      const data = await storage.getZReportData(companyId, company.currentFiscalDayNo);
      res.json(data);
    } catch (err: any) {
      console.error("Z-Report Error:", err);
      res.status(500).json({ message: "Failed to generate Z-Report: " + err.message });
    }
  });

  app.get("/api/companies/:id/zimra/day/x-report", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });

      // Build POS sales summary for today regardless of fiscal day status
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);
      const todaySales = await storage.getPosSales(companyId, todayStart, todayEnd);

      // Summarise by payment method and currency
      const byPayment: Record<string, { count: number; total: number; currency: string; method: string }> = {};
      const grandTotals: Record<string, number> = {};

      for (const s of todaySales) {
        const currency = s.currency || baseCurrencyOf(company);
        const method = s.paymentMethod || "CASH";
        const key = `${method}_${currency}`;
        
        if (!byPayment[key]) byPayment[key] = { count: 0, total: 0, currency, method };
        byPayment[key].count++;
        const sign = s.transactionType === "CreditNote" ? -1 : 1;
        byPayment[key].total += sign * Number(s.total || 0);

        if (!grandTotals[currency]) grandTotals[currency] = 0;
        grandTotals[currency] += sign * Number(s.total || 0);
      }

      const todayPosTransactions = await getCompanyPosTransactions(companyId, todayStart, todayEnd);

      const posSummary = {
        totalTransactions: todaySales.length,
        grandTotal: 0, // Fallback for older code
        grandTotals: Object.entries(grandTotals).map(([currency, total]) => ({
          currency,
          total: Math.round(total * 100) / 100
        })),
        byPaymentMethod: Object.values(byPayment).map(v => ({
          method: `${v.method} (${v.currency})`,
          count: v.count,
          total: Math.round(v.total * 100) / 100
        })),
        posTransactions: todayPosTransactions
      };

      // If fiscal day is open, also include fiscal counters / doc stats
      if (company.fiscalDayOpen && company.currentFiscalDayNo) {
        const data = await storage.getZReportData(companyId, company.currentFiscalDayNo);
        return res.json({ ...data, posSummary });
      }

      // Non-fiscalized or no open day — return POS summary only
      res.json({
        fiscalDayNo: null,
        openedAt: null,
        counters: [],
        docStats: [],
        posSummary
      });
    } catch (err: any) {
      console.error("X-Report Error:", err);
      res.status(500).json({ message: "Failed to generate X-Report: " + err.message });
    }
  });

  // Z-Report endpoint - fetch report data for any closed fiscal day
  app.get("/api/companies/:id/zimra/status", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company) {
        return res.status(404).json({ message: "Company not found" });
      }

      if (!company.fdmsDeviceId || !company.zimraCertificate) {
        return res.status(400).json({
          message: "ZIMRA Reporting Unavailable",
          details: "This company is not registered with ZIMRA. Please configure your ZIMRA details in Settings first."
        });
      }

      // Get the fiscal day number from query params or use the last closed day
      const fiscalDayNo = req.query.fiscalDayNo
        ? Number(req.query.fiscalDayNo)
        : company.currentFiscalDayNo || 0;

      // Verify the day is closed (or allow if explicitly requested)
      if (company.fiscalDayOpen && fiscalDayNo === company.currentFiscalDayNo) {
        return res.status(400).json({
          message: "Cannot generate Z-Report for an open fiscal day. Close the day first or generate an X-Report instead."
        });
      }

      const data = await storage.getZReportData(companyId, fiscalDayNo);
      res.json(data);
    } catch (err: any) {
      console.error("Z-Report Error:", err);
      res.status(500).json({ message: "Failed to generate Z-Report: " + err.message });
    }
  });

  // Maintenance: Clear Test Invoices
  app.post("/api/companies/:id/invoices/clear-test", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;

      // Permission Check: Only Owner or Admin can clear test data
      const role = await storage.getCompanyUserRole((req.user as any).id, companyId);
      const isSuperAdmin = (req.user as any).isSuperAdmin;

      if (!isSuperAdmin && role !== 'owner' && role !== 'admin') {
        return res.status(403).json({ message: "Forbidden: Owner or Admin access required to clear data" });
      }

      const deletedCount = await storage.clearTestInvoices(companyId);

      // Log the action for audit
      await logAction(
        companyId,
        (req.user as any).id,
        'clear_test_invoices',
        'invoice',
        'all_test',
        { deletedCount }
      );

      res.json({
        success: true,
        message: `Successfully cleared ${deletedCount} test invoices and related records.`,
        deletedCount
      });
    } catch (err: any) {
      console.error("Clear Test Invoices Error:", err);
      res.status(500).json({ message: "Failed to clear test invoices: " + err.message });
    }
  });

  // ==========================================
  // RevMax/ZIMRA API Endpoints
  // ==========================================

  // Helper function to parse XML items
  async function parseItemsXML(itemsXML: string): Promise<any[]> {
    try {
      const parsed = await parseStringPromise(itemsXML, { explicitArray: false });
      const items = parsed.ITEMS.ITEM;
      return Array.isArray(items) ? items : [items];
    } catch (error: any) {
      throw new Error(`Invalid ITEMSXML format: ${error.message}`);
    }
  }

  // Helper function to parse XML currencies
  async function parseCurrenciesXML(currenciesXML: string): Promise<any[]> {
    try {
      const parsed = await parseStringPromise(currenciesXML, { explicitArray: false });
      const currencies = parsed.CurrenciesReceived.Currency;
      return Array.isArray(currencies) ? currencies : [currencies];
    } catch (error: any) {
      throw new Error(`Invalid CURRENCIES XML format: ${error.message}`);
    }
  }

  // Helper function to format RevMax response
  function formatRevMaxResponse(code: string, message: string, data: any = {}, company?: any) {
    return {
      Code: code,
      Message: message,
      DeviceID: company?.fdmsDeviceId || "",
      DeviceSerialNumber: company?.fdmsDeviceSerialNo || "",
      FiscalDay: company?.currentFiscalDayNo?.toString() || "",
      QRcode: data.qrCode || data.QRcode || "",
      VerificationCode: data.verificationCode || data.VerificationCode || "",
      Data: data.Data || data
    };
  }
  // GET /api/companies/:id/zimra/offline-state
  app.get("/api/companies/:id/zimra/offline-state", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      // Tenant comes from the API key alone; a session user must name the
      // company in the path. Falling back to "first company with a device"
      // handed one tenant's device id and key material to another tenant.
      const companyId = (req as any).apiKeyCompanyId || Number(req.params.id) || undefined;

      if (!companyId) {
        return res.status(404).json({ message: "Device not found" });
      }

      const company = await storage.getCompany(companyId);
      if (!company || !company.fdmsDeviceId || !company.zimraPrivateKey) {
        return res.status(404).json({ message: "Device not found or missing private key" });
      }
      // The device integration authenticates with the company's API key. A signed-in
      // person needs a role that is trusted with the signing key.
      if (!(req as any).apiKeyCompanyId) {
        const role = req.user?.id ? await storage.getCompanyUserRole(req.user.id, companyId) : undefined;
        if (!roleMayHoldSigningKey(req.user, role)) {
          return res.status(403).json({ message: "Your role cannot read the fiscal signing key" });
        }
      }

      // Offline signing needs the same authorities the server uses when it
      // builds the receipt: resolved tax buckets (IDs/codes/rates), not just
      // counters. Live ZIMRA config is cached for an hour, so this is cheap.
      const dbTaxTypes = await storage.getTaxTypes(companyId).catch(() => []);
      let liveTaxes: any[] = [];
      try {
        const zimraConfig = await getCompanyZimraConfig(companyId, company);
        liveTaxes = (zimraConfig?.applicableTaxes || zimraConfig?.taxLevels || []) as any[];
      } catch {
        liveTaxes = [];
      }

      const livePercent = (t: any) => Number(t?.taxPercent ?? 0);
      const liveId = (t: any) => Number(t?.taxID ?? NaN);
      const dbRate = (t: any) => Number(t?.rate ?? 0);
      const dbId = (t: any) => {
        const parsed = parseInt(String(t?.zimraTaxId ?? ""));
        return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
      };
      const codeFromName = (tax: any, fallback: string) => {
        const name = String(tax?.taxName || "").toLowerCase();
        const percent = livePercent(tax);
        if (name.includes("exempt")) return "C";
        if (name.includes("zero")) return "B";
        if (percent > 0 && !name.includes("non-vat") && !name.includes("withholding")) return "A";
        if (percent > 0) return "D";
        return fallback;
      };

      const liveStandard =
        liveTaxes.find((t) => livePercent(t) > 0 && [3, 4, 515, 517].includes(liveId(t))) ||
        liveTaxes.find((t) => livePercent(t) === 15.5) ||
        liveTaxes.find((t) => livePercent(t) > 0);
      const liveZero =
        liveTaxes.find((t) => liveId(t) === 2) ||
        liveTaxes.find((t) => livePercent(t) === 0 && /zero/i.test(String(t.taxName || ""))) ||
        liveTaxes.find((t) => livePercent(t) === 0);
      const liveExempt =
        liveTaxes.find((t) => [1, 513].includes(liveId(t)) && livePercent(t) === 0) ||
        liveTaxes.find((t) => livePercent(t) === 0 && /exempt/i.test(String(t.taxName || "")));

      const dbStandard =
        dbTaxTypes.find((t: any) => dbId(t) && [3, 4, 515, 517].includes(dbId(t)!) && dbRate(t) > 0) ||
        dbTaxTypes.find((t: any) => dbRate(t) === 15.5) ||
        dbTaxTypes.find((t: any) => dbRate(t) > 0);
      const dbZero =
        dbTaxTypes.find((t: any) => dbId(t) === 2) ||
        dbTaxTypes.find((t: any) => dbRate(t) === 0 && /zero/i.test(String(t.name || ""))) ||
        dbTaxTypes.find((t: any) => dbRate(t) === 0);
      const dbExempt =
        dbTaxTypes.find((t: any) => dbId(t) && [1, 513].includes(dbId(t)!) && dbRate(t) === 0) ||
        dbTaxTypes.find((t: any) => dbRate(t) === 0 && /exempt/i.test(String(t.name || "")));

      const bucket = (live: any, db: any, fallbackId: number, fallbackCode: string, fallbackRate: number) => ({
        taxID: live ? liveId(live) : (db ? dbId(db) : fallbackId),
        taxCode: live
          ? codeFromName(live, fallbackCode)
          : (String(db?.zimraCode || "").toUpperCase() || fallbackCode),
        taxPercent: live ? livePercent(live) : (db ? dbRate(db) : fallbackRate),
      });

      const taxes = {
        STANDARD: bucket(liveStandard, dbStandard, 3, "A", 15.5),
        ZERO_RATED: bucket(liveZero, dbZero, 2, "B", 0),
        EXEMPT: bucket(liveExempt, dbExempt, 1, "C", 0),
      };

      res.json({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "",
        zimraEnvironment: company.zimraEnvironment || "test",
        qrUrl: company.qrUrl || "",
        // Same material the web/mobile POS receives from fiscal-context so a
        // till can sign and print a receipt with no network.
        zimraPrivateKey: company.zimraPrivateKey,
        zimraCertificate: company.zimraCertificate || "",
        lastFiscalHash: (company.dailyReceiptCount && company.lastFiscalHash) || "",
        currentFiscalDayNo: company.currentFiscalDayNo || 0,
        fiscalDayOpen: !!company.fiscalDayOpen,
        fiscalDayOpenedAt: company.fiscalDayOpenedAt || null,
        dailyReceiptCount: company.dailyReceiptCount || 0,
        lastReceiptGlobalNo: company.lastReceiptGlobalNo || 0,
        lastReceiptAt: company.lastReceiptAt || null,
        taxes,
      });
    } catch (err: any) {
      console.error("GetOfflineState Error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  // 1. GET /api/companies/:id/zimra/device-details - GetDeviceStatus (RevMax format)
  app.get("/api/companies/:id/zimra/device-details", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      // Same rule as the offline-state route: the key (or an explicitly
      // membership-checked path id) is the only source of tenancy.
      const companyId = (req as any).apiKeyCompanyId || Number(req.params.id) || undefined;

      if (!companyId) {
        return res.status(404).json(formatRevMaxResponse("0", "Device not found or not registered"));
      }

      const company = await storage.getCompany(companyId);
      if (!company || !company.fdmsDeviceId) {
        return res.status(404).json(formatRevMaxResponse("0", "Device not found or not registered", {}, company || undefined));
      }

      // Device clients expect an absolute URL, but logo_url is stored
      // host-relative so it works across domains. Build it per request.
      const logoUrl = company.logoUrl
        ? (company.logoUrl.startsWith("/")
            ? `${req.protocol}://${req.get("host")}${company.logoUrl}`
            : company.logoUrl)
        : "";

      const response = formatRevMaxResponse("1", "Success", {
        TIN: company.tin || "",
        BPN: company.bpNumber || "",
        VAT: company.vatNumber || "",
        COMPANYNAME: company.name || "",
        ADDRESS: company.address || "",
        REGISTRATIONNUMBER: company.fdmsDeviceId || "",
        SERIALNUMBER: company.fdmsDeviceSerialNo || "",
        LOGOURL: logoUrl
      }, company);

      res.json(response);
    } catch (err: any) {
      console.error("GetCardDetails Error:", err);
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`));
    }
  });

  // 2. GET /api/companies/:id/zimra/device-status - GetDeviceStatus (RevMax format)
  app.get("/api/companies/:id/zimra/device-status", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json(formatRevMaxResponse("0", "Company not registered with a fiscal device"));
      }

      // The /zimra and /fiscal aliases are both served here, so resolve the
      // provider first: a LEKUKA company has no ZIMRA private key and must not
      // be reported as "not registered".
      const isLekuka = company.fiscalProvider === "LEKUKA"
        || String(company.country || "").toLowerCase() === "lesotho"
        || (process.env.COUNTRY_SCOPE || "").trim().toLowerCase() === "lesotho";

      let status: any;
      if (isLekuka) {
        status = await lekukaDeviceFromCompany(company).getStatus();
      } else {
        if (!company.zimraPrivateKey) {
          return res.status(400).json(formatRevMaxResponse("0", "Company not registered with ZIMRA", {}, company));
        }
        const device = new ZimraDevice({
          deviceId: company.fdmsDeviceId,
          deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
          activationKey: company.fdmsApiKey || "",
          privateKey: company.zimraPrivateKey,
          certificate: company.zimraCertificate || "",
          baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
        }, getZimraLogger(companyId));
        status = await device.getStatus();
      }

      const fiscalDayStatus: string = status?.fiscalDayStatus || "";
      // CloseFailed means the day did NOT close — it is still open on the gateway.
      const dayIsOpen = fiscalDayStatus === 'FiscalDayOpened' || fiscalDayStatus === 'FiscalDayCloseFailed';

      // Counts of a closed day must not carry over into the next one.
      let dailyCount = dayIsOpen ? Number(status?.lastReceiptCounter || 0) : 0;
      if (dailyCount === 0 && dayIsOpen && status?.fiscalDayDocumentQuantities) {
          dailyCount = status.fiscalDayDocumentQuantities.reduce((sum: number, dq: any) => sum + (dq.receiptQuantity || 0), 0);
      }
      if (dailyCount === 0 && status?.lastFiscalDayNo && dayIsOpen) {
          const localDayInvoices = await storage.getInvoicesByFiscalDay(companyId, status.lastFiscalDayNo);
          const localMaxReceiptCounter = localDayInvoices
              .filter((inv: any) => inv.syncedWithFdms)
              .reduce((max: number, inv: any) => Math.max(max, inv.receiptCounter || 0), 0);
          if (localMaxReceiptCounter > 0) dailyCount = localMaxReceiptCounter;
      }

      const updateData: any = {};
      if (fiscalDayStatus) {
        updateData.lastFiscalDayStatus = fiscalDayStatus;
        updateData.fiscalDayOpen = dayIsOpen;
      }
      if (status?.lastFiscalDayNo !== undefined && status?.lastFiscalDayNo !== null) {
        updateData.currentFiscalDayNo = status.lastFiscalDayNo;
      }
      if (status?.lastReceiptGlobalNo !== undefined && status.lastReceiptGlobalNo > (company.lastReceiptGlobalNo || 0)) {
          updateData.lastReceiptGlobalNo = status.lastReceiptGlobalNo;
      }
      if (dailyCount > (company.dailyReceiptCount || 0)) {
          updateData.dailyReceiptCount = dailyCount;
      }

      if (Object.keys(updateData).length > 0) {
        await storage.updateCompany(companyId, updateData);
      }

      const response = formatRevMaxResponse("1", "Success", {
        fiscalDayStatus: fiscalDayStatus || company.lastFiscalDayStatus || "",
        lastReceiptGlobalNo: status?.lastReceiptGlobalNo,
        lastFiscalDayNo: status?.lastFiscalDayNo,
        operationID: status?.operationID || "",
        fiscalDayClosingErrorCode: status?.fiscalDayClosingErrorCode || null,
        fiscalDayOpenedAt: company.fiscalDayOpenedAt ? new Date(company.fiscalDayOpenedAt).toISOString() : null
      }, { ...company, ...updateData });

      res.json(response);
    } catch (err: any) {
      console.error("GetDeviceStatus Error:", err);
      if (err instanceof ZimraApiError || err instanceof LekukaApiError) {
        return res.status(err.statusCode).json(formatRevMaxResponse("0", err.message));
      }
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`));
    }
  });

  // The receipt already exists at this point, so a posting problem must not turn the answer into a
  // failure: the sender would try again. It is recorded instead, for someone to put right.
  const postOutsideInvoice = async (companyId: number, invoiceId: number) => {
    try {
      await storage.postIssuedInvoice(companyId, invoiceId);
    } catch (err: any) {
      console.error(`[Accounts] Invoice ${invoiceId} was fiscalised but not posted:`, err?.message || err);
      await logAction(companyId, "system", "INVOICE_POSTING_FAILED", "invoice", String(invoiceId), { reason: err?.message || "Unknown" });
    }
  };

  const isNote = (invoiceData: any) => ["CreditNote", "DebitNote"].includes(invoiceData.transactionType);

  // Credit and debit notes are saved the way the ones made here are: positive amounts, linked to
  // the invoice they correct. The original has to be named, because guessing is not safe when a
  // customer buys the same item more than once. Returns what is missing, if anything.
  const prepareOutsideNote = async (invoiceData: any): Promise<string | undefined> => {
    if (!isNote(invoiceData)) return;
    const kind = invoiceData.transactionType === "CreditNote" ? "credit note" : "debit note";
    const number = String(invoiceData.originalInvoiceNumber || "").trim();
    if (!String(invoiceData.notes || "").trim()) {
      invoiceData.notes = invoiceData.transactionType === "CreditNote"
        ? "Correction of mistake"
        : "Correction of mistake";
    }
    const missingReason = getAdjustmentNoteReasonError(invoiceData.transactionType, invoiceData.notes);
    if (!number) {
      return `This ${kind} does not say which invoice it corrects${missingReason ? " or why" : ""}. ` +
        `Open the original invoice in FiscalStack and create the ${kind} there, or send the original invoice number and a reason.`;
    }
    if (missingReason) return missingReason;
    const [original] = await db.select().from(invoices).where(and(
      eq(invoices.companyId, invoiceData.companyId),
      eq(invoices.transactionType, "FiscalInvoice"),
      ne(invoices.status, "draft"),
      or(eq(invoices.invoiceNumber, number), eq(invoices.externalRef, number)),
    )).orderBy(desc(invoices.id)).limit(1);
    if (!original) return `The original invoice ${number} was not found.`;
    if (!original.fiscalCode) return `The original invoice ${number} has no fiscal receipt yet.`;
    for (const field of ["total", "subtotal", "taxAmount"]) invoiceData[field] = Math.abs(invoiceData[field]);
    for (const item of invoiceData.items) {
      for (const field of ["quantity", "unitPrice", "lineTotal"]) item[field] = String(Math.abs(Number(item[field])));
    }
    Object.assign(invoiceData, { relatedInvoiceId: original.id, customerId: original.customerId, exchangeRate: original.exchangeRate });
  };

  // From here a note is an ordinary one: issued into the accounts, then sent by the same code.
  const finishOutsideNote = async (res: any, company: any, invoiceData: any, draft: any) => {
    const issued = await storage.createInvoice({ ...invoiceData, invoiceNumber: draft.invoiceNumber, status: "issued" }, undefined, draft.id);
    await processInvoiceFiscalization(issued.id, company.id);
    const sent = await storage.getInvoice(issued.id);
    if (!sent?.fiscalCode) {
      return res.status(502).json(formatRevMaxResponse("0", `${draft.invoiceNumber} is saved in FiscalStack but has no fiscal receipt yet.`, {}, company));
    }
    res.json(formatRevMaxResponse("1", "Upload Success - Transacted to Card", {
      receipt: {
        hash: sent.fiscalCode, qrCode: sent.qrCodeData, verificationCode: sent.verificationCode,
        receiptGlobalNo: sent.receiptGlobalNo, receiptCounter: sent.receiptCounter,
      },
      qrCode: sent.qrCodeData,
      verificationCode: sent.verificationCode,
      validationErrors: sent.validationErrors?.length ? sent.validationErrors : undefined,
    }, company));
  };

  // 3. POST /api/companies/:id/zimra/transact - TransactM
  app.post("/api/companies/:id/zimra/transact", requireAuthOrApiKey, apiLogger, async (req, res) => {
    let finished: (() => void) | undefined;
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json(formatRevMaxResponse("0", "Company not registered with ZIMRA", {}, company));
      }

      const {
        CURRENCY,
        CUSTOMEREMAIL,
        INVOICENUMBER,
        CUSTOMERNAME,
        CUSTOMERVATNUMBER,
        CUSTOMERADDRESS,
        CUSTOMERTELEPHONENUMBER,
        CUSTOMERTIN,
        INVOICEAMOUNT,
        INVOICETAXAMOUNT,
        INVOICEFLAG,
        ORIGINALINVOICENUMBER,
        INVOICECOMMENT,
        ITEMSXML,
        CURRENCIES,
        DATE,
        TAXINCLUSIVE
      } = req.body;

      // Validate required fields
      if (!CURRENCY || !INVOICENUMBER || !INVOICEAMOUNT || !INVOICETAXAMOUNT || !INVOICEFLAG || !ITEMSXML || !CURRENCIES) {
        return res.status(400).json(formatRevMaxResponse("0", "Missing required fields", {}, company));
      }

      const requestedNumber = String(INVOICENUMBER).trim();

      // Idempotency: reprinting a document resends the same INVOICENUMBER. The
      // sale must only ever be fiscalised once, so hand back the receipt that
      // already exists instead of creating a second one.
      // The same document sent twice at once: the second waits and gets the first one's receipt.
      finished = await takeTurn(`outside-invoice:${companyId}:${requestedNumber}`);
      const existingInvoice = (await storage.getInvoices(companyId))
        .find((inv: any) => inv.invoiceNumber === requestedNumber || inv.externalRef === requestedNumber);
      if (existingInvoice) {
        if (existingInvoice.fiscalCode || existingInvoice.qrCodeData) {
          return res.json(formatRevMaxResponse("1", "Upload Success - Already Transacted", {
            receipt: {
              hash: existingInvoice.fiscalCode,
              qrCode: existingInvoice.qrCodeData,
              verificationCode: existingInvoice.verificationCode,
              receiptGlobalNo: existingInvoice.receiptGlobalNo,
              receiptCounter: existingInvoice.receiptCounter,
            },
            qrCode: existingInvoice.qrCodeData,
            verificationCode: existingInvoice.verificationCode,
            duplicate: true
          }, company));
        }
        return res.status(409).json(formatRevMaxResponse(
          "0",
          `Duplicate invoice number '${requestedNumber}' — this document was already submitted but has no fiscal receipt yet.`,
          {},
          company
        ));
      }

      // Parse XML
      const items = await parseItemsXML(ITEMSXML);
      const currencies = await parseCurrenciesXML(CURRENCIES);

      // Create invoice in database
      // Fetch tax types for resolution
      const taxTypes = await storage.getTaxTypes(companyId);
      const standardTaxType = taxTypes.find(t => /standard/i.test(t.name || "") && parseFloat(t.rate) > 0)
        || taxTypes.filter(t => parseFloat(t.rate) > 0).sort((a, b) => parseFloat(b.rate) - parseFloat(a.rate))[0];

      const parsedItems = items.map(item => {
        let taxRate = parseFloat(item.TAXR || "0");
        // Never sign an unconfigured rate (e.g. 13.42 derived from inclusive
        // cents). Fall back to the company's standard VAT tax type.
        if (taxRate > 0 && !taxTypes.some(t => Math.abs(parseFloat(t.rate) - taxRate) < 0.01) && standardTaxType) {
          taxRate = parseFloat(standardTaxType.rate);
        }
        const xmlTaxCode = item.TAXCODE;
        const xmlTaxId = item.TAXID;

        // Find matching tax type
        let matchedTax = taxTypes.find(t =>
          Math.abs(parseFloat(t.rate) - taxRate) < 0.01 &&
          (xmlTaxCode ? t.zimraCode === xmlTaxCode : true) &&
          (xmlTaxId ? t.zimraTaxId === xmlTaxId : true)
        );

        // Fallback for 0% ambiguity if multiple matches exist
        if (!matchedTax && taxRate === 0) {
          matchedTax = taxTypes.find(t =>
            Math.abs(parseFloat(t.rate) - taxRate) < 0.01 &&
            (xmlTaxCode === 'EXE' || (item.ITEMNAME1 || '').toLowerCase().includes('exempt') ? t.zimraTaxId === "1" : t.zimraTaxId === "2")
          );
        }

        return {
          description: item.ITEMNAME1 || item.ITEMNAME2 || "Item",
          quantity: String(parseFloat(item.QTY || "1")),
          unitPrice: String(parseFloat(item.PRICE || "0")),
          taxRate: taxRate.toString(),
          taxTypeId: matchedTax?.id,
          lineTotal: String(parseFloat(item.AMT || "0"))
        };
      });

      // Prices on the document may be VAT-inclusive or VAT-exclusive. FiscalBridge
      // sends the explicit flag; derive it from the printed arithmetic when an
      // older client does not.
      const lineAmountSum = parsedItems.reduce((sum, it) => sum + parseFloat(it.lineTotal || "0"), 0);
      const requestedAmount = parseFloat(INVOICEAMOUNT);
      const requestedTax = parseFloat(INVOICETAXAMOUNT);
      const taxFlag = TAXINCLUSIVE ?? (req.body as any).TaxInclusive ?? (req.body as any).taxInclusive;
      const taxFlagProvided = taxFlag !== undefined && taxFlag !== null && taxFlag !== "";
      const taxInclusive = taxFlagProvided
        ? (taxFlag === true || taxFlag === 1 || ["1", "true", "yes"].includes(String(taxFlag).toLowerCase()))
        : Math.abs(requestedAmount - lineAmountSum) <= 0.02 &&
          Math.abs(requestedAmount - (lineAmountSum + requestedTax)) > 0.02;

      // Fetch or create customer (save TIN and backfill missing details on existing customers)
      const incomingTin = String(CUSTOMERTIN || (req.body as any).CustomerTIN || (req.body as any).customerTin || (req.body as any).TIN || "").trim() || null;
      const incomingVat = String(CUSTOMERVATNUMBER || "").trim() || null;
      const incomingEmail = String(CUSTOMEREMAIL || "").trim() || null;
      const incomingPhone = String(CUSTOMERTELEPHONENUMBER || "").trim() || null;
      const incomingAddress = String(CUSTOMERADDRESS || "").trim() || null;
      const targetCustomerName = CUSTOMERNAME || "Walk-in Customer";
      let customerId: number;
      const customers = await storage.getCustomers(companyId);
      const existingCustomer = customers.find(c => c.name.toLowerCase() === targetCustomerName.toLowerCase());
      
      if (existingCustomer) {
        customerId = existingCustomer.id;
        const backfill: Record<string, any> = {};
        if (!String(existingCustomer.tin || "").trim() && incomingTin) backfill.tin = incomingTin;
        if (!String(existingCustomer.vatNumber || "").trim() && incomingVat) backfill.vatNumber = incomingVat;
        if (!String(existingCustomer.email || "").trim() && incomingEmail) backfill.email = incomingEmail;
        if (!String(existingCustomer.phone || "").trim() && incomingPhone) backfill.phone = incomingPhone;
        if (!String(existingCustomer.address || "").trim() && incomingAddress) backfill.address = incomingAddress;
        if (Object.keys(backfill).length > 0) {
          await storage.updateCustomer(existingCustomer.id, backfill);
        }
      } else {
        const newCustomer = await storage.createCustomer({
          companyId,
          name: targetCustomerName,
          tin: incomingTin,
          email: incomingEmail,
          phone: incomingPhone,
          vatNumber: incomingVat,
          address: incomingAddress,
          currency: CURRENCY || "USD"
        } as any);
        customerId = newCustomer.id;
      }

      // The document date is the one printed on the customer's invoice; fall
      // back to today only when the caller did not send one.
      const parsedDate = DATE ? new Date(DATE) : null;
      const issueDate = parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate : new Date();

      const invoiceData: any = {
        companyId,
        customerId,
        invoiceNumber: requestedNumber,
        customerName: targetCustomerName,
        customerEmail: CUSTOMEREMAIL || null,
        customerVatNumber: CUSTOMERVATNUMBER || null,
        customerAddress: CUSTOMERADDRESS || null,
        customerPhone: CUSTOMERTELEPHONENUMBER || null,
        issueDate,
        dueDate: issueDate,
        currency: CURRENCY,
        total: parseFloat(INVOICEAMOUNT),
        subtotal: parseFloat(INVOICEAMOUNT) - parseFloat(INVOICETAXAMOUNT),
        taxAmount: parseFloat(INVOICETAXAMOUNT),
        taxInclusive,
        status: INVOICEFLAG === "01" ? "draft" : "draft",
        transactionType: INVOICEFLAG === "02" ? "CreditNote" : INVOICEFLAG === "03" ? "DebitNote" : "FiscalInvoice",
        notes: INVOICECOMMENT || null,
        originalInvoiceNumber: ORIGINALINVOICENUMBER || null,
        externalRef: requestedNumber,
        items: parsedItems
      };

      const noteError = await prepareOutsideNote(invoiceData);
      if (noteError) return res.status(422).json(formatRevMaxResponse("0", noteError, {}, company));

      let invoice = await storage.createInvoice(invoiceData);

      // storage.createInvoice always draws a number from the company sequence.
      // The document must keep the number printed on the invoice (and used as
      // the customer reference), so rename it before anything is signed.
      if (invoice.invoiceNumber !== requestedNumber) {
        invoice = await storage.updateInvoice(invoice.id, { invoiceNumber: requestedNumber } as any);
      }

      // Fiscalize the invoice
      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || "",
        certificate: company.zimraCertificate || "",
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      // Subscription Check
      if (!await ensureSubscription(company, res)) return;

      // Get invoice details for fiscalization
      if (isNote(invoiceData)) return await finishOutsideNote(res, company, invoiceData, invoice);

      const fullInvoice = await storage.getInvoice(invoice.id);
      if (!fullInvoice) {
        throw new Error("Failed to retrieve created invoice");
      }

      const receiptData = await device.fiscalizeInvoice(fullInvoice as any, company as any, taxTypes);

      // Determine final status: if ZIMRA returned red validation errors, mark as warning
      const validationErrors = receiptData.validationResult?.errors || [];
      const hasRedErrors = validationErrors.some((e: any) => e.errorColor === 'Red');
      const invoiceStatus = hasRedErrors ? "issued" : "issued";
      const fdmsStatus = hasRedErrors ? "warning" : "synced";

      // Update invoice with fiscal data
      await storage.updateInvoice(invoice.id, {
        fiscalCode: receiptData.hash,
        qrCodeData: receiptData.qrCode,
        verificationCode: receiptData.verificationCode,
        status: invoiceStatus,
        syncedWithFdms: true,
        fdmsStatus,
        validationStatus: validationErrors.length > 0 ? 'warning' : 'valid',
        receiptGlobalNo: receiptData.receiptGlobalNo,
        receiptCounter: receiptData.receiptCounter,
        fiscalDayNo: company.currentFiscalDayNo ?? undefined,
        issueDate: fullInvoice.issueDate
      });

      // Save ZIMRA validation errors to DB so they show in the system
      if (validationErrors.length > 0) {
        try {
          await storage.createValidationErrors(validationErrors.map((e: any) => ({
            invoiceId: invoice.id,
            errorCode: e.errorCode,
            errorMessage: e.errorMessage,
            errorColor: e.errorColor || 'Red',
            requiresPreviousReceipt: e.requiresPreviousReceipt || false
          })));
        } catch (saveErr) {
          console.warn('[TransactM] Could not save validation errors:', saveErr);
        }
      }

      // CRITICAL: Update Company Counters to maintain chain
      await storage.updateCompany(companyId, {
        lastReceiptGlobalNo: receiptData.receiptGlobalNo,
        dailyReceiptCount: receiptData.receiptCounter,
        lastFiscalHash: receiptData.hash
      });

      await postOutsideInvoice(companyId, invoice.id);

      const response = formatRevMaxResponse("1", "Upload Success - Transacted to Card", {
        receipt: receiptData,
        qrCode: receiptData.qrCode,
        verificationCode: receiptData.verificationCode,
        validationErrors: validationErrors.length > 0 ? validationErrors : undefined
      }, company);

      res.json(response);
    } catch (err: any) {
      import("fs").then(fs => fs.appendFileSync("error_trace.log", String(err.stack || err) + "\\n"));
      console.error("TransactM Error:", err.stack || err);
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Transaction error: ${err.message}`, {}, company || undefined));
    } finally {
      finished?.();
    }
  });

  // 4. POST /api/companies/:id/zimra/transact-ext - TransactMExt
  app.post("/api/companies/:id/zimra/transact-ext", requireAuthOrApiKey, apiLogger, async (req, res) => {
    let finished: (() => void) | undefined;
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const company = await storage.getCompany(companyId);

      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json(formatRevMaxResponse("0", "Company not registered with ZIMRA", {}, company));
      }

      const {
        Currency,
        InvoiceNumber,
        InvoiceAmount,
        InvoiceTaxAmount,
        InvoiceFlag,
        InvoiceComment,
        OriginalInvoiceNumber,
        ItemsXML,
        Currencies,
        CustomerEmail,
        CustomerRegisteredName,
        CustomerTradeName,
        CustomerVATNumber,
        CustomerTIN,
        CustomerTelephoneNumber,
        CustomerFullAddress,
        buyerProvince,
        buyerStreet,
        buyerHouseNo,
        buyerCity,
        refDeviceId,
        refReceiptGlobalnumber,
        refFiscalDay,
        TaxInclusive
      } = req.body;

      // Validate required fields
      if (!Currency || !InvoiceNumber || !InvoiceAmount || !InvoiceTaxAmount || !InvoiceFlag || !ItemsXML || !Currencies) {
        return res.status(400).json(formatRevMaxResponse("0", "Missing required fields", {}, company));
      }

      const requestedNumber = String(InvoiceNumber).trim();

      // Idempotency: the same document must never be fiscalised twice.
      // The same document sent twice at once: the second waits and gets the first one's receipt.
      finished = await takeTurn(`outside-invoice:${companyId}:${requestedNumber}`);
      const existingExtInvoice = (await storage.getInvoices(companyId))
        .find((inv: any) => inv.invoiceNumber === requestedNumber || inv.externalRef === requestedNumber);
      if (existingExtInvoice) {
        if (existingExtInvoice.fiscalCode || existingExtInvoice.qrCodeData) {
          return res.json(formatRevMaxResponse("1", "Upload Success - Already Transacted", {
            receipt: {
              hash: existingExtInvoice.fiscalCode,
              qrCode: existingExtInvoice.qrCodeData,
              verificationCode: existingExtInvoice.verificationCode,
              receiptGlobalNo: existingExtInvoice.receiptGlobalNo,
              receiptCounter: existingExtInvoice.receiptCounter,
            },
            qrCode: existingExtInvoice.qrCodeData,
            verificationCode: existingExtInvoice.verificationCode,
            duplicate: true
          }, company));
        }
        return res.status(409).json(formatRevMaxResponse(
          "0",
          `Duplicate invoice number '${requestedNumber}' — this document was already submitted but has no fiscal receipt yet.`,
          {},
          company
        ));
      }

      // Parse XML
      const items = await parseItemsXML(ItemsXML);
      const currencies = await parseCurrenciesXML(Currencies);

      // Build full address from granular fields
      const fullAddress = [buyerHouseNo, buyerStreet, buyerCity, buyerProvince]
        .filter(Boolean)
        .join(", ") || CustomerFullAddress || "";

      // Create invoice with extended fields
      // Fetch tax types for resolution
      const taxTypes = await storage.getTaxTypes(companyId);
      const standardTaxType = taxTypes.find(t => /standard/i.test(t.name || "") && parseFloat(t.rate) > 0)
        || taxTypes.filter(t => parseFloat(t.rate) > 0).sort((a, b) => parseFloat(b.rate) - parseFloat(a.rate))[0];

      const parsedItems = items.map(item => {
        let taxRate = parseFloat(item.TAXR || "0");
        // Never sign an unconfigured rate (e.g. 13.42 derived from inclusive
        // cents). Fall back to the company's standard VAT tax type.
        if (taxRate > 0 && !taxTypes.some(t => Math.abs(parseFloat(t.rate) - taxRate) < 0.01) && standardTaxType) {
          taxRate = parseFloat(standardTaxType.rate);
        }
        const xmlTaxCode = item.TAXCODE;
        const xmlTaxId = item.TAXID;

        // Find matching tax type
        let matchedTax = taxTypes.find(t =>
          Math.abs(parseFloat(t.rate) - taxRate) < 0.01 &&
          (xmlTaxCode ? t.zimraCode === xmlTaxCode : true) &&
          (xmlTaxId ? t.zimraTaxId === xmlTaxId : true)
        );

        // Fallback for 0% ambiguity
        if (!matchedTax && taxRate === 0) {
          matchedTax = taxTypes.find(t =>
            Math.abs(parseFloat(t.rate) - taxRate) < 0.01 &&
            (xmlTaxCode === 'EXE' || (item.ITEMNAME1 || '').toLowerCase().includes('exempt') ? t.zimraTaxId === "1" : t.zimraTaxId === "2")
          );
        }

        return {
          description: item.ITEMNAME1 || item.ITEMNAME2 || "Item",
          quantity: String(parseFloat(item.QTY || "1")),
          unitPrice: String(parseFloat(item.PRICE || "0")),
          taxRate: taxRate.toString(),
          taxTypeId: matchedTax?.id,
          lineTotal: String(parseFloat(item.AMT || "0"))
        };
      });

      // VAT-inclusive prices are explicit when supplied; otherwise infer from
      // whether the invoice amount is the line sum or the line sum plus VAT.
      const extLineAmountSum = parsedItems.reduce((sum, it) => sum + parseFloat(it.lineTotal || "0"), 0);
      const extRequestedAmount = parseFloat(InvoiceAmount);
      const extRequestedTax = parseFloat(InvoiceTaxAmount);
      const extTaxFlag = TaxInclusive ?? (req.body as any).TAXINCLUSIVE ?? (req.body as any).taxInclusive;
      const extTaxFlagProvided = extTaxFlag !== undefined && extTaxFlag !== null && extTaxFlag !== "";
      const taxInclusive = extTaxFlagProvided
        ? (extTaxFlag === true || extTaxFlag === 1 || ["1", "true", "yes"].includes(String(extTaxFlag).toLowerCase()))
        : Math.abs(extRequestedAmount - extLineAmountSum) <= 0.02 &&
          Math.abs(extRequestedAmount - (extLineAmountSum + extRequestedTax)) > 0.02;

      // Fetch or create customer (save TIN and backfill missing details on existing customers)
      const incomingExtTin = String((req.body as any).CustomerTIN || (req.body as any).CUSTOMERTIN || (req.body as any).customerTin || (req.body as any).TIN || "").trim() || null;
      const incomingExtVat = String(CustomerVATNumber || "").trim() || null;
      const incomingExtEmail = String(CustomerEmail || "").trim() || null;
      const incomingExtPhone = String(CustomerTelephoneNumber || "").trim() || null;
      const incomingExtAddress = String(fullAddress || "").trim() || null;
      const targetCustomerName = CustomerRegisteredName || CustomerTradeName || "Walk-in Customer";
      let customerId: number;
      const customers = await storage.getCustomers(companyId);
      const existingCustomer = customers.find(c => c.name.toLowerCase() === targetCustomerName.toLowerCase());
      
      if (existingCustomer) {
        customerId = existingCustomer.id;
        const backfill: Record<string, any> = {};
        if (!String(existingCustomer.tin || "").trim() && incomingExtTin) backfill.tin = incomingExtTin;
        if (!String(existingCustomer.vatNumber || "").trim() && incomingExtVat) backfill.vatNumber = incomingExtVat;
        if (!String(existingCustomer.email || "").trim() && incomingExtEmail) backfill.email = incomingExtEmail;
        if (!String(existingCustomer.phone || "").trim() && incomingExtPhone) backfill.phone = incomingExtPhone;
        if (!String(existingCustomer.address || "").trim() && incomingExtAddress) backfill.address = incomingExtAddress;
        if (Object.keys(backfill).length > 0) {
          await storage.updateCustomer(existingCustomer.id, backfill);
        }
      } else {
        const newCustomer = await storage.createCustomer({
          companyId,
          name: targetCustomerName,
          tin: incomingExtTin,
          email: incomingExtEmail,
          phone: incomingExtPhone,
          vatNumber: incomingExtVat,
          address: incomingExtAddress,
          currency: Currency || "USD"
        } as any);
        customerId = newCustomer.id;
      }

      const invoiceData: any = {
        companyId,
        customerId,
        invoiceNumber: requestedNumber,
        customerName: targetCustomerName,
        customerEmail: CustomerEmail || null,
        customerVatNumber: CustomerVATNumber || null,
        customerAddress: fullAddress || null,
        customerPhone: CustomerTelephoneNumber || null,
        issueDate: new Date(),
        dueDate: new Date(),
        currency: Currency,
        total: parseFloat(InvoiceAmount),
        subtotal: parseFloat(InvoiceAmount) - parseFloat(InvoiceTaxAmount),
        taxAmount: parseFloat(InvoiceTaxAmount),
        taxInclusive,
        status: InvoiceFlag === "01" ? "draft" : "draft",
        transactionType: InvoiceFlag === "02" ? "CreditNote" : InvoiceFlag === "03" ? "DebitNote" : "FiscalInvoice",
        notes: InvoiceComment || null,
        originalInvoiceNumber: OriginalInvoiceNumber || null,
        externalRef: requestedNumber,
        items: parsedItems
      };

      const noteError = await prepareOutsideNote(invoiceData);
      if (noteError) return res.status(422).json(formatRevMaxResponse("0", noteError, {}, company));

      let invoice = await storage.createInvoice(invoiceData);

      // Keep the caller's number — storage draws its own sequence by default.
      if (invoice.invoiceNumber !== requestedNumber) {
        invoice = await storage.updateInvoice(invoice.id, { invoiceNumber: requestedNumber } as any);
      }

      // Fiscalize the invoice
      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || "",
        certificate: company.zimraCertificate || "",
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      // 1. Subscription Check
      if (!await ensureSubscription(company, res)) return;

      if (isNote(invoiceData)) return await finishOutsideNote(res, company, invoiceData, invoice);

      const fullInvoice = await storage.getInvoiceWithItems(invoice.id);
      if (!fullInvoice) {
        throw new Error("Failed to retrieve created invoice");
      }

      const receiptData = await device.fiscalizeInvoice(fullInvoice as any, company as any, taxTypes);

      // Determine final status based on ZIMRA validation errors
      const validationErrors = receiptData.validationResult?.errors || [];
      const hasRedErrors = validationErrors.some((e: any) => e.errorColor === 'Red');
      const fdmsStatus = hasRedErrors ? "warning" : "synced";

      // Update invoice with fiscal data
      await storage.updateInvoice(invoice.id, {
        fiscalCode: receiptData.hash,
        qrCodeData: receiptData.qrCode,
        verificationCode: receiptData.verificationCode,
        status: "issued",
        syncedWithFdms: true,
        fdmsStatus,
        validationStatus: validationErrors.length > 0 ? 'warning' : 'valid',
        receiptGlobalNo: receiptData.receiptGlobalNo,
        receiptCounter: receiptData.receiptCounter,
        fiscalDayNo: company.currentFiscalDayNo ?? undefined,
        issueDate: fullInvoice.issueDate
      });

      // Save ZIMRA validation errors to DB so they show in the system
      if (validationErrors.length > 0) {
        try {
          await storage.createValidationErrors(validationErrors.map((e: any) => ({
            invoiceId: invoice.id,
            errorCode: e.errorCode,
            errorMessage: e.errorMessage,
            errorColor: e.errorColor || 'Red',
            requiresPreviousReceipt: e.requiresPreviousReceipt || false
          })));
        } catch (saveErr) {
          console.warn('[TransactMExt] Could not save validation errors:', saveErr);
        }
      }

      // CRITICAL: Update Company Counters to maintain chain
      await storage.updateCompany(companyId, {
        lastReceiptGlobalNo: receiptData.receiptGlobalNo,
        dailyReceiptCount: receiptData.receiptCounter,
        lastFiscalHash: receiptData.hash
      });

      await postOutsideInvoice(companyId, invoice.id);

      const response = formatRevMaxResponse("1", "Upload Success - Transacted to Card", {
        receipt: receiptData,
        qrCode: receiptData.qrCode,
        verificationCode: receiptData.verificationCode,
        validationErrors: validationErrors.length > 0 ? validationErrors : undefined
      }, company);

      res.json(response);
    } catch (err: any) {
      console.error("TransactMExt Error:", err);
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Transaction error: ${err.message}`, {}, company || undefined));
    } finally {
      finished?.();
    }
  });

  // 5. POST /api/companies/:id/zimra/z-report - Unified Z-Report (open/close)
  app.post("/api/companies/:id/zimra/z-report", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const action = req.query.action as string;
      const company = await storage.getCompany(companyId);

      if (!company || !company.fdmsDeviceId) {
        return res.status(400).json(formatRevMaxResponse("0", "Company not registered with ZIMRA", {}, company));
      }

      if (!action || (action !== "open" && action !== "close")) {
        return res.status(400).json(formatRevMaxResponse("0", "Invalid action parameter. Use 'open' or 'close'", {}, company));
      }

      const device = new ZimraDevice({
        deviceId: company.fdmsDeviceId,
        deviceSerialNo: company.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: company.fdmsApiKey || "",
        privateKey: company.zimraPrivateKey || "",
        certificate: company.zimraCertificate || "",
        baseUrl: getZimraBaseUrl((company.zimraEnvironment as "test" | "production") || 'test')
      }, getZimraLogger(companyId));

      if (action === "open") {
        // Subscription Check
        if (!await ensureSubscription(company, res)) return;

        // Open fiscal day
        const status = await device.getStatus() as any;
        if (status.fiscalDayStatus === 'FiscalDayOpened') {
          return res.json(formatRevMaxResponse("1", "Fiscal day is already open", {
            fiscalDayNo: status.lastFiscalDayNo
          }, company));
        }

        const nextDayNo = (status.lastFiscalDayNo || 0) + 1;
        const result = await device.openDay(nextDayNo) as any;

        await storage.updateCompany(companyId, {
          currentFiscalDayNo: result.fiscalDayNo || nextDayNo,
          fiscalDayOpen: true,
          lastFiscalDayStatus: 'FiscalDayOpened',
          fiscalDayOpenedAt: new Date(),
          dailyReceiptCount: 0,
          lastFiscalHash: null
        });

        res.json(formatRevMaxResponse("1", "Success: Fiscal Day Opened", result, company));
      } else {
        // Close fiscal day
        const fiscalDayNo = company.currentFiscalDayNo || 0;
        const receiptCounter = company.dailyReceiptCount || 0;
        const counters = await storage.calculateFiscalCounters(companyId, fiscalDayNo);

        const formatHarareDateOnly = (date: Date) => {
          const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Africa/Harare',
            year: 'numeric', month: '2-digit', day: '2-digit'
          }).formatToParts(date);
          const p = (t: string) => parts.find(x => x.type === t)?.value;
          return `${p('year')}-${p('month')}-${p('day')}`;
        };

        const fiscalDayDate = company.fiscalDayOpenedAt ? formatHarareDateOnly(new Date(company.fiscalDayOpenedAt)) : formatHarareDateOnly(new Date());

        const result = await device.closeDay(fiscalDayNo, fiscalDayDate, receiptCounter, counters) as any;

        // ZIMRA closes days asynchronously — the response body carries no
        // fiscalDayStatus. Poll getStatus until the closure is confirmed.
        let verificationStatus: any = null;
        let closeConfirmed = false;
        const verifyStarted = Date.now();
        const VERIFY_TIMEOUT_MS = Number(process.env.CLOSE_DAY_VERIFY_TIMEOUT_MS) || 90_000;
        try {
          while (Date.now() - verifyStarted < VERIFY_TIMEOUT_MS) {
            await new Promise(resolve => setTimeout(resolve, 3000));
            verificationStatus = await device.getStatus() as any;
            if (verificationStatus.fiscalDayStatus === 'FiscalDayClosed') { closeConfirmed = true; break; }
            if (verificationStatus.fiscalDayStatus === 'FiscalDayCloseFailed') break;
          }
        } catch (verifyErr: any) {
          console.warn(`[ZIMRA] zreport close verification poll failed: ${verifyErr.message}`);
          verificationStatus = null;
        }

        if (!closeConfirmed) {
          console.warn(`[ZIMRA] zreport close not confirmed (status: ${verificationStatus?.fiscalDayStatus || 'unknown'}). Local counters preserved.`);
          await storage.updateCompany(companyId, {
            fiscalDayOpen: true,
            lastFiscalDayStatus: verificationStatus?.fiscalDayStatus || 'FiscalDayCloseFailed'
          });
          return res.json(formatRevMaxResponse("0", `Fiscal day closure not confirmed by ZIMRA (status: ${verificationStatus?.fiscalDayStatus || 'unknown'})`, {}, company));
        }

        await storage.updateCompany(companyId, {
          fiscalDayOpen: false,
          lastFiscalDayStatus: 'FiscalDayClosed',
          dailyReceiptCount: 0
        });

        // Get Z-Report data
        const zReportData = await storage.getZReportData(companyId, fiscalDayNo);

        res.json(formatRevMaxResponse("1", "Success: Fiscal Day Closed - Z-Report Generated", {
          ZREPORTS: [zReportData],
          ...result
        }, company));
      }
    } catch (err: any) {
      console.error("ZReport Error:", err);
      const company = await storage.getCompany(Number(req.params.id));
      if (err instanceof ZimraApiError) {
        return res.status(err.statusCode).json(formatRevMaxResponse("0", err.message, {}, company || undefined));
      }
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  app.get("/api/companies/:companyId/access-roles", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const role = await storage.getCompanyUserRole((req as any).user.id, companyId);
      if (!role && !(req as any).user?.isSuperAdmin) return res.status(403).json({ message: "Forbidden" });

      await storage.seedDefaultRolesForCompany(companyId);

      const rows = await db
        .select({
          role: companyRoles,
          memberCount: sql<number>`count(${companyUsers.id})::int`,
        })
        .from(companyRoles)
        .leftJoin(companyUsers, eq(companyUsers.companyRoleId, companyRoles.id))
        .where(eq(companyRoles.companyId, companyId))
        .groupBy(companyRoles.id)
        .orderBy(asc(companyRoles.name));

      const result = [];
      for (const row of rows) {
        const permissions = await storage.getRolePermissions(row.role.id);
        result.push({
          ...row.role,
          permissions,
          memberCount: Number(row.memberCount || 0)
        });
      }

      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message || "Failed to list access roles" });
    }
  });

  app.post("/api/companies/:companyId/access-roles", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const currentRole = await storage.getCompanyUserRole((req as any).user.id, companyId);
      if (!(req as any).user?.isSuperAdmin && currentRole !== "owner" && currentRole !== "admin") {
        return res.status(403).json({ message: "Insufficient permissions" });
      }

      const body = z.object({
        name: z.string().min(2),
        description: z.string().optional(),
        permissions: z.array(z.string()).default([]),
      }).parse(req.body);

      // Drop unknown/stale permission keys (e.g. legacy keys no longer in the
      // catalog) instead of failing the whole save.
      body.permissions = body.permissions.filter((p) => ALL_PERMISSION_KEYS.includes(p));

      const created = await storage.createCompanyRole(companyId, body);
      res.status(201).json(created);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Failed to create access role" });
    }
  });

  app.patch("/api/companies/:companyId/access-roles/:roleId", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const roleId = Number(req.params.roleId);
      const currentRole = await storage.getCompanyUserRole((req as any).user.id, companyId);
      if (!(req as any).user?.isSuperAdmin && currentRole !== "owner" && currentRole !== "admin") {
        return res.status(403).json({ message: "Insufficient permissions" });
      }

      const body = z.object({
        name: z.string().min(2).optional(),
        description: z.string().optional(),
        permissions: z.array(z.string()).optional(),
      }).parse(req.body);

      if (body.permissions) {
        // Drop unknown/stale permission keys instead of failing the whole save.
        body.permissions = body.permissions.filter((p) => ALL_PERMISSION_KEYS.includes(p));
      }

      const updated = await storage.updateCompanyRole(roleId, companyId, body);
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Failed to update access role" });
    }
  });

  app.delete("/api/companies/:companyId/access-roles/:roleId", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const roleId = Number(req.params.roleId);
      const currentRole = await storage.getCompanyUserRole((req as any).user.id, companyId);
      if (!(req as any).user?.isSuperAdmin && currentRole !== "owner" && currentRole !== "admin") {
        return res.status(403).json({ message: "Insufficient permissions" });
      }

      await storage.deleteCompanyRole(roleId, companyId);
      res.sendStatus(204);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Failed to delete access role" });
    }
  });

  // NOTE: Static sub-routes (/unprocessed, /unprocessed/summary, /unprocessed/by-date)
  // MUST be registered BEFORE the dynamic /transactions/:invoiceNumber route.

  // 7. GET /api/companies/:id/zimra/transactions/unprocessed/summary
  app.get("/api/companies/:id/zimra/transactions/unprocessed/summary", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const fiscalDayNumber = req.query.fiscalDayNumber as string;
      const fiscalDate = req.query.fiscalDate as string;
      const company = await storage.getCompany(companyId);

      const invoices = await storage.getInvoices(companyId);
      const unprocessed = invoices.filter(inv =>
        inv.status === "draft" || !inv.syncedWithFdms
      );

      const totalUnprocessed = unprocessed.length;
      const totalAmount = unprocessed.reduce((sum, inv) => sum + parseFloat(inv.total.toString()), 0);

      const response = formatRevMaxResponse("1", "Success", {
        fiscalDayNumber: fiscalDayNumber || company?.currentFiscalDayNo?.toString() || "",
        fiscalDate: fiscalDate || new Date().toISOString().split('T')[0],
        totalUnprocessed,
        totalAmount
      }, company || undefined);

      res.json(response);
    } catch (err: any) {
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  // 8. GET /api/companies/:id/zimra/transactions/unprocessed (paginated)
  app.get("/api/companies/:id/zimra/transactions/unprocessed", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const fiscalDayNumber = req.query.fiscalDayNumber as string;
      const page = parseInt(req.query.page as string) || 1;
      const pageSize = Math.min(parseInt(req.query.pageSize as string) || 50, 1000);
      const company = await storage.getCompany(companyId);

      const invoices = await storage.getInvoices(companyId);
      let unprocessed = invoices.filter(inv =>
        inv.status === "draft" || !inv.syncedWithFdms
      );

      if (fiscalDayNumber) {
        const dayNo = parseInt(fiscalDayNumber);
        unprocessed = unprocessed.filter(inv => (inv as any).fiscalDayNo === dayNo || !(inv as any).fiscalDayNo);
      }

      const totalRecords = unprocessed.length;
      const totalPages = Math.ceil(totalRecords / pageSize) || 1;
      const startIndex = (page - 1) * pageSize;
      const paginatedTransactions = unprocessed.slice(startIndex, startIndex + pageSize);

      res.json(formatRevMaxResponse("1", "Success", {
        page, pageSize, totalRecords, totalPages,
        transactions: paginatedTransactions
      }, company || undefined));
    } catch (err: any) {
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  // 9. GET /api/companies/:id/zimra/transactions/unprocessed/by-date
  app.get("/api/companies/:id/zimra/transactions/unprocessed/by-date", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const fiscalDate = (req.query.fiscalDate || req.query.date) as string;
      const page = parseInt(req.query.page as string) || 1;
      const pageSize = Math.min(parseInt(req.query.pageSize as string) || 50, 1000);
      const company = await storage.getCompany(companyId);

      if (!fiscalDate) {
        return res.status(400).json(formatRevMaxResponse("0", "fiscalDate (or date) query parameter is required", {}, company || undefined));
      }

      const invoices = await storage.getInvoices(companyId);
      const targetDate = new Date(fiscalDate);
      const unprocessed = invoices.filter(inv => {
        if (!inv.issueDate) return false;
        const sameDate = new Date(inv.issueDate).toISOString().split('T')[0] === targetDate.toISOString().split('T')[0];
        return sameDate && (inv.status === "draft" || !inv.syncedWithFdms);
      });

      const totalRecords = unprocessed.length;
      const totalPages = Math.ceil(totalRecords / pageSize) || 1;
      const startIndex = (page - 1) * pageSize;
      const paginatedTransactions = unprocessed.slice(startIndex, startIndex + pageSize);

      res.json(formatRevMaxResponse("1", "Success", {
        page, pageSize, totalRecords, totalPages,
        transactions: paginatedTransactions
      }, company || undefined));
    } catch (err: any) {
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  // 6. GET /api/companies/:id/zimra/transactions/:invoiceNumber - GetTransaction
  // IMPORTANT: Must be registered AFTER all static /transactions/* routes
  app.delete("/api/companies/:id/zimra/transactions/unprocessed", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const invoiceNumber = (req.params as any).invoiceNumber;
      const company = await storage.getCompany(companyId);

      const allInvoices = await storage.getInvoices(companyId);
      // Search by system invoice number OR original RevMax invoice number (stored in originalInvoiceNumber or notes)
      const invoice = allInvoices.find(inv =>
        inv.invoiceNumber === invoiceNumber ||
        (inv as any).originalInvoiceNumber === invoiceNumber ||
        (inv as any).externalRef === invoiceNumber
      );

      if (!invoice) {
        return res.status(404).json(formatRevMaxResponse("0", "Transaction not found", {}, company || undefined));
      }

      const fullInvoice = await storage.getInvoiceWithItems(invoice.id);

      res.json(formatRevMaxResponse("1", "Success", {
        invoiceNumber: invoice.invoiceNumber,
        originalInvoiceNumber: (invoice as any).originalInvoiceNumber || invoiceNumber,
        receiptData: fullInvoice,
        qrCode: invoice.qrCodeData || "",
        verificationCode: invoice.fiscalCode || "",
        fiscalDayNo: company?.currentFiscalDayNo || 0,
        receiptGlobalNo: invoice.receiptGlobalNo || invoice.id,
        receiptCounter: invoice.receiptCounter || 0,
        syncedWithFdms: invoice.syncedWithFdms
      }, company || undefined));
    } catch (err: any) {
      console.error("GetTransaction Error:", err);
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  // 7. GET /api/companies/:id/zimra/transactions/unprocessed/summary - GetUnProcessedTransactionSummary
  app.get("/api/companies/:id/zimra/transactions/unprocessed/summary", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const fiscalDayNumber = req.query.fiscalDayNumber as string;
      const fiscalDate = req.query.fiscalDate as string;
      const company = await storage.getCompany(companyId);

      // Get all invoices
      const invoices = await storage.getInvoices(companyId);

      // Filter unprocessed (draft or failed)
      const unprocessed = invoices.filter(inv =>
        inv.status === "draft" || !inv.syncedWithFdms
      );

      const totalUnprocessed = unprocessed.length;
      const totalAmount = unprocessed.reduce((sum, inv) => sum + parseFloat(inv.total.toString()), 0);

      const response = formatRevMaxResponse("1", "Success", {
        fiscalDayNumber: fiscalDayNumber || company?.currentFiscalDayNo?.toString() || "",
        fiscalDate: fiscalDate || new Date().toISOString().split('T')[0],
        totalUnprocessed,
        totalAmount
      }, company || undefined);

      res.json(response);
    } catch (err: any) {
      console.error("GetUnProcessedTransactionSummary Error:", err);
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  // 8. GET /api/companies/:id/zimra/transactions/unprocessed - GetUnProcessedTransactions (paginated)
  app.get("/api/companies/:id/zimra/transactions/unprocessed", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const fiscalDayNumber = req.query.fiscalDayNumber as string;
      const page = parseInt(req.query.page as string) || 1;
      const pageSize = Math.min(parseInt(req.query.pageSize as string) || 50, 1000);
      const company = await storage.getCompany(companyId);

      const invoices = await storage.getInvoices(companyId);
      let unprocessed = invoices.filter(inv =>
        inv.status === "draft" || !inv.syncedWithFdms
      );

      // Optional filter by fiscal day number
      if (fiscalDayNumber) {
        const dayNo = parseInt(fiscalDayNumber);
        unprocessed = unprocessed.filter(inv => (inv as any).fiscalDayNo === dayNo || !(inv as any).fiscalDayNo);
      }

      const totalRecords = unprocessed.length;
      const totalPages = Math.ceil(totalRecords / pageSize) || 1;
      const startIndex = (page - 1) * pageSize;
      const endIndex = startIndex + pageSize;
      const paginatedTransactions = unprocessed.slice(startIndex, endIndex);

      const response = formatRevMaxResponse("1", "Success", {
        page,
        pageSize,
        totalRecords,
        totalPages,
        transactions: paginatedTransactions
      }, company || undefined);

      res.json(response);
    } catch (err: any) {
      console.error("GetUnProcessedTransactions Error:", err);
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  // 9. GET /api/companies/:id/zimra/transactions/unprocessed/by-date - GetUnProcessedTransactionsByDate
  app.get("/api/companies/:id/zimra/transactions/unprocessed/by-date", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      // Accept both 'fiscalDate' and 'date' query params for flexibility
      const fiscalDate = (req.query.fiscalDate || req.query.date) as string;
      const page = parseInt(req.query.page as string) || 1;
      const pageSize = Math.min(parseInt(req.query.pageSize as string) || 50, 1000);
      const company = await storage.getCompany(companyId);

      if (!fiscalDate) {
        return res.status(400).json(formatRevMaxResponse("0", "fiscalDate (or date) query parameter is required", {}, company || undefined));
      }

      const invoices = await storage.getInvoices(companyId);
      const targetDate = new Date(fiscalDate);

      const unprocessed = invoices.filter(inv => {
        if (!inv.issueDate) return false;
        const invDate = new Date(inv.issueDate);
        const sameDate = invDate.toISOString().split('T')[0] === targetDate.toISOString().split('T')[0];
        return sameDate && (inv.status === "draft" || !inv.syncedWithFdms);
      });

      const totalRecords = unprocessed.length;
      const totalPages = Math.ceil(totalRecords / pageSize);
      const startIndex = (page - 1) * pageSize;
      const endIndex = startIndex + pageSize;
      const paginatedTransactions = unprocessed.slice(startIndex, endIndex);

      const response = formatRevMaxResponse("1", "Success", {
        page,
        pageSize,
        totalRecords,
        totalPages,
        transactions: paginatedTransactions
      }, company || undefined);

      res.json(response);
    } catch (err: any) {
      console.error("GetUnProcessedTransactionsByDate Error:", err);
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  // 10. DELETE /api/companies/:id/zimra/transactions/unprocessed - ClearUnprocessedTransactions
  app.delete("/api/companies/:id/zimra/transactions/unprocessed", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const fiscalDayNumber = req.query.fiscalDayNumber as string;
      const company = await storage.getCompany(companyId);

      if (!fiscalDayNumber) {
        return res.status(400).json(formatRevMaxResponse("0", "fiscalDayNumber parameter is required", {}, company || undefined));
      }

      // Safety check: only clear if newer fiscal day exists
      const currentDay = company?.currentFiscalDayNo || 0;
      if (parseInt(fiscalDayNumber) >= currentDay) {
        return res.status(400).json(formatRevMaxResponse("0", "Safety check failed - cannot clear current or future fiscal day", {}, company || undefined));
      }

      const invoices = await storage.getInvoices(companyId);
      const toClear = invoices.filter(inv =>
        (inv.status === "draft" || !inv.syncedWithFdms)
      );

      // Soft delete by updating status
      let clearedCount = 0;
      for (const invoice of toClear) {
        await storage.updateInvoice(invoice.id, { status: "cancelled" });
        clearedCount++;
      }

      const response = formatRevMaxResponse("1", "Successfully cleared unprocessed transactions", {
        clearedCount,
        fiscalDayNumber,
        fiscalDate: new Date().toISOString().split('T')[0]
      }, company || undefined);

      res.json(response);
    } catch (err: any) {
      console.error("ClearUnprocessedTransactions Error:", err);
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  // 11. DELETE /api/companies/:id/zimra/transactions/unprocessed/by-date - ClearUnprocessedTransactionsByDate
  app.delete("/api/companies/:id/zimra/transactions/unprocessed/by-date", requireAuthOrApiKey, apiLogger, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const fiscalDate = req.query.fiscalDate as string;
      const company = await storage.getCompany(companyId);

      if (!fiscalDate) {
        return res.status(400).json(formatRevMaxResponse("0", "fiscalDate parameter is required", {}, company || undefined));
      }

      // Safety check: don't clear today's transactions
      const today = new Date().toISOString().split('T')[0];
      if (fiscalDate === today) {
        return res.status(400).json(formatRevMaxResponse("0", "Safety check failed - cannot clear today's transactions", {}, company || undefined));
      }

      const invoices = await storage.getInvoices(companyId);
      const targetDate = new Date(fiscalDate);

      const toClear = invoices.filter(inv => {
        if (!inv.issueDate) return false;
        const invDate = new Date(inv.issueDate);
        const sameDate = invDate.toISOString().split('T')[0] === targetDate.toISOString().split('T')[0];
        return sameDate && (inv.status === "draft" || !inv.syncedWithFdms);
      });

      // Soft delete by updating status
      let clearedCount = 0;
      for (const invoice of toClear) {
        await storage.updateInvoice(invoice.id, { status: "cancelled" });
        clearedCount++;
      }

      const response = formatRevMaxResponse("1", "Successfully cleared unprocessed transactions", {
        clearedCount,
        fiscalDayNumber: "",
        fiscalDate
      }, company || undefined);

      res.json(response);
    } catch (err: any) {
      console.error("ClearUnprocessedTransactionsByDate Error:", err);
      const company = await storage.getCompany(Number(req.params.id));
      res.status(500).json(formatRevMaxResponse("0", `Error: ${err.message}`, {}, company || undefined));
    }
  });

  // 12. POST /api/companies/:id/zimra/config/reset - Reset Device Counters
  app.post("/api/companies/:id/zimra/config/reset", requireSystemAdmin, async (req, res) => {
    try {
      if (process.env.ALLOW_FDMS_COUNTER_RESET !== "1") {
        return res.status(403).json({
          message: "Manual FDMS counter edits are disabled. Use audited resync or repair tooling instead.",
        });
      }

      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const { globalNumber, dailyCounter, previousHash } = req.body;
      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      const branchId = getBranchId(req);
      const branch = branchId ? await storage.getBranch(branchId) : null;
      const isBranchScoped = branch && branch.companyId === companyId && hasDedicatedBranchFiscalDevice(branch);

      const updateData: any = {};
      if (globalNumber !== undefined) updateData.lastReceiptGlobalNo = Number(globalNumber);
      if (dailyCounter !== undefined) updateData.dailyReceiptCount = Number(dailyCounter);
      if (previousHash !== undefined) updateData.lastFiscalHash = previousHash === "" ? null : previousHash;

      if (isBranchScoped) {
        await storage.updateBranch(branch.id, updateData);
      } else {
        await storage.updateCompany(companyId, updateData);
      }

      res.json({ message: "Counters reset successfully", updated: updateData });
    } catch (err: any) {
      console.error("Reset Counters Error:", err);
      res.status(500).json({ message: "Failed to reset counters" });
    }
  });

  // ==========================================
  // End of RevMax/ZIMRA API Endpoints
  // ==========================================

  // Customer Routes
  app.get(api.customers.list.path, requireCompanyAuth, async (req, res) => {
    try {
      const customers = await storage.getCustomers(Number(req.params.companyId));
      res.json(customers);
    } catch (err: any) {
      console.error("List Customers Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list customers" });
    }
  });

  app.get('/api/companies/:companyId/customers/:customerId', requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const customerId = parseInt(req.params.customerId);
      const customers = await storage.getCustomers(companyId);
      const customer = customers.find(c => c.id === customerId);
      if (!customer) return res.status(404).json({ error: 'Customer not found' });
      res.json(customer);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Any till may add or correct a customer. How much they may owe is a separate decision,
  // and the form always sends these fields, so only a changed value needs the permission.
  const requireCreditTermsAccess = async (req: any, res: any, companyId: number, input: any, current: any = {}) => {
    const changed = ["creditLimit", "creditDays", "openingBalance"].some((field) =>
      input[field] !== undefined && Number(input[field] || 0) !== Number(current[field] || 0));
    if (!changed || await userHasAnyPermission(req.user.id, companyId, PERMISSION_SETS.customerCredit, !!req.user.isSuperAdmin)) return true;
    res.status(403).json({ message: "Changing credit limits, terms or opening balances needs the Customers permission." });
    return false;
  };

  app.post(api.customers.create.path, requireCompanyAuth, async (req, res) => {
    try {
      const input = api.customers.create.input.parse(req.body);
      if (!(await requireCreditTermsAccess(req, res, Number(req.params.companyId), input))) return;
      const customer = await storage.createCustomer({
        ...input,
        companyId: Number(req.params.companyId)
      });
      res.status(201).json(customer);
    } catch (err: any) {
      let msg = err.message;
      if (err.errors && err.errors.length > 0) {
        msg = err.errors.map((e: any) => e.message).join(", ");
      }
      console.error('Customer create validation error:', msg);
      res.status(400).json({ error: msg });
    }
  });

  app.patch(api.customers.update.path, requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select({
        companyId: customers.companyId, creditLimit: customers.creditLimit,
        creditDays: customers.creditDays, openingBalance: customers.openingBalance,
      }).from(customers).where(eq(customers.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Customer not found" });
      if (!(await checkCompanyAccess(storage, req.user, existing.companyId))) return res.status(403).json({ message: "Forbidden" });
      const input = api.customers.update.input.parse(req.body);
      const { companyId: _ignoreCompanyId, ...safeInput } = input as any;
      if (!(await requireCreditTermsAccess(req, res, existing.companyId, safeInput, existing))) return;
      const updated = await storage.updateCustomer(id, safeInput);
      if (!updated) return res.status(404).json({ message: "Customer not found" });
      res.json(updated);
    } catch (err) {
      console.error("Update Customer Error:", err);
      res.status(500).json({ message: "Failed to update customer" });
    }
  });

  // Supplier Routes
  app.get("/api/companies/:companyId/suppliers", requireAuthOrApiKey, async (req, res) => {
    try {
      const suppliers = await storage.getSuppliers(Number(req.params.companyId));
      res.json(suppliers);
    } catch (err: any) {
      console.error("List Suppliers Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list suppliers" });
    }
  });

  app.post("/api/companies/:companyId/suppliers", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const input = insertSupplierSchema.parse(req.body);
      const gate = await requireApprovalOrContinue({
        userId: (req as any).user!.id,
        companyId,
        isSuperAdmin: !!(req as any).user?.isSuperAdmin,
        type: APPROVAL_TYPES.SUPPLIER_REGISTRATION,
        title: `Approve supplier registration: ${(input as any).name || "New supplier"}`,
        description: "A new supplier must be approved before it can be used on purchase orders.",
        payload: { supplierData: input },
        referenceType: "supplier_registration",
      });
      if (gate.requiresApproval) {
        return res.status(202).json({ message: "Supplier registration submitted for approval", approval: gate.request });
      }

      const supplier = await storage.createSupplier({
        ...input,
        companyId
      },(req.user as any).id);
      res.status(201).json(supplier);
    } catch (err: any) {
      console.error("Create Supplier Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(err.statusCode || 500).json({ message: err.message || "Failed to create supplier" });
    }
  });

  app.patch("/api/suppliers/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await storage.getSupplier(id);
      if (!existing) return res.status(404).json({ message: "Supplier not found" });
      const hasAccess = await checkCompanyAccess(storage, req.user, existing.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
      if(!(await requireAccountingPermission(req,res,existing.companyId,"purchasing.supplier.create"))) return;
      const data = insertSupplierSchema.omit({ companyId: true }).partial().parse(req.body);
      const updated = await storage.updateSupplier(id, data,(req.user as any).id);
      res.json(updated);
    } catch (err: any) {
      console.error("Update Supplier Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to update supplier" });
    }
  });

  app.get("/api/companies/:companyId/purchase-orders", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const branchId = getBranchId(req);
      
      const filters = [eq(purchaseOrders.companyId, companyId)];
      if (branchId) {
        filters.push(eq(purchaseOrders.branchId, branchId));
      }

      const rows = await db
        .select({
          id: purchaseOrders.id,
          companyId: purchaseOrders.companyId,
          supplierId: purchaseOrders.supplierId,
          supplierName: suppliers.name,
          branchId: purchaseOrders.branchId,
          branchName: branches.name,
          poNumber: purchaseOrders.poNumber,
          status: purchaseOrders.status,
          expectedDate: purchaseOrders.expectedDate,
          shipTo: purchaseOrders.shipTo,
          notes: purchaseOrders.notes,
          createdAt: purchaseOrders.createdAt,
          updatedAt: purchaseOrders.updatedAt,
          itemId: purchaseOrderItems.id,
          productId: purchaseOrderItems.productId,
          productName: products.name,
          productOriginalLanguageName: products.originalLanguageName,
          productSku: products.sku,
          description: purchaseOrderItems.description,
          accountCode: purchaseOrderItems.accountCode,
          quantity: purchaseOrderItems.quantity,
          unitCost: purchaseOrderItems.unitCost,
          itemNotes: purchaseOrderItems.notes,
        })
        .from(purchaseOrders)
        .leftJoin(purchaseOrderItems, eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id))
        .leftJoin(products, eq(products.id, purchaseOrderItems.productId))
        .leftJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
        .leftJoin(branches, eq(branches.id, purchaseOrders.branchId))
        .where(and(...filters))
        .orderBy(desc(purchaseOrders.createdAt), asc(purchaseOrderItems.id));

      // 1. Fetch confirmed GDN items for all company POs to compute received quantity
      const gdnItems = await db
        .select({
          purchaseOrderId: goodsDeliveryNotes.purchaseOrderId,
          productId: goodsDeliveryNoteItems.productId,
          description: goodsDeliveryNoteItems.description,
          quantityReceived: goodsDeliveryNoteItems.quantityReceived,
        })
        .from(goodsDeliveryNoteItems)
        .innerJoin(goodsDeliveryNotes, eq(goodsDeliveryNotes.id, goodsDeliveryNoteItems.gdnId))
        .where(
          and(
            eq(goodsDeliveryNotes.companyId, companyId),
            eq(goodsDeliveryNotes.status, "CONFIRMED"),
            sql`${goodsDeliveryNotes.purchaseOrderId} IS NOT NULL`
          )
        );

      // Map: poId -> Map: (productId/description) -> quantityReceived
      const receivedQuantities = new Map<number, Map<string, number>>();
      for (const gi of gdnItems) {
        const poId = gi.purchaseOrderId;
        if (!poId) continue;
        if (!receivedQuantities.has(poId)) {
          receivedQuantities.set(poId, new Map());
        }
        const key = gi.productId ? `p-${gi.productId}` : `d-${gi.description || ""}`;
        const map = receivedQuantities.get(poId)!;
        const current = map.get(key) || 0;
        map.set(key, current + Number(gi.quantityReceived || 0));
      }

      // 2. Fetch linked GRVs
      const grvsList = await db
        .select({
          id: goodsDeliveryNotes.id,
          purchaseOrderId: goodsDeliveryNotes.purchaseOrderId,
          confirmedGrvNumber: goodsDeliveryNotes.confirmedGrvNumber,
          gdnNumber: goodsDeliveryNotes.gdnNumber,
          status: goodsDeliveryNotes.status,
        })
        .from(goodsDeliveryNotes)
        .where(
          and(
            eq(goodsDeliveryNotes.companyId, companyId),
            sql`${goodsDeliveryNotes.purchaseOrderId} IS NOT NULL`
          )
        );

      const poGrvsMap = new Map<number, any[]>();
      for (const g of grvsList) {
        const poId = g.purchaseOrderId;
        if (!poId) continue;
        if (!poGrvsMap.has(poId)) poGrvsMap.set(poId, []);
        poGrvsMap.get(poId)!.push({
          id: g.id,
          grvNumber: g.confirmedGrvNumber,
          gdnNumber: g.gdnNumber,
          status: g.status,
        });
      }

      // 3. Fetch linked Bills (supplier invoices)
      const billsList = await db
        .select({
          id: supplierInvoices.id,
          purchaseOrderId: supplierInvoices.purchaseOrderId,
          invoiceNumber: supplierInvoices.invoiceNumber,
          status: supplierInvoices.status,
        })
        .from(supplierInvoices)
        .where(
          and(
            eq(supplierInvoices.companyId, companyId),
            sql`${supplierInvoices.purchaseOrderId} IS NOT NULL`
          )
        );

      const poBillsMap = new Map<number, any[]>();
      for (const b of billsList) {
        const poId = b.purchaseOrderId;
        if (!poId) continue;
        if (!poBillsMap.has(poId)) poBillsMap.set(poId, []);
        poBillsMap.get(poId)!.push({
          id: b.id,
          invoiceNumber: b.invoiceNumber,
          status: b.status,
        });
      }

      // 4. Fetch linked approval requests
      const approvalList = await db
        .select({
          id: approvalRequests.id,
          referenceId: approvalRequests.referenceId,
          status: approvalRequests.status,
          reviewedBy: approvalRequests.reviewedBy,
          reviewerName: users.name,
        })
        .from(approvalRequests)
        .leftJoin(users, eq(users.id, approvalRequests.reviewedBy))
        .where(
          and(
            eq(approvalRequests.companyId, companyId),
            eq(approvalRequests.referenceType, "purchase_order")
          )
        );

      const poApprovalMap = new Map<number, any>();
      for (const appReq of approvalList) {
        const poId = Number(appReq.referenceId);
        if (!poId) continue;
        poApprovalMap.set(poId, {
          id: appReq.id,
          status: appReq.status,
          reviewerName: appReq.reviewerName,
        });
      }

      const grouped = new Map<number, any>();
      for (const row of rows) {
        if (!grouped.has(row.id)) {
          grouped.set(row.id, {
            id: row.id,
            companyId: row.companyId,
            supplierId: row.supplierId,
            supplierName: row.supplierName,
            branchId: row.branchId,
            branchName: row.branchName,
            poNumber: row.poNumber,
            status: row.status,
            expectedDate: row.expectedDate,
            shipTo: row.shipTo,
            notes: row.notes,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            items: [],
            lineCount: 0,
            totalCost: 0,
            grvs: poGrvsMap.get(row.id) || [],
            bills: poBillsMap.get(row.id) || [],
            approval: poApprovalMap.get(row.id) || null,
          });
        }
        if (row.itemId) {
          const po = grouped.get(row.id);
          const quantity = Number(row.quantity || 0);
          const unitCost = Number(row.unitCost || 0);
          const key = row.productId ? `p-${row.productId}` : `d-${row.description || ""}`;
          const qtyReceived = (receivedQuantities.get(row.id)?.get(key)) || 0;

          po.items.push({
            id: row.itemId,
            productId: row.productId,
            productName: row.productName,
            productSku: row.productSku,
            description: row.description,
            accountCode: row.accountCode,
            quantity,
            unitCost,
            quantityReceived: qtyReceived,
            notes: row.itemNotes,
          });
          po.lineCount += 1;
          po.totalCost += quantity * unitCost;
        }
      }

      res.json(Array.from(grouped.values()));
    } catch (err: any) {
      console.error("Get Purchase Orders Error:", err);
      res.status(500).json({ message: "Failed to fetch purchase orders" });
    }
  });

  app.post("/api/companies/:companyId/purchase-orders", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const payload = z.object({
        supplierId: z.coerce.number().int().positive(),
        branchId: z.coerce.number().int().positive().optional().nullable(),
        departmentId: z.coerce.number().int().positive().optional().nullable(),
        costCenterId: z.coerce.number().int().positive().optional().nullable(),
        locationId: z.coerce.number().int().positive().optional().nullable(),
        poNumber: z.string().trim().optional(),
        status: z.enum(["DRAFT", "SENT"]).optional(),
        expectedDate: z.string().optional().nullable(),
        shipTo: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
        currency: z.string().default("USD"),
        taxInclusive: z.boolean().default(false),
        items: z.array(z.object({
          productId: z.coerce.number().int().positive().optional().nullable(),
          description: z.string().optional().nullable(),
          accountCode: z.string().optional().nullable(),
          quantity: z.coerce.number().positive(),
          unitCost: z.coerce.number().nonnegative(),
          taxTypeId: z.coerce.number().int().positive().optional().nullable(),
          taxRate: z.coerce.number().nonnegative().optional().default(0),
          taxAmount: z.coerce.number().nonnegative().optional().default(0),
          isRecoverable: z.boolean().default(true),
          notes: z.string().optional().nullable(),
        })).min(1),
      }).parse(req.body);

      const poNumber = payload.poNumber?.trim() || `PO-${format(new Date(), "yyyyMMdd-HHmmss")}`;
      const orderAmount = purchaseOrderApprovalTotal(payload.items, payload.taxInclusive);
      const analytics = await requireDepartmentalDimensions(companyId, payload);
      if (analytics) {
        payload.departmentId = analytics.departmentId;
        payload.costCenterId = analytics.costCenterId;
      }
      const gate = await requireApprovalOrContinue({
        userId: (req as any).user!.id,
        companyId,
        isSuperAdmin: !!(req as any).user?.isSuperAdmin,
        type: APPROVAL_TYPES.PURCHASE_ORDER,
        amount: orderAmount,
        title: `Approve purchase order ${poNumber}`,
        description: "Purchase orders above the approved authority must be authorised before being sent.",
        payload: {
          purchaseOrderData: {
            ...payload,
            poNumber,
            total: orderAmount,
            items: undefined,
            expectedDate: payload.expectedDate ? new Date(payload.expectedDate).toISOString() : null,
          },
          items: payload.items.map(item => ({
            ...item,
            quantity: item.quantity.toFixed(2),
            unitCost: item.unitCost.toFixed(2),
            taxRate: item.taxRate.toFixed(2),
            taxAmount: Math.max(item.taxAmount, Number(calculatePurchaseOrderLineTax(item, payload.taxInclusive))).toFixed(2),
          })),
        },
        referenceType: "purchase_order",
      });
      if (gate.requiresApproval) {
        return res.status(202).json({ message: "Purchase order submitted for approval", approval: gate.request });
      }

      const order = await db.transaction(async (tx) => {
        const [created] = await tx.insert(purchaseOrders).values(insertPurchaseOrderSchema.parse({
          companyId,
          supplierId: payload.supplierId,
          branchId: payload.branchId || null,
          departmentId: payload.departmentId || null,
          costCenterId: payload.costCenterId || null,
          locationId: payload.locationId || null,
          poNumber,
          status: payload.status || "DRAFT",
          expectedDate: payload.expectedDate ? new Date(payload.expectedDate) : null,
          shipTo: payload.shipTo || null,
          notes: payload.notes || null,
          currency: payload.currency,
          taxInclusive: payload.taxInclusive,
          createdBy: (req.user as any)?.id,
        })).returning();

        await tx.insert(purchaseOrderItems).values(payload.items.map((item) =>
          insertPurchaseOrderItemSchema.parse({
            purchaseOrderId: created.id,
            productId: item.productId || null,
            description: item.description || null,
            accountCode: item.accountCode || null,
            quantity: item.quantity.toFixed(2),
            unitCost: item.unitCost.toFixed(2),
            taxTypeId: item.taxTypeId || null,
            taxRate: item.taxRate.toFixed(2),
            taxAmount: Math.max(item.taxAmount, Number(calculatePurchaseOrderLineTax(item, payload.taxInclusive))).toFixed(2),
            isRecoverable: item.isRecoverable,
            notes: item.notes || null,
          })
        ));

        return created;
      });

      res.status(201).json(order);
    } catch (err: any) {
      console.error("Create Purchase Order Error:", err);
      const duplicate = String(err?.message || "").includes("purchase_orders_company_po_number_idx");
      res.status(err.statusCode || 400).json({ message: duplicate ? "Purchase order number already exists" : err.message });
    }
  });

  app.post("/api/purchase-orders/:id/create-gdn", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [order] = await db
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, id))
        .limit(1);

      if (!order) return res.status(404).json({ message: "Purchase order not found" });
      if (!(await assertRowCompanyAccess(req, res, order.companyId))) return;
      if (order.status === "CANCELLED") {
        return res.status(409).json({ message: "Cancelled purchase orders cannot be received." });
      }
      const result = await db.transaction(async tx => {
        // Serialize competing conversions before reading open drafts and remaining quantities.
        const [locked] = await tx.select().from(purchaseOrders)
          .where(and(eq(purchaseOrders.id,id),eq(purchaseOrders.companyId,order.companyId))).for("update");
        if (!locked) throw new Error("Purchase order no longer available");
        await assertPurchaseOrderAvailable(tx, order.companyId, id);

        const [existing] = await tx
          .select()
          .from(goodsDeliveryNotes)
          .where(and(
            eq(goodsDeliveryNotes.purchaseOrderId, id),
            eq(goodsDeliveryNotes.companyId,order.companyId),
          ))
          .orderBy(desc(goodsDeliveryNotes.id))
          .limit(1);

        if (existing?.status === "DRAFT") {
          return {created:false,gdn:existing};
        }

        const allOrderItems = await tx
          .select()
          .from(purchaseOrderItems)
          .where(eq(purchaseOrderItems.purchaseOrderId, id))
          .orderBy(asc(purchaseOrderItems.id));

        const orderItems = allOrderItems.map(line=>({...line,
          quantity:(Number(line.quantity)-Number(line.quantityReceived || 0)).toFixed(4)
        })).filter(line=>Number(line.quantity)>0);
        if (!orderItems.length) {
          throw new Error("Purchase order has no items to receive.");
        }
        await assertReceiptWithinPurchaseOrder(tx, order.companyId, id, orderItems);

        const [gdn] = await tx.insert(goodsDeliveryNotes).values({
          companyId: locked.companyId,
          supplierId: locked.supplierId,
          purchaseOrderId: locked.id,
          gdnNumber: `GRV-DRAFT-${locked.poNumber}${existing ? '-' + existing.id : ''}`,
          status: "DRAFT",
          notes: `Created from PO ${locked.poNumber}`,
          currency: locked.currency || "USD",
          createdBy: (req.user as any)?.id || null,
        }).returning();

        await tx.insert(goodsDeliveryNoteItems).values(orderItems.map((item) => ({
          gdnId: gdn.id,
          productId: item.productId,
          accountCode: item.accountCode,
          description: item.description,
          quantityReceived: item.quantity,
          unitCost: item.unitCost,
          notes: item.notes || null,
        })));

        return {created:true,gdn};
      });
      res.status(result.created ? 201 : 200).json({
        message: result.created ? "Draft GRV created from purchase order." : "A receiving document already exists for this purchase order.",
        gdn:result.gdn,
      });
    } catch (err: any) {
      const duplicate = String(err?.message || "").includes("goods_delivery_notes_company_gdn_number_idx");
      res.status(duplicate ? 409 : 400).json({
        message: duplicate
          ? "A receiving document with this number already exists."
          : err.message || "Failed to create receiving document",
      });
    }
  });

  const canManagePurchaseOrder = async (req: express.Request, companyId: number) => {
    const actor = req.user as any;
    if (!actor?.id) return false;
    return await userHasPermission(actor.id, companyId, "purchasing.po.request", !!actor.isSuperAdmin) ||
      await userHasPermission(actor.id, companyId, "purchasing.po.approve.direct", !!actor.isSuperAdmin);
  };

  const findActivePurchaseOrderApproval = async (
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    companyId: number,
    id: number,
  ) => {
    const [request] = await tx.select().from(approvalRequests).where(and(
      eq(approvalRequests.companyId, companyId),
      eq(approvalRequests.type, APPROVAL_TYPES.PURCHASE_ORDER),
      eq(approvalRequests.referenceType, "purchase_order"),
      eq(approvalRequests.referenceId, String(id)),
      inArray(approvalRequests.status, ["pending", "processing"]),
    )).limit(1);
    return request;
  };

  app.patch("/api/purchase-orders/:id/status", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { status } = z.object({ status: z.enum(["DRAFT", "SENT", "RECEIVED", "CANCELLED"]) }).parse(req.body);
      const [existing] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Purchase order not found" });
      if (!(await assertRowCompanyAccess(req, res, existing.companyId))) return;
      if (!(await canManagePurchaseOrder(req, existing.companyId))) {
        return res.status(403).json({ message: "You do not have permission to change purchase orders" });
      }
      const actor = req.user as any;
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(purchaseOrders)
          .where(and(eq(purchaseOrders.id, id), eq(purchaseOrders.companyId, existing.companyId))).for("update");
        if (!order) return { statusCode: 404, body: { message: "Purchase order not found" } };
        if (order.status === status) return { statusCode: 200, body: order };
        if (status === "RECEIVED" || !["DRAFT", "SENT"].includes(order.status)) {
          return { statusCode: 409, body: { message: "Use the receiving workflow to receive a purchase order" } };
        }
        const pending = await findActivePurchaseOrderApproval(tx, order.companyId, id);
        if (pending) return status === "SENT"
          ? { statusCode: 202, body: { message: "Purchase order already awaits approval", approval: pending } }
          : { statusCode: 409, body: { message: "Purchase order is awaiting approval" } };
        await assertPurchaseOrderEditable(tx, order.companyId, id);
        if (status === "SENT") {
          const items = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, id));
          const total = purchaseOrderApprovalTotal(items, !!order.taxInclusive);
          const gate = await requireApprovalOrContinue({
            userId: actor.id,
            companyId: order.companyId,
            isSuperAdmin: !!actor.isSuperAdmin,
            type: APPROVAL_TYPES.PURCHASE_ORDER,
            amount: total,
            title: "Send purchase order " + order.poNumber,
            payload: { referenceId: String(id), total },
            referenceType: "purchase_order",
            referenceId: String(id),
          });
          if (gate.requiresApproval) {
            return { statusCode: 202, body: { message: "Purchase order submitted for approval", approval: gate.request } };
          }
        }
        const [updated] = await tx.update(purchaseOrders).set({ status, updatedAt: new Date() })
          .where(and(eq(purchaseOrders.id, id), eq(purchaseOrders.companyId, order.companyId))).returning();
        return { statusCode: 200, body: updated };
      });
      res.status(result.statusCode).json(result.body);
    } catch (err: any) {
      console.error("Update Purchase Order Status Error:", err);
      res.status(err.statusCode || 400).json({ message: err.message });
    }
  });

  app.patch("/api/purchase-orders/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const payload = z.object({
        supplierId: z.coerce.number().int().positive().optional(),
        branchId: z.coerce.number().int().positive().optional().nullable(),
        departmentId: z.coerce.number().int().positive().optional().nullable(),
        costCenterId: z.coerce.number().int().positive().optional().nullable(),
        expectedDate: z.string().optional().nullable(),
        shipTo: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
        currency: z.string().optional(),
        taxInclusive: z.boolean().optional(),
        items: z.array(z.object({
          productId: z.coerce.number().int().positive().optional().nullable(),
          description: z.string().optional().nullable(),
          accountCode: z.string().optional().nullable(),
          quantity: z.coerce.number().positive(),
          unitCost: z.coerce.number().nonnegative(),
          taxTypeId: z.coerce.number().int().positive().optional().nullable(),
          taxRate: z.coerce.number().nonnegative().default(0),
          taxAmount: z.coerce.number().nonnegative().default(0),
          isRecoverable: z.boolean().default(true),
          notes: z.string().optional().nullable(),
        })).min(1).optional(),
      }).parse(req.body);

      const [existing] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Purchase order not found" });
      if (!(await assertRowCompanyAccess(req, res, existing.companyId))) return;
      if (!(await canManagePurchaseOrder(req, existing.companyId))) {
        return res.status(403).json({ message: "You do not have permission to edit purchase orders" });
      }
      const analytics = await requireDepartmentalDimensions(existing.companyId, {
        departmentId: payload.departmentId ?? (existing as any).departmentId,
        costCenterId: payload.costCenterId ?? (existing as any).costCenterId,
      });
      if (analytics) {
        payload.departmentId = analytics.departmentId;
        payload.costCenterId = analytics.costCenterId;
      }

      const updated = await db.transaction(async (tx) => {
        const [current] = await tx.select().from(purchaseOrders)
          .where(and(eq(purchaseOrders.id, id), eq(purchaseOrders.companyId, existing.companyId))).for("update");
        if (!current || current.status !== "DRAFT" || await findActivePurchaseOrderApproval(tx, existing.companyId, id)) {
          throw Object.assign(new Error("Only draft purchase orders without a pending approval can be edited"), { statusCode: 409 });
        }
        await assertPurchaseOrderEditable(tx, existing.companyId, id);
        const taxInclusive = payload.taxInclusive ?? !!current.taxInclusive;
        const [po] = await tx.update(purchaseOrders).set({
          supplierId: payload.supplierId ?? current.supplierId,
          branchId: payload.branchId !== undefined ? payload.branchId : current.branchId,
          departmentId: analytics ? analytics.departmentId : current.departmentId ?? null,
          costCenterId: analytics ? analytics.costCenterId : current.costCenterId ?? null,
          expectedDate: payload.expectedDate !== undefined
            ? (payload.expectedDate ? new Date(payload.expectedDate) : null)
            : current.expectedDate,
          shipTo: payload.shipTo !== undefined ? payload.shipTo : current.shipTo,
          notes: payload.notes !== undefined ? payload.notes : current.notes,
          currency: payload.currency !== undefined ? payload.currency : current.currency,
          taxInclusive,
          updatedAt: new Date(),
        }).where(eq(purchaseOrders.id, id)).returning();

        if (payload.items && payload.items.length > 0) {
          await tx.delete(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, id));
          await tx.insert(purchaseOrderItems).values(payload.items.map((item) => ({
            purchaseOrderId: id,
            productId: item.productId || null,
            description: item.description || null,
            accountCode: item.accountCode || null,
            quantity: item.quantity.toFixed(2),
            unitCost: item.unitCost.toFixed(2),
            taxTypeId: item.taxTypeId ?? null,
            taxRate: item.taxRate.toFixed(2),
            taxAmount: Math.max(item.taxAmount, Number(calculatePurchaseOrderLineTax(item, taxInclusive))).toFixed(2),
            isRecoverable: item.isRecoverable,
            notes: item.notes || null,
          })));
        }

        return po;
      });

      res.json(updated);
    } catch (err: any) {
      console.error("Edit Purchase Order Error:", err);
      res.status(err.statusCode || 400).json({ message: err.message });
    }
  });



  app.get("/api/companies/:companyId/purchase-returns", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!(await assertRowCompanyAccess(req,res,companyId))) return;
      const rows = await db
        .select({
          id: purchaseReturns.id,
          companyId: purchaseReturns.companyId,
          supplierId: purchaseReturns.supplierId,
          supplierName: suppliers.name,
          branchId: purchaseReturns.branchId,
          branchName: branches.name,
          purchaseOrderId: purchaseReturns.purchaseOrderId,
          goodsDeliveryNoteId: purchaseReturns.goodsDeliveryNoteId,
          gdnNumber: goodsDeliveryNotes.gdnNumber,
          returnNumber: purchaseReturns.returnNumber,
          createdBy: purchaseReturns.createdBy,
          status: purchaseReturns.status,
          reason: purchaseReturns.reason,
          notes: purchaseReturns.notes,
          createdAt: purchaseReturns.createdAt,
          updatedAt: purchaseReturns.updatedAt,
          itemId: purchaseReturnItems.id,
          productId: purchaseReturnItems.productId,
          productName: products.name,
          productSku: products.sku,
          quantity: purchaseReturnItems.quantity,
          unitCost: purchaseReturnItems.unitCost,
          itemReason: purchaseReturnItems.reason,
          itemNotes: purchaseReturnItems.notes,
          creditNoteId: supplierInvoices.id,
          creditNoteNumber: supplierInvoices.invoiceNumber,
        })
        .from(purchaseReturns)
        .leftJoin(purchaseReturnItems, eq(purchaseReturnItems.purchaseReturnId, purchaseReturns.id))
        .leftJoin(products, eq(products.id, purchaseReturnItems.productId))
        .leftJoin(suppliers, eq(suppliers.id, purchaseReturns.supplierId))
        .leftJoin(branches, eq(branches.id, purchaseReturns.branchId))
        .leftJoin(goodsDeliveryNotes, eq(goodsDeliveryNotes.id, purchaseReturns.goodsDeliveryNoteId))
        .leftJoin(supplierInvoices, and(
          eq(supplierInvoices.invoiceNumber, sql`CONCAT('CN-PR-', ${purchaseReturns.returnNumber})`),
          eq(supplierInvoices.companyId, companyId)
        ))
        .where(eq(purchaseReturns.companyId, companyId))
        .orderBy(desc(purchaseReturns.createdAt), asc(purchaseReturnItems.id));

      const grouped = new Map<number, any>();
      for (const row of rows) {
        if (!grouped.has(row.id)) {
          grouped.set(row.id, {
            id: row.id,
            companyId: row.companyId,
            supplierId: row.supplierId,
            supplierName: row.supplierName,
            branchId: row.branchId,
            branchName: row.branchName,
            purchaseOrderId: row.purchaseOrderId,
            goodsDeliveryNoteId: row.goodsDeliveryNoteId,
            gdnNumber: row.gdnNumber,
            returnNumber: row.returnNumber,
            createdBy: row.createdBy,
            status: row.status,
            reason: row.reason,
            notes: row.notes,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            creditNoteId: row.creditNoteId,
            creditNoteNumber: row.creditNoteNumber,
            items: [],
            lineCount: 0,
            totalCost: 0,
          });
        }
        if (row.itemId) {
          const ret = grouped.get(row.id);
          const quantity = Number(row.quantity || 0);
          const unitCost = Number(row.unitCost || 0);
          ret.items.push({
            id: row.itemId,
            productId: row.productId,
            productName: row.productName,
            productSku: row.productSku,
            quantity,
            unitCost,
            reason: row.itemReason,
            notes: row.itemNotes,
          });
          ret.lineCount += 1;
          ret.totalCost += quantity * unitCost;
        }
      }

      res.json(Array.from(grouped.values()));
    } catch (err: any) {
      console.error("Get Purchase Returns Error:", err);
      res.status(500).json({ message: "Failed to fetch purchase returns" });
    }
  });

  app.post("/api/companies/:companyId/purchase-returns", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!(await requireAccountingPermission(req,res,companyId,"purchasing.po.request"))) return;
      const payload = z.object({
        supplierId: z.coerce.number().int().positive(),
        branchId: z.coerce.number().int().positive().optional().nullable(),
        purchaseOrderId: z.coerce.number().int().positive().optional().nullable(),
        goodsDeliveryNoteId: z.coerce.number().int().positive().optional().nullable(),
        returnNumber: z.string().trim().optional(),
        status: z.enum(["DRAFT", "APPROVED", "SHIPPED", "COMPLETED", "CANCELLED"]).optional(),
        reason: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
        items: z.array(z.object({
          productId: z.coerce.number().int().positive().optional().nullable(),
          quantity: z.coerce.number().positive(),
          unitCost: z.coerce.number().nonnegative(),
          reason: z.string().optional().nullable(),
          notes: z.string().optional().nullable(),
        })).min(1),
      }).parse(req.body);

      if (!(await assertRowCompanyAccess(req,res,companyId))) return;
      if (!payload.goodsDeliveryNoteId || payload.items.some(i=>!i.productId)) {
        return res.status(400).json({message:"Select a confirmed receipt and its stock items"});
      }
      const returnNumber = payload.returnNumber?.trim() || `PR-${format(new Date(), "yyyyMMdd-HHmmss")}`;
      const returnDoc = await db.transaction(async (tx) => {
        // Validate against original GRV if provided
        if (payload.goodsDeliveryNoteId) {
          const [receipt] = await tx.select().from(goodsDeliveryNotes).where(and(
            eq(goodsDeliveryNotes.id, payload.goodsDeliveryNoteId), eq(goodsDeliveryNotes.companyId, companyId),
            eq(goodsDeliveryNotes.supplierId, payload.supplierId)
          )).for("update");
          if (!receipt || receipt.status !== "CONFIRMED") throw new Error("Select a confirmed receipt for this supplier");
          const grvItems = await tx.select().from(goodsDeliveryNoteItems).where(eq(goodsDeliveryNoteItems.gdnId, payload.goodsDeliveryNoteId)).for("update");
          
          // Get other returns for the same GRV
          const otherReturns = await tx.select({
            productId: purchaseReturnItems.productId,
            quantity: purchaseReturnItems.quantity,
          })
          .from(purchaseReturns)
          .innerJoin(purchaseReturnItems, eq(purchaseReturnItems.purchaseReturnId, purchaseReturns.id))
          .where(and(
            eq(purchaseReturns.goodsDeliveryNoteId, payload.goodsDeliveryNoteId),
            ne(purchaseReturns.status, "CANCELLED")
          ));

          const returnedMap: Record<number, number> = {};
          for (const ret of otherReturns) {
            if (ret.productId) {
              returnedMap[ret.productId] = (returnedMap[ret.productId] || 0) + Number(ret.quantity);
            }
          }

          for (const item of payload.items) {
            if (!item.productId) continue;
            const grvItem = grvItems.find((gi) => gi.productId === item.productId);
            if (!grvItem) {
              throw new Error(`Product is not part of the selected GRV.`);
            }
            if (grvItem.unitCost == null || Number(grvItem.unitCost) !== Number(item.unitCost)) {
              throw new Error("Return cost must match the original receipt");
            }
            const grvReceivedQty = grvItems.filter(g=>g.productId===item.productId && Number(g.unitCost)===Number(item.unitCost))
              .reduce((sum,g)=>sum+Number(g.quantityAccepted ?? g.quantityReceived ?? 0),0);
            const alreadyReturned = returnedMap[item.productId] || 0;
            const currentReturnQty = Number(item.quantity);
            returnedMap[item.productId] = alreadyReturned + currentReturnQty;

            if (currentReturnQty + alreadyReturned > grvReceivedQty) {
              throw new Error(`Cannot return ${currentReturnQty} units. Already returned: ${alreadyReturned}. Received: ${grvReceivedQty}.`);
            }
          }
        }

        const [created] = await tx.insert(purchaseReturns).values(insertPurchaseReturnSchema.parse({
          companyId,
          supplierId: payload.supplierId,
          branchId: payload.branchId || null,
          purchaseOrderId: payload.purchaseOrderId || null,
          goodsDeliveryNoteId: payload.goodsDeliveryNoteId || null,
          returnNumber,
          status: "DRAFT",
          reason: payload.reason || null,
          notes: payload.notes || null,
          createdBy: (req.user as any)?.id,
        })).returning();

        await tx.insert(purchaseReturnItems).values(payload.items.map((item) =>
          insertPurchaseReturnItemSchema.parse({
            purchaseReturnId: created.id,
            productId: item.productId || null,
            quantity: item.quantity.toFixed(2),
            unitCost: item.unitCost.toFixed(2),
            reason: item.reason || null,
            notes: item.notes || null,
          })
        ));

        return created;
      });

      res.status(201).json(returnDoc);
    } catch (err: any) {
      console.error("Create Purchase Return Error:", err);
      const duplicate = String(err?.message || "").includes("purchase_returns_company_return_number_idx");
      res.status(400).json({ message: duplicate ? "Return number already exists" : err.message });
    }
  });

  app.post("/api/purchase-returns/:id/reverse", requireAuth, async (req,res) => {
    try {
      const id=z.coerce.number().int().positive().parse(req.params.id);
      const {reason}=z.object({reason:z.string().trim().min(5).max(300),stockReceived:z.literal(true)}).parse(req.body);
      const [doc]=await db.select().from(purchaseReturns).where(eq(purchaseReturns.id,id));
      if(!doc) return res.status(404).json({message:"Purchase return not found"});
      if(!(await assertRowCompanyAccess(req,res,doc.companyId))) return;
      if(!(await requireAccountingPermission(req,res,doc.companyId,"accounting.journal.reverse"))) return;
      if(!(await requireAccountingPermission(req,res,doc.companyId,"purchasing.po.approve"))) return;
      const {reverseReturn}=await import("./lib/return-reversal.js");
      res.json(await reverseReturn(doc.companyId,id,(req.user as any).id,reason));
    } catch(error:any) {
      res.status(error instanceof z.ZodError?400:409).json({message:error.message});
    }
  });

  app.patch("/api/purchase-returns/:id/status", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { status } = z.object({
        status: z.enum(["DRAFT", "APPROVED", "SHIPPED", "COMPLETED", "CANCELLED"]),
      }).parse(req.body);

      const [existing] = await db.select().from(purchaseReturns).where(eq(purchaseReturns.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Purchase return not found" });
      if (!(await assertRowCompanyAccess(req, res, existing.companyId))) return;

      // Enforce status transition stages: DRAFT -> APPROVED -> SHIPPED -> COMPLETED
      const currentStatus = existing.status;
      const action = status==="SHIPPED" ? "stock.transfer" : status==="COMPLETED" ? "accounting.bills.post"
        : status==="APPROVED" || currentStatus==="APPROVED" ? "purchasing.po.approve" : "purchasing.po.request";
      if (!(await requireAccountingPermission(req,res,existing.companyId,action))) return;
      if (status === "APPROVED") {
        if (existing.createdBy === (req.user as any).id) return res.status(403).json({message:"A different user must approve this return"});
      }
      if (status === "CANCELLED" && !["DRAFT","APPROVED"].includes(currentStatus)) {
        return res.status(409).json({message:"Shipped or completed returns require a linked reversal"});
      }
      if (status !== "CANCELLED") {
        if (currentStatus === "DRAFT" && status !== "APPROVED") {
          return res.status(400).json({ message: "A draft purchase return must first be Approved." });
        }
        if (currentStatus === "APPROVED" && status !== "SHIPPED" && status !== "DRAFT") {
          return res.status(400).json({ message: "An approved purchase return can only be marked as Shipped or reverted to Draft." });
        }
        if (currentStatus === "SHIPPED" && status !== "COMPLETED") {
          return res.status(400).json({ message: "A shipped purchase return can only be marked as Completed." });
        }
        if (["COMPLETED", "CANCELLED"].includes(currentStatus)) {
          return res.status(400).json({ message: "Cannot change the status of a completed or cancelled return." });
        }
      }

      const updated = await db.transaction(async (tx) => {
        const [locked] = await tx.select().from(purchaseReturns).where(eq(purchaseReturns.id,id)).for("update");
        if (!locked || locked.status !== currentStatus || locked.updatedAt?.getTime()!==existing.updatedAt?.getTime()) throw new Error("Return status changed. Refresh and try again.");
        const [ret] = await tx.update(purchaseReturns)
          .set({ status, updatedAt: new Date() })
          .where(eq(purchaseReturns.id, id))
          .returning();

        if (status === "SHIPPED" && existing.status !== "SHIPPED") {
          // Fetch return lines
          const items = await tx.select().from(purchaseReturnItems).where(eq(purchaseReturnItems.purchaseReturnId, id));
          
          // Fetch products info
          const productIds = items.map((i) => i.productId).filter(Boolean) as number[];
          const productsInfo = productIds.length > 0
            ? await tx.select().from(products).where(inArray(products.id, productIds))
            : [];

          let subtotalAmount = 0;
          for (const item of items) {
            const qty = Number(item.quantity);
            const price = Number(item.unitCost);
            subtotalAmount += qty * price;
          }

          if (!items.length || items.some(i=>!i.productId || Number(i.unitCost)<=0 || Number(i.quantity)<=0 ||
            !productsInfo.some(p=>p.companyId===existing.companyId && p.id===i.productId))) throw new Error("Return requires priced stock belonging to this company");
          // Decrement physical stock on SHIPPED
          const { recordAdjustment } = await import("./lib/inventory.js");
          for (const item of items) {
            if (item.productId) {
              await recordAdjustment(existing.companyId, {
                productId: item.productId,
                quantity: -Number(item.quantity),
                type: "ADJUSTMENT",
                notes: `Purchase Return ${existing.returnNumber} shipping`,
                purchaseReturnId:id,returnCost:Number(item.unitCost),branchId:existing.branchId ?? undefined,
                userId: (req.user as any)?.id,
              }, tx);
            }
          }

          // Post Ledger Journal Entry for SHIPPED stage
          const { storage } = await import("./storage.js");
          const inventoryAccCode = await storage.getSystemAccountCode(existing.companyId, "inventoryAccountCode", tx);
          const grniAccountCode = await storage.getSystemAccountCode(existing.companyId, "grniAccountCode", tx);

          if (inventoryAccCode && grniAccountCode && subtotalAmount > 0) {
            const ledgerLines = [
              { accountCode: grniAccountCode, type: "DEBIT", amount: Number(subtotalAmount.toFixed(2)) },
              { accountCode: inventoryAccCode, type: "CREDIT", amount: Number(subtotalAmount.toFixed(2)) },
            ];

            await storage.postToLedger(existing.companyId, {
              entryDate: new Date(),
              description: `Purchase Return Shipped: ${existing.returnNumber}`,
              referenceType: "PurchaseReturn",
              referenceId: String(id),
              createdBy: (req.user as any)?.id,
              lines: ledgerLines as any,
            }, tx);
          }
        }

        if (status === "COMPLETED" && existing.status !== "COMPLETED") {
          // Fetch return lines
          const items = await tx.select().from(purchaseReturnItems).where(eq(purchaseReturnItems.purchaseReturnId, id));
          
          // Fetch products tax/cost info
          const productIds = items.map((i) => i.productId).filter(Boolean) as number[];
          const productsInfo = productIds.length > 0
            ? await tx.select().from(products).where(inArray(products.id, productIds))
            : [];

          let matchedInvoice = null;
          if (existing.goodsDeliveryNoteId || existing.purchaseOrderId) {
            const matches = await tx.select()
              .from(supplierInvoices)
              .where(and(
                existing.goodsDeliveryNoteId ? eq(supplierInvoices.referenceGdnId, existing.goodsDeliveryNoteId)
                  : eq(supplierInvoices.purchaseOrderId, existing.purchaseOrderId!),
                eq(supplierInvoices.supplierId,existing.supplierId),
                eq(supplierInvoices.transactionType,"Invoice"),
                eq(supplierInvoices.companyId, existing.companyId),
                sql`lower(${supplierInvoices.status}) not in ('draft','cancelled','void','rejected','pending_approval')`
              )).for("update");
            if(matches.length>1) throw new Error("Multiple bills match this receipt. Reconcile the split before generating a credit.");
            matchedInvoice = matches[0];
          }
          if(!matchedInvoice) throw new Error("Match the receipt to a posted supplier bill before generating a credit");
          if(Number(matchedInvoice.exchangeRate ?? 1)!==1 || matchedInvoice.currency!==baseCurrencyOf(await storage.getCompany(existing.companyId))) {
            throw new Error("Foreign currency return requires exchange rate reconciliation before credit");
          }
          const credited=await tx.select({line:supplierInvoiceItems}).from(supplierInvoiceItems)
            .innerJoin(supplierInvoices,eq(supplierInvoiceItems.supplierInvoiceId,supplierInvoices.id))
            .where(and(eq(supplierInvoices.companyId,existing.companyId),eq(supplierInvoices.referenceInvoiceId,matchedInvoice.id),
              eq(supplierInvoices.transactionType,"CreditNote"),ne(supplierInvoices.status,"cancelled")));
          const applied=new Map<number,{qty:number,tax:number}>();
          for(const {line} of credited) {
            if(!line.productId) continue;
            const used=applied.get(line.productId)??{qty:0,tax:0};
            applied.set(line.productId,{qty:used.qty+Number(line.quantity),tax:used.tax+Math.round(Number(line.taxAmount)*100)});
          }

          const originalLines = matchedInvoice ? await tx.select().from(supplierInvoiceItems)
            .where(eq(supplierInvoiceItems.supplierInvoiceId,matchedInvoice.id)) : [];
          const acceptedLines = existing.goodsDeliveryNoteId ? await tx.select().from(goodsDeliveryNoteItems)
            .where(eq(goodsDeliveryNoteItems.gdnId,existing.goodsDeliveryNoteId)) : [];
          let subtotalAmount = 0;
          let taxAmount = 0;
          const lineItems = items.map((item) => {
            const product = productsInfo.find((p) => p.id === item.productId);
            const qty = Number(item.quantity);
            const price = Number(item.unitCost);
            const lineSubtotal = qty * price;
            
            const sources=originalLines.filter(line=>line.productId===item.productId);
            const source=sources[0];
            const accepted = acceptedLines.find(line=>line.productId===item.productId);
            if(!source || !item.productId || sources.some(l=>Number(l.unitPrice)!==price ||
              l.taxTypeId!==source.taxTypeId || Number(l.taxRate)!==Number(source.taxRate) || l.isRecoverable!==source.isRecoverable))
              throw new Error("Reconcile the item price and tax treatment against the source bill");
            const billed=sources.reduce((n,l)=>n+Number(l.quantity),0);
            const taxCents=sources.reduce((n,l)=>n+Math.round(Number(l.taxAmount)*100),0);
            const used=applied.get(item.productId)??{qty:0,tax:0};
            const cumulative=used.qty+qty;
            if(billed<=0 || cumulative>billed+1e-8) throw new Error("Return exceeds remaining billed quantity");
            const cumulativeTax=Math.round(taxCents*cumulative/billed);
            const lineTax=(cumulativeTax-used.tax)/100;
            if(lineTax<0 || (lineTax && source.isRecoverable===false)) throw new Error("Review the supplier credit tax treatment before completion");
            applied.set(item.productId,{qty:cumulative,tax:cumulativeTax});
            const taxRate=Number(source.taxRate||0);
            
            subtotalAmount += lineSubtotal;
            taxAmount += lineTax;

            return {
              productId: item.productId,
              description: product?.name || "Returned product",
              quantity: qty.toFixed(4),
              unitPrice: price.toFixed(2),
              totalPrice: lineSubtotal.toFixed(2),
              taxTypeId: source?.taxTypeId ?? accepted?.taxTypeId ?? null,
              taxRate: taxRate.toFixed(2),
              taxAmount: lineTax.toFixed(2),
              isRecoverable: source?.isRecoverable ?? accepted?.isRecoverable ?? true,
            };
          });
          const totalAmount = subtotalAmount + taxAmount;

          // Always automatically generate a Supplier Credit Note
          const [creditNote] = await tx.insert(supplierInvoices).values({
            companyId: existing.companyId,
            supplierId: existing.supplierId,
            purchaseOrderId: existing.purchaseOrderId,
            invoiceNumber: `CN-PR-${existing.returnNumber}`,
            date: new Date(),
            transactionType: "CreditNote",
            referenceInvoiceId: matchedInvoice ? matchedInvoice.id : null,
            subtotalAmount: subtotalAmount.toFixed(2),
            taxAmount: taxAmount.toFixed(2),
            totalAmount: totalAmount.toFixed(2),
            taxInclusive: false,
            currency: matchedInvoice?.currency || "USD",
            status: "unpaid",
            notes: `Automatically generated from Purchase Return ${existing.returnNumber}`,
          }).returning();

          if (lineItems.length > 0) {
            await tx.insert(supplierInvoiceItems).values(
              lineItems.map((line) => ({
                supplierInvoiceId: creditNote.id,
                productId: line.productId,
                description: line.description,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
                totalPrice: line.totalPrice,
                taxTypeId: line.taxTypeId,
                taxRate: line.taxRate,
                taxAmount: line.taxAmount,
                isRecoverable: line.isRecoverable,
              }))
            );
          }

          // Post Ledger Entries for the Credit Note
          const grniAccountCode = await storage.getSystemAccountCode(existing.companyId, "grniAccountCode", tx);
          const apAccountCode = await storage.getSystemAccountCode(existing.companyId, "accountsPayableCode", tx);
          const vatInputAccountCode = await storage.getSystemAccountCode(existing.companyId, "vatInputAccountCode", tx);

          const debitAccountCode = matchedInvoice ? apAccountCode : grniAccountCode;

          if (debitAccountCode && grniAccountCode && subtotalAmount > 0) {
            const ledgerLines = [
              { accountCode: debitAccountCode, type: "DEBIT", amount: Number(totalAmount.toFixed(2)) },
              { accountCode: grniAccountCode, type: "CREDIT", amount: Number(subtotalAmount.toFixed(2)) },
            ];
            if (taxAmount > 0 && vatInputAccountCode) {
              ledgerLines.push({ accountCode: vatInputAccountCode, type: "CREDIT", amount: Number(taxAmount.toFixed(2)) });
            }

            await storage.postToLedger(existing.companyId, {
              entryDate: new Date(),
              description: `Supplier Credit Note: CN-PR-${existing.returnNumber}`,
              referenceType: "SupplierInvoice",
              referenceId: String(creditNote.id),
              createdBy: (req.user as any)?.id,
              lines: ledgerLines as any,
            }, tx);
          }
        }

        return ret;
      });

      res.json(updated);
    } catch (err: any) {
      console.error("Update Purchase Return Status Error:", err);
      res.status(400).json({ message: err.message });
    }
  });

  app.patch("/api/purchase-returns/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const payload = z.object({
        supplierId: z.coerce.number().int().positive().optional(),
        branchId: z.coerce.number().int().positive().optional().nullable(),
        purchaseOrderId: z.coerce.number().int().positive().optional().nullable(),
        goodsDeliveryNoteId: z.coerce.number().int().positive().optional().nullable(),
        reason: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
        items: z.array(z.object({
          productId: z.coerce.number().int().positive().optional().nullable(),
          quantity: z.coerce.number().positive(),
          unitCost: z.coerce.number().nonnegative(),
          reason: z.string().optional().nullable(),
          notes: z.string().optional().nullable(),
        })).min(1).optional(),
      }).parse(req.body);

      const [existing] = await db.select().from(purchaseReturns).where(eq(purchaseReturns.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Purchase return not found" });
      if (!(await assertRowCompanyAccess(req, res, existing.companyId))) return;
      if (!(await requireAccountingPermission(req,res,existing.companyId,"purchasing.po.request"))) return;
      if (existing.status !== "DRAFT") {
        return res.status(409).json({ message: `Cannot edit a ${existing.status} purchase return.` });
      }

      const updated = await db.transaction(async (tx) => {
        const [current] = await tx.select().from(purchaseReturns).where(eq(purchaseReturns.id,id)).for("update");
        if (current?.status !== "DRAFT" || current.updatedAt?.getTime() !== existing.updatedAt?.getTime()) throw new Error("Refresh the return before editing");
        if (existing.createdBy !== (req.user as any).id) throw new Error("Only the preparer can amend the return");
        const gdId = payload.goodsDeliveryNoteId !== undefined ? payload.goodsDeliveryNoteId : existing.goodsDeliveryNoteId;
        if (!gdId || payload.items?.some(i=>!i.productId)) throw new Error("Select a confirmed receipt and its stock items");
        if (gdId) {
          const [receipt] = await tx.select().from(goodsDeliveryNotes).where(and(
            eq(goodsDeliveryNotes.id, gdId), eq(goodsDeliveryNotes.companyId, existing.companyId),
            eq(goodsDeliveryNotes.supplierId, payload.supplierId ?? existing.supplierId)
          )).for("update");
          if (!receipt || receipt.status !== "CONFIRMED") throw new Error("Select a confirmed receipt for this supplier");
          const grvItems = await tx.select().from(goodsDeliveryNoteItems).where(eq(goodsDeliveryNoteItems.gdnId, gdId)).for("update");
          
          // Get other returns for the same GRV, excluding this return
          const otherReturns = await tx.select({
            productId: purchaseReturnItems.productId,
            quantity: purchaseReturnItems.quantity,
          })
          .from(purchaseReturns)
          .innerJoin(purchaseReturnItems, eq(purchaseReturnItems.purchaseReturnId, purchaseReturns.id))
          .where(and(
            eq(purchaseReturns.goodsDeliveryNoteId, gdId),
            ne(purchaseReturns.status, "CANCELLED"),
            ne(purchaseReturns.id, id)
          ));

          const returnedMap: Record<number, number> = {};
          for (const ret of otherReturns) {
            if (ret.productId) {
              returnedMap[ret.productId] = (returnedMap[ret.productId] || 0) + Number(ret.quantity);
            }
          }

          const itemsToValidate = payload.items?.length ? payload.items : await tx.select().from(purchaseReturnItems).where(eq(purchaseReturnItems.purchaseReturnId,id));
          for (const item of itemsToValidate) {
            if (!item.productId) continue;
            const grvItem = grvItems.find((gi) => gi.productId === item.productId);
            if (!grvItem) {
              throw new Error(`Product is not part of the selected GRV.`);
            }
            if (grvItem.unitCost == null || Number(grvItem.unitCost) !== Number(item.unitCost)) {
              throw new Error("Return cost must match the original receipt");
            }
            const grvReceivedQty = grvItems.filter(g=>g.productId===item.productId && Number(g.unitCost)===Number(item.unitCost))
              .reduce((sum,g)=>sum+Number(g.quantityAccepted ?? g.quantityReceived ?? 0),0);
            const alreadyReturned = returnedMap[item.productId] || 0;
            const currentReturnQty = Number(item.quantity);
            returnedMap[item.productId] = alreadyReturned + currentReturnQty;

            if (currentReturnQty + alreadyReturned > grvReceivedQty) {
              throw new Error(`Cannot return ${currentReturnQty} units. Already returned: ${alreadyReturned}. Received: ${grvReceivedQty}.`);
            }
          }
        }

        const [ret] = await tx.update(purchaseReturns).set({
          supplierId: payload.supplierId ?? existing.supplierId,
          branchId: payload.branchId !== undefined ? payload.branchId : existing.branchId,
          purchaseOrderId: payload.purchaseOrderId !== undefined ? payload.purchaseOrderId : existing.purchaseOrderId,
          goodsDeliveryNoteId: payload.goodsDeliveryNoteId !== undefined ? payload.goodsDeliveryNoteId : existing.goodsDeliveryNoteId,
          reason: payload.reason !== undefined ? payload.reason : existing.reason,
          notes: payload.notes !== undefined ? payload.notes : existing.notes,
          updatedAt: new Date(),
        }).where(eq(purchaseReturns.id, id)).returning();

        if (payload.items && payload.items.length > 0) {
          await tx.delete(purchaseReturnItems).where(eq(purchaseReturnItems.purchaseReturnId, id));
          await tx.insert(purchaseReturnItems).values(payload.items.map((item) =>
            insertPurchaseReturnItemSchema.parse({
              purchaseReturnId: id,
              productId: item.productId || null,
              quantity: item.quantity.toFixed(2),
              unitCost: item.unitCost.toFixed(2),
              reason: item.reason || null,
              notes: item.notes || null,
            })
          ));
        }

        return ret;
      });

      res.json(updated);
    } catch (err: any) {
      console.error("Edit Purchase Return Error:", err);
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/supplier-invoices", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.view"))) return;
      const invoices = await storage.getSupplierInvoices(companyId);
      res.json(invoices);
    } catch (err: any) {
      console.error("Get Supplier Invoices Error:", err);
      res.status(500).json({ message: "Failed to fetch supplier invoices" });
    }
  });

  app.get("/api/companies/:companyId/supplier-invoices/:id", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.view"))) return;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Invalid supplier invoice ID" });
      const invoice = await storage.getSupplierInvoice(id, companyId);
      if (!invoice) return res.status(404).json({ message: "Supplier invoice not found" });
      res.json(invoice);
    } catch (err: any) {
      console.error("Get Supplier Invoice Error:", err);
      res.status(500).json({ message: "Failed to fetch supplier invoice" });
    }
  });

  app.get("/api/companies/:companyId/supplier-payments", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.view"))) return;
      const payments = await storage.getSupplierPayments(companyId);
      res.json(payments);
    } catch (err: any) {
      console.error("Get Supplier Payments Error:", err);
      res.status(500).json({ message: "Failed to fetch supplier payments" });
    }
  });

  app.post("/api/companies/:companyId/supplier-invoices", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.bills.post"))) return;

      const body = {
        ...req.body,
        date: req.body.date ? new Date(req.body.date) : undefined,
        dueDate: req.body.dueDate ? new Date(req.body.dueDate) : undefined,
        subtotalAmount: req.body.subtotalAmount ?? (
          req.body.totalAmount !== undefined && req.body.taxAmount !== undefined
            ? (Number(req.body.totalAmount || 0) - Number(req.body.taxAmount || 0)).toFixed(2)
            : undefined
        ),
      };
      await assertOpenAccountingPeriod(companyId, body.date || new Date(), "Supplier bill posting");

      const input = insertSupplierInvoiceSchema.parse({
        ...body,
        companyId,
        purchaseOrderId: body.purchaseOrderId ? Number(body.purchaseOrderId) : null,
        referenceGdnId: body.referenceGdnId ? Number(body.referenceGdnId) : null,
        grvReference: body.grvReference || null,
      });

      const rawItems = z.array(z.object({
        productId: z.coerce.number().int().positive().optional().nullable(),
        description: z.string().optional().nullable(),
        accountCode: z.string().optional().nullable(),
        quantity: z.coerce.number().finite().positive(),
        unitPrice: z.coerce.number().finite().nonnegative().optional(),
        unitCost: z.coerce.number().finite().nonnegative().optional(),
        totalPrice: z.coerce.number().finite().nonnegative().optional(),
        taxRate: z.coerce.number().finite().nonnegative().optional(),
        taxAmount: z.coerce.number().finite().nonnegative().optional(),
        taxTypeId: z.coerce.number().int().positive().optional().nullable(),
        isRecoverable: z.boolean().optional(),
      })).min(1).parse(req.body.items || []);

      const items = rawItems.map((item) => {
        const unitPrice = item.unitPrice ?? item.unitCost ?? 0;
        return {
          productId: item.productId ?? null,
          description: item.description || "Supplier bill line",
          accountCode: item.accountCode || undefined,
          quantity: String(item.quantity),
          unitPrice: String(unitPrice),
          totalPrice: String(item.totalPrice ?? item.quantity * unitPrice),
          taxRate: String(item.taxRate ?? 0),
          taxAmount: String(item.taxAmount ?? 0),
          taxTypeId: item.taxTypeId ?? undefined,
          isRecoverable: item.isRecoverable !== false,
        };
      });

      const transactionType = String((input as any).transactionType || "Invoice");
      await assertNewSupplierInvoiceNumber(db, companyId, String(input.invoiceNumber || ""), transactionType);

      // Credit/debit notes inherit PO and GRV references from their source bill, but they
      // are not receipts. Matching a partial credit note against the original PO/GRV
      // would incorrectly block it, so enforcement applies to supplier invoices only.
      let resolved: Awaited<ReturnType<typeof resolveSupplierBillMatch>> | null = null;
      let matchApproval: { reason: string; approvedBy: string | null } | null = null;
      let invoiceData: Record<string, unknown> = { ...input, companyId };
      const varianceReason = typeof req.body?.varianceApprovalReason === "string"
        ? req.body.varianceApprovalReason.trim()
        : "";

      if (transactionType === "Invoice") {
        resolved = await resolveSupplierBillMatch(db, companyId, {
          purchaseOrderId: input.purchaseOrderId ?? null,
          referenceGdnId: input.referenceGdnId ?? null,
          grvReference: input.grvReference ?? null,
          supplierId: Number(input.supplierId),
          currency: String(input.currency || "USD"),
          taxInclusive: Boolean(input.taxInclusive),
          items,
        });

        if (resolved.status === "QTY_MISMATCH" || resolved.status === "PRICE_VARIANCE") {
          const varianceType = resolved.status === "QTY_MISMATCH" ? "quantity variance" : "price variance";
          if (!varianceReason) {
            throw new Error(
              `Three-Way Match Failed: ${varianceType} ` +
              `${resolved.detail.quantityVariance.toFixed(4)} qty / ${resolved.detail.priceVariance.toFixed(2)} value. ` +
              `A variance approval is required before this bill can be posted.`,
            );
          }
          if (varianceReason.length < 5) {
            throw new Error("The variance approval reason must be at least 5 characters.");
          }
          if (!(await assertAccountingAccess(req, res, companyId, "accounting.bills.waive"))) return;
          matchApproval = { reason: varianceReason, approvedBy: (req.user as any)?.id || null };
        }

        // A free-text GRV reference is not sufficient for GRNI clearing. Persist the
        // verified GDN id so the bill debits the same GRNI account the receipt credited.
        invoiceData = {
          ...invoiceData,
          referenceGdnId: resolved.goodsDeliveryNoteId,
          grvReference: resolved.grvNumber,
        };
      }

      const matchResult = resolved;
      const matchApprovalForPersist = matchApproval;
      const invoice = await storage.createSupplierInvoice({
        ...invoiceData,
        items,
        createdBy: (req.user as any)?.id,
        ...(matchResult
          ? {
              onAfterInsert: async (tx: any, invoiceId: number) => {
                await persistSupplierBillMatch(tx, companyId, invoiceId, matchResult, (req.user as any)?.id, matchApprovalForPersist);
              },
            }
          : {}),
      } as any);
      res.status(201).json(invoice);
    } catch (err: any) {
      console.error("Create Supplier Invoice Error:", err);
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/companies/:companyId/supplier-invoices/:id/match/approve", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const invoiceId = Number(req.params.id);
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.bills.waive"))) return;

      const reason = z.string().trim().min(5, "A variance reason of at least 5 characters is required.")
        .parse(req.body?.reason);
      const [matchRow] = await db
        .select()
        .from(supplierBillMatches)
        .where(and(
          eq(supplierBillMatches.companyId, companyId),
          eq(supplierBillMatches.supplierInvoiceId, invoiceId),
        ))
        .limit(1);
      if (!matchRow) return res.status(404).json({ message: "No three-way match result exists for this bill." });
      if (matchRow.status === "MATCHED" || matchRow.status === "NO_PO") {
        return res.status(409).json({ message: "This bill does not have a blocking match variance." });
      }

      const now = new Date();
      const [updated] = await db
        .update(supplierBillMatches)
        .set({
          status: "WAIVED",
          approvalStatus: "APPROVED",
          waiverReason: reason,
          approvedBy: (req.user as any)?.id || null,
          approvedAt: now,
          updatedAt: now,
          snapshot: {
            ...(matchRow.snapshot || {}),
            originalStatus: matchRow.status,
            originalApprovalStatus: matchRow.approvalStatus,
            waiverReason: reason,
          },
        })
        .where(and(
          eq(supplierBillMatches.companyId, companyId),
          eq(supplierBillMatches.supplierInvoiceId, invoiceId),
        ))
        .returning();
      res.json(updated);
    } catch (err: any) {
      console.error("Approve Supplier Bill Match Variance Error:", err);
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/companies/:companyId/supplier-payments", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.payments"))) return;
      const input = insertSupplierPaymentSchema.parse({...req.body,companyId});
      const paymentAmount = Number(input.amount);
      if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
        return res.status(400).json({ message: "Supplier payment amount must be a positive finite number." });
      }
      const [ownedSupplier] = await db.select({ id: suppliers.id }).from(suppliers)
        .where(and(eq(suppliers.id, Number(input.supplierId)), eq(suppliers.companyId, companyId)))
        .limit(1);
      if (!ownedSupplier) {
        return res.status(404).json({ message: "Supplier not found for this company." });
      }
      await assertOpenAccountingPeriod(companyId, input.paymentDate || new Date(), "Supplier payment posting");
      const analytics = await requireDepartmentalDimensions(companyId, input);
      if (analytics) {
        input.departmentId = analytics.departmentId;
        input.costCenterId = analytics.costCenterId;
      }

      if (input.supplierInvoiceId) {
        await assertSupplierBillPayable(companyId, Number(input.supplierInvoiceId));
        const bill = await storage.getSupplierInvoice(Number(input.supplierInvoiceId), companyId);
        if (!bill || Number(bill.supplierId) !== Number(input.supplierId)) {
          return res.status(400).json({ message: "Supplier invoice does not belong to the specified supplier." });
        }
        const matchRow = await getPersistedSupplierBillMatch(db, companyId, Number(input.supplierInvoiceId));
        if (matchRow && (matchRow.status === "QTY_MISMATCH" || matchRow.status === "PRICE_VARIANCE")) {
          return res.status(400).json({
            message: "Three-Way Match Failed: this bill has an unresolved quantity or price variance. Approve the variance before payment.",
          });
        }
      }

      const gate = await requireApprovalOrContinue({
        userId: (req as any).user.id,
        companyId,
        isSuperAdmin: !!(req as any).user?.isSuperAdmin,
        type: APPROVAL_TYPES.PAYMENT_EXECUTION,
        amount: Number(input.amount),
        title: `Approve supplier payment of ${input.amount}`,
        description: "Supplier payments require independent approval above the configured authority.",
        payload: {
          supplierVersion: (await (await import("./lib/supplier-release.js")).lastSupplierChange(db,companyId,input.supplierId))?.id ?? 0,
          supplierPaymentData: {
            ...input,
            paymentDate: input.paymentDate ? new Date(input.paymentDate as any).toISOString() : new Date().toISOString(),
          },
        },
        referenceType: "supplier_payment",
      });
      if (gate.requiresApproval) {
        return res.status(202).json({ message: "Supplier payment submitted for approval", approval: gate.request });
      }

      const payment = await storage.createSupplierPayment({
        ...input,
        companyId,
        createdBy: (req.user as any)?.id
      });
      res.status(201).json(payment);
    } catch (err: any) {
      console.error("Create Supplier Payment Error:", err);
      res.status(400).json({ message: err.message });
    }
  });

  // Inventory Routes
  app.get("/api/companies/:companyId/inventory/transactions", requireAuthOrApiKey, async (req, res) => {
    try {
      const productId = req.query.productId ? Number(req.query.productId) : undefined;
      const branchId = getBranchId(req);
      const items = await storage.getInventoryTransactions(Number(req.params.companyId), productId, undefined, branchId);
      res.json(items);
    } catch (err: any) {
      console.error("List Inventory Transactions Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list inventory transactions" });
    }
  });

  // Material Document Ledger (Detailed Transaction History)
  app.get("/api/companies/:companyId/inventory/ledger", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const productId = req.query.productId ? Number(req.query.productId) : undefined;
      const type = typeof req.query.type === "string" ? req.query.type : undefined;
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;

      const subquery = db.select({
        id: inventoryTransactions.id,
        companyId: inventoryTransactions.companyId,
        productId: inventoryTransactions.productId,
        type: inventoryTransactions.type,
        quantity: inventoryTransactions.quantity,
        unitCost: inventoryTransactions.unitCost,
        totalCost: inventoryTransactions.totalCost,
        referenceType: inventoryTransactions.referenceType,
        referenceId: inventoryTransactions.referenceId,
        createdAt: inventoryTransactions.createdAt,
        createdBy: inventoryTransactions.createdBy,
        balanceAfter: sql<number>`sum(CASE WHEN ${inventoryTransactions.type} IN ('STOCK_OUT', 'ISSUE') THEN -ABS(CAST(${inventoryTransactions.quantity} AS numeric)) WHEN ${inventoryTransactions.type} = 'STOCK_IN' THEN ABS(CAST(${inventoryTransactions.quantity} AS numeric)) ELSE CAST(${inventoryTransactions.quantity} AS numeric) END) over (
          partition by ${inventoryTransactions.productId}
          order by ${inventoryTransactions.createdAt} asc, ${inventoryTransactions.id} asc
        )`.as("balance_after"),
      })
      .from(inventoryTransactions)
      .as("it_sub");

      let conditions: any[] = [eq(subquery.companyId, companyId)];
      if (productId) conditions.push(eq(subquery.productId, productId));
      if (type) conditions.push(eq(subquery.type, type));
      if (startDate) conditions.push(gte(subquery.createdAt, startDate));
      if (endDate) conditions.push(lte(subquery.createdAt, endDate));

      const rows = await db.select({
        id: subquery.id,
        type: subquery.type,
        quantity: subquery.quantity,
        unitCost: subquery.unitCost,
        totalCost: subquery.totalCost,
        referenceType: subquery.referenceType,
        referenceId: subquery.referenceId,
        date: subquery.createdAt,
        balanceAfter: subquery.balanceAfter,
        productName: products.name,
        productSku: products.sku,
        userName: users.username,
      })
      .from(subquery)
      .leftJoin(products, eq(subquery.productId, products.id))
      .leftJoin(users, eq(subquery.createdBy, users.id))
      .where(and(...conditions))
      .orderBy(desc(subquery.createdAt));
      
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Current Stock Overview
  app.get("/api/companies/:companyId/inventory/stock-overview", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const valuation = await storage.getStockValuationReport(companyId, ownerGroupScope);
      const rows = valuation.map(item => ({
        productId: item.productId,
        name: item.name,
        sku: item.sku,
        costPrice: item.unitCost,
        totalValuation: item.totalValuation,
        globalStock: item.stockLevel,
        locationId: null,
        locationName: null,
        locationStock: null,
        reservedStock: null,
      }));
      
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Historical Stock Balances (Stock for Posting Date)
  app.post("/api/companies/:companyId/inventory/historical-stock", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const targetDate = req.body.targetDate ? new Date(req.body.targetDate) : new Date();
      const productId = req.body.productId ? Number(req.body.productId) : undefined;
      
      let prodConditions: any[] = [eq(products.companyId, companyId), eq(products.isTracked, true)];
      if (productId) prodConditions.push(eq(products.id, productId));
      
      const trackedProducts = await db.select({
        id: products.id,
        name: products.name,
        sku: products.sku,
        currentStock: products.stockLevel,
        currentCost: products.costPrice,
      }).from(products).where(and(...prodConditions));

      const productIds = trackedProducts.map(p => p.id);
      
      if (productIds.length === 0) {
        return res.json([]);
      }

      // Find all transactions that occurred AFTER the target date
      // We will reverse these out of the current balance
      const futureTransactions = await db.select()
        .from(inventoryTransactions)
        .where(and(
          eq(inventoryTransactions.companyId, companyId),
          inArray(inventoryTransactions.productId, productIds),
          gt(inventoryTransactions.createdAt, targetDate)
        ));

      const historicalBalances = trackedProducts.map(prod => {
        let historicalQty = Number(prod.currentStock || 0);
        let totalValue = historicalQty * Number(prod.currentCost || 0);
        
        // Reverse transactions
        const prodTx = futureTransactions.filter(tx => tx.productId === prod.id);
        for (const tx of prodTx) {
          const rawQty = Number(tx.quantity || 0);
          const txQty = Math.abs(rawQty);
          const isDeduction = (tx.type === 'STOCK_OUT' || tx.type === 'ISSUE' || (tx.type === 'ADJUSTMENT' && rawQty < 0));
          const txVal = Math.abs(Number(tx.totalCost || (txQty * Number(tx.unitCost || 0))));
          
          if (isDeduction) {
            // It was a deduction, so add it back to get historical
            historicalQty += txQty;
            totalValue += txVal;
          } else {
            // It was an addition (e.g. STOCK_IN, FINISHED_GOOD), so subtract it
            historicalQty -= txQty;
            totalValue -= txVal;
          }
        }

        return {
          productId: prod.id,
          name: prod.name,
          sku: prod.sku,
          historicalQuantity: historicalQty,
          historicalValue: totalValue,
          impliedUnitCost: historicalQty > 0 ? (totalValue / historicalQty) : 0,
        };
      });

      res.json(historicalBalances);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: err.message });
    }
  });

  app.post(["/api/companies/:companyId/inventory/stock-in", "/api/companies/:companyId/inventory/batch-stock-in"], requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const userId = (req.user as any)?.id;
      const isSuperAdmin = !!(req.user as any)?.isSuperAdmin;
      const single = /\/stock-in\/?$/i.test(req.path);
      const body = req.body || {};
      const { supplierId, notes, grvNumber } = body;
      const allocationMethod = single ? "value" : body.allocationMethod;
      const landedCosts = (single ? body.landedCost : body.landedCosts) ?? 0;
      const items = single ? [{productId: Number(body.productId), quantity: body.quantity, unitCost: body.unitCost}] : body.items;
      if (single && (!Number.isSafeInteger(items[0].productId) || items[0].productId <= 0))
        return res.status(400).json({message: "Select a product"});
      if ((!single && !supplierId) || (supplierId != null && (!Number.isSafeInteger(Number(supplierId)) || Number(supplierId) <= 0)))
        return res.status(400).json({message: "Select a valid supplier"});
      if (grvNumber != null && (typeof grvNumber !== "string" || !grvNumber.trim()))
        return res.status(400).json({message: "Enter a valid receipt reference"});
      const { validateReceipt, recordBatchStockIn } = await import("./lib/inventory.js");
      validateReceipt(items, Number(landedCosts));
      const amount = items.reduce((sum: number, item: any) =>
        sum + Number(item.quantity) * Number(item.unitCost) + Number(item.taxAmount ?? 0), Number(landedCosts));
      const access = await resolveActionAccess(userId, companyId, APPROVAL_TYPES.GRN_CONFIRM, isSuperAdmin, {amount});
      if (!access.allowed) {
        return res.status(403).json({ message: "You do not have permission for direct goods receipt. Use the GDN workflow instead." });
      }
      const idempotencyKey = await sendIdempotentHit(req, res);
      if (idempotencyKey === false) return;

      if (access.requiresApproval) {
        const approval = await createApprovalRequest({
          companyId,
          type: APPROVAL_TYPES.GRN_CONFIRM,
          title: `Goods received — ${grvNumber || "direct receipt"}`,
          description: typeof notes === "string" && notes.trim() ? notes : "Direct goods receipt submitted for approval.",
          payload: {
            batchStockIn: true,
            items,
            supplierId,
            notes,
            landedCosts,
            allocationMethod,
            grvNumber,
          },
          referenceType: "supplier",
          referenceId: String(supplierId),
          requestedBy: userId,
        });
        return res.status(202).json({
          message: "Goods receipt submitted for approval",
          requiresApproval: true,
          approvalId: approval.id,
        });
      }



      const result = await recordBatchStockIn(
        Number(req.params.companyId),
        items,
        supplierId ? Number(supplierId) : undefined,
        notes,
        landedCosts ? Number(landedCosts) : 0,
        allocationMethod || "value",
        typeof grvNumber === "string" ? grvNumber : undefined,
        (req.user as any)?.id
      );

      sendIdempotent(req, res, idempotencyKey, 201, { message: single ? "Stock recorded successfully" : "Batch stock recorded successfully", ...result });
    } catch (err: any) {
      console.error("Batch Stock In Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(/Receipt requires|Receipt reference/.test(err.message) ? 400 : 500).json({ message: err.message || "Failed to record batch stock in" });
    }
  });

  app.post("/api/accounting/receipts/customer", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.receipts"))) return;
      const { customerId, amount, currency = "USD", exchangeRate, paymentDate, paymentMethod = "Bank", reference, notes, allocations = [] } = req.body;
      const receiptAmount = Number(amount);
      const parsedCustomerId = Number(customerId);
      const parsedRate = await documentRate(db, companyId, String(currency), exchangeRate);
      if (!Number.isInteger(parsedCustomerId) || parsedCustomerId <= 0 || !isMoney(amount) || receiptAmount <= 0) {
        return res.status(400).json({ message: "Customer and finite positive receipt amount are required" });
      }
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
        return res.status(400).json({ message: "A valid positive exchange rate is required" });
      }
      const parsedDate = paymentDate ? new Date(paymentDate) : new Date();
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ message: "A valid paymentDate is required" });
      }
      const [ownedCustomer] = await db.select({ id: customers.id }).from(customers)
        .where(and(eq(customers.id, parsedCustomerId), eq(customers.companyId, companyId)))
        .limit(1);
      if (!ownedCustomer) return res.status(404).json({ message: "Customer not found for this company" });

      await assertOpenAccountingPeriod(companyId, parsedDate, "Customer receipt posting");

      if (!Array.isArray(allocations)) {
        return res.status(400).json({ message: "allocations must be an array" });
      }
      const normalizedAllocations: Array<{ invoiceId: number; amount: number }> = [];
      for (const row of allocations) {
        const invId = Number(row?.invoiceId);
        const allocAmt = Number(row?.amount);
        if (!isMoney(row?.amount) || allocAmt < 0) {
          return res.status(400).json({ message: "Use non-negative allocation amounts with up to two decimal places" });
        }
        if (allocAmt === 0) continue;
        if (!Number.isInteger(invId) || invId <= 0) {
          return res.status(400).json({ message: "Valid invoiceId is required for each allocation" });
        }
        normalizedAllocations.push({ invoiceId: invId, amount: allocAmt });
      }
      const allocatedTotal = normalizedAllocations.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;
      if (allocatedTotal - receiptAmount > 0.005) return res.status(400).json({ message: "Allocated amount cannot exceed receipt amount" });

      const result = await db.transaction(async (tx) => {
        const token = req.get("Idempotency-Key")?.trim() || req.get("X-Idempotency-Key")?.trim() || z.string().uuid().optional().parse(req.body.requestId);
        const key = token && `customer-receipt:${companyId}:${token}`;
        const fingerprint = JSON.stringify([parsedCustomerId,receiptAmount,currency,exchangeRate,paymentDate,paymentMethod,reference,notes,normalizedAllocations]);
        if (key) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
          const [saved] = await tx.select().from(idempotencyKeys).where(eq(idempotencyKeys.key,key));
          if (saved) {
            const cached = saved.responseBody as any;
            if (cached.fingerprint !== fingerprint) throw new Error("Receipt key already used for different details");
            return cached.result;
          }
        }
        const applications = [];
        const primaryInvoiceId = normalizedAllocations[0]?.invoiceId ?? null;
        const [receipt] = await tx.insert(payments).values({
          companyId,
          customerId: parsedCustomerId,
          invoiceId: primaryInvoiceId,
          amount: receiptAmount.toFixed(2),
          currency: String(currency || "USD").trim().toUpperCase(),
          exchangeRate: parsedRate.toFixed(6),
          paymentDate: parsedDate,
          paymentMethod,
          reference,
          notes,
          createdBy: req.user?.id,
        } as any).returning();

        const receiptAllocations: Array<{ invoiceId: number; amount: number; previousPayments: number; balanceDue: number }> = [];
        for (const allocation of [...normalizedAllocations].sort((a, b) => a.invoiceId - b.invoiceId)) {
          const invoiceId = allocation.invoiceId;
          const allocAmount = allocation.amount;
          const [invoice] = await tx.select().from(invoices)
            .where(and(eq(invoices.id, invoiceId), eq(invoices.companyId, companyId), eq(invoices.customerId, parsedCustomerId)))
            .for("no key update");
          if (!invoice) throw new Error(`Invoice ${invoiceId} was not found for this customer`);
          assertAllocation(invoice, allocAmount, currency);
          applications.push({ amount: allocAmount, rate: invoice.exchangeRate, previouslyPaid: Number(invoice.paidAmount) });
          await tx.insert(paymentAllocations).values({
            companyId,
            paymentId: receipt.id,
            invoiceId,
            amount: allocAmount.toFixed(2),
          });

          const newPaidAmount = (Number(invoice.paidAmount || 0) + allocAmount).toFixed(2);
          await tx.update(invoices).set({
            paidAmount: newPaidAmount,
            status: Number(newPaidAmount) >= Number(invoice.total) ? "paid" : "partial",
          } as any).where(and(eq(invoices.id, invoiceId), eq(invoices.companyId, companyId)));
          receiptAllocations.push({
            invoiceId,
            amount: Number(allocAmount.toFixed(2)),
            previousPayments: Number(invoice.paidAmount || 0),
            balanceDue: Math.max(0, Number((Number(invoice.total) - Number(newPaidAmount)).toFixed(2))),
          });
        }

        const cashAccountCode = await storage.getSystemAccountCode(companyId, "cashAccountCode", tx);
        const arAccountCode = await storage.getSystemAccountCode(companyId, "accountsReceivableCode", tx);
        const receiptCurr = String(currency || "USD").trim().toUpperCase();
        const je = await storage.postToLedger(companyId, {
          entryDate: parsedDate,
          description: `Customer receipt ${reference || receipt.id}`,
          referenceType: "CUSTOMER_RECEIPT",
          referenceId: String(receipt.id),
          postingKey: `customer-receipt:${companyId}:${receipt.id}`,
          currency: receiptCurr,
          exchangeRate: parsedRate,
          createdBy: req.user?.id,
          lines: await storage.buildSettlement(companyId, tx, {
            kind: "receipt", currency: receiptCurr, amount: receiptAmount, rate: parsedRate,
            cash: cashAccountCode, control: arAccountCode, applications,
          }),
        }, tx);

        await tx.update(payments)
          .set({ journalEntryId: je.id })
          .where(and(eq(payments.id, receipt.id), eq(payments.companyId, companyId)));

        const savedResult = { receipt: { ...receipt, journalEntryId: je.id }, receiptAllocations, allocatedTotal, unallocatedAmount: Number((receiptAmount - allocatedTotal).toFixed(2)) };
        if (key) await tx.insert(idempotencyKeys).values({
          key, method: "POST", path: req.path, userId: req.user?.id, statusCode: 201,
          responseBody: { fingerprint, result: savedResult }, expiresAt: new Date("9999-12-31"),
        });
        return savedResult;
      });

      res.status(201).json(result);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/payments/supplier", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.payments"))) return;
      const { supplierId, amount, currency = "USD", exchangeRate, paymentDate, method = "Bank", reference, notes, allocations = [] } = req.body;
      const parsedSupplierId = Number(supplierId);
      const paymentAmount = Number(amount);
      const parsedRate = await documentRate(db, companyId, String(currency), exchangeRate);
      if (!Number.isInteger(parsedSupplierId) || parsedSupplierId <= 0 || !isMoney(amount) || paymentAmount <= 0) {
        return res.status(400).json({ message: "Supplier and finite positive payment amount are required" });
      }
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
        return res.status(400).json({ message: "A valid positive exchange rate is required" });
      }
      const parsedDate = paymentDate ? new Date(paymentDate) : new Date();
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ message: "A valid paymentDate is required" });
      }
      const [ownedSupplier] = await db.select({ id: suppliers.id }).from(suppliers)
        .where(and(eq(suppliers.id, parsedSupplierId), eq(suppliers.companyId, companyId)))
        .limit(1);
      if (!ownedSupplier) return res.status(404).json({ message: "Supplier not found for this company" });

      await assertOpenAccountingPeriod(companyId, parsedDate, "Supplier payment posting");

      const analytics = await requireDepartmentalDimensions(companyId, {
        departmentId: req.body?.departmentId,
        costCenterId: req.body?.costCenterId,
      });

      if (!Array.isArray(allocations)) {
        return res.status(400).json({ message: "allocations must be an array" });
      }
      const normalizedAllocations: Array<{ supplierInvoiceId: number; amount: number }> = [];
      for (const row of allocations) {
        const billId = Number(row?.supplierInvoiceId);
        const allocAmt = Number(row?.amount);
        if (!isMoney(row?.amount) || allocAmt < 0) {
          return res.status(400).json({ message: "Use non-negative allocation amounts with up to two decimal places" });
        }
        if (allocAmt === 0) continue;
        if (!Number.isInteger(billId) || billId <= 0) {
          return res.status(400).json({ message: "Valid supplierInvoiceId is required for each allocation" });
        }
        normalizedAllocations.push({ supplierInvoiceId: billId, amount: allocAmt });
      }
      const allocatedTotal = normalizedAllocations.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;
      if (allocatedTotal - paymentAmount > 0.005) return res.status(400).json({ message: "Allocated amount cannot exceed payment amount" });

      // Re-prove each bill is live, approved and still has an unpaid balance.
      for (const allocation of normalizedAllocations) {
        await assertSupplierBillPayable(companyId, allocation.supplierInvoiceId);
      }

      normalizedAllocations.sort((a, b) => a.supplierInvoiceId - b.supplierInvoiceId);
      const primaryInvoiceId = normalizedAllocations[0]?.supplierInvoiceId ?? null;
      const payCurrency = String(currency || "USD").trim().toUpperCase();
      const supplierPaymentData = {
        companyId,
        supplierId: parsedSupplierId,
        supplierInvoiceId: primaryInvoiceId,
        amount: paymentAmount.toFixed(2),
        currency: payCurrency,
        exchangeRate: parsedRate.toFixed(6),
        paymentDate: parsedDate.toISOString(),
        method,
        reference: reference ?? null,
        notes: notes ?? null,
        departmentId: analytics?.departmentId ?? req.body?.departmentId ?? null,
        costCenterId: analytics?.costCenterId ?? req.body?.costCenterId ?? null,
      };
      const gate = await requireApprovalOrContinue({
        userId: String(req.user?.id ?? ""),
        companyId,
        isSuperAdmin: !!(req.user as any)?.isSuperAdmin,
        type: APPROVAL_TYPES.PAYMENT_EXECUTION,
        amount: paymentAmount,
        title: `Supplier payment ${reference || ""}`.trim(),
        description: "Supplier payments must be authorised before cash is posted.",
        payload: { supplierPaymentData, allocations: normalizedAllocations,
          supplierVersion: (await (await import("./lib/supplier-release.js")).lastSupplierChange(db,companyId,parsedSupplierId))?.id ?? 0 },
        referenceType: "supplier_payment",
      });
      if (gate.requiresApproval) {
        return res.status(202).json({
          message: "Supplier payment submitted for approval",
          requiresApproval: true,
          approval: gate.request,
        });
      }

      const result = await db.transaction(async (tx) => {
        const applications = [];
        const {assertSupplierRelease}=await import("./lib/supplier-release.js");
        await assertSupplierRelease(tx,companyId,parsedSupplierId,req.user.id);
        const [payment] = await tx.insert(supplierPayments).values({
          companyId,
          supplierId: parsedSupplierId,
          supplierInvoiceId: primaryInvoiceId,
          amount: paymentAmount.toFixed(2),
          currency: payCurrency,
          exchangeRate: parsedRate.toFixed(6),
          paymentDate: parsedDate,
          method,
          reference,
          notes,
          departmentId: supplierPaymentData.departmentId,
          costCenterId: supplierPaymentData.costCenterId,
          createdBy: req.user?.id,
        } as any).returning();

        for (const allocation of normalizedAllocations) {
          const supplierInvoiceId = allocation.supplierInvoiceId;
          const allocAmount = allocation.amount;
          const [bill] = await tx.select().from(supplierInvoices).where(and(eq(supplierInvoices.id, supplierInvoiceId), eq(supplierInvoices.companyId, companyId), eq(supplierInvoices.supplierId, parsedSupplierId))).for("no key update");
          if (!bill) throw new Error(`Supplier bill ${supplierInvoiceId} was not found for this supplier`);

          assertAllocation(bill, allocAmount, payCurrency);
          applications.push({ amount: allocAmount, rate: bill.exchangeRate, previouslyPaid: Number(bill.paidAmount) });
          await tx.insert(supplierPaymentAllocations).values({
            companyId,
            supplierPaymentId: payment.id,
            supplierInvoiceId,
            amount: allocAmount.toFixed(2),
          });

          const newPaidAmount = (Number(bill.paidAmount || 0) + allocAmount).toFixed(2);
          await tx.update(supplierInvoices).set({
            paidAmount: newPaidAmount,
            status: Number(newPaidAmount) >= Number(bill.totalAmount) ? "paid" : "partial",
          } as any).where(and(eq(supplierInvoices.id, supplierInvoiceId), eq(supplierInvoices.companyId, companyId)));
        }

        const apAccountCode = await storage.getSystemAccountCode(companyId, "accountsPayableCode", tx);
        const cashAccountCode = await storage.getSystemAccountCode(companyId, "cashAccountCode", tx);
        await storage.postToLedger(companyId, {
          entryDate: parsedDate,
          description: `Supplier payment ${reference || payment.id}`,
          referenceType: "SUPPLIER_PAYMENT",
          referenceId: String(payment.id),
          postingKey: `supplier-payment:${companyId}:${payment.id}`,
          currency: payCurrency,
          exchangeRate: parsedRate,
          createdBy: req.user?.id,
          lines: await storage.buildSettlement(companyId, tx, {
            kind: "payment", currency: payCurrency, amount: paymentAmount, rate: parsedRate,
            cash: cashAccountCode, control: apAccountCode, applications,
            departmentId: supplierPaymentData.departmentId, costCenterId: supplierPaymentData.costCenterId,
          }),
        }, tx);

        return { payment, allocatedTotal, unallocatedAmount: Number((paymentAmount - allocatedTotal).toFixed(2)) };
      });

      res.status(201).json(result);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/gdns", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const whereClause = status
        ? and(eq(goodsDeliveryNotes.companyId, companyId), eq(goodsDeliveryNotes.status, status))
        : eq(goodsDeliveryNotes.companyId, companyId);

      const rows = await db
      .select({
          id: goodsDeliveryNotes.id,
          gdnNumber: goodsDeliveryNotes.gdnNumber,
          status: goodsDeliveryNotes.status,
          supplierId: goodsDeliveryNotes.supplierId,
          supplierName: suppliers.name,
          purchaseOrderId: goodsDeliveryNotes.purchaseOrderId,
          poNumber: purchaseOrders.poNumber,
          notes: goodsDeliveryNotes.notes,
          confirmedGrvNumber: goodsDeliveryNotes.confirmedGrvNumber,
          confirmedAt: goodsDeliveryNotes.confirmedAt,
          createdAt: goodsDeliveryNotes.createdAt,
          createdBy: users.username,
          itemId: goodsDeliveryNoteItems.id,
          productId: goodsDeliveryNoteItems.productId,
          productName: products.name,
          productSku: products.sku,
          productCostPrice: products.costPrice,
          quantityReceived: goodsDeliveryNoteItems.quantityReceived,
          originalUnitCost: goodsDeliveryNoteItems.unitCost,
          quantityAccepted: goodsDeliveryNoteItems.quantityAccepted,
          quantityRejected: goodsDeliveryNoteItems.quantityRejected,
        })
        .from(goodsDeliveryNotes)
        .leftJoin(goodsDeliveryNoteItems, eq(goodsDeliveryNoteItems.gdnId, goodsDeliveryNotes.id))
        .leftJoin(products, eq(products.id, goodsDeliveryNoteItems.productId))
        .leftJoin(suppliers, eq(suppliers.id, goodsDeliveryNotes.supplierId))
        .leftJoin(purchaseOrders, eq(purchaseOrders.id, goodsDeliveryNotes.purchaseOrderId))
        .leftJoin(users, eq(users.id, goodsDeliveryNotes.createdBy))
        .where(whereClause)
        .orderBy(desc(goodsDeliveryNotes.createdAt), asc(goodsDeliveryNoteItems.id));

      const grouped = new Map<number, any>();
      for (const row of rows) {
        if (!grouped.has(row.id)) {
          grouped.set(row.id, {
            id: row.id,
            gdnNumber: row.gdnNumber,
            status: row.status,
            supplierId: row.supplierId || null,
            supplierName: row.supplierName || "N/A",
            purchaseOrderId: row.purchaseOrderId || null,
            poNumber: row.poNumber || null,
            notes: row.notes || "",
            confirmedGrvNumber: row.confirmedGrvNumber || null,
            confirmedAt: row.confirmedAt,
            createdAt: row.createdAt,
            createdBy: row.createdBy || "System",
            lineCount: 0,
            totalQuantity: 0,
            items: [],
          });
        }

        const gdn = grouped.get(row.id);
        if (row.itemId) {
          const qty = Number(row.quantityReceived || 0);
          gdn.lineCount += 1;
          gdn.totalQuantity += qty;
          gdn.items.push({
            id: row.itemId,
            productId: row.productId,
            productName: row.productName || `Product ${row.productId}`,
            sku: row.productSku || "",
            costPrice: Number(row.productCostPrice || 0),
            unitCost: row.originalUnitCost,
            quantityReceived: qty,
            quantityAccepted: row.quantityAccepted === null ? null : Number(row.quantityAccepted || 0),
            quantityRejected: row.quantityRejected === null ? null : Number(row.quantityRejected || 0),
          });
        }
      }

      res.json(Array.from(grouped.values()));
    } catch (error: any) {
      console.error("Fetch GDNs Error:", error);
      res.status(500).json({ message: error.message || "Failed to fetch GDNs" });
    }
  });

  app.post("/api/companies/:companyId/gdns", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const { gdnNumber, supplierId, customerId, purchaseOrderId, notes, taxInclusive, items } = req.body || {};
      const cleanGdnNumber = String(gdnNumber || "").trim();

      if (!cleanGdnNumber) return res.status(400).json({ message: "GDN number is required." });
      if (!supplierId && !customerId) return res.status(400).json({ message: "Supplier or Customer is required." });
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: "Add at least one item to the GDN." });
      }

      if (purchaseOrderId) {
        const poId = Number(purchaseOrderId);
        await assertNoOpenReceivingDocument(db, companyId, poId);
        await assertPurchaseOrderAvailable(db, companyId, poId);
        const [po] = await db
          .select({ supplierId: purchaseOrders.supplierId })
          .from(purchaseOrders)
          .where(and(eq(purchaseOrders.id, poId), eq(purchaseOrders.companyId, companyId)))
          .limit(1);
        if (!supplierId || Number(supplierId) !== Number(po?.supplierId)) {
          return res.status(400).json({ message: "The GDN supplier must match the purchase order supplier." });
        }
        await assertReceiptWithinPurchaseOrder(db, companyId, poId, items.map((raw: any) => ({
          productId: raw.productId ? Number(raw.productId) : null,
          description: raw.description || raw.productName || null,
          quantity: Number(raw.quantity ?? raw.quantityReceived ?? 0),
        })));
      }

      const result = await db.transaction(async (tx) => {
        const [gdn] = await tx.insert(goodsDeliveryNotes).values({
          companyId,
          supplierId: supplierId ? Number(supplierId) : null,
                    purchaseOrderId: purchaseOrderId ? Number(purchaseOrderId) : null,
          gdnNumber: cleanGdnNumber,
          status: "DRAFT",
          taxInclusive: !!taxInclusive,
          notes: notes || null,
          createdBy: (req.user as any)?.id || null,
        }).returning();

        for (const raw of items) {
          const productId = raw.productId ? Number(raw.productId) : null;
          const quantity = Number(raw.quantity ?? raw.quantityReceived);
          if (!Number.isFinite(quantity) || quantity <= 0) {
            throw new Error("Each GDN line needs a positive quantity.");
          }
          await tx.insert(goodsDeliveryNoteItems).values({
            gdnId: gdn.id,
            productId,
            accountCode: raw.accountCode || null,
            description: raw.description || raw.productName || null,
            unitCost: (raw.unitCost !== undefined && raw.unitCost !== null) ? raw.unitCost.toString() : "0",
            quantityReceived: quantity.toString(),
            taxTypeId: raw.taxTypeId ? Number(raw.taxTypeId) : null,
            taxRate: (raw.taxRate !== undefined && raw.taxRate !== null) ? raw.taxRate.toString() : "0",
            taxAmount: (raw.taxAmount !== undefined && raw.taxAmount !== null) ? raw.taxAmount.toString() : "0",
            isRecoverable: raw.isRecoverable !== undefined ? !!raw.isRecoverable : true,
            notes: raw.notes || null,
          });
        }

        return gdn;
      });

      res.status(201).json({ message: "GDN recorded for admin confirmation", gdn: result });
    } catch (error: any) {
      const duplicate = String(error?.message || "").includes("goods_delivery_notes_company_gdn_number_idx");
      res.status(duplicate ? 409 : 400).json({ message: duplicate ? "A GDN with this number already exists." : error.message || "Failed to record GDN" });
    }
  });

  app.post("/api/companies/:companyId/gdns/:gdnId/confirm", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const gdnId = Number(req.params.gdnId);
      const userId = (req.user as any)?.id;
      const isSuperAdmin = !!(req.user as any)?.isSuperAdmin;
      const access = await resolveActionAccess(userId, companyId, APPROVAL_TYPES.GRN_CONFIRM, isSuperAdmin);
      if (!access.allowed) {
        return res.status(403).json({ message: "You do not have permission to confirm goods received." });
      }

      const { items, notes, landedCosts, allocationMethod, grvNumber } = req.body || {};
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: "Add costs for at least one GDN line." });
      }

      const [gdn] = await db
        .select({ id: goodsDeliveryNotes.id, gdnNumber: goodsDeliveryNotes.gdnNumber, status: goodsDeliveryNotes.status })
        .from(goodsDeliveryNotes)
        .where(and(eq(goodsDeliveryNotes.id, gdnId), eq(goodsDeliveryNotes.companyId, companyId)))
        .limit(1);

      if (!gdn) return res.status(404).json({ message: "GDN not found." });
      if (gdn.status !== "DRAFT") return res.status(409).json({ message: "This GDN has already been processed." });

      const grvNumberInput = typeof grvNumber === "string" ? grvNumber.trim() : "";
      if (access.requiresApproval) {
        const approval = await createApprovalRequest({
          companyId,
          type: APPROVAL_TYPES.GRN_CONFIRM,
          title: `Confirm GDN ${gdn.gdnNumber}${grvNumberInput ? ` → ${grvNumberInput}` : ""}`,
          description: typeof notes === "string" && notes.trim() ? notes : `Confirmation of goods delivery note ${gdn.gdnNumber}.`,
          payload: { gdnId, items, notes, landedCosts, allocationMethod, grvNumber },
          referenceType: "goods_delivery_note",
          referenceId: String(gdnId),
          requestedBy: userId,
        });
        return res.status(202).json({
          message: "GDN confirmation submitted for approval",
          requiresApproval: true,
          approvalId: approval.id,
        });
      }

      const result = await confirmGdnReceipt(companyId, {
        gdnId,
        items,
        notes,
        landedCosts,
        allocationMethod,
        grvNumber: grvNumberInput,
        userId,
      });

      res.status(200).json(result);
    } catch (error: any) {
      res.status(400).json({ message: error.message || "Failed to confirm GDN" });
    }
  });

  app.get("/api/companies/:companyId/inventory/transfers", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const filters = [eq(stockTransfers.companyId, companyId)];
      if (status && status !== "all") filters.push(eq(stockTransfers.status, status));
      const companyBranches = await storage.getBranches(companyId);
      const branchNameById = new Map(companyBranches.map((branch) => [branch.id, branch.name]));
      const companyLocations = await db.transaction(async (tx) =>
        ensureCompanyInventoryLocations(tx, companyId),
      );
      const locationById = new Map(companyLocations.map((location: any) => [location.id, location]));

      const rows = await db
        .select({
          transfer: stockTransfers,
          itemId: stockTransferItems.id,
          productId: stockTransferItems.productId,
          productName: products.name,
          productSku: products.sku,
          quantity: stockTransferItems.quantity,
          quantityReceived: stockTransferItems.quantityReceived,
          unitCost: stockTransferItems.unitCost,
        })
        .from(stockTransfers)
        .leftJoin(stockTransferItems, eq(stockTransferItems.transferId, stockTransfers.id))
        .leftJoin(products, eq(products.id, stockTransferItems.productId))
        .where(and(...filters))
        .orderBy(desc(stockTransfers.createdAt), asc(stockTransferItems.id));

      const grouped = new Map<number, any>();
      for (const row of rows) {
        if (!grouped.has(row.transfer.id)) {
          const fromLocation = row.transfer.fromLocationId ? locationById.get(row.transfer.fromLocationId) : null;
          const toLocation = row.transfer.toLocationId ? locationById.get(row.transfer.toLocationId) : null;
          grouped.set(row.transfer.id, {
            ...row.transfer,
            fromLocationName: fromLocation
              ? locationDisplayName(fromLocation)
              : row.transfer.fromBranchId
                ? branchNameById.get(row.transfer.fromBranchId) || `Branch ${row.transfer.fromBranchId}`
                : "Main Warehouse",
            toLocationName: toLocation
              ? locationDisplayName(toLocation)
              : row.transfer.toBranchId
                ? branchNameById.get(row.transfer.toBranchId) || `Branch ${row.transfer.toBranchId}`
                : "Main Warehouse",
            lineCount: 0,
            totalQuantity: 0,
            items: [],
          });
        }
        if (row.itemId) {
          const transfer = grouped.get(row.transfer.id);
          const qty = Number(row.quantity || 0);
          transfer.lineCount += 1;
          transfer.totalQuantity += qty;
          transfer.items.push({
            id: row.itemId,
            productId: row.productId,
            productName: row.productName || `Product ${row.productId}`,
            sku: row.productSku || "",
            quantity: qty,
            quantityReceived: row.quantityReceived === null ? null : Number(row.quantityReceived || 0),
            unitCost: Number(row.unitCost || 0),
          });
        }
      }

      res.json(Array.from(grouped.values()));
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch stock transfers" });
    }
  });

  const assertTransferPermission = async (req: any, companyId: number, action: "create" | "approve" | "dispatch" | "receive" | "cancel"): Promise<boolean> => {
    if (req.apiKeyCompanyId) return action !== "approve" && Number(req.apiKeyCompanyId) === companyId;
    const userId = req.user?.id;
    if (!userId) return false;
    if (req.user?.isSuperAdmin) return true;
    if (!(await userHasPermission(userId, companyId, "stock.transfer"))) return false;
    if (action === "approve" && !(await userHasPermission(userId, companyId, "stock.adjust.approve"))) return false;
    return true;
  };

  app.post("/api/companies/:companyId/inventory/transfers", requireAuthOrApiKey, async (req, res) => {
    try {
      const idempotencyKey = await sendIdempotentHit(req, res);
      if (idempotencyKey === false) return;
      const companyId = Number(req.params.companyId);
      if (!(await assertTransferPermission(req, companyId, "create"))) {
        return res.status(403).json({ message: "You do not have permission to transfer stock" });
      }
      const requestedFromLocationId = req.body?.fromLocationId ? Number(req.body.fromLocationId) : null;
      const requestedToLocationId = req.body?.toLocationId ? Number(req.body.toLocationId) : null;
      const requestedFromBranchId = req.body?.fromBranchId ? Number(req.body.fromBranchId) : null;
      const requestedToBranchId = req.body?.toBranchId ? Number(req.body.toBranchId) : null;
      // Status is workflow-owned: a client cannot create a transfer that is
      // already approved, in transit or dispatched.
      const transitCost = req.body?.transitCost ? Number(req.body.transitCost) : 0;
      const transitCostCurrency = req.body?.transitCostCurrency || "USD";
      const freightCarrier = req.body?.freightCarrier || null;
      const vehicleReg = req.body?.vehicleReg || null;
      const { items, notes } = req.body || {};

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: "Add at least one product to transfer." });
      }

      const result = await db.transaction(async (tx) => {
        // ── Sequential transfer number: TRF-YYYY-NNNN ──
        const year = new Date().getFullYear();
        const prefix = `TRF-${year}-`;
        const [lastTransfer] = await tx
          .select({ transferNumber: stockTransfers.transferNumber })
          .from(stockTransfers)
          .where(and(eq(stockTransfers.companyId, companyId), sql`transfer_number LIKE ${prefix + '%'}`))
          .orderBy(desc(stockTransfers.createdAt))
          .limit(1);
        const lastSeq = lastTransfer?.transferNumber?.startsWith(prefix)
          ? parseInt(lastTransfer.transferNumber.slice(prefix.length), 10) || 0
          : 0;
        const referenceId = `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;

        const fromLocation = await resolveInventoryLocation(tx, companyId, {
          locationId: requestedFromLocationId,
          branchId: requestedFromBranchId,
          defaultWarehouse: !requestedFromLocationId && !requestedFromBranchId,
        });
        const toLocation = await resolveInventoryLocation(tx, companyId, {
          locationId: requestedToLocationId,
          branchId: requestedToBranchId,
        });
        if (fromLocation.id === toLocation.id) {
          throw new Error("Select different source and destination locations.");
        }
        const fromBranchId = fromLocation.branchId || null;
        const toBranchId = toLocation.branchId || null;

        // Analytics come from the validated source location/department, never
        // from the request body, so every later GL line is fully dimensioned.
        const analytics = await resolveInvoiceAnalytics(companyId, {
          departmentId: (fromLocation as any)?.departmentId ?? req.body?.departmentId,
          costCenterId: req.body?.costCenterId,
          locationId: fromLocation.id,
        }, items);

        const [created] = await tx.insert(stockTransfers).values({
          companyId,
          transferNumber: referenceId,
          fromBranchId,
          toBranchId,
          fromLocationId: fromLocation.id,
          toLocationId: toLocation.id,
          departmentId: analytics?.departmentId ?? null,
          costCenterId: analytics?.costCenterId ?? null,
          status: "DRAFT",
          notes: notes || null,
          transitCost: transitCost.toFixed(2),
          transitCostCurrency,
          freightCarrier,
          vehicleReg,
        }).returning();

        for (const raw of items) {
          const productId = Number(raw.productId);
          const quantity = Number(raw.quantity);
          if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
            throw new Error("Each transfer line needs a product and positive quantity.");
          }

          const [product] = await tx.select({ costPrice: products.costPrice, name: products.name }).from(products).where(eq(products.id, productId)).limit(1);
          const unitCost = Number(raw.unitCost ?? product?.costPrice ?? 0);

          await tx.insert(stockTransferItems).values({
            transferId: created.id,
            productId,
            quantity: quantity.toString(),
            unitCost: unitCost.toString(),
            batchNumber: raw.batchNumber || null,
            expiryDate: raw.expiryDate ? new Date(raw.expiryDate) : null,
            notes: raw.notes || null,
          });
        }

        return { created, referenceId };
      });

      sendIdempotent(req, res, idempotencyKey, 201, {
        message: "Transfer order created",
        transfer: result.created,
        referenceId: result.referenceId
      });
    } catch (error: any) {
      res.status(400).json({ message: error.message || "Failed to transfer stock" });
    }
  });

  app.post("/api/companies/:companyId/inventory/transfers/:transferId/submit", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const transferId = Number(req.params.transferId);
      if (!(await assertTransferPermission(req, companyId, "create"))) {
        return res.status(403).json({ message: "You do not have permission to transfer stock" });
      }

      const [updated] = await db
        .update(stockTransfers)
        .set({ status: "PENDING_APPROVAL", updatedAt: new Date() })
        .where(and(eq(stockTransfers.id, transferId), eq(stockTransfers.companyId, companyId), eq(stockTransfers.status, "DRAFT")))
        .returning();

      if (!updated) {
        return res.status(400).json({ message: "Only draft transfers can be submitted for approval." });
      }
      res.json({ message: "Transfer submitted for approval", transfer: updated });
    } catch (error: any) {
      res.status(400).json({ message: error.message || "Failed to submit transfer" });
    }
  });

  app.post("/api/companies/:companyId/inventory/transfers/:transferId/approve", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const transferId = Number(req.params.transferId);
      if (!(await assertTransferPermission(req, companyId, "approve"))) {
        return res.status(403).json({ message: "You do not have permission to approve stock transfers" });
      }

      const [transfer] = await db.select()
        .from(stockTransfers)
        .where(and(eq(stockTransfers.id, transferId), eq(stockTransfers.companyId, companyId)))
        .limit(1);
      if (!transfer) return res.status(404).json({ message: "Transfer not found" });
      const reviewerId = String(req.user?.id || "");
      if (transfer.dispatchedBy && String(transfer.dispatchedBy) === reviewerId) {
        return res.status(403).json({ message: "You cannot approve a transfer you dispatched" });
      }

      const [updated] = await db
        .update(stockTransfers)
        .set({
          status: "APPROVED",
          approvedBy: reviewerId || null,
          approvedAt: new Date(),
          updatedAt: new Date()
        })
        .where(and(eq(stockTransfers.id, transferId), eq(stockTransfers.companyId, companyId), eq(stockTransfers.status, "PENDING_APPROVAL")))
        .returning();

      if (!updated) {
        return res.status(400).json({ message: "Only transfers in pending approval state can be approved." });
      }
      res.json({ message: "Transfer approved successfully", transfer: updated });
    } catch (error: any) {
      res.status(400).json({ message: error.message || "Failed to approve transfer" });
    }
  });

  app.post("/api/companies/:companyId/inventory/transfers/:transferId/dispatch", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const transferId = Number(req.params.transferId);
      if (!(await assertTransferPermission(req, companyId, "dispatch"))) {
        return res.status(403).json({ message: "You do not have permission to dispatch stock transfers" });
      }

      const result = await db.transaction(async (tx) => {
        const [transfer] = await tx
          .select()
          .from(stockTransfers)
          .where(and(eq(stockTransfers.id, transferId), eq(stockTransfers.companyId, companyId)))
          .limit(1).for("update");

        if (!transfer) throw new Error("Transfer not found.");
        if (transfer.status !== "APPROVED") {
          throw new Error("Only approved transfers can be dispatched.");
        }
        const dispatcherId = String(req.user?.id || "");
        if (transfer.approvedBy && String(transfer.approvedBy) === dispatcherId) {
          throw Object.assign(new Error("You cannot dispatch a transfer you approved"), { statusCode: 403 });
        }

        const fromLocation = await resolveInventoryLocation(tx, companyId, {
          locationId: transfer.fromLocationId,
          branchId: transfer.fromBranchId,
          defaultWarehouse: !transfer.fromLocationId && !transfer.fromBranchId,
        });
        const toLocation = await resolveInventoryLocation(tx, companyId, {
          locationId: transfer.toLocationId,
          branchId: transfer.toBranchId,
        });

        const items = await tx
          .select()
          .from(stockTransferItems)
          .where(eq(stockTransferItems.transferId, transferId));

        let totalTransferCost = 0;
        await lockProducts(tx, companyId, items.map((item) => item.productId));
        const transitLoc = await ensureTransitLocation(tx, companyId);
        for (const item of items) {
          const quantity = Number(item.quantity);
          const available = await getStockAtInventoryLocation(tx, item.productId, fromLocation.id);
          if (available < quantity) {
            const [prod] = await tx.select({ name: products.name }).from(products).where(eq(products.id, item.productId)).limit(1);
            throw new Error(`Insufficient stock at ${locationDisplayName(fromLocation)} for "${prod?.name || `Product ${item.productId}`}". Available: ${available}, Dispatched: ${quantity}.`);
          }

          const {calculateCOGS}=await import("./lib/inventory.js");
          const lineCost=await calculateCOGS(item.productId,quantity,companyId,fromLocation.branchId,tx);
          const unitCost=lineCost/quantity;
          await tx.update(stockTransferItems).set({unitCost:String(unitCost)}).where(eq(stockTransferItems.id,item.id));
          totalTransferCost += lineCost;
          const baseNotes = `${transfer.notes || "Stock transfer"}; ${locationDisplayName(fromLocation)} to ${locationDisplayName(toLocation)}`;

          // Deduct from source
          await adjustStockAtInventoryLocation(tx, item.productId, -quantity, fromLocation);

          // Add to virtual transit location
          await adjustStockAtInventoryLocation(tx, item.productId, quantity, transitLoc);

          // Log transaction for source
          await tx.insert(inventoryTransactions).values({
            companyId,
            branchId: transfer.fromBranchId,
            locationId: fromLocation.id,
            productId: item.productId,
            type: "TRANSFER_OUT",
            quantity: (-quantity).toString(),
            unitCost: unitCost.toString(),
            totalCost: lineCost.toString(),
            referenceType: "TRANSFER",
            referenceId: transfer.transferNumber,
            notes: baseNotes,
            createdBy: (req.user as any)?.id,
            remainingQuantity: "0",
            batchNumber: item.batchNumber,
            expiryDate: item.expiryDate,
          });

          // Log transaction for virtual transit location
          await tx.insert(inventoryTransactions).values({
            companyId,
            branchId: null, // Global transit
            locationId: transitLoc.id,
            productId: item.productId,
            type: "TRANSFER_IN",
            quantity: quantity.toString(),
            unitCost: unitCost.toString(),
            totalCost: lineCost.toString(),
            referenceType: "TRANSFER",
            referenceId: transfer.transferNumber,
            notes: `In-Transit - ${baseNotes}`,
            createdBy: (req.user as any)?.id,
            remainingQuantity: "0",
            batchNumber: item.batchNumber,
            expiryDate: item.expiryDate,
          });
        }

        // Post ledger entries
        if (totalTransferCost > 0) {
          const inventoryAccCode = await storage.getSystemAccountCode(companyId, "inventoryAccountCode", tx);
          const inTransitAccCode = await storage.getSystemAccountCode(companyId, "inventoryInTransitCode", tx)
            || await storage.getSystemAccountCode(companyId, "inventoryAccountCode", tx);
          if (inventoryAccCode && inTransitAccCode) {
            await storage.postToLedger(companyId, {
              entryDate: new Date(),
              description: `Transfer Dispatch ${transfer.transferNumber} — ${locationDisplayName(fromLocation)} → ${locationDisplayName(toLocation)}`,
              referenceType: "TRANSFER_DISPATCH",
              referenceId: transfer.transferNumber,
              createdBy: (req.user as any)?.id,
              lines: [
                { accountCode: inTransitAccCode, type: "DEBIT" as const, amount: totalTransferCost, departmentId: transfer.departmentId, costCenterId: transfer.costCenterId },
                { accountCode: inventoryAccCode, type: "CREDIT" as const, amount: totalTransferCost, departmentId: transfer.departmentId, costCenterId: transfer.costCenterId },
              ],
            }, tx);
          }
        }

        const [updated] = await tx
          .update(stockTransfers)
          .set({
            status: "IN_TRANSIT",
            dispatchedBy: (req.user as any)?.id || null,
            dispatchedAt: new Date(),
            updatedAt: new Date()
          })
          .where(and(eq(stockTransfers.id, transferId), eq(stockTransfers.companyId, companyId)))
          .returning();

        return updated;
      });

      res.json({ message: "Transfer dispatched successfully", transfer: result });
    } catch (error: any) {
      res.status(error.statusCode || 400).json({ message: error.message || "Failed to dispatch transfer" });
    }
  });

  app.post("/api/companies/:companyId/inventory/transfers/:transferId/receive", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const transferId = Number(req.params.transferId);
      if (!(await assertTransferPermission(req, companyId, "receive"))) {
        return res.status(403).json({ message: "You do not have permission to receive stock transfers" });
      }
      const { notes, items, varianceReason } = req.body || {};

      const result = await db.transaction(async (tx) => {
        const [transfer] = await tx
          .select()
          .from(stockTransfers)
          .where(and(eq(stockTransfers.id, transferId), eq(stockTransfers.companyId, companyId)))
          .limit(1).for("update");
        if (!transfer) throw new Error("Transfer not found.");
        if (transfer.status !== "IN_TRANSIT") throw new Error("Only in-transit transfers can be received.");
        const receiverId = String(req.user?.id || "");
        if (transfer.dispatchedBy && String(transfer.dispatchedBy) === receiverId) {
          throw Object.assign(new Error("You cannot receive a transfer you dispatched"), { statusCode: 403 });
        }
        if (transfer.varianceReason || transfer.receivedAt) {
          throw new Error("This transfer has already been received.");
        }
        const toLocation = await resolveInventoryLocation(tx, companyId, {
          locationId: transfer.toLocationId,
          branchId: transfer.toBranchId,
          defaultWarehouse: !transfer.toLocationId && !transfer.toBranchId,
        });

        const transferItems = await tx
          .select()
          .from(stockTransferItems)
          .where(eq(stockTransferItems.transferId, transferId));

        const itemMap = new Map<number, { quantityReceived?: number; quantityDamaged?: number; quantityLost?: number; batchNumber?: string; expiryDate?: Date | string }>(
          Array.isArray(items)
            ? items.map((item: any) => [Number(item.productId), item])
            : [],
        );

        await lockProducts(tx, companyId, transferItems.map((item) => item.productId));
        let totalDispatchedGoodsCost = 0;
        let totalReceivedGoodsCost = 0;
        let totalVarianceGoodsCost = 0;

        const itemDispatchedCosts = transferItems.map((item) => {
          const qtyDispatched = Number(item.quantity || 0);
          const unitCost = Number(item.unitCost || 0);
          const dispatchCost = qtyDispatched * unitCost;
          totalDispatchedGoodsCost += dispatchCost;
          return { id: item.id, productId: item.productId, dispatchCost, qtyDispatched, unitCost };
        });

        const transitCost = Number(transfer.transitCost || 0);

        for (const item of transferItems) {
          const dispatchCostInfo = itemDispatchedCosts.find(d => d.id === item.id)!;
          const expected = Number(item.quantity || 0);
          
          const inputItem = itemMap.get(item.productId) || {};
          const received = inputItem.quantityReceived !== undefined ? Number(inputItem.quantityReceived) : expected;
          const damaged = Number(inputItem.quantityDamaged || 0);
          const lost = Number(inputItem.quantityLost || 0);
          const batchNumber = inputItem.batchNumber || item.batchNumber || null;
          const expiryDate = inputItem.expiryDate ? new Date(inputItem.expiryDate) : (item.expiryDate ? new Date(item.expiryDate) : null);

          if ([received,damaged,lost].some(q=>!Number.isFinite(q) || q<0 || Math.abs(q*100-Math.round(q*100))>1e-7)) {
            throw new Error(`Invalid received quantity for product ${item.productId}.`);
          }

          let finalLost = lost;
          let finalDamaged = damaged;
          
          if (Math.round((received + damaged + lost)*100) !== Math.round(expected*100)) {
            const diff = expected - received;
            if (diff > 0 && damaged + lost === 0) {
              finalLost = diff;
            } else {
              throw new Error(`Sum of Received (${received}), Damaged (${damaged}), and Lost (${lost}) must equal Dispatched (${expected}) for product ${item.productId}.`);
            }
          }

          const unitCost = Number(item.unitCost || 0);
          const lineCostReceived = received * unitCost;
          totalReceivedGoodsCost += lineCostReceived;

          const varianceQty = finalLost + finalDamaged;
          const lineCostVariance = varianceQty * unitCost;
          totalVarianceGoodsCost += lineCostVariance;

          // Loss/damage is a stock adjustment: it may only be recognised by a
          // separate authorised reviewer, never by the dispatcher/receiver.
          if (varianceQty > 0) {
            if ((req as any).apiKeyCompanyId || !req.user?.id) {
              throw Object.assign(new Error("API keys cannot approve transit loss or damage"), { statusCode: 403 });
            }
            const reviewerId = String(req.user.id);
            await assertCanApproveType(reviewerId, companyId, APPROVAL_TYPES.STOCK_ADJUSTMENT, !!req.user.isSuperAdmin);
            await assertNotSelfApproval(
              String(transfer.dispatchedBy || transfer.approvedBy || ""),
              reviewerId,
              companyId,
              APPROVAL_TYPES.STOCK_ADJUSTMENT,
            );
          }

          let allocatedTransitCost = 0;
          if (transitCost > 0) {
            if (totalDispatchedGoodsCost > 0) {
              allocatedTransitCost = (dispatchCostInfo.dispatchCost / totalDispatchedGoodsCost) * transitCost;
            } else {
              allocatedTransitCost = (expected / transferItems.reduce((s, i) => s + Number(i.quantity), 0)) * transitCost;
            }
          }

          const effectiveUnitCost = unitCost + (received > 0 ? (allocatedTransitCost / received) : 0);

          await tx.update(stockTransferItems)
            .set({
              quantityReceived: received.toString(),
              quantityDamaged: finalDamaged.toString(),
              quantityLost: finalLost.toString(),
              batchNumber,
              expiryDate,
            })
            .where(eq(stockTransferItems.id, item.id));

          const transitLoc = await ensureTransitLocation(tx, companyId);
          await adjustStockAtInventoryLocation(tx, item.productId, -expected, transitLoc);

          // Log TRANSFER_OUT from virtual transit location
          await tx.insert(inventoryTransactions).values({
            companyId,
            branchId: null,
            locationId: transitLoc.id,
            productId: item.productId,
            type: "TRANSFER_OUT",
            quantity: (-expected).toString(),
            unitCost: unitCost.toString(),
            totalCost: (expected * unitCost * -1).toString(),
            referenceType: "TRANSFER",
            referenceId: transfer.transferNumber,
            notes: `Transit Out - Transfer ${transfer.transferNumber}`,
            createdBy: (req.user as any)?.id,
            remainingQuantity: "0",
          });

          if (received > 0) {
            await adjustStockAtInventoryLocation(tx, item.productId, received, toLocation);
          }

          await tx.insert(inventoryTransactions).values({
            companyId,
            branchId: toLocation.branchId || null,
            locationId: toLocation.id,
            productId: item.productId,
            type: "TRANSFER_IN",
            quantity: received.toString(),
            unitCost: effectiveUnitCost.toString(),
            totalCost: (received * effectiveUnitCost).toString(),
            referenceType: "TRANSFER",
            referenceId: transfer.transferNumber,
            notes: notes || transfer.notes || `Received transfer ${transfer.transferNumber}`,
            createdBy: (req.user as any)?.id,
            remainingQuantity: received.toString(),
            batchNumber,
            expiryDate,
          });

          if (varianceQty > 0) {
            await tx.insert(inventoryTransactions).values({
              companyId,
              branchId: null, // Global transit
              locationId: transitLoc.id,
              productId: item.productId,
              type: "ADJUSTMENT",
              quantity: (-varianceQty).toString(),
              unitCost: unitCost.toString(),
              totalCost: lineCostVariance.toString(),
              referenceType: "TRANSFER_VARIANCE",
              referenceId: transfer.transferNumber,
              notes: `Loss/Damage in transit for ${transfer.transferNumber}. Lost: ${finalLost}, Damaged: ${finalDamaged}. Reason: ${varianceReason || 'N/A'}`,
              createdBy: (req.user as any)?.id,
              remainingQuantity: "0",
            });
          }
        }

        const totalDebits = totalReceivedGoodsCost + transitCost + totalVarianceGoodsCost;
        if (totalDebits > 0) {
          const inventoryAccCode = await storage.getSystemAccountCode(companyId, "inventoryAccountCode", tx);
          const inTransitAccCode = await storage.getSystemAccountCode(companyId, "inventoryInTransitCode", tx)
            || await storage.getSystemAccountCode(companyId, "inventoryAccountCode", tx);
          const lossAccCode = await storage.getSystemAccountCode(companyId, "generalExpenseAccountCode", tx);
          const transitClearingAccCode = await storage.getSystemAccountCode(companyId, "landedCostClearingAccountCode", tx)
            || await storage.getSystemAccountCode(companyId, "accountsPayableCode", tx);

          const lines = [];

          const finalReceivedVal = totalReceivedGoodsCost + transitCost;
          const dimensions = { departmentId: transfer.departmentId, costCenterId: transfer.costCenterId };
          if (finalReceivedVal > 0 && inventoryAccCode) {
            lines.push({ accountCode: inventoryAccCode, type: "DEBIT" as const, amount: Number(finalReceivedVal.toFixed(2)), ...dimensions });
          }

          if (totalVarianceGoodsCost > 0 && lossAccCode) {
            lines.push({ accountCode: lossAccCode, type: "DEBIT" as const, amount: Number(totalVarianceGoodsCost.toFixed(2)), ...dimensions });
          }

          if (totalDispatchedGoodsCost > 0 && inTransitAccCode) {
            lines.push({ accountCode: inTransitAccCode, type: "CREDIT" as const, amount: Number(totalDispatchedGoodsCost.toFixed(2)), ...dimensions });
          }

          if (transitCost > 0 && transitClearingAccCode) {
            lines.push({ accountCode: transitClearingAccCode, type: "CREDIT" as const, amount: Number(transitCost.toFixed(2)), ...dimensions });
          }

          if (lines.length >= 2) {
            await storage.postToLedger(companyId, {
              entryDate: new Date(),
              description: `Transfer Receipt ${transfer.transferNumber} — Received at ${toLocation.name}${transitCost > 0 ? ' (Freight Capitalized)' : ''}${totalVarianceGoodsCost > 0 ? ' (Transit Variance Logged)' : ''}`,
              referenceType: "TRANSFER_RECEIPT",
              referenceId: transfer.transferNumber,
              createdBy: (req.user as any)?.id,
              lines,
            }, tx);
          }
        }

        const [updated] = await tx.update(stockTransfers).set({
          status: "RECEIVED",
          varianceReason: varianceReason || null,
          receivedBy: (req.user as any)?.id || null,
          receivedAt: new Date(),
          updatedAt: new Date(),
        }).where(and(eq(stockTransfers.id, transferId), eq(stockTransfers.companyId, companyId))).returning();
        return updated;
      });

      res.json({ message: "Transfer received and stock posted", transfer: result });
    } catch (error: any) {
      res.status(error.statusCode || 400).json({ message: error.message || "Failed to receive transfer" });
    }
  });

  app.post("/api/companies/:companyId/inventory/transfers/:transferId/cancel", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const transferId = Number(req.params.transferId);
      if (!(await assertTransferPermission(req, companyId, "cancel"))) {
        return res.status(403).json({ message: "You do not have permission to cancel stock transfers" });
      }
      const result = await db.transaction(async (tx) => {
        const [transfer] = await tx
          .select()
          .from(stockTransfers)
          .where(and(eq(stockTransfers.id, transferId), eq(stockTransfers.companyId, companyId)))
          .limit(1).for("update");
        if (!transfer) throw new Error("Transfer not found.");
        
        if (transfer.status === "CANCELLED" || transfer.status === "RECEIVED") {
          throw new Error("Transfer is already completed or cancelled.");
        }
        const cancellerId = String(req.user?.id || "");
        if (transfer.dispatchedBy && String(transfer.dispatchedBy) === cancellerId) {
          throw Object.assign(new Error("You cannot cancel a transfer you dispatched"), { statusCode: 403 });
        }

        const wasDispatched = transfer.status === "IN_TRANSIT";

        if (wasDispatched) {
          const fromLocation = await resolveInventoryLocation(tx, companyId, {
            locationId: transfer.fromLocationId,
            branchId: transfer.fromBranchId,
            defaultWarehouse: !transfer.fromLocationId && !transfer.fromBranchId,
          });
          const items = await tx.select().from(stockTransferItems).where(eq(stockTransferItems.transferId, transferId));
          let totalReversalCost = 0;
          for (const item of items) {
            const quantity = Number(item.quantity || 0);
            await adjustStockAtInventoryLocation(tx, item.productId, quantity, fromLocation);
            const transit=await ensureTransitLocation(tx,companyId);
            await adjustStockAtInventoryLocation(tx,item.productId,-quantity,transit);
            const cost=quantity*Number(item.unitCost || 0);
            for(const restore of [false,true]) {
              await tx.insert(inventoryTransactions).values({
                companyId,branchId:restore?fromLocation.branchId:null,locationId:restore?fromLocation.id:transit.id,
                productId:item.productId,type:restore?"TRANSFER_IN":"TRANSFER_OUT",
                quantity:String(restore?quantity:-quantity),remainingQuantity:restore?String(quantity):"0",
                unitCost:String(item.unitCost),totalCost:String(cost),referenceType:"TRANSFER_REVERSAL",
                referenceId:transfer.transferNumber,createdBy:cancellerId,notes:"Cancelled transfer "+transfer.transferNumber
              });
            }
            totalReversalCost += cost;
          }

          // Reverse Ledger if was dispatched
          if (totalReversalCost > 0) {
            const inventoryAccCode = await storage.getSystemAccountCode(companyId, "inventoryAccountCode", tx);
            const inTransitAccCode = await storage.getSystemAccountCode(companyId, "inventoryInTransitCode", tx)
              || await storage.getSystemAccountCode(companyId, "inventoryAccountCode", tx);
            if (inventoryAccCode && inTransitAccCode) {
              await storage.postToLedger(companyId, {
                entryDate: new Date(),
                description: `Transfer Reversal/Cancellation ${transfer.transferNumber}`,
                referenceType: "TRANSFER_REVERSAL",
                referenceId: transfer.transferNumber,
                createdBy: (req.user as any)?.id,
                lines: [
                  { accountCode: inventoryAccCode, type: "DEBIT" as const, amount: totalReversalCost, departmentId: transfer.departmentId, costCenterId: transfer.costCenterId },
                  { accountCode: inTransitAccCode, type: "CREDIT" as const, amount: totalReversalCost, departmentId: transfer.departmentId, costCenterId: transfer.costCenterId },
                ],
              }, tx);
            }
          }
        }

        const [updated] = await tx.update(stockTransfers).set({
          status: "CANCELLED",
          cancelledBy: (req.user as any)?.id || null,
          cancelledAt: new Date(),
          updatedAt: new Date(),
        }).where(and(eq(stockTransfers.id, transferId), eq(stockTransfers.companyId, companyId))).returning();
        return updated;
      });

      res.json({ message: "Transfer cancelled successfully", transfer: result });
    } catch (error: any) {
      res.status(error.statusCode || 400).json({ message: error.message || "Failed to cancel transfer" });
    }
  });

  app.get("/api/companies/:companyId/grvs", requireAuthOrApiKey, async (req, res) => {
    try {
    const companyId = Number(req.params.companyId);
    const branchId = getBranchId(req);
    
    const invoiceFilters: any[] = [eq(supplierInvoices.companyId, companyId)];

    const invoices = await db
      .select({
        id: supplierInvoices.id,
        invoiceNumber: supplierInvoices.invoiceNumber,
        grvReference: supplierInvoices.grvReference,
        referenceGdnId: supplierInvoices.referenceGdnId,
      })
      .from(supplierInvoices)
      .where(and(...invoiceFilters));

    const invoiceByGrvRef = new Map<string, { id: number; invoiceNumber: string }>();
    const invoiceByGdnId = new Map<number, { id: number; invoiceNumber: string }>();
    for (const inv of invoices) {
      if (inv.grvReference) {
        invoiceByGrvRef.set(inv.grvReference, { id: inv.id, invoiceNumber: inv.invoiceNumber });
      }
      if (inv.referenceGdnId) {
        invoiceByGdnId.set(inv.referenceGdnId, { id: inv.id, invoiceNumber: inv.invoiceNumber });
      }
    }

    const gdnQuery = db
      .select({
        id: goodsDeliveryNotes.id,
        confirmedGrvNumber: goodsDeliveryNotes.confirmedGrvNumber,
        purchaseOrderId: goodsDeliveryNotes.purchaseOrderId,
        status: goodsDeliveryNotes.status,
      })
      .from(goodsDeliveryNotes)
      .leftJoin(purchaseOrders, eq(goodsDeliveryNotes.purchaseOrderId, purchaseOrders.id))
      .where(branchId 
        ? and(eq(goodsDeliveryNotes.companyId, companyId), eq(purchaseOrders.branchId, branchId)) 
        : eq(goodsDeliveryNotes.companyId, companyId));

    const gdnRecords = await gdnQuery;

    const gdnByGrvNumber = new Map<string, { id: number, purchaseOrderId: number | null }>();
    for (const gdn of gdnRecords) {
      if (gdn.confirmedGrvNumber) {
        gdnByGrvNumber.set(gdn.confirmedGrvNumber, { id: gdn.id, purchaseOrderId: gdn.purchaseOrderId });
      }
    }

    const poFilters = [eq(purchaseOrders.companyId, companyId)];
    if (branchId) {
      poFilters.push(eq(purchaseOrders.branchId, branchId));
    }

    // 1. PO Items for 3-way match
    const poItems = await db
      .select({
        purchaseOrderId: purchaseOrderItems.purchaseOrderId,
        productId: purchaseOrderItems.productId,
        quantity: purchaseOrderItems.quantity,
        unitCost: purchaseOrderItems.unitCost,
      })
      .from(purchaseOrderItems)
      .innerJoin(purchaseOrders, eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id))
      .where(and(...poFilters));

    const poItemsMap = new Map<number, any[]>();
    for (const item of poItems) {
      if (!poItemsMap.has(item.purchaseOrderId)) {
        poItemsMap.set(item.purchaseOrderId, []);
      }
      poItemsMap.get(item.purchaseOrderId)!.push(item);
    }

    // 2. Invoice Items for 3-way match
    const invoiceItems = await db
      .select({
        supplierInvoiceId: supplierInvoiceItems.supplierInvoiceId,
        productId: supplierInvoiceItems.productId,
        quantity: supplierInvoiceItems.quantity,
        unitPrice: supplierInvoiceItems.unitPrice,
        totalPrice: supplierInvoiceItems.totalPrice,
      })
      .from(supplierInvoiceItems)
      .innerJoin(supplierInvoices, eq(supplierInvoiceItems.supplierInvoiceId, supplierInvoices.id))
      .where(eq(supplierInvoices.companyId, companyId));

    const invoiceItemsMap = new Map<number, any[]>();
    for (const item of invoiceItems) {
      if (!invoiceItemsMap.has(item.supplierInvoiceId)) {
        invoiceItemsMap.set(item.supplierInvoiceId, []);
      }
      invoiceItemsMap.get(item.supplierInvoiceId)!.push(item);
    }

    const persistedMatches = await db
      .select()
      .from(supplierBillMatches)
      .where(eq(supplierBillMatches.companyId, companyId));
    const persistedMatchByInvoice = new Map<number, any>();
    for (const match of persistedMatches) {
      persistedMatchByInvoice.set(match.supplierInvoiceId, match);
    }

    // Helper for matching status. New bills use the persisted, line-level result; older
    // bills without a persisted row still use the legacy aggregate helper.
    function getMatchingStatus(
      purchaseOrderId: number | null,
      invoiceId: number | null,
      grvQty: number,
      grvCost: number
    ) {
      if (!invoiceId) return "PENDING_INVOICE";
      const persisted = persistedMatchByInvoice.get(invoiceId);
      if (persisted) return persisted.status;
      const invLines = invoiceItemsMap.get(invoiceId) || [];
      if (!purchaseOrderId) return threeWayMatchStatus(null, grvQty, grvCost, invLines);
      return threeWayMatchStatus(poItemsMap.get(purchaseOrderId) || [], grvQty, grvCost, invLines);
    }

    // 3. Landed Cost Components
    const costComponents = await db
      .select({
        transactionId: inventoryCostComponents.inventoryTransactionId,
        type: inventoryCostComponents.type,
        totalCost: inventoryCostComponents.totalCost,
      })
      .from(inventoryCostComponents)
      .innerJoin(inventoryTransactions, eq(inventoryCostComponents.inventoryTransactionId, inventoryTransactions.id))
      .where(and(
        eq(inventoryTransactions.companyId, companyId),
        eq(inventoryTransactions.type, "STOCK_IN")
      ));

    const costComponentsByTxId = new Map<number, any[]>();
    for (const comp of costComponents) {
      if (!costComponentsByTxId.has(comp.transactionId)) {
        costComponentsByTxId.set(comp.transactionId, []);
      }
      costComponentsByTxId.get(comp.transactionId)!.push(comp);
    }

    // 4. Serial Numbers
    const serials = await db
      .select({
        transactionId: productSerialNumbers.receivedInventoryTransactionId,
        serialNumber: productSerialNumbers.serialNumber,
      })
      .from(productSerialNumbers)
      .where(eq(productSerialNumbers.companyId, companyId));

    const serialsByTxId = new Map<number, string[]>();
    for (const item of serials) {
      if (item.transactionId) {
        if (!serialsByTxId.has(item.transactionId)) {
          serialsByTxId.set(item.transactionId, []);
        }
        serialsByTxId.get(item.transactionId)!.push(item.serialNumber);
      }
    }

    // 5. AP Accrual Ledger Entries
    const ledgerLines = await db
      .select({
        journalEntryId: ledgerEntries.journalEntryId,
        referenceId: journalEntries.referenceId,
        accountCode: accounts.code,
        accountName: accounts.name,
        type: ledgerEntries.type,
        amount: ledgerEntries.amount,
        description: journalEntries.description,
      })
      .from(ledgerEntries)
      .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
      .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
      .where(and(
        eq(journalEntries.companyId, companyId),
        eq(journalEntries.referenceType, "GRV")
      ));

    const ledgerLinesByGrvRef = new Map<string, any[]>();
    const journalsByGrvRef = new Map<string, { id: number; description: string }>();
    for (const line of ledgerLines) {
      if (line.referenceId) {
        if (!ledgerLinesByGrvRef.has(line.referenceId)) {
          ledgerLinesByGrvRef.set(line.referenceId, []);
        }
        ledgerLinesByGrvRef.get(line.referenceId)!.push({
          accountCode: line.accountCode,
          accountName: line.accountName,
          type: line.type,
          amount: Number(line.amount),
        });
        journalsByGrvRef.set(line.referenceId, { id: line.journalEntryId, description: line.description });
      }
    }

    const rows = await db
      .select({
        id: inventoryTransactions.id,
        productId: inventoryTransactions.productId,
        productName: products.name,
        productSku: products.sku,
        productTaxRate: products.taxRate,
        productTaxTypeId: products.taxTypeId,
        taxTypeName: taxTypes.name,
        taxTypeCode: taxTypes.code,
        supplierId: inventoryTransactions.supplierId,
        supplierName: suppliers.name,
        quantity: inventoryTransactions.quantity,
        unitCost: inventoryTransactions.unitCost,
        totalCost: inventoryTransactions.totalCost,
        referenceId: inventoryTransactions.referenceId,
        notes: inventoryTransactions.notes,
        createdAt: inventoryTransactions.createdAt,
        userName: users.username,
      })
      .from(inventoryTransactions)
      .leftJoin(products, eq(products.id, inventoryTransactions.productId))
      .leftJoin(taxTypes, eq(taxTypes.id, products.taxTypeId))
      .leftJoin(suppliers, eq(suppliers.id, inventoryTransactions.supplierId))
      .leftJoin(users, eq(users.id, inventoryTransactions.createdBy))
      .where(and(
        eq(inventoryTransactions.companyId, companyId),
        eq(inventoryTransactions.type, "STOCK_IN")
      ))
      .orderBy(desc(inventoryTransactions.createdAt));

    const grouped = new Map<string, any>();
    for (const row of rows) {
      const fallbackId = `HIST-${row.id}`;
      const fallbackNumber = `GRV-HIST-${String(row.id).padStart(6, "0")}`;
      const grvId = row.referenceId || fallbackId;
      const qty = Number(row.quantity || 0);
      const cost = Number(row.totalCost || (Number(row.unitCost || 0) * qty));
      const gdnInfo = gdnByGrvNumber.get(grvId);
      const matchedInvoice = invoiceByGrvRef.get(grvId) || (gdnInfo ? invoiceByGdnId.get(gdnInfo.id) : undefined);
      const purchaseOrderId = gdnInfo ? gdnInfo.purchaseOrderId : null;

      if (!grouped.has(grvId)) {
        grouped.set(grvId, {
          id: grvId,
          grvNumber: row.referenceId || fallbackNumber,
          supplierId: row.supplierId || null,
          supplierName: row.supplierName || "N/A",
          createdAt: row.createdAt,
          createdBy: row.userName || "System",
          notes: row.notes || "",
          status: "POSTED",
          invoiceId: matchedInvoice ? matchedInvoice.id : null,
          invoiceNumber: matchedInvoice ? matchedInvoice.invoiceNumber : null,
          purchaseOrderId,
          landedCostsBreakdown: { freight: 0, duty: 0, handling: 0 },
          serialNumbers: [],
          journalEntry: null,
          lineCount: 0,
          totalQuantity: 0,
          totalCost: 0,
        });
      }

      const item = grouped.get(grvId);
      item.lineCount += 1;
      item.totalQuantity += qty;
      item.totalCost += cost;

      // Landed cost breakdown aggregation
      const components = costComponentsByTxId.get(row.id) || [];
      for (const comp of components) {
        const type = comp.type.toLowerCase();
        if (type === "freight" || type === "duty" || type === "handling") {
          item.landedCostsBreakdown[type] += Number(comp.totalCost);
        }
      }

      // Serial numbers aggregation
      const lineSerials = serialsByTxId.get(row.id) || [];
      item.serialNumbers.push(...lineSerials);

      if (row.createdAt && item.createdAt && row.createdAt < item.createdAt) {
        item.createdAt = row.createdAt;
      }

      if (!item.supplierName || item.supplierName === "N/A") {
        item.supplierName = row.supplierName || "N/A";
      }
    }

    // Attach GL journal entries and match statuses to grouped items
    for (const [grvId, item] of grouped.entries()) {
      const je = journalsByGrvRef.get(grvId);
      if (je) {
        item.journalEntry = {
          id: je.id,
          description: je.description,
          lines: ledgerLinesByGrvRef.get(grvId) || [],
        };
      }
      item.matchingStatus = getMatchingStatus(
        item.purchaseOrderId,
        item.invoiceId,
        item.totalQuantity,
        item.totalCost
      );
      item.matchingApprovalStatus = item.invoiceId
        ? (persistedMatchByInvoice.get(item.invoiceId)?.approvalStatus || "NOT_REQUIRED")
        : "NOT_REQUIRED";
    }

    const gdnRows = await db
      .select({
        id: goodsDeliveryNotes.id,
        gdnNumber: goodsDeliveryNotes.gdnNumber,
        purchaseOrderId: goodsDeliveryNotes.purchaseOrderId,
        supplierId: goodsDeliveryNotes.supplierId,
        supplierName: suppliers.name,
        createdAt: goodsDeliveryNotes.createdAt,
        createdBy: users.username,
        notes: goodsDeliveryNotes.notes,
        status: goodsDeliveryNotes.status,
        quantity: goodsDeliveryNoteItems.quantityReceived,
        unitCost: goodsDeliveryNoteItems.unitCost,
      })
      .from(goodsDeliveryNotes)
      .leftJoin(suppliers, eq(suppliers.id, goodsDeliveryNotes.supplierId))
      .leftJoin(users, eq(users.id, goodsDeliveryNotes.createdBy))
      .leftJoin(goodsDeliveryNoteItems, eq(goodsDeliveryNoteItems.gdnId, goodsDeliveryNotes.id))
      .leftJoin(products, eq(products.id, goodsDeliveryNoteItems.productId))
      .where(and(eq(goodsDeliveryNotes.companyId, companyId), eq(goodsDeliveryNotes.status, "DRAFT")));

    for (const row of gdnRows) {
      const grvId = String(row.id);
      const qty = Number(row.quantity || 0);
      const cost = Number(row.unitCost || 0) * qty;
      const matchedInvoice = invoiceByGdnId.get(row.id);

      if (!grouped.has(grvId)) {
        grouped.set(grvId, {
          id: grvId,
          grvNumber: row.gdnNumber,
          supplierId: row.supplierId,
          supplierName: row.supplierName || "N/A",
          createdAt: row.createdAt,
          createdBy: row.createdBy || "System",
          notes: row.notes || "",
          status: row.status,
          invoiceId: matchedInvoice ? matchedInvoice.id : null,
          invoiceNumber: matchedInvoice ? matchedInvoice.invoiceNumber : null,
          purchaseOrderId: row.purchaseOrderId,
          landedCostsBreakdown: { freight: 0, duty: 0, handling: 0 },
          serialNumbers: [],
          journalEntry: null,
          matchingStatus: "PENDING_INVOICE",
          lineCount: 0,
          totalQuantity: 0,
          totalCost: 0,
        });
      }

      const item = grouped.get(grvId);
      item.lineCount += 1;
      item.totalQuantity += qty;
      item.totalCost += cost;
    }

    res.json(Array.from(grouped.values()).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)));
    } catch (err: any) {
      console.error("List GRVs Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list GRVs" });
    }
  });

  app.get("/api/companies/:companyId/grvs/:grvId", requireAuthOrApiKey, async (req, res) => {
    try {
    const companyId = Number(req.params.companyId);
    const { grvId } = req.params;
    const legacyId = grvId.startsWith("LEGACY-")
      ? Number(grvId.replace("LEGACY-", ""))
      : grvId.startsWith("HIST-")
        ? Number(grvId.replace("HIST-", ""))
        : null;

    if ((grvId.startsWith("LEGACY-") || grvId.startsWith("HIST-")) && (!legacyId || Number.isNaN(legacyId))) {
      return res.status(404).json({ message: "GRV not found" });
    }

    if (!legacyId) {
      const gdnIdNum = Number(grvId);
      const [gdn] = await db
        .select({
          id: goodsDeliveryNotes.id,
          gdnNumber: goodsDeliveryNotes.gdnNumber,
          status: goodsDeliveryNotes.status,
          createdAt: goodsDeliveryNotes.createdAt,
          notes: goodsDeliveryNotes.notes,
          taxInclusive: goodsDeliveryNotes.taxInclusive,
          supplierId: goodsDeliveryNotes.supplierId,
          supplierName: suppliers.name,
          createdBy: users.username,
          purchaseOrderId: goodsDeliveryNotes.purchaseOrderId,
          confirmedGrvNumber: goodsDeliveryNotes.confirmedGrvNumber,
        })
        .from(goodsDeliveryNotes)
        .leftJoin(suppliers, eq(suppliers.id, goodsDeliveryNotes.supplierId))
        .leftJoin(users, eq(users.id, goodsDeliveryNotes.createdBy))
        .where(
          and(
            eq(goodsDeliveryNotes.companyId, companyId),
            or(
              eq(goodsDeliveryNotes.gdnNumber, grvId),
              eq(goodsDeliveryNotes.confirmedGrvNumber, grvId),
              Number.isNaN(gdnIdNum) ? sql`false` : eq(goodsDeliveryNotes.id, gdnIdNum)
            )
          )
        )
        .limit(1);

        if (gdn) {
          const items = await db
            .select({
              id: goodsDeliveryNoteItems.id,
              productId: goodsDeliveryNoteItems.productId,
              accountCode: goodsDeliveryNoteItems.accountCode,
              description: goodsDeliveryNoteItems.description,
              productName: products.name,
              productSku: products.sku,
              taxRate: goodsDeliveryNoteItems.taxRate,
              taxTypeId: goodsDeliveryNoteItems.taxTypeId,
              taxAmount: goodsDeliveryNoteItems.taxAmount,
              isRecoverable: goodsDeliveryNoteItems.isRecoverable,
              taxTypeName: taxTypes.name,
              taxTypeCode: taxTypes.code,
              quantity: goodsDeliveryNoteItems.quantityReceived,
              unitCost: goodsDeliveryNoteItems.unitCost,
              costPrice: products.costPrice,
            })
            .from(goodsDeliveryNoteItems)
            .leftJoin(products, eq(products.id, goodsDeliveryNoteItems.productId))
            .leftJoin(taxTypes, eq(taxTypes.id, goodsDeliveryNoteItems.taxTypeId))
            .where(eq(goodsDeliveryNoteItems.gdnId, gdn.id));

          const lines = items.map(item => {
            const qty = Number(item.quantity || 0);
            const unitCost = Number(item.unitCost || item.costPrice || 0);
            return {
              id: item.id,
              productId: item.productId,
              accountCode: item.accountCode,
              description: item.description,
              productName: item.productName || item.description || (item.productId ? `Product ${item.productId}` : 'Expense/Service'),
              sku: item.productSku || item.accountCode || "",
              quantity: qty,
              unitCost,
              totalCost: qty * unitCost,
              taxRate: Number(item.taxRate || 0),
              taxTypeId: item.taxTypeId || null,
              taxAmount: Number(item.taxAmount || 0),
              isRecoverable: item.isRecoverable !== false,
              taxTypeName: item.taxTypeName || null,
              taxTypeCode: item.taxTypeCode || null,
            };
          });

          const totalQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);
          const totalCost = lines.reduce((sum, line) => sum + line.totalCost, 0);

          // A bill may reference this receiving document either by its GRV number or by the GDN id.
          const billLinks: any[] = [eq(supplierInvoices.referenceGdnId, gdn.id)];
          if (gdn.confirmedGrvNumber) billLinks.push(eq(supplierInvoices.grvReference, gdn.confirmedGrvNumber));
          const [linkedBill] = await db
            .select({
              id: supplierInvoices.id,
              invoiceNumber: supplierInvoices.invoiceNumber,
            })
            .from(supplierInvoices)
            .where(and(
              eq(supplierInvoices.companyId, companyId),
              or(...billLinks)
            ))
            .limit(1);

          const invLines = linkedBill
            ? await db.select().from(supplierInvoiceItems).where(eq(supplierInvoiceItems.supplierInvoiceId, linkedBill.id))
            : [];
          const poLines = gdn.purchaseOrderId
            ? await db.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, gdn.purchaseOrderId))
            : null;
          const persistedMatch = linkedBill
            ? await getPersistedSupplierBillMatch(db, companyId, linkedBill.id)
            : null;

          return res.json({
            id: String(gdn.id),
            grvNumber: gdn.confirmedGrvNumber || gdn.gdnNumber,
            createdAt: gdn.createdAt,
            createdBy: gdn.createdBy || "System",
            supplierId: gdn.supplierId,
            supplierName: gdn.supplierName || "N/A",
            notes: gdn.notes || "",
            status: gdn.status,
            taxInclusive: !!gdn.taxInclusive,
            invoiceId: linkedBill ? linkedBill.id : null,
            invoiceNumber: linkedBill ? linkedBill.invoiceNumber : null,
            purchaseOrderId: gdn.purchaseOrderId || null,
            matchingStatus: persistedMatch?.status || threeWayMatchStatus(poLines, totalQuantity, totalCost, linkedBill ? invLines : null),
            matchingApprovalStatus: persistedMatch?.approvalStatus || "NOT_REQUIRED",
            totalQuantity,
            totalCost,
            lines,
          });
        }
    }

    const whereClause =
      (grvId.startsWith("LEGACY-") || grvId.startsWith("HIST-"))
        ? and(
            eq(inventoryTransactions.companyId, companyId),
            eq(inventoryTransactions.type, "STOCK_IN"),
            eq(inventoryTransactions.id, legacyId!),
          )
        : and(
            eq(inventoryTransactions.companyId, companyId),
            eq(inventoryTransactions.type, "STOCK_IN"),
            eq(inventoryTransactions.referenceId, grvId),
          );

    const rows = await db
      .select({
        id: inventoryTransactions.id,
        productId: inventoryTransactions.productId,
        productName: products.name,
        productSku: products.sku,
        productTaxRate: products.taxRate,
        productTaxTypeId: products.taxTypeId,
        taxTypeName: taxTypes.name,
        taxTypeCode: taxTypes.code,
        supplierId: inventoryTransactions.supplierId,
        supplierName: suppliers.name,
        quantity: inventoryTransactions.quantity,
        unitCost: inventoryTransactions.unitCost,
        totalCost: inventoryTransactions.totalCost,
        referenceId: inventoryTransactions.referenceId,
        notes: inventoryTransactions.notes,
        createdAt: inventoryTransactions.createdAt,
        userName: users.username,
      })
      .from(inventoryTransactions)
      .leftJoin(products, eq(products.id, inventoryTransactions.productId))
      .leftJoin(taxTypes, eq(taxTypes.id, products.taxTypeId))
      .leftJoin(suppliers, eq(suppliers.id, inventoryTransactions.supplierId))
      .leftJoin(users, eq(users.id, inventoryTransactions.createdBy))
      .where(whereClause)
      .orderBy(asc(inventoryTransactions.id));

    if (!rows.length) {
      return res.status(404).json({ message: "GRV not found" });
    }

    const lines = rows.map((row) => {
      const qty = Number(row.quantity || 0);
      const unitCost = Number(row.unitCost || 0);
      return {
        id: row.id,
        productId: row.productId,
        productName: row.productName || `Product ${row.productId}`,
        sku: row.productSku || "",
        quantity: qty,
        unitCost,
        totalCost: Number(row.totalCost || qty * unitCost),
        taxRate: Number(row.productTaxRate || 0),
        taxTypeId: row.productTaxTypeId || null,
        taxTypeName: row.taxTypeName || null,
        taxTypeCode: row.taxTypeCode || null,
      };
    });

    const totalQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);
    const totalCost = lines.reduce((sum, line) => sum + line.totalCost, 0);
    const first = rows[0];
    const txIds = rows.map(r => r.id);

    // Fetch PO ID from GDN
    const [linkedGdn] = await db
      .select({
        id: goodsDeliveryNotes.id,
        purchaseOrderId: goodsDeliveryNotes.purchaseOrderId,
      })
      .from(goodsDeliveryNotes)
      .where(and(
        eq(goodsDeliveryNotes.companyId, companyId),
        eq(goodsDeliveryNotes.confirmedGrvNumber, grvId)
      ))
      .limit(1);

    const purchaseOrderId = linkedGdn ? linkedGdn.purchaseOrderId : null;

    // A bill may point at this GRV by its number or by the receiving document id.
    const billLinks: any[] = [eq(supplierInvoices.grvReference, grvId)];
    if (linkedGdn) billLinks.push(eq(supplierInvoices.referenceGdnId, linkedGdn.id));
    const [matchingInvoice] = await db
      .select({
        id: supplierInvoices.id,
        invoiceNumber: supplierInvoices.invoiceNumber,
      })
      .from(supplierInvoices)
      .where(and(
        eq(supplierInvoices.companyId, companyId),
        or(...billLinks)
      ))
      .limit(1);

    const invoiceId = matchingInvoice ? matchingInvoice.id : null;

    // Fetch PO items & Invoice items for match status
    const poLines = purchaseOrderId ? await db.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, purchaseOrderId)) : null;
    const invLines = invoiceId ? await db.select().from(supplierInvoiceItems).where(eq(supplierInvoiceItems.supplierInvoiceId, invoiceId)) : null;
    const persistedMatch = invoiceId ? await getPersistedSupplierBillMatch(db, companyId, invoiceId) : null;
    const matchingStatus = persistedMatch?.status || threeWayMatchStatus(poLines, totalQuantity, totalCost, invLines);

    // Landed cost components
    const costComps = txIds.length > 0 ? await db
      .select()
      .from(inventoryCostComponents)
      .where(inArray(inventoryCostComponents.inventoryTransactionId, txIds)) : [];

    const landedCostsBreakdown: Record<string, number> = { freight: 0, duty: 0, handling: 0 };
    for (const comp of costComps) {
      const type = comp.type.toLowerCase();
      if (type === "freight" || type === "duty" || type === "handling") {
        landedCostsBreakdown[type] += Number(comp.totalCost);
      }
    }

    // Serial numbers
    const serialsList = txIds.length > 0 ? await db
      .select()
      .from(productSerialNumbers)
      .where(and(
        eq(productSerialNumbers.companyId, companyId),
        inArray(productSerialNumbers.receivedInventoryTransactionId, txIds)
      )) : [];
    const serialNumbers = serialsList.map(s => s.serialNumber);

    // GL AP Accrual
    const [je] = await db
      .select()
      .from(journalEntries)
      .where(and(
        eq(journalEntries.companyId, companyId),
        eq(journalEntries.referenceType, "GRV"),
        eq(journalEntries.referenceId, grvId)
      ))
      .limit(1);

    let journalEntry = null;
    if (je) {
      const jLines = await db
        .select({
          accountCode: accounts.code,
          accountName: accounts.name,
          type: ledgerEntries.type,
          amount: ledgerEntries.amount,
        })
        .from(ledgerEntries)
        .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
        .where(eq(ledgerEntries.journalEntryId, je.id));

      journalEntry = {
        id: je.id,
        description: je.description,
        lines: jLines.map(l => ({ ...l, amount: Number(l.amount) })),
      };
    }

    res.json({
      id: grvId,
      grvNumber: first.referenceId || `GRV-HIST-${String(legacyId || first.id).padStart(6, "0")}`,
      createdAt: first.createdAt,
      createdBy: first.userName || "System",
      supplierId: first.supplierId || null,
      supplierName: first.supplierName || "N/A",
      notes: first.notes || "",
      totalQuantity,
      totalCost,
      status: "POSTED",
      invoiceId,
      invoiceNumber: matchingInvoice ? matchingInvoice.invoiceNumber : null,
      purchaseOrderId,
      matchingStatus,
      matchingApprovalStatus: persistedMatch?.approvalStatus || "NOT_REQUIRED",
      landedCostsBreakdown,
      serialNumbers,
      journalEntry,
      lines,
    });
    } catch (err: any) {
      console.error("Get GRV Detail Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to get GRV details" });
    }
  });

  // Expense Routes
  app.get("/api/companies/:companyId/expenses", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!(await assertAccountingAccess(req, res, companyId, "accounting.view"))) return;
      const expensesList = await storage.getExpenses(companyId);
      res.json(expensesList);
    } catch (err: any) {
      console.error("List Expenses Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list expenses" });
    }
  });

  app.post("/api/companies/:companyId/expenses", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!(await assertAccountingAccess(req, res, companyId, "expenses.create"))) return;
      const body = {
        ...req.body,
        amount: req.body.amount != null ? String(req.body.amount) : undefined,
        expenseDate: req.body.expenseDate ? new Date(req.body.expenseDate) : undefined,
      };
      const input = insertExpenseSchema.parse(body);
      const expenseAmount = Number(input.amount);
      if (!Number.isFinite(expenseAmount) || expenseAmount <= 0) {
        return res.status(400).json({ message: "Expense amount must be a positive finite number" });
      }
      await assertOpenAccountingPeriod(companyId, input.expenseDate || new Date(), "Expense posting");
      const analytics = await requireDepartmentalDimensions(companyId, input);
      if (analytics) {
        input.departmentId = analytics.departmentId;
        input.costCenterId = analytics.costCenterId;
      }
      const gate = await requireApprovalOrContinue({
        userId: (req as any).user!.id,
        companyId,
        isSuperAdmin: !!(req as any).user?.isSuperAdmin,
        type: APPROVAL_TYPES.EXPENSE,
        amount: expenseAmount,
        title: "Approve company expense",
        description: "Departmental expenses must be approved before they reach the ledger.",
        payload: {
          expenseData: {
            ...input,
            expenseDate: input.expenseDate ? new Date(input.expenseDate as any).toISOString() : new Date().toISOString(),
            amount: String(input.amount),
          },
        },
        referenceType: "expense",
      });
      if (gate.requiresApproval) {
        return res.status(202).json({ message: "Expense submitted for approval", approval: gate.request });
      }

      const expense = await storage.createExpense({
        ...input,
        companyId
      }, (req as any).user?.id);
      res.status(201).json(expense);
    } catch (err: any) {
      console.error("Create Expense Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(err.statusCode || 400).json({ message: err.message || "Failed to create expense" });
    }
  });


  app.patch("/api/expenses/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Invalid expense ID" });
      const [existing] = await db.select().from(expenses).where(eq(expenses.id, id));
      if (!existing) return res.status(404).json({ message: "Expense not found" });
      if (!(await assertRowCompanyAccess(req, res, existing.companyId))) return;
      if (!(await requireAccountingPermission(req, res, existing.companyId, "expenses.create"))) return;

      const rawBody: any = { ...(req.body ?? {}) };
      delete rawBody.companyId;
      if (rawBody.amount !== undefined) rawBody.amount = String(rawBody.amount);
      if (rawBody.expenseDate !== undefined) rawBody.expenseDate = new Date(rawBody.expenseDate);
      const parsed = insertExpenseSchema.omit({ companyId: true }).partial().parse(rawBody);

      const newAmount = parsed.amount !== undefined ? Number(parsed.amount) : Number(existing.amount);
      if (!Number.isFinite(newAmount) || newAmount <= 0) {
        return res.status(400).json({ message: "Expense amount must be a positive finite number" });
      }
      const newDate = parsed.expenseDate ?? existing.expenseDate;
      await assertOpenAccountingPeriod(existing.companyId, existing.expenseDate, "Expense modification (original period)");
      await assertOpenAccountingPeriod(existing.companyId, newDate, "Expense modification (new period)");

      const financialChanged =
        parsed.paymentMethod !== undefined || parsed.status !== undefined ||
        parsed.amount !== undefined ||
        parsed.debitAccountId !== undefined ||
        parsed.creditAccountId !== undefined ||
        parsed.expenseDate !== undefined ||
        parsed.currency !== undefined ||
        parsed.departmentId !== undefined ||
        parsed.costCenterId !== undefined ||
        parsed.branchId !== undefined;

      if (financialChanged) {
        const gate = await requireApprovalOrContinue({
          userId: (req as any).user!.id,
          companyId: existing.companyId,
          isSuperAdmin: !!(req as any).user?.isSuperAdmin,
          type: APPROVAL_TYPES.EXPENSE,
          amount: newAmount,
          title: `Approve expense edit #${id}`,
          description: "Financial edits to posted expenses require approval above configured authority.",
          payload: { expenseId: id, updates: parsed },
          referenceType: "expense_edit",
          referenceId: String(id),
        });
        if (gate.requiresApproval) {
          return res.status(202).json({ message: "Expense modification submitted for approval", approval: gate.request });
        }
      }

      const updated = await db.transaction(async (tx) => {
        const [saved] = await tx.update(expenses).set(parsed)
          .where(and(eq(expenses.id, id), eq(expenses.companyId, existing.companyId)))
          .returning();
        if (!saved) return undefined;

        if (financialChanged) {
          // Reverse any prior POSTED GL journal(s) for this expense and post a fresh entry
          const priorJournals = await tx.select().from(journalEntries).where(and(
            eq(journalEntries.companyId, existing.companyId),
            eq(journalEntries.referenceType, "EXPENSE"),
            eq(journalEntries.referenceId, String(id)),
            eq(journalEntries.status, "POSTED"),
          ));

          for (const pj of priorJournals) {
            const pLines = await tx.select({
              accountCode: accounts.code,
              type: ledgerEntries.type,
              amount: ledgerEntries.amount,
              baseAmount: ledgerEntries.baseAmount,
              currency: ledgerEntries.currency,
              exchangeRate: ledgerEntries.exchangeRate,
              branchId: ledgerEntries.branchId,
              departmentId: ledgerEntries.departmentId,
              costCenterId: ledgerEntries.costCenterId,
            })
              .from(ledgerEntries)
              .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
              .where(eq(ledgerEntries.journalEntryId, pj.id));

            if (pLines.length >= 2) {
              const rev = await storage.postToLedger(existing.companyId, {
                entryDate: newDate,
                description: `Reversal of edited Expense #${id}`,
                referenceType: "REVERSAL",
                referenceId: String(pj.id),
                branchId: pj.branchId ?? undefined,
                currency: pLines[0].currency || "USD",
                exchangeRate: Number(pLines[0].exchangeRate || 1),
                createdBy: (req as any).user?.id,
                lines: pLines.map((l) => ({
                  accountCode: l.accountCode,
                  type: l.type === "DEBIT" ? "CREDIT" : "DEBIT",
                  amount: Number(l.amount),
                  baseAmount: l.baseAmount != null ? Number(l.baseAmount) : undefined,
                  currency: l.currency || "USD",
                  exchangeRate: Number(l.exchangeRate || 1),
                  branchId: l.branchId ?? null,
                  departmentId: l.departmentId ?? null,
                  costCenterId: l.costCenterId ?? null,
                })),
              }, tx);
              await tx.update(journalEntries).set({ status: "REVERSED" }).where(eq(journalEntries.id, pj.id));
              await tx.update(journalEntries).set({ reversalOfJournalEntryId: pj.id }).where(eq(journalEntries.id, rev.id));
            }
          }

          await storage.postPaidExpense(saved, tx, (req as any).user?.id);
        }

        return saved;
      });

      if (!updated) return res.status(404).json({ message: "Expense not found" });
      res.json(updated);
    } catch (err: any) {
      console.error("Update Expense Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(err.statusCode || 400).json({ message: err.message || "Failed to update expense" });
    }
  });

  app.get("/api/companies/:companyId/reports/inventory-projection-data", requireCompanyAuth, async (req,res) => {
    const companyId = Number(req.params.companyId);
    const scope = await getUserOwnerGroupScope((req.user as any)?.id);
    const stock = await storage.getStockValuationReport(companyId,scope);
    const ids = stock.map(row=>row.productId);
    const m = inventoryTransactions;
    const movements = ids.length ? await db.select({
      productId:m.productId, type:m.type, referenceType:m.referenceType, quantity:m.quantity, createdAt:m.createdAt
    }).from(m).where(and(eq(m.companyId,companyId),inArray(m.productId,ids),eq(m.type,"STOCK_OUT"),
      inArray(m.referenceType,["INVOICE","SALES_PICK_LIST"]))) : [];
    res.json({stock,movements});
  });

  // Report Routes
  app.get("/api/companies/:companyId/reports/stock-valuation", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const data = await storage.getStockValuationReport(companyId, ownerGroupScope);
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/reports/financial-summary", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const { cashierId, drillDown } = req.query;
      const range = parseOptionalRange(req.query, { startKey: "from", endKey: "to" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const data = await storage.getFinancialSummary(
        companyId,
        range.start,
        range.end,
        cashierId as string,
        drillDown === "true"
      );
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/reports/fiscal-data", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const { date, cashierId } = req.query;
      const reportDate = date ? new Date(date as string) : new Date();
      const data = await storage.getFiscalReportData(companyId, reportDate, cashierId as string);
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/reports/abc-analysis", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const startDate = req.query.startDate ? new Date(String(req.query.startDate)) : undefined;
      const endDate = req.query.endDate ? new Date(String(req.query.endDate)) : undefined;
      const data = await storage.getAbcAnalysis(companyId, ownerGroupScope, getBranchId(req), startDate, endDate);
      res.json(data);
    } catch (err: any) {
      console.error("ABC Analysis Error:", err);
      res.status(500).json({ message: "Failed to generate ABC analysis" });
    }
  });


  // Import Routes

  app.post("/api/import/products", requireAuth, (req, res, next) => {
    csvUpload.single("file")(req, res, async (err) => {
      if (err) return res.status(400).json({ message: err.message });
      if (!req.file) return res.status(400).json({ message: "No file uploaded" });

      try {
        const companyId = Number(req.body.companyId);
        if (!companyId) return res.status(400).json({ message: "Company ID is required" });

        const fileContent = req.file.buffer.toString("utf-8");
        const records = parse(fileContent, {
          columns: true,
          skip_empty_lines: true,
          trim: true
        });

        const results = {
          success: 0,
          failed: 0,
          errors: [] as string[]
        };

        const validProducts: any[] = [];
        const importVatRate = standardVatRate(await storage.getCompany(companyId), await storage.getTaxTypes(companyId)).toFixed(2);

        for (const [index, rowRaw] of records.entries()) {
          const row = rowRaw as Record<string, any>;
          try {
            // Map CSV columns to Schema
            // Expected: Name,Description,SKU,Price,Tax Rate,Type,Stock,HS Code,Category,Track Inventory

            const name = row["Name"];
            if (!name) throw new Error("Product Name is required");

            const price = parseFloat(row["Price"] || "0");
            const taxRate = row["Tax Rate"] || importVatRate;
            const stock = parseFloat(row["Stock"] || "0");
            const isTracked = (row["Track Inventory"] || "").toLowerCase() === "yes";

            const productType = (row["Type"] || "Good").toLowerCase() === "service" ? "service" : "good";

            validProducts.push({
              companyId,
              name: name,
              description: row["Description"] || "",
              sku: row["SKU"] || undefined,
              price: price.toString(),
              taxRate: taxRate.toString(),
              stockLevel: stock.toString(),
              lowStockThreshold: "10", // Default
              isActive: true,
              productType: productType,
              hsCode: row["HS Code"] || "0000.00.00",
              category: row["Category"] || "General",
              ownerGroup: row["Cost Center"] || row["Cost Centre"] || row["Owner Group"] || row["Owner"] || null,
              brandName: row["Brand"] || row["Brand Name"] || undefined,
              oemPartNumber: row["OEM Part No"] || row["OEM Part Number"] || row["OEM"] || undefined,
              supplierPartNumber: row["Supplier Part No"] || row["Supplier Part Number"] || row["Supplier Code"] || undefined,
              fitmentNotes: row["Vehicle Fitment"] || row["Fitment"] || row["Compatible Vehicles"] || undefined,
              serialTrackingEnabled: String(row["Serial Tracking"] || "").toLowerCase() === "yes",
              warrantyTrackingEnabled: Number(row["Warranty Months"] || 0) > 0,
              warrantyMonths: Number(row["Warranty Months"] || 0),
              isTracked: isTracked
            });
          } catch (rowErr: any) {
            results.failed++;
            results.errors.push(`Row ${index + 2}: ${rowErr.message}`);
          }
        }

        // Bulk insert in chunks to avoid timeout
        const CHUNK_SIZE = 500;
        for (let i = 0; i < validProducts.length; i += CHUNK_SIZE) {
          const chunk = validProducts.slice(i, i + CHUNK_SIZE);
          try {
            await storage.createProducts(chunk);
            results.success += chunk.length;
          } catch (err: any) {
            results.failed += chunk.length;
            results.errors.push(`Batch insert failed for rows ${i + 2} to ${i + 2 + chunk.length}: ${err.message}`);
          }
        }

        res.json(results);
      } catch (err: any) {
        console.error("Import Error:", err);
        res.status(500).json({ message: "Import failed: " + err.message });
      }
    });
  });

  // Product Routes
  app.get(api.products.list.path, requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const companyBranches = await storage.getBranches(companyId);
      const allowed = await getCatalogCashierBranchIds(req.user, companyId, companyBranches);
      const allBranches = req.query.allBranches === "true";
      const headerBranchId = getBranchId(req);
      const queryBranchId = typeof req.query.branchId === "string" && /^\d+$/.test(req.query.branchId)
        ? Number(req.query.branchId)
        : undefined;
      let branchId = allBranches ? undefined : headerBranchId;
      if (companyBranches.some(branch => branch.productCatalogEnabled)) {
        const requestedBranchId = headerBranchId ?? queryBranchId;
        if (requestedBranchId !== undefined && (!allBranches || allowed)) {
          if (!companyBranches.some(branch => branch.id === requestedBranchId) ||
              (allowed && !allowed.has(requestedBranchId))) {
            return res.status(403).json({ message: "You do not have access to this branch catalog" });
          }
          branchId = requestedBranchId;
        } else if (allowed) {
          if (allowed.size !== 1) return res.json([]);
          branchId = allowed.values().next().value;
        }
      }
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const products = await storage.getProducts(companyId, branchId, ownerGroupScope, req.query.includeInactive === 'true');
      res.json(products);
    } catch (err: any) {
      console.error("List Products Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list products" });
    }
  });

  app.post(api.products.create.path, requireCompanyAuth, async (req, res) => {
    try {
      const input = api.products.create.input.parse(req.body);
      const product = await storage.createProduct({
        ...input,
        companyId: Number(req.params.companyId)
      });
      const initialStock = Number(product.stockLevel || 0);
      if (initialStock > 0 && product.isTracked) {
        await storage.recordInitialProductStock(product, initialStock, Number(product.costPrice || 0), (req.user as any)?.id);
      }
      res.status(201).json(product);
    } catch (err: any) {
      console.error("Product create error:", err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0]?.message || "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      }
      res.status(500).json({ message: err?.message || "Failed to create product" });
    }
  });

  app.patch(api.products.update.path, requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const target = await requireProductAccess(req, res, id);
      if (!target) return;
      const input = api.products.update.input.parse(req.body);
      const { companyId: _ignoreCompanyId, ...safeInput } = input as any;
      // The product form always sends the price, so only a changed one needs the permission.
      if (safeInput.price !== undefined && Number(safeInput.price) !== Number(target.price) &&
          !(await requirePriceAccess(req, res, target.companyId))) return;
      const updated = safeInput.costPrice !== undefined
        ? await storage.updateProductCostWithLedger(id, safeInput, (req.user as any)?.id)
        : await storage.updateProduct(id, safeInput);
      if (!updated) return res.status(404).json({ message: "Product not found" });
      res.json(updated);
    } catch (err: any) {
      console.error(err);
      if (err?.message?.startsWith("Direct cost edits are blocked")) {
        return res.status(400).json({ message: err.message });
      }
      res.status(500).json({ message: "Failed to update product" });
    }
  });

  app.get("/api/companies/:companyId/product-serials", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const productId = req.query.productId ? Number(req.query.productId) : undefined;
      const status = req.query.status ? String(req.query.status) : undefined;
      const serials = await storage.getProductSerialNumbers(companyId, productId, status);
      res.json(serials);
    } catch (err: any) {
      res.status(500).json({ message: err.message || "Failed to fetch serial numbers" });
    }
  });

  app.post("/api/companies/:companyId/product-serials", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const rows = Array.isArray(req.body) ? req.body : [req.body];
      const serials = rows.map((row) => insertProductSerialNumberSchema.parse({
        ...row,
        companyId,
        branchId: row.branchId ?? getBranchId(req) ?? undefined,
      }));
      const created = await storage.createProductSerialNumbers(serials as any);
      res.status(201).json(created);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Failed to create serial numbers" });
    }
  });

  app.patch("/api/companies/:companyId/product-serials/:id", requireAuthOrApiKey, async (req, res) => {
    try {
      const updated = await storage.updateProductSerialNumber(Number(req.params.id), Number(req.params.companyId), req.body);
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Failed to update serial number" });
    }
  });

  app.get("/api/companies/:companyId/warranty-claims", requireAuthOrApiKey, async (req, res) => {
    try {
      const claims = await storage.getWarrantyClaims(Number(req.params.companyId));
      res.json(claims);
    } catch (err: any) {
      res.status(500).json({ message: err.message || "Failed to fetch warranty claims" });
    }
  });

  app.post("/api/companies/:companyId/warranty-claims", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const input = insertWarrantyClaimSchema.parse({
        ...req.body,
        companyId,
        branchId: req.body.branchId ?? getBranchId(req) ?? undefined,
        createdBy: (req.user as any)?.id,
      });
      const claim = await storage.createWarrantyClaim(input as any);
      res.status(201).json(claim);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Failed to create warranty claim" });
    }
  });

  app.patch("/api/companies/:companyId/warranty-claims/:id", requireAuthOrApiKey, async (req, res) => {
    try {
      const claim = await storage.updateWarrantyClaim(Number(req.params.id), Number(req.params.companyId), req.body);
      res.json(claim);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Failed to update warranty claim" });
    }
  });

  app.get("/api/companies/:companyId/laybys", requireAuthOrApiKey, async (req, res) => {
    try {
      const laybyRows = await storage.getLaybys(Number(req.params.companyId));
      res.json(laybyRows);
    } catch (err: any) {
      res.status(500).json({ message: err.message || "Failed to fetch lay-bys" });
    }
  });

  app.post("/api/companies/:companyId/laybys", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const input = insertLaybySchema.extend({ items: z.array(insertLaybyItemSchema).min(1) }).parse({
        ...req.body,
        companyId,
        branchId: req.body.branchId ?? getBranchId(req) ?? undefined,
        createdBy: (req.user as any)?.id,
      });
      const layby = await storage.createLayby(companyId, input as any);
      res.status(201).json(layby);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Failed to create lay-by" });
    }
  });

  app.post("/api/companies/:companyId/laybys/:id/payments", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const input = insertLaybyPaymentSchema.parse(req.body);
      const payment = await storage.addLaybyPayment(Number(req.params.id), companyId, {
        ...input,
        branchId: getBranchId(req),
        createdBy: (req.user as any)?.id,
      } as any);
      res.status(201).json(payment);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Failed to add lay-by payment" });
    }
  });

  app.delete("/api/companies/:companyId/products/bulk-delete", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (isNaN(companyId)) return res.status(400).json({ message: "Invalid company ID" });
      
      // Ownership check
      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) {
        return res.status(403).json({ message: "Forbidden" });
      }

      await storage.deleteCompanyProducts(companyId);
      res.status(204).end();
    } catch (err: any) {
      console.error("Bulk delete products error:", err);
      res.status(500).json({ 
        message: err.message || "Failed to delete products",
        detail: err.detail,
        constraint: err.constraint
      });
    }
  });

  app.post("/api/companies/:companyId/products/bulk-convert", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const { ids } = req.body;
      if (!ids || !Array.isArray(ids)) return res.status(400).json({ message: "Product IDs are required" });
      
      await storage.bulkConvertServicesToProducts(companyId, ids);
      res.json({ success: true, message: `${ids.length} items converted to products.` });
    } catch (err: any) {
      console.error("Bulk convert products error:", err);
      res.status(500).json({ message: err.message || "Failed to convert items" });
    }
  });

  // Tax Routes
  app.get(api.tax.types.path, requireAuth, async (req, res) => {
    try {
      const companyId = req.query.companyId ? Number(req.query.companyId) : (req as any).user?.companyId;
      if (!companyId && !req.user?.isSuperAdmin) return res.status(403).json({ message: "No company associated with request" });
      if (companyId && !(await checkCompanyAccess(storage, req.user, Number(companyId)))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const types = await storage.getTaxTypes(companyId ? Number(companyId) : undefined);
      res.json(types);
    } catch (err: any) {
      console.error("List Tax Types Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list tax types" });
    }
  });

  app.post(api.tax.createType.path, requireCompanyAuth, async (req, res) => {
    try {
      const companyId = req.query.companyId ? Number(req.query.companyId) : (req as any).user?.companyId;
      if (!companyId) return res.status(400).json({ message: "Company ID is required" });

      const input = api.tax.createType.input.parse(req.body);
      const type = await storage.createTaxType({ ...input, companyId: Number(companyId) });
      res.status(201).json(type);
    } catch (err: any) {
      console.error(err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors.map((e) => e.message).join(", ") });
      }
      if (err?.code === '23505') {
        return res.status(409).json({ message: "Tax code must be unique within the company" });
      }
      res.status(500).json({ message: "Failed to create tax type", error: err.message });
    }
  });

  // Not requireCompanyAuth: it would read the tax type's id in the path as the company.
  app.patch(api.tax.updateType.path, requireAuth, async (req, res) => {
    try {
      const companyId = req.query.companyId ? Number(req.query.companyId) : (req as any).user?.companyId;
      if (!companyId) return res.status(400).json({ message: "Company ID is required" });
      if (!(await checkCompanyAccess(storage, req.user, Number(companyId)))) return res.status(403).json({ message: "Forbidden" });

      const id = Number(req.params.id);
      const input = api.tax.updateType.input.parse(req.body);
      const updated = await storage.updateTaxType(id, Number(companyId), input);
      if (!updated) return res.status(404).json({ message: "Tax Type not found" });
      res.json(updated);
    } catch (err: any) {
      console.error(err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors.map((e) => e.message).join(", ") });
      }
      if (err?.code === '23505') {
        return res.status(409).json({ message: "Tax code must be unique within the company" });
      }
      res.status(500).json({ message: "Failed to update tax type", error: err.message });
    }
  });

  // LEKUKA levies are configured once, then assigned per product. This keeps
  // checkout simple and produces `additionalTaxes` for the affected sale line.
  app.get("/api/companies/:companyId/lekuka/product-levies", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const rows = await db.select({
        productId: productTaxLevies.productId,
        taxTypeId: productTaxLevies.taxTypeId,
        appliedForQuantity: productTaxLevies.appliedForQuantity,
      }).from(productTaxLevies)
        .innerJoin(products, eq(productTaxLevies.productId, products.id))
        .where(eq(products.companyId, companyId));
      res.json(rows);
    } catch (err: any) {
      console.error("List Lekuka Product Levies Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list product levies" });
    }
  });

  app.put("/api/companies/:companyId/products/:productId/lekuka-levies", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const productId = Number(req.params.productId);
      const levies = z.array(z.object({
        taxTypeId: z.number().int().positive(),
        appliedForQuantity: z.coerce.number().positive().optional().nullable(),
      })).parse(req.body.levies || []);
      const [product] = await db.select({ id: products.id }).from(products)
        .where(and(eq(products.id, productId), eq(products.companyId, companyId)));
      if (!product) return res.status(404).json({ message: "Product not found" });
      const levyTaxTypes = await db.select({ id: taxTypes.id, type: taxTypes.lekukaTaxType }).from(taxTypes)
        .where(and(eq(taxTypes.companyId, companyId), inArray(taxTypes.id, levies.map(levy => levy.taxTypeId))));
      if (levyTaxTypes.length !== levies.length || levyTaxTypes.some(t => !["PercentageLevy", "FixedValueLevy", "WithholdingTax"].includes(t.type || ""))) {
        return res.status(400).json({ message: "Only configured LEKUKA levy tax types can be assigned to products" });
      }
      await db.transaction(async (tx) => {
        await tx.delete(productTaxLevies).where(eq(productTaxLevies.productId, productId));
        if (levies.length) await tx.insert(productTaxLevies).values(levies.map(levy => ({
          productId, taxTypeId: levy.taxTypeId,
          appliedForQuantity: levy.appliedForQuantity?.toString(),
        })));
      });
      res.json({ productId, levies });
    } catch (err: any) {
      console.error("Update Lekuka Levies Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to update lekuka levies" });
    }
  });

  // LEKUKA device registration (mirrors the ZIMRA flow, RSL endpoint).
  // Step 1: verify the taxpayer behind a device ID (public operation).
  app.post("/api/companies/:companyId/lekuka/verify-taxpayer", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const { deviceId, activationKey, deviceSerialNo, gatewayUrl } = req.body || {};
      if (!deviceId) return res.status(400).json({ message: "deviceId is required" });
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      const baseUrl = assertSafeGatewayUrl(gatewayUrl || company.lekukaGatewayUrl || getLekukaGatewayUrl(company.zimraEnvironment));
      const device = new LekukaDevice({
        baseUrl,
        deviceId: String(deviceId).trim(),
      });
      const info = await device.verifyTaxpayerInformation(
        activationKey ? String(activationKey).trim() : undefined,
        deviceSerialNo ? String(deviceSerialNo).trim() : undefined,
      );
      res.json(info);
    } catch (err: any) {
      console.error("LEKUKA verify-taxpayer error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Verification failed" });
    }
  });

  // Step 2: register the device — generates a keypair + CSR locally, RSL
  // returns the certificate. Everything is auto-saved to the company.
  app.post("/api/companies/:companyId/lekuka/register", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const { deviceId, activationKey, deviceSerialNo, gatewayUrl } = req.body || {};
      if (!deviceId || !activationKey || !deviceSerialNo) {
        return res.status(400).json({ message: "deviceId, activationKey and deviceSerialNo are required" });
      }
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      const baseUrl = assertSafeGatewayUrl(gatewayUrl || company.lekukaGatewayUrl || getLekukaGatewayUrl(company.zimraEnvironment));
      const cleanDeviceId = String(deviceId).trim();
      const cleanSerialNo = String(deviceSerialNo).trim();

      const { privateKey, certificateRequest } = generateLekukaKeypair(cleanDeviceId, cleanSerialNo);
      const device = new LekukaDevice({ baseUrl, deviceId: cleanDeviceId });
      const result = await device.registerDevice(
        certificateRequest,
        String(activationKey).trim(),
        cleanSerialNo,
      );
      const certificate = result?.certificate || result?.data?.certificate;
      if (!certificate) throw new Error("RSL did not return a device certificate");

      await storage.updateCompany(companyId, {
        fdmsDeviceId: cleanDeviceId,
        fdmsApiKey: String(activationKey).trim(),
        fdmsDeviceSerialNo: cleanSerialNo,
        lekukaGatewayUrl: baseUrl,
        zimraPrivateKey: privateKey,
        zimraCertificate: certificate,
        fiscalProvider: "LEKUKA",
        country: "Lesotho",
      } as any);
      res.json({ message: "LEKUKA device registered successfully", certificate });
    } catch (err: any) {
      console.error("LEKUKA register error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Registration failed" });
    }
  });

  // LEKUKA device status: local config check + fiscal day state for widget.
  // lekuka branch: when configured, treat as online (no live RSL ping on every poll).
  app.get("/api/companies/:companyId/lekuka/status", requireCompanyAuth, async (req, res) => { try {
    const companyId = Number(req.params.companyId);
    if (!Number.isFinite(companyId)) return res.status(400).json({ message: "Invalid company ID" });
    const company: any = await storage.getCompany(companyId);
    if (!company) return res.status(404).json({ message: "Company not found" });
    const missing: string[] = [];
    if (!company.fdmsDeviceId) missing.push("RSL device ID");
    if (!company.fdmsDeviceSerialNo) missing.push("Device serial number");
    if (!company.zimraCertificate) missing.push("Device certificate");
    if (!company.zimraPrivateKey) missing.push("Private key");
    const isConfigured = missing.length === 0;
    res.json({
      isConfigured,
      isOnline: isConfigured, // registered device is considered online; live RSL GetStatus is on-demand via connectivity-test
      fiscalDayOpen: !!company.fiscalDayOpen,
      fiscalDayStatus: company.fiscalDayOpen ? "FiscalDayOpened" : "FiscalDayClosed",
      fiscalDayNumber: company.currentFiscalDayNo ?? null,
      lastSync: company.fiscalDayOpenedAt ?? null,
      certificateValidTill: certificateExpiry(company.zimraCertificate),
      hasDeviceId: !!company.fdmsDeviceId,
      hasSerialNo: !!company.fdmsDeviceSerialNo,
      hasCertificate: !!company.zimraCertificate,
      hasPrivateKey: !!company.zimraPrivateKey,
      missing,
    });
  } catch (err: any) {
    console.error("LEKUKA status error:", err?.message || err);
    res.status(500).json({ message: "Failed to check device status", error: err?.message });
  }
  });

  // LEKUKA applicable taxes — live GetConfig passthrough (spec: Tax array).
  // This is the source of truth every receipt line must reference (RCPT025).
  app.get("/api/companies/:companyId/lekuka/applicable-taxes", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const device = new LekukaDevice({
        baseUrl: (company.lekukaGatewayUrl || getLekukaGatewayUrl(company.zimraEnvironment)).trim(),
        deviceId: String(company.fdmsDeviceId).trim(),
        privateKey: company.zimraPrivateKey || undefined,
        certificate: company.zimraCertificate || undefined,
      });
      const config = await device.getConfig();
      res.json({ applicableTaxes: config?.applicableTaxes || [], operationID: config?.operationID });
    } catch (err: any) {
      console.error("LEKUKA applicable-taxes error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Failed to fetch applicable taxes" });
    }
  });

  // LEKUKA config sync — GetConfig → syncLekukaTaxes (env-scoped) + remap.
  // Run after registration AND after every test<->production switch:
  // taxIDs differ per gateway env.
  app.post("/api/companies/:companyId/lekuka/config/sync", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const environment = (company.zimraEnvironment === "production" ? "production" : "test") as "test" | "production";
      const device = new LekukaDevice({
        baseUrl: (company.lekukaGatewayUrl || getLekukaGatewayUrl(environment)).trim(),
        deviceId: String(company.fdmsDeviceId).trim(),
        privateKey: company.zimraPrivateKey || undefined,
        certificate: company.zimraCertificate || undefined,
      });
      const config = await device.getConfig();
      const taxes = config?.applicableTaxes || [];
      if (!taxes.length) throw new Error("Invalid config response from RSL: missing applicableTaxes");
      const sync = await storage.syncLekukaTaxes(companyId, taxes, environment);
      const remap = await storage.remapLekukaTaxesForEnv(companyId, environment);
      if (config?.qrUrl) await storage.updateCompany(companyId, { qrUrl: config.qrUrl } as any);
      res.json({
        message: "LEKUKA configuration synced successfully",
        environment,
        ...sync,
        remap,
        config: {
          operationID: config?.operationID,
          taxPayerName: config?.taxPayerName,
          taxPayerTIN: config?.taxPayerTIN,
          vatNumber: config?.vatNumber,
          deviceSerialNo: config?.deviceSerialNo,
          deviceBranchName: config?.deviceBranchName,
          certificateValidTill: config?.certificateValidTill,
          qrUrl: config?.qrUrl,
        },
      });
    } catch (err: any) {
      console.error("LEKUKA config sync error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Failed to sync LEKUKA configuration" });
    }
  });

  // LEKUKA tax health — validates local tax mapping against the live RSL
  // config BEFORE invoices turn red. Mirrors /zimra/tax-health.
  app.get("/api/companies/:companyId/lekuka/tax-health", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const environment = (company.zimraEnvironment === "production" ? "production" : "test") as "test" | "production";
      const device = new LekukaDevice({
        baseUrl: (company.lekukaGatewayUrl || getLekukaGatewayUrl(environment)).trim(),
        deviceId: String(company.fdmsDeviceId).trim(),
        privateKey: company.zimraPrivateKey || undefined,
        certificate: company.zimraCertificate || undefined,
      });
      let live: any[] = [];
      let liveAvailable = true;
      try {
        const config = await device.getConfig();
        live = config?.applicableTaxes || [];
      } catch (e: any) {
        liveAvailable = false;
      }

      const local = await storage.getTaxTypes(companyId);
      const today = new Date().toISOString().slice(0, 10);
      const localEnv = local.filter(t => t.lekukaTaxId && (t.lekukaEnvironment || "test") === environment);
      const liveById = new Map(live.map((t: any) => [String(t.taxID), t]));
      const issues: Array<{ severity: "error" | "warning"; code: string; message: string }> = [];

      for (const t of localEnv) {
        const g = liveById.get(String(t.lekukaTaxId));
        if (liveAvailable && !g) {
          issues.push({ severity: "error", code: "vanished", message: `Local tax "${t.name}" (RSL ID ${t.lekukaTaxId}) is no longer in the ${environment} gateway list — re-sync config.` });
        } else if (g) {
          const liveRate = t.lekukaTaxType === "Exempt" ? "0.00" : Number(g.taxRate ?? 0).toFixed(2);
          if (Number(t.rate).toFixed(2) !== liveRate) {
            issues.push({ severity: "error", code: "stale-rate", message: `Local tax "${t.name}" is ${t.rate} but RSL says ${liveRate} (ID ${t.lekukaTaxId}) — re-sync config.` });
          }
          if (t.lekukaValidTill && t.lekukaValidTill < today) {
            issues.push({ severity: "error", code: "expired", message: `RSL tax "${t.name}" (ID ${t.lekukaTaxId}) expired on ${t.lekukaValidTill} — re-sync config.` });
          }
        }
      }

      const [companyProducts] = [await db.select({ id: products.id, name: products.name, taxTypeId: products.taxTypeId }).from(products).where(eq(products.companyId, companyId))];
      const byId = new Map(local.map(t => [t.id, t]));
      for (const p of companyProducts) {
        const t = p.taxTypeId ? byId.get(p.taxTypeId) : undefined;
        if (!t || !t.lekukaTaxId) {
          issues.push({ severity: "error", code: "unmapped-product", message: `Product "${p.name}" has no RSL tax mapping — assign one, then sync.` });
        } else if ((t.lekukaEnvironment || "test") !== environment) {
          issues.push({ severity: "error", code: "wrong-env", message: `Product "${p.name}" points at a ${t.lekukaEnvironment || "test"} tax (ID ${t.lekukaTaxId}) but the device is on ${environment} — switch remap did not cover it. Re-sync ${environment} config.` });
        } else if (t.isActive === false) {
          issues.push({ severity: "error", code: "inactive-tax", message: `Product "${p.name}" uses deactivated tax "${t.name}" — re-sync config and remap.` });
        }
      }

      issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));
      res.json({
        environment, liveAvailable,
        liveTaxes: live.map((t: any) => ({ taxID: t.taxID, taxName: t.taxName, taxRate: t.taxRate, taxType: t.taxType, taxValidFrom: t.taxValidFrom, taxValidTill: t.taxValidTill })),
        localTaxes: localEnv.map(t => ({ id: t.id, name: t.name, rate: t.rate, lekukaTaxId: t.lekukaTaxId, lekukaTaxType: t.lekukaTaxType, lekukaTaxCode: t.lekukaTaxCode, lekukaEnvironment: t.lekukaEnvironment, lekukaValidFrom: t.lekukaValidFrom, lekukaValidTill: t.lekukaValidTill, isActive: t.isActive })),
        issues,
      });
    } catch (err: any) {
      console.error("LEKUKA tax health error:", err?.message || err);
      res.status(500).json({ message: err.message || "Failed to check LEKUKA tax mapping" });
    }
  });

  // ─── LEKUKA: Missing spec endpoints ─────────────────────────────────────────
  // The /api/zimra alias is provider-agnostic for API-key clients (desktop
  // apps), so the shared day routes use the RSL gateway for LEKUKA companies.
  async function openLekukaDay(company: any, res: any) {
    try {
      const { fiscalDayNo, alreadyOpen, result } = await openLekukaFiscalDay(company);
      return res.json({
        ...(result || {}),
        message: alreadyOpen ? "Fiscal day is already open" : (result?.message || "Fiscal day opened"),
        fiscalDayNo,
      });
    } catch (err: any) {
      console.error("LEKUKA day-open error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      return res.status(500).json({ message: err.message || "Open day failed" });
    }
  }

  async function closeLekukaDay(company: any, res: any, body: any = {}) {
    const companyId = Number(company.id);
    try {
      const { fiscalDayNo, result } = await closeLekukaFiscalDay(company, body);
      return res.json({
        success: true,
        message: `Fiscal day ${fiscalDayNo} closed successfully`,
        fiscalDayNo,
        result,
      });
    } catch (err: any) {
      console.error("LEKUKA day-close error:", err?.message || err);
      if (err instanceof FiscalDayStateError) {
        return res.status(400).json({ message: err.message });
      }
      if (err instanceof LekukaApiError) {
        // The day did not close: keep it open so the close can be retried.
        await storage.updateCompany(companyId, {
          fiscalDayOpen: true,
          lastFiscalDayStatus: "FiscalDayCloseFailed",
        } as any).catch(() => {});
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      return res.status(500).json({ message: err.message || "Close day failed" });
    }
  }

  // GET /api/companies/:companyId/lekuka/live-status — calls RSL GetStatus
  app.get("/api/companies/:companyId/lekuka/live-status", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const device = lekukaDeviceFromCompany(company);
      const status = await device.getStatus();
      res.json(status);
    } catch (err: any) {
      console.error("LEKUKA live-status error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Failed to get live status" });
    }
  });

  // POST /api/companies/:companyId/lekuka/ping — connectivity check
  app.post("/api/companies/:companyId/lekuka/ping", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const device = lekukaDeviceFromCompany(company);
      const result = await device.ping();
      res.json(result);
    } catch (err: any) {
      console.error("LEKUKA ping error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Ping failed" });
    }
  });

  // POST /api/companies/:companyId/lekuka/day/close — close fiscal day
  app.post("/api/companies/:companyId/lekuka/day/close", requireCompanyAuth, async (req, res) => {
    const company: any = await storage.getCompany(Number(req.params.companyId));
    if (!company) return res.status(404).json({ message: "Company not found" });
    if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
    return closeLekukaDay(company, res, req.body || {});
  });

  // POST /api/companies/:companyId/lekuka/day/open — open fiscal day
  app.post("/api/companies/:companyId/lekuka/day/open", requireCompanyAuth, async (req, res) => {
    const company: any = await storage.getCompany(Number(req.params.companyId));
    if (!company) return res.status(404).json({ message: "Company not found" });
    if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
    return openLekukaDay(company, res);
  });

  // POST /api/companies/:companyId/lekuka/certificate/issue — renew security certificate
  app.post("/api/companies/:companyId/lekuka/certificate/issue", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const { response, ...issued } = await issueCompanyCertificate(company, {
        certificateRequest: req.body?.certificateRequest,
      });
      res.json({ message: "Certificate issued", ...issued, response });
    } catch (err: any) {
      console.error("LEKUKA certificate/issue error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Certificate issue failed" });
    }
  });

  // POST /api/companies/:companyId/lekuka/certificate/confirm — confirm certificate validity
  app.post("/api/companies/:companyId/lekuka/certificate/confirm", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const { data } = await confirmCompanyCertificate(company);
      res.json(data);
    } catch (err: any) {
      console.error("LEKUKA certificate/confirm error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        if (err.statusCode === 404) {
          return res.status(404).json({ message: "Certificate endpoint not available — this operation is only supported during initial device registration with RSL." });
        }
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Certificate confirm failed" });
    }
  });

  // GET /api/companies/:companyId/lekuka/certificate/server — get server certificate
  app.get("/api/companies/:companyId/lekuka/certificate/server", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const device = lekukaDeviceFromCompany(company);
      const result = await device.getServerCertificate();
      res.json(result);
    } catch (err: any) {
      console.error("LEKUKA certificate/server error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        if (err.statusCode === 404) {
          return res.status(404).json({ message: "Server certificate endpoint not available — this operation is only supported during initial device registration with RSL." });
        }
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Get server certificate failed" });
    }
  });

  // POST /api/companies/:companyId/lekuka/offline/submit — batch-submit offline transactions
  app.post("/api/companies/:companyId/lekuka/offline/submit", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const { fileData, fileType } = req.body || {};
      if (!fileData || (typeof fileData === "string" && fileData.trim().length === 0)) {
        return res.status(400).json({ message: "fileData is required and must be non-empty" });
      }
      const device = lekukaDeviceFromCompany(company);
      const result = await device.submitFile(fileData, fileType);
      res.json(result);
    } catch (err: any) {
      console.error("LEKUKA offline/submit error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "Offline submit failed" });
    }
  });

  // GET /api/companies/:companyId/lekuka/offline/file-status — check submitted file status
  app.get("/api/companies/:companyId/lekuka/offline/file-status", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const { fileId } = req.query || {};
      if (!fileId) return res.status(400).json({ message: "fileId query param is required" });
      const device = lekukaDeviceFromCompany(company);
      const result = await device.getFileStatus(String(fileId));
      res.json(result);
    } catch (err: any) {
      console.error("LEKUKA file-status error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(500).json({ message: err.message || "File status check failed" });
    }
  });

  // POST /api/companies/:companyId/lekuka/submit-receipt — direct receipt submission
  app.post("/api/companies/:companyId/lekuka/submit-receipt", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const company: any = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      if (!company.fdmsDeviceId) return res.status(400).json({ message: "Company not registered with RSL" });
      const device = lekukaDeviceFromCompany(company);
      const { receipt, previousReceiptHash } = req.body || {};
      if (!receipt) return res.status(400).json({ message: "receipt is required" });
      if (!receipt.receiptType) return res.status(400).json({ message: "receipt.receiptType is required (FiscalInvoice, CreditNote, DebitNote)" });
      if ((receipt.receiptType === "CreditNote" || receipt.receiptType === "DebitNote") && !String(receipt.receiptNotes || "").trim()) {
        receipt.receiptNotes = receipt.receiptType === "CreditNote"
          ? "Correction of mistake"
          : "Correction of mistake";
      }
      const reasonError = getAdjustmentNoteReasonError(receipt.receiptType, receipt.receiptNotes);
      if (reasonError) return res.status(422).json({ message: reasonError });
      if (!receipt.invoiceNo) return res.status(400).json({ message: "receipt.invoiceNo is required" });
      if (!receipt.receiptDate) return res.status(400).json({ message: "receipt.receiptDate is required" });
      if (!Array.isArray(receipt.receiptLines) || receipt.receiptLines.length === 0) {
        return res.status(400).json({ message: "receipt.receiptLines must be a non-empty array" });
      }
      for (let i = 0; i < receipt.receiptLines.length; i++) {
        const line = receipt.receiptLines[i];
        if (!line.receiptLineName) return res.status(400).json({ message: `receipt.receiptLines[${i}].receiptLineName is required` });
        if (typeof line.receiptLineQuantity !== "number" || line.receiptLineQuantity <= 0) {
          return res.status(400).json({ message: `receipt.receiptLines[${i}].receiptLineQuantity must be a positive number` });
        }
        if (typeof line.receiptLineTotal !== "number") {
          return res.status(400).json({ message: `receipt.receiptLines[${i}].receiptLineTotal must be a number` });
        }
        if (typeof line.taxID !== "number") {
          return res.status(400).json({ message: `receipt.receiptLines[${i}].taxID must be a number` });
        }
      }
      if (!Array.isArray(receipt.receiptPayments) || receipt.receiptPayments.length === 0) {
        return res.status(400).json({ message: "receipt.receiptPayments must be a non-empty array" });
      }
      // Normalize receiptDate to RSL format: "YYYY-MM-DDTHH:mm:ss" (no Z, no ms)
      if (receipt.receiptDate) {
        const d = new Date(receipt.receiptDate);
        if (!isNaN(d.getTime())) {
          const LESOTHO_UTC_OFFSET = 2 * 60 * 60 * 1000;
          const local = new Date(d.getTime() + LESOTHO_UTC_OFFSET);
          receipt.receiptDate = local.toISOString().slice(0, 19);
        }
      }
      // Normalize BuyerTIN to exactly 11 chars (RSL requirement)
      if (receipt.buyerData?.buyerTIN) {
        receipt.buyerData.buyerTIN = String(receipt.buyerData.buyerTIN).replace(/\D/g, "").padStart(11, "0").slice(0, 11);
      }
      const signed = device.signReceipt(receipt, previousReceiptHash);
      const result = await device.submitSignedReceipt(signed);
      // Verification / QR data per LEKUKA spec section 11: MD5 over the
      // RECEIPT DEVICE signature (not the server hash).
      let verificationCode = "";
      try {
        const { calculateLekukaVerificationCode } = await import("./lekuka.js");
        verificationCode = calculateLekukaVerificationCode(signed.receiptDeviceSignature?.signature || "");
      } catch (e) { /* ignore */ }
      res.json({ ...result, verificationCode });
    } catch (err: any) {
      console.error("LEKUKA submit-receipt error:", err?.message || err);
      if (err instanceof LekukaApiError) {
        return res.status(err.statusCode || 500).json({ message: err.message, details: err.details });
      }
      res.status(400).json({ message: err.message || "Receipt submission failed" });
    }
  });

  // Tax setup is tenant configuration: the company is resolved from the
  // authenticated session (or the key's tenant), never from an unverified body.
  app.get(api.tax.categories.path, requireAuth, async (req, res) => {
    try {
      const companyId = await resolveAuthenticatedCompanyId(req);
      if (!companyId) return res.status(403).json({ message: "No company associated with request" });
      const categories = await storage.getTaxCategories(companyId);
      res.json(categories);
    } catch (err: any) {
      console.error("List Tax Categories Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list tax categories" });
    }
  });

  app.post(api.tax.createCategory.path, requireAuth, async (req, res) => {
    try {
      const companyId = await resolveAuthenticatedCompanyId(req);
      if (!companyId) return res.status(403).json({ message: "No company associated with request" });
      if (!(await requireAccountingPermission(req, res, companyId, "settings.accounting"))) return;

      const input = api.tax.createCategory.input.parse(req.body);
      const category = await storage.createTaxCategory({ ...input, companyId });
      res.status(201).json(category);
    } catch (err: any) {
      console.error(err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors.map((e) => e.message).join(", ") });
      }
      if (err?.code === '23505') {
        return res.status(409).json({ message: "Tax category name must be unique within the company" });
      }
      res.status(500).json({ message: "Failed to create tax category", error: err.message });
    }
  });

  app.patch(api.tax.updateCategory.path, requireAuth, async (req, res) => {
    try {
      const companyId = await resolveAuthenticatedCompanyId(req);
      if (!companyId) return res.status(403).json({ message: "No company associated with request" });
      if (!(await requireAccountingPermission(req, res, companyId, "settings.accounting"))) return;

      const id = Number(req.params.id);
      const input = api.tax.updateCategory.input.parse(req.body);
      const updated = await storage.updateTaxCategory(id, companyId, input);
      if (!updated) return res.status(404).json({ message: "Category not found" });
      res.json(updated);
    } catch (err: any) {
      console.error(err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors.map((e) => e.message).join(", ") });
      }
      if (err?.code === '23505') {
        return res.status(409).json({ message: "Tax category name must be unique within the company" });
      }
      res.status(500).json({ message: "Failed to update tax category", error: err.message });
    }
  });

  // --- Tax Types Management ---

  app.get("/api/tax-types", requireAuth, async (req, res) => {
    try {
      const companyId = await resolveAuthenticatedCompanyId(req);
      // System-only defaults remain visible to an admin with no tenant selected;
      // any tenant read must be authorised for that tenant.
      if (!companyId && !req.user?.isSuperAdmin) {
        return res.status(403).json({ message: "No company associated with request" });
      }
      const taxes = await storage.getTaxTypes(companyId);
      res.json(taxes);
    } catch (err: any) {
      console.error("List Tax Types Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to list tax types" });
    }
  });

  app.post("/api/tax-types", requireAuth, async (req, res) => {
    try {
      const companyId = await resolveAuthenticatedCompanyId(req);
      if (!companyId) return res.status(403).json({ message: "No company associated with request" });
      if (!(await requireAccountingPermission(req, res, companyId, "settings.accounting"))) return;

      const data = insertTaxTypeSchema.parse(req.body);
      const newTax = await storage.createTaxType({ ...data, companyId });
      res.json(newTax);
    } catch (err: any) {
      console.error("Create Tax Type Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to create tax type" });
    }
  });

  app.put("/api/tax-types/:id", requireAuth, async (req, res) => {
    try {
      const companyId = await resolveAuthenticatedCompanyId(req);
      if (!companyId) return res.status(403).json({ message: "No company associated with request" });
      if (!(await requireAccountingPermission(req, res, companyId, "settings.accounting"))) return;

      const id = parseInt(req.params.id);
      const updated = await storage.updateTaxType(id, companyId, req.body);
      if (!updated) return res.status(404).json({ message: "Tax Type not found" });

      res.json(updated);
    } catch (err: any) {
      console.error("Update Tax Type Error:", err);
      if (err instanceof z.ZodError) return res.status(400).json({ message: "Validation error", details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`) });
      res.status(500).json({ message: err.message || "Failed to update tax type" });
    }
  });

  // Invoice Routes
  app.get(api.invoices.list.path, requireCompanyAuth, async (req, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const search = req.query.search as string | undefined;
    const status = req.query.status as string | undefined;
    const type = req.query.type as string | undefined;
    const dateFrom = req.query.dateFrom ? new Date(req.query.dateFrom as string) : undefined;
    const dateTo = req.query.dateTo ? new Date(req.query.dateTo as string) : undefined;

    const isPos = req.query.isPos === 'true' ? true : (req.query.isPos === 'false' ? false : undefined);

    const branchId = getBranchId(req);

    const customerId = req.query.customerId as string | undefined;

    const result = await storage.getInvoicesPaginated(
      Number(req.params.companyId),
      page,
      limit,
      search,
      status,
      type,
      dateFrom,
      dateTo,
      isPos,
      branchId,
      customerId,
      req.query.documentScope === "invoice" || req.query.documentScope === "quotation" ? req.query.documentScope : undefined,
    );
    res.json(result);
  });

  /**
   * Creates an invoice or rings up a till sale. `ticketId` is the open table ticket this
   * sale settles: the ticket itself becomes the sale instead of a second invoice.
   */
  const createInvoiceFromRequest = async (req: any, res: any, ticketId?: number) => {
    try {
      const idempotencyKey = await sendIdempotentHit(req, res);
      if (idempotencyKey === false) return;
      const perfStart = Date.now();
      const perfMarks: Array<{ step: string; ms: number }> = [];
      const markPerf = (step: string) => {
        perfMarks.push({ step, ms: Date.now() - perfStart });
      };
      const flushPerf = (status: "ok" | "error", extra?: Record<string, any>) => {
        const payload = {
          status,
          companyId: Number(req.params.companyId),
          isPos: !!req.body?.isPos,
          isFiscalized: req.body?.isFiscalized,
          totalMs: Date.now() - perfStart,
          marks: perfMarks,
          ...(extra || {}),
        };
        console.log("[POS_PERF] createInvoice", JSON.stringify(payload));
      };

      // Preprocess dates: convert ISO strings to Date objects
      const body = {
        ...req.body,
        issueDate: req.body.issueDate ? new Date(req.body.issueDate) : undefined,
        // The till leaves this out when it sends an order to the kitchen. Till sales are due at once.
        dueDate: req.body.dueDate ? new Date(req.body.dueDate) : req.body.isPos ? new Date() : undefined,
      };
      markPerf("body_preprocessed");

      const input = api.invoices.create.input.parse(body);
      markPerf("input_validated");

      const companyId = Number(req.params.companyId);
      const userId = (req.user as any)?.id;
      const isSuperAdmin = !!(req.user as any)?.isSuperAdmin;
      const requestBranchId = getBranchId(req);
      const company = await storage.getCompany(companyId);

      // Use invoice, product, or dispatch warehouse dimensions when available.
      const invoiceAnalytics = await resolveInvoiceAnalytics(
        companyId,
        input as any,
        (input.items || []) as any,
        { optional: true },
      );
      if (invoiceAnalytics) {
        (input as any).departmentId = invoiceAnalytics.departmentId;
        (input as any).costCenterId = invoiceAnalytics.costCenterId;
      }

      // One sales order may only have one active invoice, regardless of which
      // invoice screen or API path is used.
      if ((input as any).salesOrderId) {
        const [existingSalesOrderInvoice] = await db
          .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, status: invoices.status })
          .from(invoices)
          .where(and(
            eq(invoices.companyId, companyId),
            eq(invoices.salesOrderId, Number((input as any).salesOrderId)),
            ne(invoices.status, "cancelled")
          ))
          .limit(1);
        if (existingSalesOrderInvoice) {
          return res.status(409).json({
            message: "An active invoice already exists for this sales order",
            invoice: existingSalesOrderInvoice,
          });
        }
      }

      // A client `isPos` flag is only a workflow hint. It is honoured when the
      // server can establish a genuine POS principal: authenticated user with
      // pos.sell plus an active/recovered/auto-opened server shift. Otherwise
      // the sale falls through the normal invoice-issue approval gate.
      const posRequested = !!input.isPos;
      // A sale that waited on the till belongs to the day it was made.
      const soldAt = posRequested && ticketId === undefined ? queuedSaleTime(req.body, !!idempotencyKey) : null;
      let activeShift: any = null;
      let canSell = false;
      let posContextReason = "";
      if (posRequested) {
        if (!userId) {
          posContextReason = "no authenticated user";
        } else {
          canSell = isSuperAdmin || await userHasPermission(userId, companyId, "pos.sell", false);
          if (!canSell) {
            posContextReason = "missing pos.sell permission";
          } else {
            activeShift = soldAt
              ? await shiftForQueuedSale(companyId, userId, soldAt, requestBranchId)
              : await storage.getActivePosShift(companyId, userId, requestBranchId || undefined);
            const saleDate = input.issueDate instanceof Date
              ? input.issueDate
              : new Date(input.issueDate || Date.now());
            if (!activeShift) {
              activeShift = await findOfflineSyncShift(companyId, userId, saleDate, requestBranchId);
              if (activeShift) markPerf("offline_shift_recovered");
            }
            if (!activeShift) {
              // The receipt is often already printed and fiscalised by the time
              // this request lands, so opening a shift beats rejecting a real
              // transaction for an authorised cashier.
              activeShift = await storage.createPosShift(insertPosShiftSchema.parse({
                companyId,
                userId,
                branchId: requestBranchId || null,
                startTime: saleDate,
                openingBalance: "0",
                status: "open",
                notes: "Auto-opened on first POS sale",
              }));
              markPerf("shift_auto_opened");
            }
          }
        }
      }
      const effectiveIsPos = posRequested && !!userId && canSell && !!activeShift;
      if (posRequested && !effectiveIsPos) {
        await logAction(companyId, userId || "system", "POS_WORKFLOW_REJECTED", "invoice", undefined, {
          reason: posContextReason || "no active POS shift",
        });
      }
      (input as any).isPos = effectiveIsPos;
      markPerf("pos_context_resolved");

      // Resolve the customer before building any approval payload so the
      // deferred executor and the credit check see the same validated input.
      if (!input.customerId) {
        const posSettings = (company as any)?.posSettings;
        if (posSettings?.defaultCustomerId) {
          input.customerId = Number(posSettings.defaultCustomerId);
        } else {
          // Find walk-in customer fallback
          const allCustomers = await storage.getCustomers(companyId);
          const walkIn = allCustomers.find(c => c.name.toLowerCase().includes("cash") || c.name.toLowerCase().includes("walk-in"));
          if (walkIn) {
            input.customerId = walkIn.id;
          }
        }
      }

      if (!input.customerId) {
        return res.status(400).json({ message: "A customer is required for this transaction. Please select a customer or configure a default POS customer." });
      }

      const customer = await storage.getCustomer(Number(input.customerId));
      if (!customer || customer.companyId !== companyId) {
        return res.status(400).json({ message: "The selected customer was not found" });
      }
      if ((input as any).relatedInvoiceId) {
        const related = await storage.getInvoice(Number((input as any).relatedInvoiceId));
        if (!related || related.companyId !== companyId) {
          return res.status(400).json({ message: "The related invoice does not belong to this company" });
        }
      }
      markPerf("prefetch_done");

      // Money is recomputed after department/customer context is final: line
      // prices come from company price lists, and client totals are only
      // compared. Approval thresholds use the pre-discount gross total.
      // Keep the checkout rate for POS receipts that may have been signed offline.
      const deletedProductLines = effectiveIsPos && input.status !== "draft"
        ? await detachDeletedProducts(company, input)
        : [];
      const posAmountsInInvoiceCurrency: boolean = effectiveIsPos && req.body.posAmountsInInvoiceCurrency === true;
      const capturedRate = Number(input.exchangeRate);
      if (posAmountsInInvoiceCurrency && (!Number.isFinite(capturedRate) || capturedRate <= 0)) {
        throw validationFailure("POS sales require a valid exchange rate");
      }
      // A till sale must not be refused, or saved unusable, over a missing rate.
      if (effectiveIsPos && !(Number.isFinite(capturedRate) && capturedRate > 0)) {
        input.exchangeRate = (await getInvoicePriceExchangeRate(companyId, input.currency || (company as any)?.currency || "USD")).toFixed(6);
      }
      const priceExchangeRate = posAmountsInInvoiceCurrency
        ? capturedRate
        : effectiveIsPos ? undefined : await getInvoicePriceExchangeRate(companyId, input.currency || "USD");
      const computed = await computeInvoiceAmountsServer(companyId, input.items, {
        taxInclusive: input.taxInclusive ?? (company as any)?.taxInclusive ?? false,
        vatRegistered: Boolean((company as any)?.vatRegistered),
        // A note must match its invoice, and at a till the customer has already paid.
        currentVatFor: !["CreditNote", "DebitNote"].includes(input.transactionType || "") && !effectiveIsPos && !(req.body as any)?.fiscalSignature ? company as any : undefined,
        allowManualPriceOverride: true,
        departmentId: (input as any).departmentId,
        customerId: input.customerId,
        asOf: input.issueDate instanceof Date ? input.issueDate : new Date(),
        priceExchangeRate,
        preserveSubmittedUnitPrice: posAmountsInInvoiceCurrency,
        declared: { discountAmount: input.discountAmount },
      });
      if (priceExchangeRate !== undefined) input.exchangeRate = priceExchangeRate.toFixed(6);
      (input as any).items = computed.items;
      (input as any).subtotal = computed.subtotal.toFixed(2);
      (input as any).taxAmount = computed.taxAmount.toFixed(2);
      (input as any).total = computed.total.toFixed(2);
      (input as any).discountAmount = computed.discountAmount.toFixed(2);
      markPerf("amounts_recomputed");

      // POS sales are paid upfront, so set status immediately.
      // Exception: CREDIT sales create an AR — invoice stays "issued" and no payment is recorded.
      // Exception: an order sent to the kitchen for a table is an open ticket. Nothing has been
      // sold yet, so it stays a draft until the table pays.
      const isTableTicket = effectiveIsPos && ticketId === undefined && input.status === "draft" && !!input.tableId;
      const isCreditSale = input.isPos && input.paymentMethod === "CREDIT";
      const initialStatus = isTableTicket ? "draft" : input.isPos
        ? (isCreditSale ? "issued" : "paid")
        : (input.status || "issued");
      if (input.tableId) {
        const [table] = await db.select({ id: restaurantTables.id, currentInvoiceId: restaurantTables.currentInvoiceId }).from(restaurantTables)
          .innerJoin(restaurantSections, eq(restaurantTables.sectionId, restaurantSections.id))
          .where(and(eq(restaurantTables.id, Number(input.tableId)), eq(restaurantSections.companyId, companyId)));
        if (!table) throw validationFailure("The selected table was not found");
        // Another till may have opened this table since the map was drawn.
        if (isTableTicket && table.currentInvoiceId) {
          const open = await storage.getInvoice(table.currentInvoiceId);
          if (open?.status === "draft") {
            throw Object.assign(new Error("This table already has an open order. Open it from the table map to add items."), { status: 409, statusCode: 409 });
          }
        }
      }

      // The phone app replays its queue without a key, but each sale keeps the number and
      // exact time it was given at checkout, which identify it just as well.
      const identifiesSale = !!idempotencyKey || isPhoneSaleNumber(input.invoiceNumber);
      const duplicatePosInvoice = isTableTicket || ticketId !== undefined ? null : await findDuplicatePosInvoice(input, companyId, userId, activeShift?.id, requestBranchId, identifiesSale);
      const answerDuplicate = (original: any) => {
        markPerf("duplicate_replay_detected");
        flushPerf("ok", { invoiceId: original.id, duplicateReplay: true });
        return sendIdempotent(req, res, idempotencyKey, 200, {
          ...original,
          duplicateReplay: true,
          message: "Duplicate POS sale replay ignored; returning the original invoice.",
        });
      };
      if (duplicatePosInvoice) return answerDuplicate(duplicatePosInvoice);

      // Credit exposure applies to issued/credit documents, including sales
      // orders. A verified POS cash sale is paid immediately and is the only
      // case we skip: a client-supplied isPos alone must not bypass this.
      const immediatePosCashSale = effectiveIsPos && !isCreditSale;
      if (!DRAFT_INVOICE_STATUSES.has(initialStatus)) {
        const reasonError = getAdjustmentNoteReasonError(input.transactionType, input.notes);
        if (reasonError) return res.status(422).json({ message: reasonError });
      }
      const createsCustomerExposure = initialStatus !== "draft" &&
        initialStatus !== "quote" &&
        !immediatePosCashSale;
      if (createsCustomerExposure) {
        try {
          await storage.assertCustomerCreditWithinLimit(companyId, Number(input.customerId), computed.total, input.currency || "USD", input.exchangeRate);
          markPerf("credit_limit_checked");
        } catch (creditError) {
          const message = creditError instanceof Error ? creditError.message : "Customer credit limit exceeded";
          await logAction(companyId, userId || "system", "INVOICE_CREDIT_LIMIT_BLOCKED", "invoice", undefined, {
            customerId: Number(input.customerId),
            total: computed.total,
            reason: message,
          });
          throw validationFailure(message, 409);
        }
      }

      const approvalInvoiceData = {
        ...input,
        status: "issued",
        companyId,
        createdBy: userId,
        shiftId: activeShift?.id || undefined,
        branchId: requestBranchId,
        subtotal: computed.subtotal.toFixed(2),
        taxAmount: computed.taxAmount.toFixed(2),
        total: computed.total.toFixed(2),
        discountAmount: computed.discountAmount.toFixed(2),
        items: computed.items,
      };

      if (!effectiveIsPos) {
        const targetStatus = input.status || "issued";
        if (targetStatus === "draft" || targetStatus === "quote") {
          const canCreate = isSuperAdmin || await userHasPermission(userId, companyId, "invoices.create", false);
          if (!canCreate) {
            return res.status(403).json({ message: "You do not have permission to create invoices." });
          }
        } else {
          const issueAccess = await resolveActionAccess(
            userId,
            companyId,
            APPROVAL_TYPES.INVOICE_ISSUE,
            isSuperAdmin,
            { amount: computed.grossTotal }
          );
          if (!issueAccess.allowed) {
            return res.status(403).json({ message: "You do not have permission to issue invoices." });
          }
          if (issueAccess.requiresApproval) {
            const approval = await createApprovalRequest({
              companyId,
              type: APPROVAL_TYPES.INVOICE_ISSUE,
              title: `Invoice issuance${input.invoiceNumber ? `: ${input.invoiceNumber}` : ""}`,
              description: input.notes || undefined,
              payload: { invoiceData: approvalInvoiceData, items: computed.items, pricing: computed.pricing, draftNoteId: ticketId },
              referenceType: "invoice_draft",
              requestedBy: userId,
            });
            return sendIdempotent(req, res, idempotencyKey, 202, {
              message: "Invoice issuance submitted for approval",
              requiresApproval: true,
              approvalId: approval.id,
            });
          }
        }
      }

      // Discount overrides are a separate control from invoice issuance. The
      // amount comes from server-validated lines, never the client header.
      if (computed.discountAmount > 0 && !isTableTicket) {
        const discountGate = await requireApprovalOrContinue({
          userId,
          companyId,
          isSuperAdmin,
          type: APPROVAL_TYPES.DISCOUNT,
          amount: computed.discountAmount,
          title: `Approve discount of ${computed.discountAmount.toFixed(2)}`,
          description: "A discount was applied and must be authorised before the invoice is issued.",
          payload: {
            invoiceData: approvalInvoiceData,
            items: computed.items,
            pricing: computed.pricing,
            draftNoteId: ticketId,
          },
          referenceType: "discount",
        });
        if (discountGate.requiresApproval) {
          return sendIdempotent(req, res, idempotencyKey, 202, {
            message: "Discount submitted for approval",
            requiresApproval: true,
            approvalId: discountGate.request.id,
          });
        }
      }

      // The till numbered this receipt itself. If other receipts took those numbers while it
      // waited, it was never recorded with ZIMRA and needs fresh ones.
      if (soldAt && effectiveIsPos && input.isFiscalized !== false && (input as any).fiscalSignature && !isLotiFiscalAccount(company as any)) {
        const fiscalBranch = requestBranchId ? await storage.getBranch(requestBranchId) : null;
        const fiscalState = getFiscalStateCarrier(await storage.getCompany(companyId) as any, fiscalBranch as any);
        if (!offlineNumbersStillNext(input, fiscalState)) {
          for (const field of OFFLINE_RECEIPT_FIELDS) delete (input as any)[field];
        }
      }

      let replayed: any = null;
      let invoice: any = await transactionWithRetry(async (tx) => {
        if (effectiveIsPos && !isTableTicket && ticketId === undefined) {
          // One cashier's sales are saved one after another, so a copy sent at the same
          // moment finds the first one here.
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`pos-sale:${companyId}:${userId}`}, 0))`);
          replayed = await findDuplicatePosInvoice(input, companyId, userId, activeShift?.id, requestBranchId, identifiesSale, tx);
          if (replayed) return null;
        }
        const inv = await storage.createInvoice({
          ...input,
          status: initialStatus,
          items: input.items as any,
          companyId,
          createdBy: userId,
          shiftId: activeShift?.id || undefined,
          ...(soldAt && effectiveIsPos ? { createdAt: asCreatedAt(soldAt), alreadySold: true } : {}),
          branchId: requestBranchId,
          partnerId: input.partnerId ?? undefined,
          revenueSharePercent: input.revenueSharePercent != null ? String(input.revenueSharePercent) : undefined,
        } as any, tx, ticketId);
        markPerf("invoice_created");
        if (isTableTicket) return inv;

        // 2. POS Payment Recording
        // CREDIT sales skip payment recording — the invoice stays "issued" as an open AR.
        if (input.isPos && !isCreditSale) {
          // If payment creation fails, it throws and rolls back the transaction.
          await storage.createPayment({
            companyId: inv.companyId,
            invoiceId: inv.id,
            amount: inv.total.toString(),
            currency: inv.currency || input.currency || "USD",
            paymentMethod: inv.paymentMethod || "CASH",
            paymentDate: inv.issueDate || new Date(),
            createdBy: userId,
            exchangeRate: inv.exchangeRate?.toString() || "1.000000",
            skipLedger: true,
          } as any, tx);
          inv.status = "paid";
          markPerf("payment_recorded");
        } else if (isCreditSale) {
          markPerf("credit_sale_ar_created");
        }

        // 3. Durable Fiscalisation Job insertion
        const isLekukaProvider =
          String((company as any)?.fiscalProvider || "").toUpperCase() === "LEKUKA" ||
          String((company as any)?.country || "").trim().toLowerCase() === "lesotho";
        const companyHasFiscalDevice = isLekukaProvider
          ? Boolean(String((company as any)?.lekukaDeviceId || (company as any)?.fdmsDeviceId || "").trim())
          : Boolean(
              String((company as any)?.fdmsDeviceId || "").trim() &&
              (company as any)?.zimraPrivateKey &&
              (company as any)?.zimraCertificate
            );
        const mayHaveFiscalDevice = companyHasFiscalDevice || Boolean(requestBranchId);
        const fiscalRequested = input.isPos && input.isFiscalized !== false && mayHaveFiscalDevice;
        const shouldFiscalize = input.isPos && fiscalRequested;
        if (shouldFiscalize) {
          await tx.insert(fiscalizationJobs).values({
            invoiceId: inv.id,
            status: "pending",
          });
        }
        
        return inv;
      });
      if (replayed) return answerDuplicate(replayed);
      if (soldAt && effectiveIsPos && Date.now() - soldAt.getTime() > 5 * 60 * 1000) {
        await logAction(companyId, userId, "POS_QUEUED_SALE_RECORDED", "invoice", String(invoice.id), { soldAt: soldAt.toISOString(), shiftId: activeShift.id });
      }
      if (deletedProductLines.length) {
        await logAction(companyId, userId, "POS_SALE_WITH_DELETED_PRODUCT", "invoice", String(invoice.id), { lines: deletedProductLines });
      }

      // 4. ZIMRA Fiscalization Trigger Logic (Sync Budget Attempt)
      const isLekukaProvider =
        String((company as any)?.fiscalProvider || "").toUpperCase() === "LEKUKA" ||
        String((company as any)?.country || "").trim().toLowerCase() === "lesotho";
      const companyHasFiscalDevice = isLekukaProvider
        ? Boolean(String((company as any)?.lekukaDeviceId || (company as any)?.fdmsDeviceId || "").trim())
        : Boolean(
            String((company as any)?.fdmsDeviceId || "").trim() &&
            (company as any)?.zimraPrivateKey &&
            (company as any)?.zimraCertificate
          );
      const mayHaveFiscalDevice = companyHasFiscalDevice || Boolean(requestBranchId);
      const fiscalRequested = input.isPos && !isTableTicket && input.isFiscalized !== false && mayHaveFiscalDevice;
      const shouldFiscalize = input.isPos && fiscalRequested;

      if (shouldFiscalize) {
        if (input.isPos) {
          // Fast checkout path:
          // Try fiscalization synchronously for a short budget, then continue in background
          // so cashier can move on quickly even if FDMS is slow.
          const POS_FISCAL_SYNC_BUDGET_MS = 8000;
          vLog(`[Fiscal] Triggering POS fiscalization for invoice ${invoice.id} with ${POS_FISCAL_SYNC_BUDGET_MS}ms checkout budget`);

          // Claim the job first to avoid background worker picking it up immediately.
          // The lease lets the worker reclaim this claim if this request wedges.
          await db.update(fiscalizationJobs).set({
            status: "processing",
            leaseUntil: new Date(Date.now() + 5 * 60 * 1000),
            updatedAt: new Date(),
          }).where(eq(fiscalizationJobs.invoiceId, invoice.id));

          const requeueFiscalJob = async (reason: string) => {
            // Contention, not a bad receipt: hand it back to the worker.
            await db.update(fiscalizationJobs).set({
              status: "pending",
              lastErrorMessage: reason,
              nextAttemptAt: new Date(),
              updatedAt: new Date(),
            }).where(eq(fiscalizationJobs.invoiceId, invoice.id));
          };

          const fiscalPromise = processInvoiceFiscalization(
            invoice.id,
            invoice.companyId,
            req.user?.id,
            (req.user as any)?.isSuperAdmin,
            undefined,
            true
          );

          const budgetResult = await Promise.race([
            fiscalPromise
              .then((updated) => ({ kind: "done" as const, updated }))
              .catch((error) => ({ kind: "error" as const, error })),
            new Promise<{ kind: "timeout" }>((resolve) =>
              setTimeout(() => resolve({ kind: "timeout" }), POS_FISCAL_SYNC_BUDGET_MS)
            ),
          ]);

          if (budgetResult.kind === "done") {
            invoice = budgetResult.updated as any;
            await db.update(fiscalizationJobs).set({ status: "completed", completedAt: new Date() }).where(eq(fiscalizationJobs.invoiceId, invoice.id));
            markPerf("fiscal_done_within_budget");
          } else if (budgetResult.kind === "error") {
            console.error("[Fiscal] POS fiscalization failed within checkout window:", budgetResult.error);
            if (budgetResult.error instanceof FiscalDeviceBusyError) {
              await requeueFiscalJob(String(budgetResult.error));
              markPerf("fiscal_device_busy");
            } else {
            try {
              const failedInvoice = await storage.updateInvoice(invoice.id, {
                fdmsStatus: "Failed",
                validationStatus: "invalid",
                lastValidationAttempt: new Date(),
              } as any);
              if (failedInvoice) invoice = failedInvoice as any;
              await db.update(fiscalizationJobs).set({ 
                status: "failed", 
                lastErrorMessage: String(budgetResult.error),
                completedAt: new Date() 
              }).where(eq(fiscalizationJobs.invoiceId, invoice.id));
            } catch (updateErr) {
              console.error(`[Fiscal] Failed to persist POS failure status for invoice ${invoice.id}:`, updateErr);
            }
            markPerf("fiscal_failed_within_budget");
            }
          } else {
            vWarn(`[Fiscal] POS fiscalization exceeded ${POS_FISCAL_SYNC_BUDGET_MS}ms for invoice ${invoice.id}; continuing in background.`);
            storage.updateInvoice(invoice.id, {
                fdmsStatus: "Pending",
                lastValidationAttempt: new Date(),
              } as any).catch((pendingErr) => {
                console.error(`[Fiscal] Failed to mark invoice ${invoice.id} as pending fiscalization:`, pendingErr);
              });
            markPerf("fiscal_timed_out_to_background");

            // Let in-flight fiscalization finish; if it fails, persist failure state.
            fiscalPromise.then(async () => {
              await db.update(fiscalizationJobs).set({ status: "completed", completedAt: new Date() }).where(eq(fiscalizationJobs.invoiceId, invoice.id));
            }).catch(async (err) => {
              console.error(`[Fiscal] Background POS fiscalization failed for invoice ${invoice.id}:`, err);
              if (err instanceof FiscalDeviceBusyError) {
                await requeueFiscalJob(String(err));
                return;
              }
              try {
                await storage.updateInvoice(invoice.id, {
                  fdmsStatus: "Failed",
                  validationStatus: "invalid",
                  lastValidationAttempt: new Date(),
                } as any);
                await db.update(fiscalizationJobs).set({ 
                  status: "failed", 
                  lastErrorMessage: String(err),
                  completedAt: new Date() 
                }).where(eq(fiscalizationJobs.invoiceId, invoice.id));
              } catch (updateErr) {
                console.error(`[Fiscal] Failed to persist background failure status for invoice ${invoice.id}:`, updateErr);
              }
            });
          }
        }
      }
      else if (fiscalRequested && input.isPos) {
        vWarn(`[Fiscal] POS fiscalization skipped for invoice ${invoice.id}. Flags: vatRegistered=${company?.vatRegistered}, isFiscalized=${input.isFiscalized}, isPos=${input.isPos}`);
        markPerf("fiscal_skipped");
      }

      markPerf("response_ready");
      flushPerf("ok", { invoiceId: invoice.id });
      sendIdempotent(req, res, idempotencyKey, 201, invoice);
    } catch (err) {
      console.error("[POS_PERF] createInvoice error", err);
      if (err instanceof z.ZodError) {
        console.error("[Invoices] Validation Error:", JSON.stringify(err.errors, null, 2));
        return res.status(400).json({ 
          message: err.errors[0].message,
          details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`)
        });
      }
      const statusCode = (err as any)?.statusCode;
      if (statusCode === 400 || statusCode === 409) {
        return res.status(statusCode).json({ message: err instanceof Error ? err.message : "Invalid invoice" });
      }
      return res.status(500).json({ message: err instanceof Error ? err.message : "Failed to create invoice", error: String(err) });
    }
  };

  app.post(api.invoices.create.path, requireAuth, (req, res) => createInvoiceFromRequest(req, res));

  app.post("/api/companies/:companyId/zimra/sample-documents", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!companyId) return res.status(400).json({ message: "Company ID is required" });

      const sampleActor = req.user as any;
      if (!sampleActor?.id || sampleActor.isApiKey) {
        return res.status(403).json({ message: "An interactive administrator is required to create samples" });
      }
      if (!sampleActor.isSuperAdmin) {
        return res.status(403).json({ message: "Only superadmins may create sample documents" });
      }
      const canFiscalizeSamples = await userHasPermission(
        sampleActor.id,
        companyId,
        "invoices.fiscalize",
        !!sampleActor.isSuperAdmin,
      );
      if (!canFiscalizeSamples) {
        return res.status(403).json({ message: "You do not have permission to fiscalize sample documents" });
      }
      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });

      const branchId = getBranchId(req);
      const branch = branchId ? await storage.getBranch(branchId) : null;
      if (branchId && branch?.companyId !== companyId) {
        return res.status(400).json({ message: "Select a branch that belongs to this company." });
      }
      if (company.fiscalProvider === "LEKUKA" || company.country === "Lesotho" ||
          (branch?.zimraEnvironment || company.zimraEnvironment || "test") !== "test") {
        return res.status(403).json({ message: "Sample documents require the ZIMRA test environment for the selected company or branch." });
      }
      await logAction(companyId, sampleActor.id, "SAMPLE_DOCUMENTS_CREATED", "company", String(companyId));

      await seedCompanyDefaults(companyId);

      const [allProducts, allCustomers, allTaxTypes, allCurrencies] = await Promise.all([
        storage.getProducts(companyId),
        storage.getCustomers(companyId),
        storage.getTaxTypes(companyId),
        storage.getCurrencies(companyId),
      ]);

      const testCustomer = allCustomers.find((customer) => customer.name?.toUpperCase() === "TEST CUSTOMER");
      if (!testCustomer) {
        return res.status(400).json({ message: "TEST CUSTOMER could not be created or found" });
      }

      // Determine required SKUs based on VAT registration status
      const explicitlyNotVatRegistered = isNotVatRegistered(company);
      const requiredSkus = explicitlyNotVatRegistered ? ["PRO-NON-VAT"] : ["PRO-VAT", "PRO-NON", "PRO-EXE"];
      const sampleProducts = requiredSkus
        .map((sku) => allProducts.find((product) => product.sku === sku))
        .filter(Boolean) as typeof allProducts;

      if (sampleProducts.length !== requiredSkus.length) {
        return res.status(400).json({ message: `Required test products could not be created or found. Expected: ${requiredSkus.join(", ")}` });
      }

      const activeCurrencies = allCurrencies.filter((currency) => currency.isActive !== false);
      if (activeCurrencies.length === 0) {
        return res.status(400).json({ message: "At least one active currency is required" });
      }

      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      const buildItems = (currencyRate: number) => {
        const quantities = [2, 3, 4];
        return sampleProducts.map((product, index) => {
          const quantity = quantities[index];
          const unitPrice = Number(product.price || 0) * currencyRate;
          const taxType = product.taxTypeId
            ? allTaxTypes.find((type) => type.id === product.taxTypeId)
            : undefined;
          const taxRate = Number(taxType?.rate ?? product.taxRate ?? 0);
          const lineTotal = quantity * unitPrice;

          return {
            productId: product.id,
            description: product.name,
            quantity: quantity.toString(),
            unitPrice: unitPrice.toFixed(2),
            taxRate: taxRate.toFixed(2),
            taxTypeId: product.taxTypeId || undefined,
            lineTotal: lineTotal.toFixed(2),
          };
        });
      };

      const calculateTotals = (items: Array<{ lineTotal: string; taxRate: string }>) => {
        let subtotal = 0;
        let taxAmount = 0;

        for (const item of items) {
          const lineTotal = Number(item.lineTotal || 0);
          const taxRate = Number(item.taxRate || 0);
          subtotal += lineTotal;
          taxAmount += lineTotal * (taxRate / 100);
        }

        return {
          subtotal: subtotal.toFixed(2),
          taxAmount: taxAmount.toFixed(2),
          total: (subtotal + taxAmount).toFixed(2),
        };
      };

      const created: Array<{ currency: string; invoice: any; creditNote: any; debitNote: any }> = [];

      for (const currency of activeCurrencies) {
        const exchangeRate = Number(currency.exchangeRate || 1);
        const items = buildItems(exchangeRate);
        const totals = calculateTotals(items);

        const basePayload = {
          companyId,
          branchId,
          customerId: testCustomer.id,
          customerName: testCustomer.name,
          buyerTin: (testCustomer as any).tin ?? null,
          buyerVat: (testCustomer as any).vatNumber ?? null,
          customerPhone: (testCustomer as any).phone ?? null,
          deliveryAddress: (testCustomer as any).address ?? null,
          issueDate: new Date(),
          dueDate,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          total: totals.total,
          status: "issued",
          taxInclusive: false,
          currency: currency.code,
          exchangeRate: exchangeRate.toFixed(6),
          paymentMethod: "CASH",
          notes: null,
          isFiscalized: true,
          isPos: false,
          createdBy: (req.user as any)?.id,
          items,
        };

        let invoice = await storage.createInvoice({
          ...basePayload,
          transactionType: "FiscalInvoice",
        } as any);

        invoice = await processInvoiceFiscalization(
          invoice.id,
          companyId,
          (req.user as any)?.id,
          sampleActor.isSuperAdmin, undefined, false, { zimraTestOnly: true }
        ) as any;

        let creditNote = await storage.createInvoice({
          ...basePayload,
          transactionType: "CreditNote",
          relatedInvoiceId: invoice.id,
          notes: "Customer returned part of the goods after quality inspection.",
        } as any);

        creditNote = await processInvoiceFiscalization(
          creditNote.id,
          companyId,
          (req.user as any)?.id,
          sampleActor.isSuperAdmin, undefined, false, { zimraTestOnly: true }
        ) as any;

        let debitNote = await storage.createInvoice({
          ...basePayload,
          transactionType: "DebitNote",
          relatedInvoiceId: invoice.id,
          notes: "Additional quantity supplied after the original invoice was issued.",
        } as any);

        debitNote = await processInvoiceFiscalization(
          debitNote.id,
          companyId,
          (req.user as any)?.id,
          sampleActor.isSuperAdmin, undefined, false, { zimraTestOnly: true }
        ) as any;

        created.push({ currency: currency.code, invoice, creditNote, debitNote });
      }

      res.status(201).json({
        message: `Created and fiscalized ${created.length * 3} sample documents.`,
        currencies: created.map((entry) => entry.currency),
        documents: created,
      });
    } catch (err: any) {
      console.error("Create ZIMRA sample documents error:", err);
      res.status(500).json({ message: err.message || "Failed to create ZIMRA approval sample documents" });
    }
  });

  app.get("/api/companies/:companyId/zimra/sample-script", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!companyId) return res.status(400).json({ message: "Company ID is required" });

      const actor = req.user as any;
      if (!actor?.isSuperAdmin && (!actor?.id || !await storage.getCompanyUserRole(actor.id, companyId))) {
        return res.status(403).json({ message: "You do not have permission to download scripts for this company" });
      }

      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });

      const branchId = getBranchId(req);
      const branch = branchId ? await storage.getBranch(branchId) : null;
      const deviceBranch = branch?.companyId === companyId && hasDedicatedBranchFiscalDevice(branch)
        ? branch
        : null;
      const invoices = await storage.getInvoices(companyId);
      const { createZimraProductionApplication } = await import("./lib/zimra-production-application.js");
      const application = await createZimraProductionApplication(
        company,
        deviceBranch ?? company,
        deviceBranch ? invoices.filter((invoice) => invoice.branchId === deviceBranch.id) : invoices,
      );
      const companyName = company.name.replace(/[^a-z0-9 -]+/gi, "_").trim() || String(companyId);
      const filename = `APPLICATION FOR PRODUCTION ${companyName}.xlsx`;

      res.setHeader("Cache-Control", "no-store");
      res.json({ ...application, filename });
    } catch (err: any) {
      console.error("ZIMRA sample script download error:", err);
      res.status(500).json({ message: err.message || "Failed to generate ZIMRA script workbook" });
    }
  });

  app.put(api.invoices.update.path, requireAuth, async (req, res) => {
    try {
      const invoiceId = Number(req.params.id);
      const existingInvoice: any = await storage.getInvoice(invoiceId);
      if (!existingInvoice) return res.status(404).json({ message: "Invoice not found" });

      if (!(await checkCompanyAccess(storage, req.user, existingInvoice.companyId))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const tillTicket = Boolean(existingInvoice.isPos && (existingInvoice.status === "draft" || existingInvoice.tableId));
      const openTicket = tillTicket && existingInvoice.status === "draft";
      if (!(await userHasAnyPermission(
        (req as any).user?.id, existingInvoice.companyId,
        tillTicket ? ["pos.sell", "invoices.create", "invoices.issue"] : ["invoices.create", "invoices.issue"],
        !!(req as any).user?.isSuperAdmin,
      ))) {
        return res.status(403).json({ message: "You do not have permission to edit invoices." });
      }

      // Paying for a table: the open ticket goes through the same checkout as any till sale.
      if (openTicket && String(req.body?.status || "").toLowerCase() === "issued") {
        req.params.companyId = String(existingInvoice.companyId);
        req.body = {
          ...req.body,
          items: req.body.items || existingInvoice.items.map(({ product: _product, ...item }: any) => item),
          customerId: req.body.customerId || existingInvoice.customerId || undefined,
          companyId: existingInvoice.companyId,
          invoiceNumber: existingInvoice.invoiceNumber,
          transactionType: "FiscalInvoice",
          isPos: true,
          isFiscalized: req.body.isFiscalized ?? existingInvoice.isFiscalized ?? undefined,
          tableId: existingInvoice.tableId ?? undefined,
          waiterId: existingInvoice.waiterId ?? undefined,
          covers: req.body.covers ?? existingInvoice.covers ?? undefined,
          orderNumber: existingInvoice.orderNumber ?? undefined,
          orderStatus: existingInvoice.orderStatus ?? undefined,
          subtotal: String(req.body.subtotal ?? existingInvoice.subtotal),
          taxAmount: String(req.body.taxAmount ?? existingInvoice.taxAmount),
          total: String(req.body.total ?? existingInvoice.total),
        };
        return createInvoiceFromRequest(req, res, invoiceId);
      }
      // Tickets opened before open tickets existed were recorded as paid when they were sent
      // to the kitchen. Settling one must not take the money a second time.
      if (existingInvoice.isPos && existingInvoice.tableId && existingInvoice.status === "paid") {
        const submitted = (req.body?.items || []).reduce((sum: number, item: any) =>
          sum + Number(item.quantity) * Number(item.unitPrice) - Number(item.discountAmount || 0), 0);
        const recorded = (existingInvoice.items || []).reduce((sum: number, item: any) =>
          sum + Number(item.quantity) * Number(item.unitPrice) - Number(item.discountAmount || 0), 0);
        if (!req.body?.items || Math.abs(submitted - recorded) < 0.01) return res.json(existingInvoice);
        return res.status(409).json({
          message: `This table's ticket ${existingInvoice.invoiceNumber} is already recorded as paid. Close the table, then ring up the added items as a new sale.`,
        });
      }

      const attemptedServerFields = Object.keys(req.body || {}).filter((key) =>
        INVOICE_SERVER_OWNED_FIELDS.has(key) && key !== "items",
      );
      if (attemptedServerFields.length) {
        await logAction(existingInvoice.companyId, (req as any).user?.id || "system", "INVOICE_UPDATE_BLOCKED", "invoice", String(invoiceId), {
          reasons: ["client attempted to edit server-owned fields"],
          fields: attemptedServerFields,
        });
        return res.status(400).json({
          message: "The update contains server-owned fields that cannot be changed",
          fields: attemptedServerFields,
        });
      }

      // Preprocess dates
      const body = {
        ...req.body,
        issueDate: req.body.issueDate ? new Date(req.body.issueDate) : undefined,
        dueDate: req.body.dueDate ? new Date(req.body.dueDate) : undefined,
      };
      const input = api.invoices.update.input.parse(body);
      await assertOpenAccountingPeriod(existingInvoice.companyId, body.issueDate || existingInvoice.issueDate || new Date(), "Invoice editing");

      const currentStatus = String(existingInvoice.status || "").toLowerCase();
      const requestedStatus = input.status ? String(input.status).toLowerCase() : currentStatus;
      const isIssueTransition = requestedStatus === "issued" &&
        DRAFT_INVOICE_STATUSES.has(currentStatus);
      if (!DRAFT_INVOICE_STATUSES.has(requestedStatus)) {
        const reasonError = getAdjustmentNoteReasonError(
          input.transactionType ?? existingInvoice.transactionType,
          input.notes === undefined ? existingInvoice.notes : input.notes,
        );
        if (reasonError) return res.status(422).json({ message: reasonError });
      }
      const deliveryInvoice = Boolean(existingInvoice.sourcePickListId);
      if (deliveryInvoice && Object.keys(req.body).some(key => !["status", "invoiceNumber"].includes(key))) {
        return res.status(409).json({ message: "This invoice uses the customer and quantities from its delivery." });
      }
      const posted = await hasInvoiceJournal(existingInvoice.companyId, invoiceId);
      const editLevel = invoiceEditLevel(existingInvoice, posted);
      let draftNoteId: number | undefined = deliveryInvoice && isIssueTransition ? invoiceId : undefined;
      // Issuing is what records a sale: the draft goes through the same stock and ledger
      // posting as an invoice issued straight away.
      if (isIssueTransition && currentStatus === "draft" && editLevel === "open") draftNoteId = invoiceId;
      if (requestedStatus !== currentStatus && !isIssueTransition &&
        !(DRAFT_INVOICE_STATUSES.has(currentStatus) && DRAFT_INVOICE_STATUSES.has(requestedStatus)) &&
        requestedStatus !== "issued") {
        return res.status(409).json({ message: "This invoice status change is unavailable." });
      }

      const lineSource = input.items || existingInvoice.items || [];
      const invoiceCompany = await storage.getCompany(existingInvoice.companyId);
      // The stored discount includes line discounts that were already deducted
      // from the subtotal and tax. Only carry forward the payable reduction.
      const savedHeaderDiscount = Math.max(0, Math.min(
        Number(existingInvoice.discountAmount ?? 0),
        roundMoney(Number(existingInvoice.subtotal) + Number(existingInvoice.taxAmount) - Number(existingInvoice.total)),
      ));
      const invoiceCurrency = input.currency || existingInvoice.currency || "USD";
      const savedRate = Number(existingInvoice.exchangeRate);
      const priceExchangeRate = existingInvoice.isPos ? undefined
        : invoiceCurrency === existingInvoice.currency && Number.isFinite(savedRate) && savedRate > 0
          ? savedRate
          : await getInvoicePriceExchangeRate(existingInvoice.companyId, invoiceCurrency);
      const computed = await computeInvoiceAmountsServer(existingInvoice.companyId, lineSource, {
        taxInclusive: input.taxInclusive ?? existingInvoice.taxInclusive ?? false,
        vatRegistered: Boolean(invoiceCompany?.vatRegistered),
        currentVatFor: existingInvoice.status === "draft" && !["CreditNote", "DebitNote"].includes(existingInvoice.transactionType || "") ? invoiceCompany : undefined,
        allowManualPriceOverride: true,
        departmentId: input.departmentId ?? existingInvoice.departmentId,
        customerId: input.customerId ?? existingInvoice.customerId,
        asOf: input.issueDate instanceof Date ? input.issueDate : new Date(input.issueDate || existingInvoice.issueDate || Date.now()),
        priceExchangeRate,
        declared: {
          discountAmount: input.discountAmount ?? savedHeaderDiscount,
        },
      });

      const editableFields = [
        "invoiceNumber", "issueDate", "dueDate", "customerId", "notes", "currency",
        "paymentMethod", "splitPayments", "exchangeRate", "taxInclusive", "poNumber", "customFields",
        "invoiceTemplate", "transactionType", "relatedInvoiceId", "buyerVat", "buyerTin",
        "customerName", "customerPhone", "deliveryAddress", "deliveryNotes", "diningOption",
        "covers", "departmentId", "costCenterId", "locationId", "status",
      ];
      if (input.customerId != null) {
        const cust = await storage.getCustomer(Number(input.customerId));
        if (!cust || cust.companyId !== existingInvoice.companyId) {
          return res.status(400).json({ message: "The selected customer does not belong to this company" });
        }
      }
      if ((input as any).relatedInvoiceId != null) {
        const related = await storage.getInvoice(Number((input as any).relatedInvoiceId));
        if (!related || related.companyId !== existingInvoice.companyId) {
          return res.status(400).json({ message: "The related invoice does not belong to this company" });
        }
      }

      const updateData: Record<string, any> = {};
      for (const key of editableFields) {
        if ((input as any)[key] !== undefined) updateData[key] = (input as any)[key];
      }

      if (editLevel !== "open" && !isIssueTransition) {
        const savedItems: any[] = existingInvoice.items || [];
        const fixed = Object.keys(updateData).filter(key =>
          // The saved rate is kept while the currency stays the same, so a sent rate is not a change.
          key !== "status" && key !== "exchangeRate" && !mayEditField(editLevel, key) &&
          !sameInvoiceValue(key, updateData[key], existingInvoice[key]));
        const amountsChanged = input.items !== undefined && (
          !sameInvoiceLines(computed.items, savedItems, editLevel) ||
          Math.abs(computed.subtotal - Number(existingInvoice.subtotal)) > 0.01 ||
          Math.abs(computed.taxAmount - Number(existingInvoice.taxAmount)) > 0.01 ||
          Math.abs(computed.total - Number(existingInvoice.total)) > 0.01);
        if (fixed.length || amountsChanged) {
          await logAction(existingInvoice.companyId, (req as any).user?.id || "system", "INVOICE_UPDATE_BLOCKED", "invoice", String(invoiceId), {
            reasons: [`invoice is ${editLevel}`], fields: amountsChanged ? [...fixed, "items"] : fixed,
          });
          return res.status(409).json({
            message: editLevel === "final"
              ? `${existingInvoice.invoiceNumber} is already paid or fiscalised, so its customer, date, items and amounts cannot change. Issue a credit note to correct it.`
              : `${existingInvoice.invoiceNumber} is already in the accounts, so its date, currency, quantities and amounts cannot change. Issue a credit note and a new invoice instead.`,
            fields: amountsChanged ? [...fixed, "items"] : fixed,
          });
        }
        const harmless = Object.fromEntries(Object.entries(updateData).filter(([key]) => mayEditField(editLevel, key)));
        const saved = await db.transaction(async (tx) => {
          // Corrected in place so each line keeps its cost and warranty.
          if (editLevel === "posted" && input.items) {
            for (const [index, line] of computed.items.entries()) {
              await tx.update(invoiceItems)
                .set({ description: line.description ?? savedItems[index].description, taxTypeId: line.taxTypeId })
                .where(and(eq(invoiceItems.id, savedItems[index].id), eq(invoiceItems.invoiceId, invoiceId)));
            }
          }
          return harmless;
        });
        const unchanged = Object.keys(saved).length ? await storage.updateInvoice(invoiceId, saved as any) : existingInvoice;
        await logAction(existingInvoice.companyId, (req as any).user?.id || "system", "INVOICE_UPDATED", "invoice", String(invoiceId), {
          status: unchanged?.status, total: unchanged?.total, fields: Object.keys(saved),
        });
        return res.json(unchanged);
      }

      if (requestedStatus === "issued" && !isIssueTransition) updateData.status = existingInvoice.status;
      updateData.subtotal = computed.subtotal.toFixed(2);
      updateData.taxAmount = computed.taxAmount.toFixed(2);
      updateData.total = computed.total.toFixed(2);
      if (priceExchangeRate !== undefined) updateData.exchangeRate = priceExchangeRate.toFixed(6);
      updateData.discountAmount = computed.discountAmount.toFixed(2);
      // A discount saved on the header has just moved to the lines, so they change with it.
      if (input.items || computed.headerDiscountAmount > 0) updateData.items = computed.items;

      const targetTxType = String(updateData.transactionType || existingInvoice.transactionType || "").trim().toLowerCase();
      const targetIsNonFiscalPrefix =
        existingInvoice.invoiceNumber?.startsWith("DRAFT") ||
        (existingInvoice.invoiceNumber?.startsWith("PF-") && !targetTxType.includes("proforma")) ||
        (existingInvoice.invoiceNumber?.startsWith("QT-") && !["quote", "quotation"].includes(targetTxType));
      if (isIssueTransition && targetIsNonFiscalPrefix) {
        const issuePrefix =
          targetTxType === "creditnote" ? "CN"
          : targetTxType === "debitnote" ? "DN"
          : targetTxType.includes("proforma") ? "PF"
          : ["quote", "quotation"].includes(targetTxType) ? "QT"
          : "INV";
        updateData.invoiceNumber = await storage.getNextInvoiceNumber(existingInvoice.companyId, issuePrefix);
      }

      const userId = (req as any).user?.id;
      const isSuperAdmin = !!(req as any).user?.isSuperAdmin;
      const requestBranchId = getBranchId(req);
      const approvalInvoiceData = {
        ...existingInvoice,
        ...updateData,
        id: undefined,
        companyId: existingInvoice.companyId,
        createdBy: existingInvoice.createdBy || userId,
        status: "issued",
        branchId: deliveryInvoice ? existingInvoice.branchId : requestBranchId ?? existingInvoice.branchId,
        issueDate: updateData.issueDate || existingInvoice.issueDate,
        dueDate: updateData.dueDate || existingInvoice.dueDate,
        items: computed.items,
      };

      if (isIssueTransition && approvalInvoiceData.customerId && approvalInvoiceData.transactionType !== "CreditNote") {
        try {
          await storage.assertCustomerCreditWithinLimit(
            existingInvoice.companyId,
            Number(approvalInvoiceData.customerId),
            computed.total, invoiceCurrency, priceExchangeRate ?? existingInvoice.exchangeRate,
          );
        } catch (creditError) {
          const message = creditError instanceof Error ? creditError.message : "Customer credit limit exceeded";
          await logAction(existingInvoice.companyId, userId || "system", "INVOICE_CREDIT_LIMIT_BLOCKED", "invoice", String(invoiceId), {
            customerId: Number(approvalInvoiceData.customerId),
            total: computed.total,
            reason: message,
          });
          throw validationFailure(message, 409);
        }
      }

      if (isIssueTransition) {
        const issueAccess = await resolveActionAccess(
          userId,
          existingInvoice.companyId,
          APPROVAL_TYPES.INVOICE_ISSUE,
          isSuperAdmin,
          { amount: computed.grossTotal },
        );
        if (!issueAccess.allowed) {
          return res.status(403).json({ message: "You do not have permission to issue invoices." });
        }
        if (issueAccess.requiresApproval) {
          const approval = await createApprovalRequest({
            companyId: existingInvoice.companyId,
            type: APPROVAL_TYPES.INVOICE_ISSUE,
            title: `Invoice issuance${approvalInvoiceData.invoiceNumber ? `: ${approvalInvoiceData.invoiceNumber}` : ""}`,
            description: input.notes || undefined,
            payload: { invoiceData: approvalInvoiceData, items: computed.items, pricing: computed.pricing, draftNoteId },
            referenceType: "invoice_draft",
            requestedBy: userId,
          });
          return res.status(202).json({
            message: "Invoice issuance submitted for approval",
            requiresApproval: true,
            approvalId: approval.id,
          });
        }
      }

      if (isIssueTransition && computed.discountAmount > 0) {
        const discountGate = await requireApprovalOrContinue({
          userId,
          companyId: existingInvoice.companyId,
          isSuperAdmin,
          type: APPROVAL_TYPES.DISCOUNT,
          amount: computed.discountAmount,
          title: `Approve discount of ${computed.discountAmount.toFixed(2)}`,
          description: "A discount was applied and must be authorised before the invoice is issued.",
          payload: { invoiceData: approvalInvoiceData, items: computed.items, pricing: computed.pricing, draftNoteId },
          referenceType: "discount",
        });
        if (discountGate.requiresApproval) {
          return res.status(202).json({
            message: "Discount submitted for approval",
            requiresApproval: true,
            approvalId: discountGate.request.id,
          });
        }
      }

      const invoice = draftNoteId === undefined
        ? await storage.updateInvoice(invoiceId, updateData as any)
        : await storage.createInvoice(approvalInvoiceData as any, undefined, draftNoteId);
      await logAction(existingInvoice.companyId, userId || "system", "INVOICE_UPDATED", "invoice", String(invoiceId), {
        status: invoice?.status,
        total: invoice?.total,
      });
      res.json(invoice);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      const statusCode = (err as any)?.statusCode;
      if (statusCode === 400 || statusCode === 409 || statusCode === 422) {
        return res.status(statusCode).json({ message: err instanceof Error ? err.message : "Invalid invoice update" });
      }
      console.error("[Invoice Update Error]", err);
      return res.status(500).json({ message: err instanceof Error ? err.message : "Failed to update invoice", error: String(err) });
    }
  });

  app.post(api.invoices.onlineOrder.path, async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith("Bearer ")) {
        return res.status(401).json({ message: "Missing or invalid authorization" });
      }
      const apiKey = authHeader.substring(7);
      const company = await storage.getCompanyByApiKey(apiKey);
      if (!company) {
        return res.status(401).json({ message: "Invalid API Key" });
      }

      const input = api.invoices.onlineOrder.input.parse(req.body);
      // The tenant is fixed by the API key. A body-supplied company is only
      // accepted when it agrees; it can never redirect the write.
      const bodyCompanyId = (req.body as any)?.companyId;
      if (bodyCompanyId != null && Number(bodyCompanyId) !== Number(company.id)) {
        return res.status(403).json({ message: "The company in the request does not match the API key" });
      }

      let salesOrderId: number | undefined;
      const rawSalesOrderId = (req.body as any)?.salesOrderId;
      if (rawSalesOrderId != null) {
        salesOrderId = Number(rawSalesOrderId);
        if (!Number.isInteger(salesOrderId) || salesOrderId <= 0) {
          return res.status(400).json({ message: "salesOrderId must be a positive integer" });
        }
      }

      const genericCustomerId = await storage.ensureGenericCustomer(company.id);
      const companyProducts = await storage.getProducts(company.id);
      const productsById = new Map(companyProducts.map((product) => [Number(product.id), product]));
      const rawItems = input.items.map((item) => {
        if (!Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0) {
          throw validationFailure("Order item quantities must be greater than zero");
        }
        const product = productsById.get(Number(item.productId));
        if (!product) throw validationFailure(`Product ${item.productId} not found for this company`);
        return {
          productId: product.id,
          description: product.name,
          quantity: String(item.quantity),
          // Price and tax come from the company catalogue, not the caller.
          unitPrice: String(product.price),
          taxRate: String(product.taxRate ?? 0),
          taxTypeId: (product as any).taxTypeId ?? null,
          discountAmount: "0",
          notes: item.notes,
        };
      });

      const dimensions = await resolveInvoiceAnalytics(
        company.id,
        {
          departmentId: (req.body as any)?.departmentId,
          costCenterId: (req.body as any)?.costCenterId,
          locationId: (req.body as any)?.locationId,
        } as any,
        rawItems as any,
        { optional: true },
      );

      const computed = await computeInvoiceAmountsServer(company.id, rawItems, {
        taxInclusive: (company as any)?.taxInclusive ?? false,
        vatRegistered: Boolean((company as any)?.vatRegistered),
        currentVatFor: company,
        departmentId: dimensions?.departmentId,
        customerId: genericCustomerId,
        asOf: new Date(),
      });

      if (salesOrderId) {
        const [existingSalesOrderInvoice] = await db
          .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, status: invoices.status })
          .from(invoices)
          .where(and(
            eq(invoices.companyId, company.id),
            eq(invoices.salesOrderId, salesOrderId),
            ne(invoices.status, "cancelled")
          ))
          .limit(1);
        if (existingSalesOrderInvoice) {
          return res.status(409).json({
            message: "An active invoice already exists for this sales order",
            invoice: existingSalesOrderInvoice,
          });
        }
      }

      // Online orders are invoice/credit exposure: no verified POS context
      // exists here, so the generic ordering customer must pass the same limit
      // check as every other issued sales document.
      try {
        await storage.assertCustomerCreditWithinLimit(company.id, Number(genericCustomerId), computed.total, baseCurrencyOf(company), 1);
      } catch (creditError) {
        const message = creditError instanceof Error ? creditError.message : "Customer credit limit exceeded";
        await logAction(company.id, "system", "ONLINE_ORDER_CREDIT_LIMIT_BLOCKED", "invoice", undefined, {
          customerId: Number(genericCustomerId),
          total: computed.total,
          salesOrderId,
          reason: message,
        });
        throw validationFailure(message, 409);
      }

      const orderNumber = `#${(Math.floor(Math.random() * 900) + 100).toString()}`;
      const issueDate = new Date();
      const invoiceData: Record<string, any> = {
        companyId: company.id,
        invoiceNumber: `EXT-${Date.now()}`,
        customerId: genericCustomerId,
        issueDate,
        dueDate: issueDate,
        subtotal: computed.subtotal.toFixed(2),
        taxAmount: computed.taxAmount.toFixed(2),
        total: computed.total.toFixed(2),
        discountAmount: computed.discountAmount.toFixed(2),
        status: "issued",
        isPos: false,
        isFiscalized: false,
        orderStatus: "pending",
        orderNumber,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        deliveryAddress: input.customerAddress,
        deliveryNotes: input.deliveryNotes,
        diningOption: input.diningOption,
        currency: (company as any).currency || "USD",
        salesOrderId: salesOrderId ?? null,
        ...(dimensions || {}),
        items: computed.items,
      };

      // API keys have no interactive principal. Defer the issued invoice to the
      // central approval executor, attributed to a real company owner/admin.
      // Payment is not written here: it must be recorded against the approved
      // invoice, never alongside an unapproved one.
      const approverId = await resolveApiApprovalPrincipal(company.id);
      if (!approverId) {
        await logAction(company.id, "system", "ONLINE_ORDER_APPROVAL_PRINCIPAL_MISSING", "company", String(company.id));
        return res.status(409).json({
          message: "Interactive approval is required but no company administrator could be resolved for this API key",
          requiresApproval: true,
        });
      }
      const issueAccess = await resolveActionAccess(
        approverId,
        company.id,
        APPROVAL_TYPES.INVOICE_ISSUE,
        false,
        { amount: computed.grossTotal },
      );
      if (!issueAccess.allowed) {
        return res.status(409).json({
          message: "Interactive approval is required before this online order can be invoiced",
          requiresApproval: true,
        });
      }
      if (computed.discountAmount > 0) {
        const discountAccess = await resolveActionAccess(
          approverId,
          company.id,
          APPROVAL_TYPES.DISCOUNT,
          false,
          { amount: computed.discountAmount },
        );
        if (!discountAccess.allowed) {
          return res.status(409).json({
            message: "Interactive approval is required for the discount on this online order",
            requiresApproval: true,
          });
        }
      }

      const approval = await createApprovalRequest({
        companyId: company.id,
        type: APPROVAL_TYPES.INVOICE_ISSUE,
        title: `Online order invoice${invoiceData.invoiceNumber ? `: ${invoiceData.invoiceNumber}` : ""}`,
        description: `${input.customerName}${input.paid ? " (paid online)" : ""} — approval required before issue`,
        payload: {
          invoiceData: {
            ...invoiceData,
            issueDate: issueDate.toISOString(),
            dueDate: issueDate.toISOString(),
            notes: `${input.deliveryNotes || ""}${input.paid ? " [Online payment recorded by the ordering system; record receipt against this invoice after approval]" : ""}`.trim() || undefined,
          },
          items: computed.items,
          pricing: computed.pricing,
        },
        referenceType: "online_order",
        referenceId: orderNumber,
        requestedBy: approverId,
      });
      await logAction(company.id, approverId, "ONLINE_ORDER_APPROVAL_REQUESTED", "invoice", undefined, {
        approvalId: approval.id,
        total: computed.grossTotal,
        salesOrderId,
      });
      return res.status(202).json({
        success: true,
        message: "Online order submitted for approval; no invoice or payment was created",
        requiresApproval: true,
        approvalId: approval.id,
        orderId: null,
        orderNumber,
      });
    } catch (error: any) {
      console.error("[External Order Error]", error);
      const status = error?.statusCode === 400 || error?.statusCode === 409
        ? error.statusCode
        : 400;
      res.status(status).json({ message: error instanceof z.ZodError ? error.errors[0]?.message : error.message });
    }
  });

  // Fiscalize invoice using ZIMRA Fiscal Device Gateway
  app.post(api.invoices.fiscalize.path, requireAuth, async (req, res) => {
    try {
      const invoiceId = Number(req.params.id);
      // Retrieve full invoice with line items
      const invoice = await storage.getInvoice(invoiceId);
      if (!invoice) {
        return res.status(404).json({ message: "Invoice not found" });
      }

      // Check permissions: User must belong to the company AND hold invoices.fiscalize
      const isSuperAdmin = (req.user as any)?.isSuperAdmin;
      const userId = req.user?.id;
      if (!isSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canFiscalize = await userHasPermission(userId!, invoice.companyId, "invoices.fiscalize");
        if (!canFiscalize) {
          return res.status(403).json({ message: "You do not have permission to fiscalize invoices" });
        }
      }

      if (isQuotationDocument(invoice)) {
        return res.status(400).json({ message: "Convert the quotation to an invoice before fiscalising." });
      }
      if (invoice.status === "draft" && !(await hasInvoiceJournal(invoice.companyId, invoiceId))) {
        return res.status(409).json({ message: "Issue this draft before fiscalising it." });
      }
      console.log(`[Fiscalize] Processing Invoice ${invoiceId} for Company ${invoice.companyId}`);

      // Call the centralized fiscalization logic
      const updatedInvoice = await processInvoiceFiscalization(
        invoiceId,
        invoice.companyId,
        req.user?.id,
        isSuperAdmin
      );

      res.json(updatedInvoice);
    } catch (err: any) {
      console.error("Fiscalization Error:", err);
      // Provide detailed error message if available
      const message = err.message || "An unexpected error occurred during fiscalization.";

      if (err instanceof ZimraPreflightError) {
        const invoiceId = Number(req.params.id);
        const invoice = Number.isFinite(invoiceId) ? await storage.getInvoice(invoiceId) : undefined;
        return res.status(409).json({
          code: "FISCAL_PREFLIGHT_FAILED",
          message,
          issues: err.issues,
          invoiceId,
          invoice,
          validationErrors: invoice?.validationErrors || [],
          editable: true,
        });
      }

      if (err instanceof ZimraApiError) {
        return res.status(400).json({
          message: `ZIMRA Error: ${message}`,
          details: err.details
        });
      }

      if (err.code === "RCPT034") return res.status(422).json({ code: err.code, message });

      // Check for specific known errors or return 500
      if (message.includes("Company has not registered")) {
        return res.status(400).json({ message });
      }

      return res.status(500).json({ message });
    }
  });

  // Currency Routes
  app.get(api.currencies.list.path, requireCompanyAuth, async (req, res) => {
    const currencies = await storage.getCurrencies(Number(req.params.companyId));
    res.json(currencies);
  });

  app.post(api.currencies.create.path, requireCompanyAuth, async (req, res) => {
    try {
      const input = api.currencies.create.input.parse(req.body);
      const currency = await storage.createCurrency({
        ...input,
        companyId: Number(req.params.companyId)
      });
      res.status(201).json(currency);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error(err);
      res.status(500).json({ message: "Failed to create currency" });
    }
  });

  app.patch(api.currencies.update.path, requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select({ companyId: currencies.companyId }).from(currencies).where(eq(currencies.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Currency not found" });
      if (!(await checkCompanyAccess(storage, req.user, existing.companyId))) return res.status(403).json({ message: "Forbidden" });
      const input = api.currencies.update.input.parse(req.body);
      const { companyId: _ignoreCompanyId, ...safeInput } = input as any;
      const updated = await storage.updateCurrency(id, safeInput);
      if (!updated) return res.status(404).json({ message: "Currency not found" });
      res.json(updated);
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Failed to update currency" });
    }
  });

  app.delete(api.currencies.delete.path, requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select({ companyId: currencies.companyId }).from(currencies).where(eq(currencies.id, id)).limit(1);
      if (!existing) return res.status(404).json({ message: "Currency not found" });
      if (!(await checkCompanyAccess(storage, req.user, existing.companyId))) return res.status(403).json({ message: "Forbidden" });
      await storage.deleteCurrency(id);
      res.status(204).end();
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Failed to delete currency" });
    }
  });
  // Convert Quote to Invoice
  app.post("/api/invoices/:id/convert", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const invoice = await invoiceForRequester(req, res, id);

      if (!invoice) return;
      if (invoice.status !== "quote" && invoice.transactionType !== "ProformaInvoice") {
        return res.status(400).json({ message: "Only quotations or proforma invoices can be converted to invoices" });
      }

      // Generate new Invoice Number
      const invoiceNumber = await storage.getNextInvoiceNumber(invoice.companyId, 'INV');

      // Update the invoice
      const converted = await storage.updateInvoice(id, {
        status: "draft",
        invoiceNumber: invoiceNumber,
        issueDate: new Date(),
        fiscalCode: null,
        fiscalSignature: null,
        qrCodeData: null,
        syncedWithFdms: false,
        createdBy: (req.user as any).id, // Set createdBy
        transactionType: "FiscalInvoice",
      } as any);

      res.json(converted);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: "Failed to convert quotation" });
    }
  });

  // Build adjustment lines exclusively from the source invoice's saved tax and
  // price snapshot. Client supplied catalog prices/tax rates are not authoritative
  // for a credit/debit note and can differ from what was fiscalized.
  function buildAdjustmentNote(originalInvoice: any, requestedItems?: any[]) {
    const sourceItems = linesWithOrderDiscount(originalInvoice, Array.isArray(originalInvoice.items) ? originalInvoice.items : []);
    if (sourceItems.length === 0) throw validationFailure("The source invoice has no lines");

    const useCustomItems = Array.isArray(requestedItems) && requestedItems.length > 0;
    if (!useCustomItems) {
      return {
        noteItems: sourceItems.map((item: any) => {
          const copy = { ...item };
          delete copy.id;
          return copy;
        }),
        totals: {
          subtotal: originalInvoice.subtotal,
          taxAmount: originalInvoice.taxAmount,
          total: originalInvoice.total,
        },
      };
    }

    const used = new Set<number>();
    const normalized = requestedItems.map((raw: any, index: number) => {
      let sourceIndex = -1;
      const sourceId = Number(raw?.invoiceItemId ?? raw?.sourceInvoiceItemId ?? raw?.id);
      if (Number.isInteger(sourceId) && sourceId > 0) {
        sourceIndex = sourceItems.findIndex((item: any, i: number) =>
          !used.has(i) && Number(item.id) === sourceId);
      }
      if (sourceIndex < 0 && raw?.productId != null) {
        sourceIndex = sourceItems.findIndex((item: any, i: number) =>
          !used.has(i) && Number(item.productId) === Number(raw.productId));
      }
      if (sourceIndex < 0 && raw?.description) {
        sourceIndex = sourceItems.findIndex((item: any, i: number) =>
          !used.has(i) && String(item.description || "").trim() === String(raw.description).trim());
      }
      if (sourceIndex < 0) {
        throw validationFailure("Adjustment note lines must refer to lines on the source invoice");
      }

      used.add(sourceIndex);
      const source = sourceItems[sourceIndex];
      const quantity = Number(raw?.quantity);
      const sourceQuantity = Number(source.quantity);
      const unitPrice = Number(source.unitPrice);
      const taxRate = Number(source.taxRate ?? 0);
      if (!Number.isFinite(quantity) || quantity <= 0 ||
          !Number.isFinite(sourceQuantity) || sourceQuantity <= 0 ||
          !Number.isFinite(unitPrice) || !Number.isFinite(taxRate) ||
          taxRate < 0 || taxRate > 100) {
        throw validationFailure("Adjustment note lines must have valid source quantities and amounts");
      }

      const grossBeforeDiscount = roundMoney(quantity * unitPrice);
      const defaultDiscount = Number(source.discountAmount || 0) * Math.min(quantity / sourceQuantity, 1);
      const discountAmount = raw?.discountAmount == null
        ? roundMoney(defaultDiscount)
        : roundMoney(Number(raw.discountAmount));
      if (!Number.isFinite(discountAmount) || discountAmount < 0 ||
          discountAmount > grossBeforeDiscount + 0.01) {
        throw validationFailure("Adjustment note line discount is invalid");
      }
      const gross = roundMoney(grossBeforeDiscount - discountAmount);
      const sourceFields = { ...source };
      delete sourceFields.id;
      return {
        ...sourceFields,
        productId: source.productId ?? null,
        quantity: String(quantity),
        unitPrice: unitPrice.toFixed(2),
        taxRate: taxRate.toFixed(2),
        taxTypeId: source.taxTypeId ?? null,
        discountAmount: discountAmount.toFixed(2),
        lineTotal: gross.toFixed(2),
      };
    });

    let subtotal = 0;
    let taxAmount = 0;
    for (const item of normalized) {
      const gross = Number(item.lineTotal);
      const rate = Number(item.taxRate) / 100;
      if (originalInvoice.taxInclusive) {
        const net = gross / (1 + rate);
        subtotal += net;
        taxAmount += gross - net;
      } else {
        subtotal += gross;
        taxAmount += gross * rate;
      }
    }
    subtotal = roundMoney(subtotal);
    taxAmount = roundMoney(taxAmount);
    return {
      noteItems: normalized,
      totals: {
        subtotal: subtotal.toFixed(2),
        taxAmount: taxAmount.toFixed(2),
        total: roundMoney(subtotal + taxAmount).toFixed(2),
      },
    };
  }

  // Create Credit Note
  app.post("/api/invoices/:id/credit-note", requireAuth, async (req, res) => {
    try {
      const idempotencyKey = await sendIdempotentHit(req, res);
      if (idempotencyKey === false) return;
      const id = Number(req.params.id);
      const originalInvoice = await storage.getInvoice(id);

      if (!originalInvoice) return res.status(404).json({ message: "Invoice not found" });

      // Permission check: invoices.credit_note required
      const invoiceUserId = (req as any).user?.id;
      const invoiceIsSuperAdmin = !!(req as any).user?.isSuperAdmin;
      if (!invoiceIsSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canCreditNote = await userHasPermission(invoiceUserId, originalInvoice.companyId, "invoices.credit_note");
        if (!canCreditNote) {
          return res.status(403).json({ message: "You do not have permission to create credit notes" });
        }
      }

      if (!["issued", "partial", "paid", "fiscalized"].includes(originalInvoice.status || "")) {
        return res.status(400).json({ message: "Credit notes can only be created for issued invoices." });
      }

      const { items: bodyItems, reason, isPos } = req.body || {};
      const reasonError = getAdjustmentNoteReasonError("CreditNote", reason);
      if (reasonError) return res.status(422).json({ message: reasonError });
      const { noteItems, totals } = buildAdjustmentNote(originalInvoice, bodyItems);

      const gate = await requireApprovalOrContinue({
        userId: invoiceUserId,
        companyId: originalInvoice.companyId,
        isSuperAdmin: invoiceIsSuperAdmin,
        type: APPROVAL_TYPES.CREDIT_NOTE,
        amount: Number(totals.total),
        title: `Approve credit note against ${originalInvoice.invoiceNumber}`,
        description: "Credit notes and invoice cancellation credits require independent approval before issue.",
        payload: {
          invoiceData: {
            customerId: originalInvoice.customerId,
            branchId: originalInvoice.branchId || getBranchId(req) || undefined,
            issueDate: new Date().toISOString(),
            dueDate: new Date().toISOString(),
            subtotal: totals.subtotal,
            taxAmount: totals.taxAmount,
            total: totals.total,
            taxInclusive: originalInvoice.taxInclusive,
            currency: originalInvoice.currency,
            transactionType: "CreditNote",
            relatedInvoiceId: originalInvoice.id,
            notes: reason || undefined,
            departmentId: (originalInvoice as any).departmentId || undefined,
            costCenterId: (originalInvoice as any).costCenterId || undefined,
            locationId: (originalInvoice as any).locationId || undefined,
            isPos: !!isPos,
            shiftId: isPos ? (await storage.getActivePosShift(originalInvoice.companyId, invoiceUserId, getBranchId(req)))?.id : undefined,
          },
          items: noteItems,
        },
        referenceType: "credit_note",
        referenceId: String(originalInvoice.id),
      });
      if (gate.requiresApproval) {
        return res.status(202).json({ message: "Credit note submitted for approval", approval: gate.request });
      }

      const cn = await storage.createInvoice({
        companyId: originalInvoice.companyId,
        customerId: originalInvoice.customerId,
        branchId: originalInvoice.branchId || getBranchId(req) || undefined,
                issueDate: new Date(),
        dueDate: new Date(),
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        total: totals.total,
        status: "draft",
        taxInclusive: originalInvoice.taxInclusive,
        currency: originalInvoice.currency,
        transactionType: "CreditNote",
        relatedInvoiceId: originalInvoice.id,
        notes: reason || undefined,
        departmentId: (originalInvoice as any).departmentId || undefined,
        costCenterId: (originalInvoice as any).costCenterId || undefined,
        locationId: (originalInvoice as any).locationId || undefined,
        items: noteItems,
        isPos: !!isPos,
        createdBy: (req.user as any)?.id,
        shiftId: isPos ? (await storage.getActivePosShift(originalInvoice.companyId, (req.user as any)?.id, getBranchId(req)))?.id : undefined
      });

      sendIdempotent(req, res, idempotencyKey, 201, cn);
    } catch (err: any) {
      console.error("Create Credit Note Error:", err);
      res.status(err.statusCode || 500).json({ message: err.message || "Failed to create credit note" });
    }
  });

  app.post("/api/invoices/:id/void", requireAuth, async (req, res) => {
    try {
      const idempotencyKey = await sendIdempotentHit(req, res);
      if (idempotencyKey === false) return;
      const id = Number(req.params.id);
      const originalInvoice = await storage.getInvoice(id);
      if (!originalInvoice) return res.status(404).json({ message: "Invoice not found" });

      if (!(await checkCompanyAccess(storage, req.user, originalInvoice.companyId))) {
        return res.status(403).json({ message: "Forbidden" });
      }

      // Permission check: invoices.void required
      const voidUserId = (req as any).user?.id;
      const voidIsSuperAdmin = !!(req as any).user?.isSuperAdmin;
      if (!voidIsSuperAdmin) {
        const { userHasPermission } = await import("./lib/permissions.js");
        const canVoid = await userHasPermission(voidUserId, originalInvoice.companyId, "invoices.void");
        if (!canVoid) {
          return res.status(403).json({ message: "You do not have permission to void invoices" });
        }
      }

      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
      if (originalInvoice.status === "draft" || originalInvoice.status === "quote") {
        const cancelled = await storage.updateInvoice(id, { status: "cancelled", notes: reason || "Void transaction" } as any);
        return sendIdempotent(req, res, idempotencyKey, 200, { invoice: cancelled, action: "cancelled" });
      }

      if (originalInvoice.status !== "issued" && originalInvoice.status !== "paid") {
        return res.status(400).json({ message: "Only draft, issued, or paid transactions can be voided." });
      }

      const reasonError = getAdjustmentNoteReasonError("CreditNote", reason);
      if (reasonError) return res.status(422).json({ message: reasonError });

      const activeShift = originalInvoice.isPos
        ? await storage.getActivePosShift(originalInvoice.companyId, (req.user as any)?.id, getBranchId(req))
        : null;
      const noteItems = originalInvoice.items.map((item: any) => ({
        productId: item.productId,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        taxRate: item.taxRate,
        taxTypeId: item.taxTypeId,
        lineTotal: item.lineTotal
      }));

      const creditNote = await storage.createInvoice({
        companyId: originalInvoice.companyId,
        customerId: originalInvoice.customerId,
        branchId: originalInvoice.branchId || getBranchId(req) || undefined,
                issueDate: new Date(),
        dueDate: new Date(),
        subtotal: originalInvoice.subtotal,
        taxAmount: originalInvoice.taxAmount,
        total: originalInvoice.total,
        status: "draft",
        taxInclusive: originalInvoice.taxInclusive,
        currency: originalInvoice.currency,
        transactionType: "CreditNote",
        relatedInvoiceId: originalInvoice.id,
        notes: reason,
        items: noteItems,
        isPos: !!originalInvoice.isPos,
        createdBy: (req.user as any)?.id,
        shiftId: activeShift?.id || undefined,
      });

      sendIdempotent(req, res, idempotencyKey, 201, { creditNote, action: "credit_note_required" });
    } catch (err: any) {
      console.error("Void Transaction Error:", err);
      res.status(err.statusCode || 500).json({ message: err.statusCode ? err.message : "Failed to void transaction" });
    }
  });

  // Create Debit Note
  app.post("/api/invoices/:id/debit-note", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const originalInvoice = await invoiceForRequester(req, res, id);

      if (!originalInvoice) return;
      if (!["issued", "partial", "paid", "fiscalized"].includes(originalInvoice.status || "")) {
        return res.status(400).json({ message: "Debit notes can only be created for issued invoices." });
      }

      const { items: bodyItems, reason, isPos } = req.body || {};
      const reasonError = getAdjustmentNoteReasonError("DebitNote", reason);
      if (reasonError) return res.status(422).json({ message: reasonError });
      const { noteItems, totals } = buildAdjustmentNote(originalInvoice, bodyItems);

      const dn = await storage.createInvoice({
        companyId: originalInvoice.companyId,
        customerId: originalInvoice.customerId,
        branchId: originalInvoice.branchId || getBranchId(req) || undefined,
                issueDate: new Date(),
        dueDate: new Date(),
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        total: totals.total,
        status: "draft",
        taxInclusive: originalInvoice.taxInclusive,
        currency: originalInvoice.currency,
        transactionType: "DebitNote",
        relatedInvoiceId: originalInvoice.id,
        notes: reason || undefined,
        items: noteItems,
        isPos: !!isPos,
        createdBy: (req.user as any)?.id
      });

      res.status(201).json(dn);
    } catch (err: any) {
      console.error("Create Debit Note Error:", err);
      res.status(500).json({ message: "Failed to create debit note" });
    }
  });


  // Email Invoice
  app.post("/api/invoices/:id/email", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const invoice = await invoiceForRequester(req, res, id);
      if (!invoice) return;

      const { email, pdfBase64 } = req.body;
      if (!email || !pdfBase64) return res.status(400).json({ message: "Email and PDF content are required" });

      // Convert Base64 (data:application/pdf;base64,...) to Buffer
      const matches = pdfBase64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (!matches || matches.length !== 3) {
        return res.status(400).json({ message: "Invalid PDF base64 string" });
      }
      const pdfBuffer = Buffer.from(matches[2], 'base64');

      // Get Company Settings for API Key
      const company = await storage.getCompany(invoice.companyId);
      const emailSettings = company?.emailSettings as any; // Cast jsonb to any or specific interface

      console.log("[DEBUG] Email Route - Company ID:", invoice.companyId, "Provider:", emailSettings?.provider || "default");
      console.log("[DEBUG] Email Route - Target Email:", email);

      await sendInvoiceEmail(email, invoice.invoiceNumber, pdfBuffer, emailSettings);

      res.json({ message: "Email sent successfully" });
    } catch (err: any) {
      console.error("Email Invoice Error:", err);
      res.status(500).json({ message: "Failed to send email: " + err.message });
    }
  });

  // Invoice Locking
  app.post("/api/invoices/:id/lock", requireAuth, async (req, res) => {
    try {
      if (!req.user) return res.sendStatus(401);
      if (!(await invoiceForRequester(req, res, Number(req.params.id)))) return;

      const success = await storage.lockInvoice(Number(req.params.id), req.user.id);
      if (!success) {
        return res.status(409).json({ message: "Invoice is currently being edited by another user." });
      }
      res.sendStatus(200);
    } catch (error) {
      res.status(500).json({ message: "Failed to lock invoice" });
    }
  });

  app.post("/api/invoices/:id/unlock", requireAuth, async (req, res) => {
    try {
      if (!req.user) return res.sendStatus(401);
      if (!(await invoiceForRequester(req, res, Number(req.params.id)))) return;

      await storage.unlockInvoice(Number(req.params.id), req.user.id);
      res.sendStatus(200);
    } catch (error) {
      res.status(500).json({ message: "Failed to unlock invoice" });
    }
  });



  app.get("/api/invoices/:id", requireAuth, async (req, res) => {
    try {
      const invoice = await storage.getInvoice(Number(req.params.id));
      if (!invoice) return res.status(404).json({ message: "Invoice not found" });

      // IDOR check
      const hasAccess = await checkCompanyAccess(storage, req.user, invoice.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });

      // Older drafts can already have a posted journal and can be fiscalized directly.
      const [activeJournal] = invoice.status === "draft" ? await db
        .select({ status: journalEntries.status })
        .from(journalEntries)
        .where(and(
          eq(journalEntries.companyId, invoice.companyId),
          eq(journalEntries.referenceType, "INVOICE"),
          eq(journalEntries.referenceId, String(invoice.id)),
          ne(journalEntries.status, "VOID"),
        ))
        .limit(1) : [];

      const [sourceOrder] = invoice.salesOrderId ? await db.select({
        id: salesOrders.id, orderNumber: salesOrders.orderNumber, quotationId: salesOrders.quotationId,
      }).from(salesOrders).where(and(eq(salesOrders.id, invoice.salesOrderId), eq(salesOrders.companyId, invoice.companyId))) : [];
      const [sourceDelivery] = sourceOrder ? await db.select({
        id: salesPickLists.id, pickNumber: salesPickLists.pickNumber, deliveryNumber: salesPickLists.deliveryNumber,
      }).from(salesPickLists).where(and(
        eq(salesPickLists.companyId, invoice.companyId), eq(salesPickLists.salesOrderId, sourceOrder.id),
        invoice.sourcePickListId ? eq(salesPickLists.id, invoice.sourcePickListId) : eq(salesPickLists.status, "DISPATCHED"),
      )).orderBy(desc(salesPickLists.id)).limit(1) : [];
      res.json({ ...invoice, hasPostedJournal: activeJournal?.status === "POSTED", sourceOrder, sourceDelivery });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Failed to fetch invoice" });
    }
  });

  app.delete("/api/invoices/:id", requireAuth, async (req, res) => {
    try {
      const invoice = await storage.getInvoice(Number(req.params.id));
      if (!invoice) return res.status(404).json({ message: "Invoice not found" });

      // IDOR check
      const hasAccess = await checkCompanyAccess(storage, req.user, invoice.companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });

      const blockReasons = invoiceDeletionReasons(invoice);
      const [postedEntry] = await db
        .select({ id: journalEntries.id })
        .from(journalEntries)
        .where(and(
          eq(journalEntries.referenceType, "INVOICE"),
          eq(journalEntries.referenceId, String(invoice.id)),
          ne(journalEntries.status, "VOID"),
        ))
        .limit(1);
      if (postedEntry) blockReasons.push("posted to the general ledger");
      if (blockReasons.length) {
        await logAction(invoice.companyId, (req as any).user?.id || "system", "INVOICE_DELETE_BLOCKED", "invoice", String(invoice.id), {
          reasons: blockReasons,
          superadminAttempt: !!req.user?.isSuperAdmin,
        });
        return res.status(409).json({
          message: "Issued, posted or fiscalized invoices cannot be deleted. Use a credit note or reversal instead.",
          reasons: blockReasons,
        });
      }

      await storage.deleteInvoice(Number(req.params.id));

      // LOG ACTION
      await logAction(
        invoice.companyId,
        (req as any).user.id,
        "INVOICE_DELETE",
        "invoice",
        String(invoice.id),
        { invoiceNumber: invoice.invoiceNumber }
      );

      res.status(204).end();
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Failed to delete invoice" });
    }
  });


  // Payments
  // These sub-ledger routes are addressed by row id with no company anywhere in the
  // path, so the company has to come off the row itself and then be checked. Without
  // that a signed-in tenant could pay, edit or read another company's money.
  const assertRowCompanyAccess = async (req: any, res: any, companyId: number | null | undefined) => {
    if (!companyId) return true; // legacy rows carrying no company keep their old behaviour
    if (await checkCompanyAccess(storage, req.user, Number(companyId))) return true;
    res.status(403).json({ message: "Forbidden" });
    return false;
  };

  const invoiceForRequester = async (req: any, res: any, invoiceId: number) => {
    const invoice = await storage.getInvoice(invoiceId);
    if (!invoice) {
      res.status(404).json({ message: "Invoice not found" });
      return null;
    }
    return (await assertRowCompanyAccess(req, res, (invoice as any).companyId)) ? invoice : null;
  };

  app.get("/api/invoices/:invoiceId/payments", requireAuth, async (req, res) => {
    try {
      const invoiceId = Number(req.params.invoiceId);
      const invoice = await invoiceForRequester(req, res, invoiceId);
      if (!invoice) return;
      const payments = await storage.getPayments(invoiceId, invoice.companyId);
      res.json(payments);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: "Failed to fetch payments" });
    }
  });

  app.get("/api/invoices/:invoiceId/payment-summary", requireAuth, async (req: any, res) => {
    try {
      const invoiceId = Number(req.params.invoiceId);
      const invoice = await invoiceForRequester(req, res, invoiceId);
      if (!invoice) return;

      const allocations = await db.select({
        allocationId: paymentAllocations.id,
        paymentId: payments.id,
        amount: paymentAllocations.amount,
        paymentAmount: payments.amount,
        paymentDate: payments.paymentDate,
        paymentMethod: payments.paymentMethod,
        reference: payments.reference,
        notes: payments.notes,
        currency: payments.currency,
        reversedAt: paymentAllocations.reversedAt,
      })
        .from(paymentAllocations)
        .innerJoin(payments, eq(paymentAllocations.paymentId, payments.id))
        .where(and(eq(paymentAllocations.invoiceId, invoiceId), eq(paymentAllocations.companyId, invoice.companyId), eq(payments.companyId, invoice.companyId), isNull(paymentAllocations.reversedAt)))
        .orderBy(desc(payments.paymentDate));

      const paymentIds = Array.from(new Set(allocations.map((row: any) => Number(row.paymentId))));
      const paymentTotals = paymentIds.length ? await db.select({
        paymentId: paymentAllocations.paymentId,
        allocated: sql<number>`coalesce(sum(${paymentAllocations.amount}), 0)`,
      })
        .from(paymentAllocations)
        .where(and(inArray(paymentAllocations.paymentId, paymentIds), eq(paymentAllocations.companyId, invoice.companyId), isNull(paymentAllocations.reversedAt)))
        .groupBy(paymentAllocations.paymentId) : [];
      const allocatedByPayment = new Map(paymentTotals.map((row: any) => [Number(row.paymentId), Number(row.allocated || 0)]));

      const allocatedPaymentIds = new Set(allocations.map((row: any) => Number(row.paymentId)));
      const directPayments = await storage.getPayments(invoiceId, invoice.companyId);
      const legacyPayments = directPayments
        .filter((payment: any) => !allocatedPaymentIds.has(Number(payment.id)))
        .map((payment: any) => ({
          allocationId: null,
          paymentId: payment.id,
          amount: payment.amount,
          paymentAmount: payment.amount,
          paymentDate: payment.paymentDate,
          paymentMethod: payment.paymentMethod,
          reference: payment.reference,
          notes: payment.notes,
          currency: payment.currency,
          reversedAt: null,
          isLegacyDirectPayment: true,
        }));
      const receiptRows = [...allocations, ...legacyPayments].sort((a: any, b: any) =>
        new Date(b.paymentDate || 0).getTime() - new Date(a.paymentDate || 0).getTime()
      );

      const receiptHistory = receiptRows.map((row: any) => ({
        ...row,
        allocatedToThisInvoice: Number(row.amount || 0),
        unallocatedAmount: row.isLegacyDirectPayment
          ? 0
          : Math.max(0, Number(row.paymentAmount || 0) - Number(allocatedByPayment.get(Number(row.paymentId)) || 0)),
      }));

      const allocatedTotal = receiptRows.reduce((sum: number, row: any) => sum + Math.round(Number(row.amount || 0) * 100), 0) / 100;
      const invoiceTotal = Number(invoice.total || 0);
      res.json({
        invoiceId,
        invoiceTotal,
        allocatedTotal,
        balanceDue: Math.max(0, invoiceTotal - allocatedTotal),
        overAllocated: Math.max(0, allocatedTotal - invoiceTotal),
        receiptHistory,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/payments/:id", requireAuth, async (req, res) => {
    try {
      const payment = await storage.getPayment(Number(req.params.id));
      if (!payment) return res.status(404).json({ message: "Payment not found" });
      // A payment names a customer, an amount and a method: reading it is the
      // same disclosure the delete path already refuses.
      if (!(await assertRowCompanyAccess(req, res, (payment as any).companyId))) return;
      const allocations = await db.select({
        invoiceNumber: invoices.invoiceNumber,
        issueDate: invoices.issueDate,
        currency: invoices.currency,
        amount: sql<string>`sum(${paymentAllocations.amount})`,
      }).from(paymentAllocations)
        .innerJoin(invoices, and(
          eq(invoices.id, paymentAllocations.invoiceId),
          eq(invoices.companyId, paymentAllocations.companyId),
        ))
        .where(and(
          eq(paymentAllocations.paymentId, payment.id),
          eq(paymentAllocations.companyId, payment.companyId),
          isNull(paymentAllocations.reversedAt),
        ))
        .groupBy(invoices.id, invoices.invoiceNumber, invoices.issueDate, invoices.currency)
        .orderBy(invoices.id);
      res.json({ ...payment, allocations });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: "Failed to fetch payment" });
    }
  });

  app.post("/api/invoices/:invoiceId/payments", requireAuth, async (req, res) => {
    try {
      const invoiceId = Number(req.params.invoiceId);
      const invoice = await invoiceForRequester(req, res, invoiceId);
      if (!invoice) return;
      if (!(await requireAccountingPermission(req, res, invoice.companyId, "accounting.receipts"))) return;
      if (invoice.vehicle?.itemizedAgencyInvoice) {
        return res.status(409).json({ message: "Record this payment on the vehicle’s Customer Payments tab." });
      }

      // Validate input
      const input = api.payments.create.input.parse(req.body);
      assertAllocation(invoice, input.amount, input.currency ?? invoice.currency);
      input.currency = invoice.currency || "USD";
      input.exchangeRate = (await documentRate(db, invoice.companyId, input.currency, input.exchangeRate)).toFixed(6);
      input.customerId = invoice.customerId;
      input.journalEntryId = null;
      input.salesOrderId = null;
      input.isDeposit = false;
      input.clearingJournalEntryId = null;
      input.clearedAt = null;

      const gate = await requireApprovalOrContinue({
        userId: (req as any).user.id,
        companyId: invoice.companyId,
        isSuperAdmin: !!(req as any).user?.isSuperAdmin,
        type: APPROVAL_TYPES.PAYMENT_EXECUTION,
        amount: Number(input.amount),
        title: `Approve payment of ${input.amount}`,
        description: "Payment execution requires independent approval above the configured authority.",
        payload: {
          paymentData: {
            ...input,
            invoiceId,
            customerId: (invoice as any).customerId || undefined,
            departmentId: (input as any).departmentId ?? (invoice as any).departmentId ?? undefined,
            costCenterId: (input as any).costCenterId ?? (invoice as any).costCenterId ?? undefined,
            paymentDate: input.paymentDate ? new Date(input.paymentDate as any).toISOString() : new Date().toISOString(),
            exchangeRate: input.exchangeRate ? String(input.exchangeRate) : "1.000000",
            amount: String(input.amount),
          },
        },
        referenceType: "payment_execution",
        referenceId: String(invoiceId),
      });
      if (gate.requiresApproval) {
        return res.status(202).json({ message: "Payment submitted for approval", approval: gate.request });
      }

      // Create Payment
      const paymentData = {
        ...input,
        invoiceId,
        companyId: invoice.companyId,
        createdBy: (req as any).user.id,
        // Ensure exchangeRate is string/decimal as per schema
        exchangeRate: input.exchangeRate ? String(input.exchangeRate) : "1.000000",
        // Ensure amount is string/decimal
        amount: String(input.amount)
      };

      const payment = await storage.createPayment(paymentData as any);

      res.status(201).json(payment);
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error("Create Payment Error:", err);
      res.status(err.statusCode || err.status || 500).json({ message: err.message || "Failed to create payment" });
    }
  });

  app.delete("/api/payments/:id", requireAuth, async (req, res) => {
    try {
      const payment = await storage.getPayment(Number(req.params.id));
      if (!payment) return res.status(404).json({ message: "Payment not found" });

      // IDOR + permission check: never allow null-company bypass
      if (!payment.companyId) {
        if (!(req.user as any)?.isSuperAdmin) return res.status(403).json({ message: "Forbidden" });
      } else {
        const hasAccess = await checkCompanyAccess(storage, req.user, payment.companyId);
        if (!hasAccess) return res.status(403).json({ message: "Forbidden" });
        if (!(await requireAccountingPermission(req, res, payment.companyId, "accounting.receipts"))) return;
      }

      // A receipt with ledger, clearing or allocation history is a financial
      // record. Only genuinely unposted drafts may be removed.
      const blockReasons: string[] = [];
      if (payment.journalEntryId != null) blockReasons.push("posted to the general ledger");
      if (payment.clearingJournalEntryId != null) blockReasons.push("cleared through a journal entry");
      if (payment.clearedAt != null) blockReasons.push("already cleared");
      if (payment.isDeposit) blockReasons.push("deposit receipts are financial records");
      const [activeAllocation] = await db
        .select({ id: paymentAllocations.id })
        .from(paymentAllocations)
        .where(and(
          eq(paymentAllocations.paymentId, Number(req.params.id)),
          isNull(paymentAllocations.reversedAt),
        ))
        .limit(1);
      if (activeAllocation) blockReasons.push("has active invoice allocations");

      if (blockReasons.length) {
        await logAction(payment.companyId || 0, (req as any).user?.id || "system", "PAYMENT_DELETE_BLOCKED", "payment", String(payment.id), {
          reasons: blockReasons,
          superadminAttempt: !!req.user?.isSuperAdmin,
        });
        return res.status(409).json({
          message: "Posted, cleared or allocated payments cannot be deleted. Use a reversal or adjustment instead.",
          reasons: blockReasons,
        });
      }

      await storage.deletePayment(Number(req.params.id));
      await logAction(payment.companyId || 0, (req as any).user?.id || "system", "PAYMENT_DELETE", "payment", String(payment.id));
      res.status(204).end();
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Failed to delete payment" });
    }
  });

  // Company-wide payments list with invoice + customer info
  // Helpers for FiscalBridge stamped PDF storage (no extra DB migration needed)
  const fbPdfDir = (companyId: number) => path.join(process.cwd(), "uploads", "fiscal-bridge", String(companyId));
  const fbNormKey = (invoiceNumber?: string | null) =>
    String(invoiceNumber || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  const fbSafeFileName = (raw: string) => {
    const clean = path.basename(String(raw || "document.pdf")).replace(/[^a-zA-Z0-9._-]/g, "_");
    return clean.toLowerCase().endsWith(".pdf") ? clean : `${clean}.pdf`;
  };
  const fbReadManifest = (companyId: number): Record<string, any> => {
    try {
      const mPath = path.join(fbPdfDir(companyId), "manifest.json");
      if (!fs.existsSync(mPath)) return {};
      return JSON.parse(fs.readFileSync(mPath, "utf8")) || {};
    } catch {
      return {};
    }
  };
  const fbWriteManifest = (companyId: number, manifest: Record<string, any>) => {
    const dir = fbPdfDir(companyId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  };

  // Upload a stamped PDF from FiscalBridge desktop (automatic on first run & after each stamp)
  app.post("/api/zimra/fiscal-bridge/stamped-pdf", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number((req as any).apiKeyCompanyId || (req.user as any)?.companyId);
      if (!Number.isInteger(companyId) || companyId <= 0) {
        return res.status(400).json({ message: "Unable to resolve company for API key" });
      }
      const {
        invoiceNumber,
        transactionType,
        fileName,
        pdfBase64,
        customerName,
        customerTin,
        customerVat,
        total,
        currency,
        fiscalCode,
        fiscalDayNo,
        receiptGlobalNo,
        qrCodeData,
        timestamp,
      } = req.body || {};

      if (!pdfBase64 || typeof pdfBase64 !== "string") {
        return res.status(400).json({ message: "Missing pdfBase64" });
      }
      const rawB64 = pdfBase64.replace(/^data:application\/pdf;base64,/i, "");
      const buf = Buffer.from(rawB64, "base64");
      if (buf.length < 16 || buf.length > 7 * 1024 * 1024) {
        return res.status(400).json({ message: "Invalid PDF size (max 7 MB)" });
      }
      if (buf[0] !== 0x25 || buf[1] !== 0x50 || buf[2] !== 0x44 || buf[3] !== 0x46) {
        return res.status(400).json({ message: "Uploaded file is not a valid PDF" });
      }

      const normInv = fbNormKey(invoiceNumber || String(fileName || "").replace(/^FISCAL_/i, "").replace(/\.pdf$/i, ""));
      if (!normInv) {
        return res.status(400).json({ message: "Missing invoiceNumber or fileName" });
      }
      const txPrefix = String(transactionType || "").toLowerCase().includes("credit") ? "CN_" : "";
      const storedName = fbSafeFileName(`${txPrefix}${normInv}.pdf`);
      const dir = fbPdfDir(companyId);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, storedName), buf);

      const manifest = fbReadManifest(companyId);
      manifest[normInv] = {
        fileName: storedName,
        originalFileName: fileName || storedName,
        invoiceNumber: String(invoiceNumber || normInv).trim(),
        transactionType: transactionType || (txPrefix ? "CreditNote" : "FiscalInvoice"),
        customerName: customerName || "",
        customerTin: customerTin || "",
        customerVat: customerVat || "",
        total: Number(total || 0),
        currency: currency || "USD",
        fiscalCode: fiscalCode || null,
        fiscalDayNo: fiscalDayNo || null,
        receiptGlobalNo: receiptGlobalNo || null,
        qrCodeData: qrCodeData || null,
        timestamp: timestamp || new Date().toISOString(),
        size: buf.length,
        uploadedAt: new Date().toISOString(),
      };
      fbWriteManifest(companyId, manifest);

      const url = `/api/companies/${companyId}/fiscal-bridge/stamped-pdf/${encodeURIComponent(storedName)}`;
      res.json({ ok: true, fileName: storedName, url, size: buf.length });
    } catch (err: any) {
      console.error("[FiscalBridge] stamped-pdf upload error:", err);
      res.status(500).json({ message: err.message || "Failed to store stamped PDF" });
    }
  });

  // View or download a stored stamped PDF from FiscalBridge Online
  app.get("/api/companies/:companyId/fiscal-bridge/stamped-pdf/:fileName", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const userCompanyId = Number((req as any).apiKeyCompanyId || (req.user as any)?.companyId);
      const isSuperAdmin = Boolean((req.user as any)?.isSuperAdmin);
      if (!Number.isInteger(companyId) || companyId <= 0) {
        return res.status(400).json({ message: "Invalid companyId" });
      }
      if (!isSuperAdmin && userCompanyId && userCompanyId !== companyId) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const safeName = fbSafeFileName(req.params.fileName);
      const fullPath = path.join(fbPdfDir(companyId), safeName);
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ message: "Stamped PDF not found" });
      }
      const asDownload = String(req.query.download || "") === "1";
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `${asDownload ? "attachment" : "inline"}; filename="${safeName}"`);
      fs.createReadStream(fullPath).pipe(res);
    } catch (err: any) {
      res.status(500).json({ message: err.message || "Failed to read stamped PDF" });
    }
  });

  // Delete an uploaded stamped PDF entry from FiscalBridge Online
  app.delete("/api/companies/:companyId/fiscal-bridge/stamped-pdf/:fileName", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const userCompanyId = Number((req as any).apiKeyCompanyId || (req.user as any)?.companyId);
      const isSuperAdmin = Boolean((req.user as any)?.isSuperAdmin);
      if (!Number.isInteger(companyId) || companyId <= 0) {
        return res.status(400).json({ message: "Invalid companyId" });
      }
      if (!isSuperAdmin && userCompanyId && userCompanyId !== companyId) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const safeName = fbSafeFileName(req.params.fileName);
      const fullPath = path.join(fbPdfDir(companyId), safeName);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);

      const manifest = fbReadManifest(companyId);
      for (const [k, v] of Object.entries(manifest)) {
        if (v && (v.fileName === safeName || k === fbNormKey(req.params.fileName))) {
          delete manifest[k];
        }
      }
      fbWriteManifest(companyId, manifest);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ message: err.message || "Failed to delete stamped PDF" });
    }
  });

  // Online FiscalBridge documents feed (live PostgreSQL view with ZIMRA buyerData check)
  app.get("/api/companies/:companyId/fiscal-bridge/documents", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isInteger(companyId) || companyId <= 0) {
        return res.status(400).json({ message: "Invalid companyId" });
      }
      const limit = Math.min(Math.max(parseInt(String(req.query.limit || "150"), 10) || 150, 1), 500);
      const search = String(req.query.search || "").trim().toLowerCase();

      const result = await db.execute(sql`
        SELECT
          i.id,
          i.invoice_number AS "invoiceNumber",
          i.transaction_type AS "transactionType",
          i.issue_date AS "issueDate",
          i.created_at AS "createdAt",
          i.currency,
          i.subtotal,
          i.tax_amount AS "taxAmount",
          i.total,
          i.status,
          i.fdms_status AS "fdmsStatus",
          i.fiscal_day_no AS "fiscalDayNo",
          i.receipt_counter AS "receiptCounter",
          i.receipt_global_no AS "receiptGlobalNo",
          i.fiscal_code AS "fiscalCode",
          i.qr_code_data AS "qrCodeData",
          i.related_invoice_id AS "relatedInvoiceId",
          i.notes,
          c.id AS "customerId",
          c.name AS "customerName",
          c.tin AS "customerTin",
          c.vat_number AS "customerVat",
          (
            SELECT (zl.request_payload::jsonb -> 'receipt' -> 'buyerData') IS NOT NULL
            FROM zimra_logs zl
            WHERE zl.company_id = i.company_id
              AND zl.endpoint = 'Invoice Submission'
              AND zl.request_payload::jsonb -> 'receipt' ->> 'invoiceNo' = i.invoice_number
            ORDER BY zl.id DESC
            LIMIT 1
          ) AS "buyerDataSent",
          COALESCE(
            (
              SELECT fj.last_error_message
              FROM fiscalization_jobs fj
              WHERE fj.invoice_id = i.id AND fj.last_error_message IS NOT NULL
              ORDER BY fj.updated_at DESC
              LIMIT 1
            ),
            (
              SELECT COALESCE(
                NULLIF(zl.error_message, ''),
                zl.response_payload::jsonb ->> 'detail',
                zl.response_payload::jsonb ->> 'title',
                zl.response_payload::jsonb ->> 'message'
              )
              FROM zimra_logs zl
              WHERE zl.company_id = i.company_id
                AND (zl.invoice_id = i.id OR zl.request_payload::jsonb -> 'receipt' ->> 'invoiceNo' = i.invoice_number)
                AND (COALESCE(zl.status_code, 200) >= 400 OR NULLIF(zl.error_message, '') IS NOT NULL)
              ORDER BY zl.id DESC
              LIMIT 1
            )
          ) AS "latestError",
          (
            SELECT fj.last_error_code
            FROM fiscalization_jobs fj
            WHERE fj.invoice_id = i.id AND fj.last_error_code IS NOT NULL
            ORDER BY fj.updated_at DESC
            LIMIT 1
          ) AS "latestErrorCode",
          (
            SELECT fj.attempt_count
            FROM fiscalization_jobs fj
            WHERE fj.invoice_id = i.id
            ORDER BY fj.updated_at DESC
            LIMIT 1
          ) AS "jobAttempts",
          (
            SELECT COALESCE(fj.updated_at, zl.created_at)
            FROM (SELECT 1) _dummy
            LEFT JOIN LATERAL (
              SELECT updated_at FROM fiscalization_jobs WHERE invoice_id = i.id AND last_error_message IS NOT NULL ORDER BY updated_at DESC LIMIT 1
            ) fj ON true
            LEFT JOIN LATERAL (
              SELECT created_at FROM zimra_logs WHERE company_id = i.company_id AND (invoice_id = i.id OR request_payload::jsonb -> 'receipt' ->> 'invoiceNo' = i.invoice_number) AND (COALESCE(status_code, 200) >= 400 OR NULLIF(error_message, '') IS NOT NULL) ORDER BY id DESC LIMIT 1
            ) zl ON true
          ) AS "latestErrorAt"
        FROM invoices i
        LEFT JOIN customers c ON c.id = i.customer_id
        WHERE i.company_id = ${companyId}
        ORDER BY i.id DESC
        LIMIT ${limit}
      `);

      let rows = (result.rows || []) as any[];
      if (search) {
        rows = rows.filter((r) =>
          [r.invoiceNumber, r.customerName, r.customerTin, r.customerVat, r.notes]
            .some((v) => String(v || "").toLowerCase().includes(search))
        );
      }

      const manifest = fbReadManifest(companyId);
      const matchedKeys = new Set<string>();
      rows = rows.map((r) => {
        const key = fbNormKey(r.invoiceNumber);
        const m = key ? manifest[key] : undefined;
        if (m && m.fileName) {
          matchedKeys.add(key);
          return {
            ...r,
            stampedPdfFile: m.fileName,
            stampedPdfUrl: `/api/companies/${companyId}/fiscal-bridge/stamped-pdf/${encodeURIComponent(m.fileName)}`,
          };
        }
        return { ...r, stampedPdfFile: null, stampedPdfUrl: null };
      });

      // Include historical stamped PDFs uploaded from desktop that aren't in PostgreSQL invoices
      const extraDocs: any[] = [];
      for (const [key, m] of Object.entries(manifest)) {
        if (matchedKeys.has(key)) continue;
        if (search && ![m.invoiceNumber, m.customerName, m.customerTin, m.customerVat].some((v) => String(v || "").toLowerCase().includes(search))) {
          continue;
        }
        extraDocs.push({
          id: `pdf-${key}`,
          invoiceNumber: m.invoiceNumber || key,
          transactionType: m.transactionType || "FiscalInvoice",
          issueDate: m.timestamp || m.uploadedAt,
          createdAt: m.uploadedAt,
          currency: m.currency || "USD",
          total: Number(m.total || 0),
          status: m.fiscalCode ? "fiscalized" : "uploaded",
          fdmsStatus: m.fiscalCode ? "Submitted" : "Uploaded",
          fiscalDayNo: m.fiscalDayNo || null,
          receiptGlobalNo: m.receiptGlobalNo || null,
          fiscalCode: m.fiscalCode || null,
          qrCodeData: m.qrCodeData || null,
          customerName: m.customerName || "",
          customerTin: m.customerTin || "",
          customerVat: m.customerVat || "",
          buyerDataSent: Boolean(m.customerTin),
          stampedPdfFile: m.fileName,
          stampedPdfUrl: `/api/companies/${companyId}/fiscal-bridge/stamped-pdf/${encodeURIComponent(m.fileName)}`,
          source: "uploaded_pdf",
        });
      }
      if (extraDocs.length > 0) {
        rows = [...rows, ...extraDocs];
      }

      const summary = {
        total: rows.length,
        invoices: rows.filter((r) => r.transactionType !== "CreditNote" && r.transactionType !== "DebitNote").length,
        creditNotes: rows.filter((r) => r.transactionType === "CreditNote").length,
        withBuyerData: rows.filter((r) => r.buyerDataSent === true).length,
        missingBuyerData: rows.filter((r) => r.fiscalCode && r.buyerDataSent !== true).length,
        pendingOrFailed: rows.filter((r) => !r.fiscalCode && r.source !== "uploaded_pdf").length,
      };

      res.json({ version: "1.0.7", downloadUrl: "https://fiscalstack.co.zw/download/fiscalbridge", summary, documents: rows });
    } catch (err: any) {
      console.error("[FiscalBridge] documents feed error:", err);
      res.status(500).json({ message: err.message || "Failed to load FiscalBridge documents" });
    }
  });

  // API-key-scoped shortcut for FiscalBridge desktop clients (company resolved from x-api-key)
  app.get("/api/zimra/fiscal-bridge/documents", requireAuthOrApiKey, async (req, res) => {
    const companyId = Number((req as any).apiKeyCompanyId || (req.user as any)?.companyId);
    if (!Number.isInteger(companyId) || companyId <= 0) {
      return res.status(400).json({ message: "Unable to resolve company for API key" });
    }
    const limit = Math.min(Math.max(parseInt(String(req.query.limit || "150"), 10) || 150, 1), 500);
    try {
      const result = await db.execute(sql`
        SELECT
          i.id,
          i.invoice_number AS "invoiceNumber",
          i.transaction_type AS "transactionType",
          i.issue_date AS "issueDate",
          i.created_at AS "createdAt",
          i.currency,
          i.total,
          i.status,
          i.fdms_status AS "fdmsStatus",
          i.fiscal_day_no AS "fiscalDayNo",
          i.receipt_counter AS "receiptCounter",
          i.receipt_global_no AS "receiptGlobalNo",
          i.fiscal_code AS "fiscalCode",
          i.qr_code_data AS "qrCodeData",
          i.notes,
          c.name AS "customerName",
          c.tin AS "customerTin",
          c.vat_number AS "customerVat",
          (
            SELECT (zl.request_payload::jsonb -> 'receipt' -> 'buyerData') IS NOT NULL
            FROM zimra_logs zl
            WHERE zl.company_id = i.company_id
              AND zl.endpoint = 'Invoice Submission'
              AND zl.request_payload::jsonb -> 'receipt' ->> 'invoiceNo' = i.invoice_number
            ORDER BY zl.id DESC
            LIMIT 1
          ) AS "buyerDataSent"
        FROM invoices i
        LEFT JOIN customers c ON c.id = i.customer_id
        WHERE i.company_id = ${companyId}
        ORDER BY i.id DESC
        LIMIT ${limit}
      `);
      res.json({ version: "1.0.7", documents: result.rows || [] });
    } catch (err: any) {
      console.error("[FiscalBridge] api-key documents feed error:", err);
      res.status(500).json({ message: err.message || "Failed to load documents" });
    }
  });

  app.get("/api/companies/:id/payments", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const { startDate, endDate, page = "1", limit = "50" } = req.query;

      const { payments: paymentsTable, invoices: invoicesTable, customers: customersTable } = await import("@shared/schema");

      // Match by companyId on payment OR via the invoice's companyId (handles legacy payments without companyId)
      let conditions = [
        or(
          eq(paymentsTable.companyId, companyId),
          eq(invoicesTable.companyId, companyId)
        )
      ];
      if (startDate) conditions.push(gte(paymentsTable.paymentDate, new Date(startDate as string)));
      if (endDate) {
        const end = new Date(endDate as string);
        end.setHours(23, 59, 59, 999);
        conditions.push(lte(paymentsTable.paymentDate, end));
      }

      const rows = await db
        .select({
          id: paymentsTable.id,
          amount: paymentsTable.amount,
          currency: paymentsTable.currency,
          paymentDate: paymentsTable.paymentDate,
          paymentMethod: paymentsTable.paymentMethod,
          reference: paymentsTable.reference,
          notes: paymentsTable.notes,
          invoiceId: paymentsTable.invoiceId,
          invoiceNumber: invoicesTable.invoiceNumber,
                    customerName: customersTable.name,
          customerEmail: customersTable.email,
        })
        .from(paymentsTable)
        .leftJoin(invoicesTable, eq(paymentsTable.invoiceId, invoicesTable.id))
        .leftJoin(customersTable, eq(invoicesTable.customerId, customersTable.id))
        .where(and(...conditions))
        .orderBy(desc(paymentsTable.paymentDate))
        .limit(Number(limit))
        .offset((Number(page) - 1) * Number(limit));

      res.json(rows);
    } catch (err: any) {
      console.error("Payments list error:", err);
      res.status(500).json({ message: err.message });
    }
  });



  // Customer Statement Route
  app.get("/api/customers/:id/statement", requireAuth, async (req, res) => {
    try {
      const customerId = Number(req.params.id);
      const [cust] = await db.select({ companyId: customers.companyId }).from(customers).where(eq(customers.id, customerId)).limit(1);
      if (!cust) return res.status(404).json({ message: "Customer not found" });
      if (!(await checkCompanyAccess(storage, req.user, cust.companyId))) return res.status(403).json({ message: "Forbidden" });
      const { startDate, endDate, currency } = req.query;

      if (!startDate || !endDate) {
        return res.status(400).json({ message: "startDate and endDate are required" });
      }

      const start = new Date(startDate as string);
      const end = new Date(endDate as string);

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return res.status(400).json({ message: "Invalid date format" });
      }

      const data = await storage.getStatementData(customerId, start, end, currency as string);
      res.json(data);
    } catch (err: any) {
      console.error("Statement Error:", err);
      res.status(500).json({ message: err.message || "Failed to generate statement" });
    }
  });

  // Sales Report
  app.get("/api/companies/:id/reports/sales", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const range = parseReportRange(req.query, { default: "required" });
      if (!range.ok) return res.status(400).json({ message: range.message });

      if ((req as any).apiKeyCompanyId ? Number((req as any).apiKeyCompanyId) !== companyId : !(await checkCompanyAccess(storage, req.user, companyId))) return res.status(403).json({ message: "Forbidden" });
      const data = await storage.getSalesReport(companyId, range.start, range.end);
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Payments Report
  app.get("/api/companies/:id/reports/payments", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const range = parseReportRange(req.query, { default: "required" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start, end } = range;

      console.log(`[/reports/payments] companyId=${companyId} start=${start.toISOString()} end=${end.toISOString()}`);

      if ((req as any).apiKeyCompanyId ? Number((req as any).apiKeyCompanyId) !== companyId : !(await checkCompanyAccess(storage, req.user, companyId))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const data = await storage.getPaymentsReport(companyId, start, end);
      console.log(`[/reports/payments] returning ${data.length} records`);
      res.json(data);
    } catch (err: any) {
      console.error("[/reports/payments] error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/statements/suppliers/:id", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const supplierId = Number(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start, end } = range;

      const [supplier] = await db.select().from(suppliers).where(and(eq(suppliers.id, supplierId), eq(suppliers.companyId, companyId)));
      if (!supplier) return res.status(404).json({ message: "Supplier not found" });

      const [company] = await db.select({
        id: companies.id, name: companies.name, tradingName: companies.tradingName,
        address: companies.address, city: companies.city, country: companies.country,
        phone: companies.phone, email: companies.email, tin: companies.tin, vatNumber: companies.vatNumber,
      }).from(companies).where(eq(companies.id, companyId));

      const currency = String(req.query.currency || baseCurrencyOf(await storage.getCompany(companyId))).trim().toUpperCase();
      if (!/^[A-Z]{3,5}$/.test(currency)) return res.status(400).json({ message: "Select a currency" });
      const bills = await db.select().from(supplierInvoices).where(and(eq(supplierInvoices.companyId, companyId), eq(supplierInvoices.supplierId, supplierId), lte(supplierInvoices.date, end), ne(supplierInvoices.status, "cancelled"), ne(supplierInvoices.status, "void")));
      const payRows = await db.select().from(supplierPayments).where(and(eq(supplierPayments.companyId, companyId), eq(supplierPayments.supplierId, supplierId), lte(supplierPayments.paymentDate, end)));

      // AP convention: positive balance = we owe the supplier.
      // Bills + debit notes increase it (credit col); payments + credit notes reduce it (debit col).
      const billLabel = (bill: any) =>
        bill.invoiceNumber?.startsWith("OB-AP") ? "Opening Balance"
        : bill.transactionType === "CreditNote" ? "Credit Note"
        : bill.transactionType === "DebitNote" ? "Debit Note"
        : "Supplier Bill";
      const allTransactions = [
        ...bills.filter(bill => (bill.currency || "USD").toUpperCase() === currency && !["draft","voided","rejected","pending_approval","cancelled","void"].includes(bill.status.toLowerCase())).map((bill: any) => {
          const isCredit = bill.transactionType === "CreditNote";
          return {
            date: bill.date,
            type: billLabel(bill),
            reference: bill.invoiceNumber,
            description: bill.notes || billLabel(bill),
            debit: isCredit ? Math.abs(Number(bill.totalAmount || 0)) : 0,
            credit: isCredit ? 0 : Number(bill.totalAmount || 0),
            entry_type: isCredit ? "credit-note" : bill.transactionType === "DebitNote" ? "debit-note" : "bill",
          };
        }),
        ...payRows.filter(payment => (payment.currency || "USD").toUpperCase() === currency).map((payment: any) => ({
          date: payment.paymentDate,
          type: "Payment",
          reference: payment.reference || `PAY-${payment.id}`,
          description: payment.notes || payment.method,
          debit: Number(payment.amount || 0),
          credit: 0,
          entry_type: "payment",
        })),
      ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      let openingBalance = 0;
      for (const tx of allTransactions.filter((tx) => new Date(tx.date) < start)) {
        openingBalance += tx.credit - tx.debit;
      }
      let runningBalance = openingBalance;
      const transactions = allTransactions
        .filter((tx) => new Date(tx.date) >= start)
        .map((tx) => {
          runningBalance += tx.credit - tx.debit;
          return { ...tx, balance: runningBalance };
        });

      const periodTotalBilled = transactions
        .filter((tx) => tx.entry_type === "bill" || tx.entry_type === "debit-note")
        .reduce((sum, tx) => sum + Number(tx.credit || 0), 0);
      const periodTotalCredited = transactions
        .filter((tx) => tx.entry_type === "credit-note")
        .reduce((sum, tx) => sum + Number(tx.debit || 0), 0);
      const periodTotalPaid = transactions
        .filter((tx) => tx.entry_type === "payment")
        .reduce((sum, tx) => sum + Number(tx.debit || 0), 0);

      res.json({
        supplier, currency, company: company || null,
        startDate: start, endDate: end,
        date_from: start, date_to: end,
        openingBalance, closingBalance: runningBalance, balance_due: runningBalance,
        period_total_billed: periodTotalBilled,
        period_total_credited: periodTotalCredited,
        period_total_paid: periodTotalPaid,
        transactions,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/allocations/customer/:customerId", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const customerId = Number(req.params.customerId);
      if (!Number.isInteger(customerId) || customerId <= 0) return res.status(400).json({ message: "Invalid customer ID" });
      const [receiptTotals, allocationTotals] = await Promise.all([
        db.select({ total: sql<number>`coalesce(sum(${payments.amount}), 0)` })
          .from(payments)
          .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
          .where(and(
            bookCompany(payments, companyId),
            or(eq(payments.customerId, customerId), eq(invoices.customerId, customerId)),
          )),
        db.select({ total: sql<number>`coalesce(sum(${paymentAllocations.amount}), 0)` })
          .from(paymentAllocations)
          .innerJoin(invoices, eq(paymentAllocations.invoiceId, invoices.id))
          .where(and(eq(paymentAllocations.companyId, companyId), eq(invoices.customerId, customerId), isNull(paymentAllocations.reversedAt))),
      ]);
      res.json({
        received: Number(receiptTotals[0]?.total || 0),
        allocated: Number(allocationTotals[0]?.total || 0),
        unallocated: Number(receiptTotals[0]?.total || 0) - Number(allocationTotals[0]?.total || 0),
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Cash Collections Report
  app.post("/api/companies/:companyId/cash-collections", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const user = req.user as any;
      const role = await storage.getCompanyUserRole(user.id, companyId);
      if (role !== "owner" && role !== "admin" && !user.isSuperAdmin) {
        return res.status(403).json({ message: "Only owner/admin can record cash collections." });
      }

      const { cashierId, amount, reason } = req.body;
      const collectionAmount = Number(amount);
      if (!cashierId) return res.status(400).json({ message: "Cashier is required." });
      if (!Number.isFinite(collectionAmount) || collectionAmount <= 0) {
        return res.status(400).json({ message: "Collection amount must be greater than zero." });
      }

      const cashierRole = await storage.getCompanyUserRole(cashierId, companyId);
      if (!cashierRole) {
        return res.status(404).json({ message: "Cashier does not belong to this company." });
      }

      let shift = await db.query.posShifts.findFirst({
        where: and(
          eq(posShifts.companyId, companyId),
          eq(posShifts.userId, cashierId),
          eq(posShifts.status, "open")
        ),
        orderBy: [desc(posShifts.startTime)]
      });

      if (!shift) {
        const [createdShift] = await db.insert(posShifts).values({
          companyId,
          userId: cashierId,
          openingBalance: "0.00",
          status: "open",
          startTime: new Date(),
          notes: "Auto-created cash collection ledger"
        }).returning();
        shift = createdShift;
      }

      const transaction = await addPosTransaction(
        shift.id,
        companyId,
        user.id,
        "DROP",
        collectionAmount,
        reason || "Owner/Admin cash collection",
        [],
        user.id
      );

      res.status(201).json({ transaction, shiftId: shift.id });
    } catch (err: any) {
      console.error("Cash Collection Error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/reports/cash-collection-balances", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const currentUserId = req.user!.id;
      const role = await storage.getCompanyUserRole(currentUserId, companyId);
      const isOwner = role === 'owner' || role === 'admin';
      const mode = String(req.query.mode || "sinceLastCollection").toLowerCase();
      const useSinceLastCollection = ["sincelastcollection", "since_last_collection", "current"].includes(mode);

      const salesRows = await db
        .select({
          userId: invoices.createdBy,
          cashierName: users.name,
          total: invoices.total,
          paymentMethod: invoices.paymentMethod,
          splitPayments: invoices.splitPayments,
          transactionType: invoices.transactionType,
          createdAt: invoices.createdAt,
        })
        .from(invoices)
        .leftJoin(users, eq(invoices.createdBy, users.id))
        .where(and(
          bookCompany(invoices, companyId),
          eq(invoices.isPos, true),
          notInArray(invoices.status, ['cancelled', 'draft'])
        ));

      const collectionRows = await db
        .select({
          userId: posShifts.userId,
          cashierName: users.name,
          amount: posShiftTransactions.amount,
          createdAt: posShiftTransactions.createdAt,
        })
        .from(posShiftTransactions)
        .innerJoin(posShifts, eq(posShiftTransactions.shiftId, posShifts.id))
        .leftJoin(users, eq(posShifts.userId, users.id))
        .where(and(
          eq(posShiftTransactions.type, 'DROP'),
          eq(posShifts.companyId, companyId)
        ));

      const balances = new Map<string, any>();
      const ensure = (userId: string | null, cashierName?: string | null) => {
        const key = userId || "unknown";
        if (!balances.has(key)) {
          balances.set(key, {
            userId,
            cashierName: cashierName || "Unknown Cashier",
            cashSales: 0,
            cashSinceLastCollection: 0,
            collections: 0,
            expectedCash: 0,
            lastSaleAt: null as Date | null,
            lastCollectionAt: null as Date | null,
          });
        }
        return balances.get(key);
      };

      for (const collection of collectionRows) {
        if (!isOwner && collection.userId !== currentUserId) continue;
        const row = ensure(collection.userId, collection.cashierName);
        row.collections += Number(collection.amount || 0);
        if (!row.lastCollectionAt || (collection.createdAt && new Date(collection.createdAt) > row.lastCollectionAt)) {
          row.lastCollectionAt = collection.createdAt ? new Date(collection.createdAt) : null;
        }
      }

      for (const sale of salesRows) {
        if (!isOwner && sale.userId !== currentUserId) continue;
        const method = String(sale.paymentMethod || "CASH").toUpperCase();
        const sign = sale.transactionType === "CreditNote" ? -1 : 1;
        let cashAmount = 0;
        if (method === "CASH") {
          cashAmount = Number(sale.total || 0);
        } else if (method === "SPLIT" && Array.isArray(sale.splitPayments)) {
          cashAmount = sale.splitPayments
            .filter((payment: any) => String(payment.method || "").toUpperCase() === "CASH")
            .reduce((sum: number, payment: any) => sum + Number(payment.amount || 0), 0);
        }
        if (cashAmount === 0) continue;
        const row = ensure(sale.userId, sale.cashierName);
        const signedCashAmount = sign * cashAmount;
        row.cashSales += signedCashAmount;
        const saleDate = sale.createdAt ? new Date(sale.createdAt) : null;
        if (!row.lastCollectionAt || (saleDate && saleDate > row.lastCollectionAt)) {
          row.cashSinceLastCollection += signedCashAmount;
        }
        if (!row.lastSaleAt || (sale.createdAt && new Date(sale.createdAt) > row.lastSaleAt)) {
          row.lastSaleAt = sale.createdAt ? new Date(sale.createdAt) : null;
        }
      }

      const result = Array.from(balances.values())
        .map((row) => {
          const outstandingCash = row.cashSales - row.collections;
          const expectedCash = useSinceLastCollection ? row.cashSinceLastCollection : outstandingCash;
          return {
            ...row,
            expectedCash,
            outstandingCash: outstandingCash.toFixed(2),
            cashSales: row.cashSales.toFixed(2),
            cashSinceLastCollection: row.cashSinceLastCollection.toFixed(2),
            collections: row.collections.toFixed(2),
            lastSaleAt: row.lastSaleAt,
            lastCollectionAt: row.lastCollectionAt,
          };
        })
        .filter((row) => Math.abs(Number(row.expectedCash)) > 0.004 || Number(row.cashSales) !== 0 || Number(row.collections) !== 0)
        .map((row) => ({ ...row, expectedCash: Number(row.expectedCash).toFixed(2) }))
        .sort((a, b) => Number(b.expectedCash) - Number(a.expectedCash));

      res.json(result);
    } catch (err: any) {
      console.error("Cash Collection Balances Error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/reports/cash-collections", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const range = parseReportRange(req.query, { default: "all", startKey: "from", endKey: "to" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      // Check role
      const currentUserId = req.user!.id;
      const role = await storage.getCompanyUserRole(currentUserId, companyId);
      const isOwner = role === 'owner' || role === 'admin';

      const conditions = [
        eq(posShiftTransactions.type, 'DROP'),
        eq(posShifts.companyId, companyId),
        gte(posShiftTransactions.createdAt, startDate),
        lte(posShiftTransactions.createdAt, endDate)
      ];

      if (!isOwner) {
        // Cashiers should see collections done on THEIR shifts, regardless of who did the collection (admin/supervisor)
        conditions.push(eq(posShifts.userId, currentUserId));
      }

      const rows = await db
        .select({
          id: posShiftTransactions.id,
          amount: posShiftTransactions.amount,
          reason: posShiftTransactions.reason,
          createdAt: posShiftTransactions.createdAt,
          cashierName: users.name,
          shiftId: posShiftTransactions.shiftId
        })
        .from(posShiftTransactions)
        .innerJoin(posShifts, eq(posShiftTransactions.shiftId, posShifts.id))
        .innerJoin(users, eq(posShifts.userId, users.id))
        .where(and(...conditions))
        .orderBy(desc(posShiftTransactions.createdAt));

      res.json(rows);
    } catch (err: any) {
      console.error("Cash Collections Report Error:", err);
      res.status(500).json({ message: err.message });
    }
  });

  // Role check route
  app.get("/api/companies/:companyId/my-role", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const role = await storage.getCompanyUserRole(req.user!.id, companyId);
      res.json({ role: role || 'member' });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // --- Subscription Routes ---
  const ANNUAL_SUBSCRIPTION_PRICE = Number(process.env.ANNUAL_SUBSCRIPTION_PRICE || 150);

  app.post("/api/companies/:id/subscriptions/initiate", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const { macAddress, email, serialNo: manualSerial } = req.body;
      const company = await storage.getCompany(companyId);

      if (!company) return res.status(404).json({ message: "Company not found" });

      if (!(req as any).apiKeyCompanyId && !req.user?.isSuperAdmin) {
        const membership = await storage.getCompanyMembership(req.user!.id, companyId);
        if (!membership || (membership.legacyRole !== "owner" && membership.legacyRole !== "admin")) {
          return res.status(403).json({ message: "Forbidden: Owner or admin access required to manage subscriptions" });
        }
      }

      const serialNo = manualSerial || company.fdmsDeviceSerialNo;
      if (!serialNo) {
        return res.status(400).json({ message: "A Device Serial Number is required to initiate a subscription." });
      }

      const result = await paynowService.initiateSubscription(
        companyId,
        serialNo,
        macAddress,
        ANNUAL_SUBSCRIPTION_PRICE,
        email || company.email || "billing@example.com"
      );

      res.json(result);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/companies/:id/subscriptions", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = req.params.id ? Number(req.params.id) : (req as any).apiKeyCompanyId;
      const subscriptions = await storage.getSubscriptionsByCompany(companyId);
      res.json(subscriptions);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/subscriptions/:reference/status", requireAuth, async (req, res) => {
    try {
      const { reference } = req.params;
      const subscription = await storage.getSubscriptionByReference(reference);
      if (!subscription) return res.status(404).json({ message: "Subscription not found" });
      if (!(await checkCompanyAccess(storage, req.user, subscription.companyId))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const status = await paynowService.checkStatus(reference);
      res.json({ status });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Paynow IPN (Update) Callback
  app.post("/api/payments/paynow-update", async (req, res) => {
    try {
      const { reference } = req.body;
      if (!reference) {
        return res.status(400).json({ error: "Missing reference" });
      }
      // TODO: Add HMAC signature verification when Paynow provides signing keys
      await paynowService.checkStatus(reference);
      res.status(200).end();
    } catch (error: any) {
      console.error("[Paynow] Webhook error:", error);
      res.status(200).end(); // Return 200 to prevent retries from Paynow
    }
  });

  // Admin manual subscription activation
  app.post("/api/admin/subscriptions/manual", requireSuperAdmin, async (req, res) => {
    try {
      const { companyId, serialNo, macAddress, amount, notes } = req.body;

      const now = new Date();
      const endDate = new Date();
      endDate.setFullYear(now.getFullYear() + 1);

      const subscription = await storage.createSubscription({
        companyId: Number(companyId),
        deviceSerialNo: serialNo,
        deviceMacAddress: macAddress,
        amount: amount.toString(),
        status: "paid", // Instantly active
        startDate: now,
        endDate: endDate,
        paymentMethod: "cash",
        notes: notes || "Manual cash payment activation",
        paynowReference: `MANUAL-${Date.now()}`
      });

      // Also update the company record for legacy compatibility
      await storage.updateCompany(Number(companyId), {
        subscriptionStatus: "active",
        subscriptionEndDate: endDate,
        registeredMacAddress: macAddress
      });

      res.json({ message: "Subscription activated manually", subscription });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // A client that has left: kept with all its records, but no longer worked on every night.
  app.patch("/api/admin/companies/:companyId/operational", requireSuperAdmin, async (req, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const parsed = z.object({ operational: z.boolean() }).safeParse(req.body);
      if (!Number.isInteger(companyId) || !parsed.success) {
        return res.status(400).json({ message: "Say whether the client is operational" });
      }
      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });

      const { operational } = parsed.data;
      if (operational === isNonOperational(company)) {
        const subscriptionStatus = operational ? statusOnReturn(company.subscriptionEndDate) : NON_OPERATIONAL;
        await storage.updateCompany(companyId, { subscriptionStatus });
        refreshPlatformCustomers();
        await logAction(companyId, req.user!.id, "UPDATE_COMPANY_SETTINGS", "Company", String(companyId), {
          action: operational ? "marked_operational" : "marked_non_operational",
          from: company.subscriptionStatus,
          to: subscriptionStatus,
        });
      }
      res.json({ id: companyId, operational });
    } catch (error: any) {
      console.error("Update client status error:", error);
      res.status(500).json({ message: "Failed to update the client status" });
    }
  });

  // PIN Management
  // User Management
  const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many attempts, please try again later" },
  });

  app.post("/api/auth/forgot-password", passwordResetLimiter, async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) return res.status(400).json({ message: "Email is required" });

      // Look up user — always return the same message to prevent enumeration
      const user = await storage.getUserByEmail(email.trim().toLowerCase());
      if (user) {
        const token = await storage.createResetToken(user.id);
        const appOrigin = (process.env.APP_URL || process.env.PUBLIC_APP_URL || "https://fiscalstack.co.zw").replace(/\/+$/, "");
        const resetUrl = `${appOrigin}/reset-password?token=${encodeURIComponent(token)}`;

        const { Resend } = await import("resend");
        const apiKey = process.env.RESEND_API_KEY;
        if (apiKey) {
          const resend = new Resend(apiKey);
          await resend.emails.send({
            from: "noreply@fisczim.com",
            to: [user.email],
            subject: "Reset your password",
            html: `<p>Click the link below to reset your password. It expires in 1 hour.</p>
                   <p><a href="${resetUrl}">${resetUrl}</a></p>
                   <p>If you did not request this, ignore this email.</p>`,
          }).catch((err: any) => console.error("[Auth] Failed to send reset email:", err));
        } else {
          // Dev fallback — log the link so it can be used without email
          console.log(`[Auth] Password reset link (no email key set): ${resetUrl}`);
        }
      }

      res.json({ message: "If an account exists, a reset link has been sent." });
    } catch (err: any) {
      console.error("Forgot Password Error:", err);
      res.status(500).json({ message: "Failed to process request" });
    }
  });

  app.post("/api/auth/reset-password", passwordResetLimiter, async (req, res) => {
    try {
      const { token, newPassword } = req.body;
      if (!token || !newPassword) return res.status(400).json({ message: "Token and password required" });
      if (newPassword.length < 6) return res.status(400).json({ message: "Password must be at least 6 characters" });

      // Verify the reset token from our DB
      const userId = await storage.verifyResetToken(token);
      if (!userId) {
        return res.status(400).json({ message: "Invalid or expired reset token" });
      }

      // Hash and update the password
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      await storage.updateUser(userId, { password: hashedPassword, passwordChanged: true });
      await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId));

      // Mark token as used
      await storage.consumeResetToken(token);

      res.json({ message: "Password updated successfully" });
    } catch (error: any) {
      console.error("Reset Password Error:", error);
      res.status(500).json({ message: error.message || "Failed to reset password" });
    }
  });

  app.post("/api/users/profile/pin", requireAuth, async (req, res) => {
    try {
      const { pin } = req.body;
      if (!pin || pin.length < 4) return res.status(400).json({ message: "PIN must be at least 4 digits" });

      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });

      await storage.setUserPin(userId, pin);
      res.json({ message: "PIN updated successfully" });
    } catch (err: any) {
      res.status(500).json({ message: "Failed to update PIN: " + err.message });
    }
  });

  const managerPinLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: any) => `${req.user?.id || ipKeyGenerator(req.ip || "")}:${req.params.companyId || ""}`,
    message: { authorized: false, message: "Too many PIN verification attempts. Please try again later." },
  });

  app.post("/api/companies/:companyId/auth/verify-manager-pin", requireAuthOrApiKey, managerPinLimiter, async (req, res) => {
    try {
      const { companyId } = req.params;
      const { pin } = req.body;

      if (!pin) return res.status(400).json({ message: "PIN is required" });

      // Get all company users with admin/owner role
      const users = await storage.getCompanyUsers(parseInt(companyId));
      const managers = users.filter((u: any) => u.role === 'admin' || u.role === 'owner');

      // Check PIN against each manager
      for (const manager of managers) {
        const isValid = await storage.verifyUserPin(manager.id, pin);
        if (isValid) {
          return res.json({
            authorized: true,
            manager: { id: manager.id, name: manager.name, role: manager.role }
          });
        }
      }

      res.status(401).json({ authorized: false, message: "Invalid Manager PIN" });

    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Returns scrypt PIN hashes for all managers — used by Electron to enable offline PIN verification
  // without requiring a prior online verify call. Only accessible to authenticated users of the company.
  app.get("/api/companies/:companyId/auth/manager-pin-hashes", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      const users = await storage.getCompanyUsers(companyId);
      const requester = users.find((u: any) => u.id === (req.user as any)?.id);
      const isAllowed = Boolean(
        (req.user as any)?.isSuperAdmin ||
        requester?.role === "owner" ||
        requester?.role === "admin" ||
        requester?.role === "manager"
      );
      if (!isAllowed) {
        return res.status(403).json({ message: "Forbidden: Manager or admin access required" });
      }
      const managers = users.filter((u: any) => u.role === 'admin' || u.role === 'owner');

      const hashes = managers
        .filter((m: any) => m.pin) // only managers who have set a PIN
        .map((m: any) => ({ id: m.id, name: m.name, pinHash: m.pin })); // pin is "scryptHex.salt"

      res.json(hashes);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Advanced Reporting Routes
  app.get("/api/reports/summary/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getReportSummary(companyId, startDate, endDate);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports/charts/revenue/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getRevenueChart(companyId, startDate, endDate, getBranchId(req));
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports/charts/sales-by-category/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getSalesByCategory(companyId, startDate, endDate);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports/charts/sales-by-payment-method/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getSalesByPaymentMethod(companyId, startDate, endDate, getBranchId(req));
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports/charts/sales-by-user/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getSalesByUser(companyId, startDate, endDate);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports/sales/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const cashierId = req.query.cashierId as string | undefined;
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);

      const data = await storage.getSalesReport(companyId, startDate, endDate, cashierId, ownerGroup);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Excel Exports
  app.get("/api/reports/export/sales/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const cashierId = req.query.cashierId as string | undefined;
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);

      const data = await storage.getSalesReport(companyId, startDate, endDate, cashierId, ownerGroup);
      
      const worksheet = XLSX.utils.json_to_sheet(data.map(inv => ({
        "Date": format(new Date(inv.issueDate), "yyyy-MM-dd HH:mm"),
        "Invoice #": inv.invoiceNumber,
        "Cost Center": inv.costCenter,
        "Customer": inv.customerName,
        "Cashier": inv.cashierName,
        "Method": inv.paymentMethod,
        "Currency": inv.currency,
        "Document Type": inv.transactionType,
        "Exchange Rate": Number(inv.exchangeRate),
        "Discount": Number(inv.discountAmount),
        "Total": Number(inv.total),
        "Status": inv.status
      })));
      
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Sales");
      
      const buf = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
      
      res.setHeader("Content-Disposition", `attachment; filename="Sales_Report_${format(new Date(), "yyyyMMdd")}.xlsx"`);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.send(buf);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports/export/expenses/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const data = await storage.getExpenses(companyId);
      
      const worksheet = XLSX.utils.json_to_sheet(data.map(exp => ({
        "Date": format(new Date(exp.expenseDate), "yyyy-MM-dd"),
        "Category": exp.category,
        "Description": exp.description,
        "Amount": exp.amount,
        "Currency": exp.currency,
        "Reference": exp.reference || ""
      })));
      
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Expenses");
      
      const buf = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
      
      res.setHeader("Content-Disposition", `attachment; filename="Expenses_Report_${format(new Date(), "yyyyMMdd")}.xlsx"`);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.send(buf);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports/export/financial/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseOptionalRange(req.query);
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const cashierId = req.query.cashierId as string | undefined;

      const data = await storage.getFinancialSummary(companyId, startDate, endDate, cashierId, true);
      
      const rows = [
        { "Category": "Revenue", "Amount": data.revenue },
        { "Category": "Cost of Sales", "Amount": -data.cogs },
        { "Category": "Gross Profit", "Amount": data.grossProfit },
        { "Category": "Total Expenses", "Amount": -data.expenses },
        { "Category": "Net Profit", "Amount": data.netProfit },
        { "Category": "", "Amount": "" },
        { "Category": "Expense Breakdown", "Amount": "" }
      ];

      data.expenseBreakdown.forEach((eb: any) => {
        rows.push({ "Category": eb.category, "Amount": -eb.amount });
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Profit and Loss");
      
      const buf = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
      
      res.setHeader("Content-Disposition", `attachment; filename="PnL_Report_${format(new Date(), "yyyyMMdd")}.xlsx"`);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.send(buf);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Operational Metrics
  app.get("/api/reports/operational-metrics/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getOperationalMetrics(companyId, startDate, endDate, getBranchId(req));
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Stock Alerts
  app.get("/api/reports/stock-alerts/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const data = await storage.getLowStockItems(companyId, getBranchId(req));
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Stock on Hand
  app.get("/api/reports/inventory/stock-on-hand/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);
      const data = await storage.getReportStockOnHand(companyId, ownerGroup);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Inventory Movements
  app.get("/api/reports/inventory/movements/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);

      const data = await storage.getReportInventoryMovements(companyId, startDate, endDate, ownerGroup);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Stock Adjustments Report
  app.get("/api/reports/inventory/adjustments/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);

      const data = await storage.getReportStockAdjustments(companyId, startDate, endDate, ownerGroup);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Purchase History
  app.get("/api/reports/inventory/purchases/:id", requireCompanyAuth, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);

      const data = await storage.getReportPurchaseHistory(companyId, startDate, endDate, ownerGroup);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Stock Takes
  const assertStockTakeAccess = async (req: any, companyId: number, action: "read" | "write"): Promise<boolean> => {
    if (req.apiKeyCompanyId) return req.apiKeyCompanyId === companyId && action === "read";
    if (!(await checkCompanyAccess(storage, req.user, companyId))) return false;
    if (req.user?.isSuperAdmin) return true;
    if (!req.user?.id) return false;
    return userHasPermission(req.user.id, companyId, "stock.count");
  };

  const assertStockTakeProductsOwned = async (companyId: number, items: any[]) => {
    if (items.some(item => !Number.isInteger(Number(item?.productId)) || Number(item.productId) <= 0)) {
      throw new Error("Every stock take line needs a product");
    }
    const productIds = Array.from(new Set(items.map(item => Number(item.productId))));
    const owned = await db.select({ id: products.id }).from(products)
      .where(and(eq(products.companyId, companyId), inArray(products.id, productIds)));
    if (owned.length !== productIds.length) throw new Error("A stock take product does not belong to this company");
  };

  app.get("/api/companies/:companyId/stock-takes", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      if (!(await assertStockTakeAccess(req, companyId, "read"))) {
        return res.status(403).json({ message: "You do not have permission to view stock takes" });
      }
      const data = await storage.getStockTakes(companyId);
      res.json(data);
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  app.get("/api/stock-takes/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const data = await storage.getStockTake(id);
      if (!data) return res.status(404).json({ message: "Stock take not found" });
      if (!(await assertStockTakeAccess(req, data.companyId, "read"))) {
        return res.status(403).json({ message: "You do not have permission to view stock takes" });
      }
      res.json(data);
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  app.get("/api/stock-takes/:id/variance", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const data = await storage.getStockTake(id);
      if (!data) return res.status(404).json({ message: "Stock take not found" });
      if (!(await assertStockTakeAccess(req, data.companyId, "read"))) {
        return res.status(403).json({ message: "You do not have permission to view stock takes" });
      }

      const varianceReport = data.items.map(item => {
        const physical = parseFloat(item.physicalCount?.toString() || "0");
        const system = parseFloat(item.systemCount?.toString() || "0");
        const variance = physical - system;
        const unitCost = parseFloat(item.unitCost?.toString() || "0");
        return {
          productId: item.productId,
          productName: item.product?.name,
          sku: item.product?.sku,
          systemCount: system,
          physicalCount: physical,
          variance,
          varianceValue: variance * unitCost,
        };
      });

      res.json(varianceReport);
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  app.post("/api/companies/:companyId/stock-takes", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.companyId);
      if (!(await assertStockTakeAccess(req, companyId, "write"))) {
        return res.status(403).json({ message: "You do not have permission to record stock takes" });
      }
      const { items, notes } = req.body; // items: { productId, physicalCount, systemCount, unitCost }[]
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: "Add at least one stock take line" });
      }
      await assertStockTakeProductsOwned(companyId, items);

      const stockTake = await storage.createStockTake({
        companyId,
        userId: req.user!.id,
        status: "draft",
        notes,
      });

      await storage.createStockTakeItems(items.map((it: any) => ({
        ...it,
        stockTakeId: stockTake.id,
      })), companyId);

      res.status(201).json(stockTake);
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  app.patch("/api/stock-takes/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const existing = await storage.getStockTake(id);
      if (!existing) return res.status(404).json({ message: "Stock take not found" });
      if (!(await assertStockTakeAccess(req, existing.companyId, "write"))) {
        return res.status(403).json({ message: "You do not have permission to edit stock takes" });
      }
      if (existing.status !== "draft") {
        return res.status(409).json({ message: `Stock take is ${existing.status} and can no longer be edited` });
      }

      const { items, notes } = req.body;
      if (items !== undefined) {
        if (!Array.isArray(items) || items.length === 0) {
          return res.status(400).json({ message: "Add at least one stock take line" });
        }
        await assertStockTakeProductsOwned(existing.companyId, items);
      }

      // Status is completed only by the completion endpoint after the variance
      // has been authorised. It is never accepted from the client here.
      await storage.updateStockTake(id, { notes }, existing.companyId);

      if (items) {
        for (const it of items) {
          if (it.id) {
            await storage.updateStockTakeItem(it.id, it, existing.companyId);
          } else {
            await storage.createStockTakeItems([{ ...it, stockTakeId: id }], existing.companyId);
          }
        }
      }

      res.json(await storage.getStockTake(id, existing.companyId));
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  app.post("/api/stock-takes/:id/complete", requireAuth, async (req, res) => {
    try {
      const idempotencyKey = await sendIdempotentHit(req, res);
      if (idempotencyKey === false) return;
      const id = parseInt(req.params.id);
      const stockTake = await storage.getStockTake(id);
      if (!stockTake) return res.status(404).json({ message: "Stock take not found" });
      if (!(await assertStockTakeAccess(req, stockTake.companyId, "write"))) {
        return res.status(403).json({ message: "You do not have permission to complete stock takes" });
      }
      if (stockTake.status !== "draft") {
        return res.status(409).json({ message: `Stock take is ${stockTake.status} and cannot be completed again` });
      }

      const hasVariance = stockTake.items.some(item =>
        Math.abs(Number(item.physicalCount || 0) - Number(item.systemCount || 0)) > 0.001,
      );
      if (hasVariance) {
        if ((req as any).apiKeyCompanyId || !req.user?.id) {
          return res.status(403).json({ message: "API keys cannot approve stock take variances" });
        }
        const reviewerId = String(req.user.id);
        try {
          await assertCanApproveType(reviewerId, stockTake.companyId, APPROVAL_TYPES.STOCK_ADJUSTMENT, !!req.user.isSuperAdmin);
          await assertNotSelfApproval(String(stockTake.userId || ""), reviewerId, stockTake.companyId, APPROVAL_TYPES.STOCK_ADJUSTMENT);
        } catch (error: any) {
          return res.status(403).json({ message: error.message || "Stock take variance is not approved" });
        }
      }

      const { processStockTake } = await import("./lib/inventory.js");
      await processStockTake(id, stockTake.companyId, (req.user as any)?.id);
      sendIdempotent(req, res, idempotencyKey, 200, { message: "Stock take completed and inventory adjusted" });
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ message: error.message });
    }
  });



  // Record cash taken out of the till
  app.post("/api/pos/shifts/:id/transaction", requireAuth, async (req, res) => {
    try {
      const shiftId = Number(req.params.id);
      const companyId = await resolveShiftCompanyId(req, shiftId);
      if (!companyId) return shiftNotFound(res);
      if (!(await mayActOnShift(req, shiftId, companyId))) return res.status(403).json({ message: "Only a supervisor can record cash on another person's shift." });
      const { type, amount, reason, items, authorizedBy } = req.body;
      const userId = (req.user as any).id;

      const transaction = await addPosTransaction(shiftId, companyId, userId, type, amount, reason, items, authorizedBy);
      res.json(transaction);
    } catch (err: any) {
      console.error("POS Transaction Error:", err);
      res.status(err.statusCode || 500).json({ message: err.message });
    }
  });

  app.get("/api/pos/shifts/:id/transactions", requireAuth, async (req, res) => {
    try {
      const shiftId = Number(req.params.id);
      const companyId = await resolveShiftCompanyId(req, shiftId);
      if (!companyId) return shiftNotFound(res);
      const transactions = await getShiftTransactions(shiftId, companyId);
      res.json(transactions);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/pos/reports/sales", requireCompanyAuth, async (req, res) => {
    try {
      const user = req.user as any;
      const companyId = parseInt(req.query.companyId as string) || user.companyId;
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const cashierId = req.query.cashierId as string | undefined;
      const paymentMethod = req.query.paymentMethod as string | undefined;
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);

      const sales = await storage.getPosSales(companyId, startDate, endDate, cashierId, paymentMethod, undefined, undefined, undefined, ownerGroup);
      res.json(sales);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Today's receipts for reprint (all POS sales by this cashier today)
  app.get("/api/pos/last-receipt", requireCompanyAuth, async (req, res) => {
    try {
      const user = req.user as any;
      const companyId = parseInt(req.query.companyId as string) || user.companyId;
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const receipts = await db.query.invoices.findMany({
        where: and(
          eq(invoices.companyId, companyId),
          eq(invoices.createdBy, user.id),
          eq(invoices.isPos, true),
          notInArray(invoices.status, ['cancelled', 'draft']),
          gte(invoices.createdAt, todayStart)
        ),
        orderBy: [desc(invoices.createdAt)],
        with: { items: true }
      });
      res.json(receipts);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/pos/my-sales", requireCompanyAuth, async (req, res) => {
    try {
      const user = req.user as any;
      const companyId = parseInt(req.query.companyId as string) || user.companyId;

      // Default to last 30 days
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      thirtyDaysAgo.setHours(0, 0, 0, 0);

      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : thirtyDaysAgo;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : new Date();
      endDate.setHours(23, 59, 59, 999);

      const cashierId = user.id;
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);

      let sales = await storage.getPosSales(companyId, startDate, endDate, cashierId, undefined, undefined, undefined, undefined, ownerGroup);

      if (req.query.includeItems === 'true' && sales.length > 0) {
        const saleIds = sales.map((s: any) => s.id).filter((id: any) => Number.isInteger(Number(id)));
        const itemsByInvoice = new Map<number, any[]>();
        if (saleIds.length > 0) {
          const allItems = await db
            .select()
            .from(invoiceItems)
            .where(inArray(invoiceItems.invoiceId, saleIds));
          for (const item of allItems) {
            const list = itemsByInvoice.get(item.invoiceId) || [];
            list.push(item);
            itemsByInvoice.set(item.invoiceId, list);
          }
        }
        sales = sales.map((sale: any) => ({ ...sale, items: itemsByInvoice.get(sale.id) || [] }));
      }

      res.json(sales);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/pos/all-sales", requireCompanyAuth, async (req, res) => {
    try {
      const user = req.user as any;
      const companyId = parseInt(req.query.companyId as string) || user.companyId;

      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      let cashierId = req.query.cashierId as string;
      const status = req.query.status as string;
      const search = req.query.search as string;
      const ownerGroupScope = await getUserOwnerGroupScope((req.user as any)?.id);
      const ownerGroup = ownerGroupScope || (req.query.ownerGroup as string | undefined);

      // Enforcement: Cashiers can ONLY see their own sales
      const role = await storage.getCompanyUserRole(user.id, companyId);
      if (role === 'cashier' || !user.isSuperAdmin && (role !== 'owner' && role !== 'admin')) {
        cashierId = user.id;
      }

      const sales = await storage.getPosSales(companyId, startDate, endDate, cashierId, undefined, status, search, undefined, ownerGroup);
      res.json(sales);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Invoice search for Credit/Debit Note issuance — searches ALL company invoices
  app.get("/api/pos/invoice-search", requireCompanyAuth, async (req, res) => {
    try {
      const user = req.user as any;
      const companyId = parseInt(req.query.companyId as string) || user.companyId;
      const q = (req.query.q as string || "").trim();

      let results;
      if (!q) {
        results = await db
          .select({ invoice: invoices, customerName: customers.name })
          .from(invoices)
          .leftJoin(customers, eq(invoices.customerId, customers.id))
          .where(and(
            eq(invoices.companyId, companyId),
            ne(invoices.status, 'cancelled'),
            ne(invoices.status, 'draft')
          ))
          .orderBy(desc(invoices.createdAt))
          .limit(20);
      } else {
        results = await db
          .select({ invoice: invoices, customerName: customers.name })
          .from(invoices)
          .leftJoin(customers, eq(invoices.customerId, customers.id))
          .where(and(
            eq(invoices.companyId, companyId),
            ne(invoices.status, 'cancelled'),
            ne(invoices.status, 'draft'),
            or(
              ilike(invoices.invoiceNumber, `%${q}%`),
              ilike(customers.name, `%${q}%`)
            )
          ))
          .orderBy(desc(invoices.createdAt))
          .limit(20);
      }

      res.json(results.map(r => ({ ...r.invoice, customerName: r.customerName })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Product Performance Report
  app.get("/api/companies/:id/reports/product-performance", requireAuthOrApiKey, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const isPosOnly = req.query.isPos === "true";

      const products = await storage.getProductPerformance(companyId, startDate, endDate, isPosOnly);
      res.json(products);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Get all active shifts for a company (Admin view)
  app.get("/api/pos/shifts/active", requireAuth, async (req, res) => {
    try {
      const user = req.user as any;
      const companyId = parseInt(req.query.companyId as string) || user.companyId;
      if (!companyId || !(await checkCompanyAccess(storage, user, companyId))) {
        return res.status(403).json({ message: "Forbidden: You do not have access to this company" });
      }
      
      const shifts = await db.query.posShifts.findMany({
        where: and(
          eq(posShifts.companyId, companyId),
          eq(posShifts.status, "open")
        ),
        with: {
          user: { columns: SHIFT_USER_COLUMNS }
        }
      });

      const shiftsWithBalance = await Promise.all(shifts.map(async (shift) => {
        const shiftTransactions = await db.query.posShiftTransactions.findMany({
          where: eq(posShiftTransactions.shiftId, shift.id),
          orderBy: [desc(posShiftTransactions.createdAt)]
        });

        // Get cash sales since start or since last DROP
        const lastDrop = shiftTransactions.find(t => t.type === 'DROP');
        const sinceDate = lastDrop ? new Date(lastDrop.createdAt!) : new Date(shift.startTime);

        const shiftInvoices = await db.query.invoices.findMany({
          where: and(salesOfShift(shift), lastDrop ? gte(invoices.createdAt, sinceDate) : undefined)
        });

        const cashSales = shiftInvoices.reduce((sum, inv) => {
          const mult = inv.transactionType === "CreditNote" ? -1 : 1;
          if (inv.paymentMethod?.toUpperCase() === 'CASH') {
            return sum + (Number(inv.total) * mult);
          } else if (inv.paymentMethod?.toUpperCase() === 'SPLIT' && Array.isArray(inv.splitPayments)) {
            const cashPart = (inv.splitPayments as any[])
              .filter((p: any) => p.method.toUpperCase() === 'CASH')
              .reduce((s: number, p: any) => s + Number(p.amount), 0);
            return sum + (cashPart * mult);
          }
          return sum;
        }, 0);

        // Payouts since last drop
        const payoutsSinceLastDrop = shiftTransactions
          .filter(t => t.type === 'PAYOUT' && new Date(t.createdAt!) >= sinceDate)
          .reduce((sum, t) => sum + Number(t.amount), 0);

        const availableCash = cashSales - payoutsSinceLastDrop;

        return {
          ...shift,
          availableCash: availableCash.toFixed(2),
          cashierName: shift.user?.name || 'Unknown'
        };
      }));

      res.json(shiftsWithBalance);
    } catch (error: any) {
      console.error("Active Shifts Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // POS Shift Reports
  app.get("/api/pos/reports/shifts", requireAuth, async (req, res) => {
    try {
      const user = req.user as any;
      const companyId = parseInt(req.query.companyId as string) || user.companyId;
      if (!companyId || !(await checkCompanyAccess(storage, user, companyId))) {
        return res.status(403).json({ message: "Forbidden: You do not have access to this company" });
      }
      const range = parseReportRange(req.query, { default: "all" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      // Fetch shifts within date range
      const shifts = await db.query.posShifts.findMany({
        where: and(
          eq(posShifts.companyId, companyId),
          gte(posShifts.startTime, startDate),
          lte(posShifts.startTime, endDate)
        ),
        with: {
          user: { columns: SHIFT_USER_COLUMNS }
        },
        orderBy: [desc(posShifts.startTime)]
      });

      // Calculate sales for each shift
      const shiftsWithSales = await Promise.all(shifts.map(async (shift) => {
        const shiftInvoices = await db.query.invoices.findMany({ where: salesOfShift(shift) });

        // Get shift transactions (drops and payouts)
        const shiftTransactions = await db.query.posShiftTransactions.findMany({
          where: eq(posShiftTransactions.shiftId, shift.id)
        });

        const totalSales = shiftInvoices.reduce((sum, inv) => {
          const mult = inv.transactionType === "CreditNote" ? -1 : 1;
          return sum + (Number(inv.total) * mult);
        }, 0);
        
        const transactionCount = shiftInvoices.length;

        // Calculate CASH-ONLY sales (including Split Payments cash portions and CreditNotes)
        const cashSales = shiftInvoices.reduce((sum, inv) => {
          const mult = inv.transactionType === "CreditNote" ? -1 : 1;
          if (inv.paymentMethod?.toUpperCase() === 'CASH') {
            return sum + (Number(inv.total) * mult);
          } else if (inv.paymentMethod?.toUpperCase() === 'SPLIT' && Array.isArray(inv.splitPayments)) {
            const cashPart = inv.splitPayments
              .filter((p: any) => p.method.toUpperCase() === 'CASH')
              .reduce((s: number, p: any) => s + Number(p.amount), 0);
            return sum + (cashPart * mult);
          }
          return sum;
        }, 0);

        const cashTransactionCount = shiftInvoices.filter(inv => {
            return inv.paymentMethod?.toUpperCase() === 'CASH' || 
                   (inv.paymentMethod?.toUpperCase() === 'SPLIT' && Array.isArray(inv.splitPayments) && inv.splitPayments.some((p: any) => p.method.toUpperCase() === 'CASH'));
        }).length;

        // Calculate cash drops and payouts
        const cashDrops = shiftTransactions
          .filter(t => t.type === 'DROP')
          .reduce((sum, t) => sum + Number(t.amount), 0);

        const cashPayouts = shiftTransactions
          .filter(t => t.type === 'PAYOUT')
          .reduce((sum, t) => sum + Number(t.amount), 0);

        // Expected cash in drawer
        const expectedCash = Number(shift.openingBalance) + cashSales - cashDrops - cashPayouts;

        // Calculate variance if shift is closed and has actual cash
        const actualCash = shift.actualCash ? Number(shift.actualCash) : null;
        const cashVariance = actualCash !== null ? actualCash - expectedCash : null;

        // Calculate variance percentage
        const variancePercentage = expectedCash > 0 && cashVariance !== null
          ? (Math.abs(cashVariance) / expectedCash) * 100
          : null;

        return {
          ...shift,
          cashierName: shift.user?.username || shift.user?.email || 'Unknown',
          totalSales,
          transactionCount,
          cashSales,
          cashTransactionCount,
          cashDrops,
          cashPayouts,
          expectedCash,
          actualCash,
          cashVariance,
          variancePercentage,
          reconciliationStatus: shift.reconciliationStatus || (shift.status === 'closed' && !actualCash ? 'pending' : null)
        };
      }));

      res.json(shiftsWithSales);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Reconcile POS Shift
  app.post("/api/pos/shifts/:id/reconcile", requireAuth, async (req, res) => {
    try {
      const shiftId = parseInt(req.params.id);
      const { actualCash, notes, decision } = req.body;
      const user = req.user as any;

      // Get shift to calculate expected cash. The company comes from the caller, never
      // from whichever shift row carries this id.
      const companyId = await resolveShiftCompanyId(req, shiftId);
      if (!companyId) return shiftNotFound(res);

      const shift = await db.query.posShifts.findFirst({
        where: shiftInCompany(shiftId, companyId)
      });

      if (!shift) {
        return res.status(404).json({ message: "Shift not found" });
      }

      if (!(await userHasPermission(user.id, companyId, "pos.reconcile", !!user.isSuperAdmin))) {
        return res.status(403).json({
          message: shift.userId === user.id
            ? "Another person must reconcile your shift."
            : "You do not have permission to reconcile shifts.",
        });
      }

      // Only owner/admin can do explicit final decisions
      if (decision === "approve" || decision === "dispute") {
        const role = await storage.getCompanyUserRole(user.id, companyId);
        if (role !== "owner" && role !== "admin" && !user.isSuperAdmin) {
          return res.status(403).json({ message: "Only owner/admin can approve or dispute reconciliation." });
        }
      }

      const effectiveActualCash =
        actualCash !== undefined && actualCash !== null
          ? Number(actualCash)
          : (shift.actualCash !== null && shift.actualCash !== undefined ? Number(shift.actualCash) : Number.NaN);

      if (!Number.isFinite(effectiveActualCash)) {
        return res.status(400).json({ message: "Actual cash amount is required" });
      }

      // Calculate expected cash (same logic as reports endpoint)
      const shiftInvoices = await db.query.invoices.findMany({ where: salesOfShift(shift) });

      const shiftTransactions = await getShiftTransactions(shiftId, companyId);

      // Same rule as the shift report: refunds reduce the drawer and split sales add only their cash part.
      const cashSales = shiftInvoices.reduce((sum, inv) => {
        const sign = inv.transactionType === "CreditNote" ? -1 : 1;
        const method = inv.paymentMethod?.toUpperCase();
        if (method === 'CASH') return sum + sign * Number(inv.total);
        if (method !== 'SPLIT' || !Array.isArray(inv.splitPayments)) return sum;
        return sum + sign * (inv.splitPayments as any[])
          .filter(part => String(part?.method).toUpperCase() === 'CASH')
          .reduce((cash, part) => cash + Number(part.amount || 0), 0);
      }, 0);

      const cashDrops = shiftTransactions
        .filter(t => t.type === 'DROP')
        .reduce((sum, t) => sum + Number(t.amount), 0);

      const cashPayouts = shiftTransactions
        .filter(t => t.type === 'PAYOUT')
        .reduce((sum, t) => sum + Number(t.amount), 0);

      const expectedCash = Number(shift.openingBalance) + cashSales - cashDrops - cashPayouts;
      const variance = Number(effectiveActualCash) - expectedCash;
      const variancePercentage = expectedCash > 0 ? (Math.abs(variance) / expectedCash) * 100 : 0;

      // Determine reconciliation status based on variance percentage
      let reconciliationStatus: string;
      if (decision === "approve") {
        reconciliationStatus = "approved";
      } else if (decision === "dispute") {
        reconciliationStatus = "disputed";
      } else {
        reconciliationStatus = 'reconciled';
        if (variancePercentage > 5) {
          reconciliationStatus = 'critical_discrepancy'; // >5% variance
        } else if (variancePercentage > 2) {
          reconciliationStatus = 'major_discrepancy'; // 2-5% variance
        } else if (variancePercentage > 0.5) {
          reconciliationStatus = 'minor_discrepancy'; // 0.5-2% variance
        }
      }

      // Update shift with reconciliation data
      const [updatedShift] = await db.update(posShifts)
        .set({
          actualCash: effectiveActualCash.toString(),
          reconciledAt: new Date(),
          reconciledBy: user.id,
          reconciliationNotes: notes,
          reconciliationStatus
        })
        .where(shiftInCompany(shiftId, companyId))
        .returning();

      if (!updatedShift) return shiftNotFound(res);

      res.json({
        ...updatedShift,
        expectedCash,
        variance,
        variancePercentage
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // ── Report Module Routes ──────────────────────────────────────────────────
  const reportRouteHandler = (
    storageMethod: (companyId: number, start: Date, end: Date, branchId?: number) => Promise<any>
  ) => {
    return async (req: any, res: any) => {
      try {
        const companyId = parseInt(req.params.companyId);
        if (isNaN(companyId)) {
          return res.status(400).json({ message: "Invalid companyId" });
        }

        // Company ownership check
        const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
        if (!hasAccess) {
          return res.status(403).json({ message: "Forbidden" });
        }

        const branchId = getBranchId(req);

        // Parse date range with current-month defaults
        const range = parseReportRange(req.query);
        if (!range.ok) return res.status(400).json({ message: range.message });

        const data = await storageMethod(companyId, range.start, range.end, branchId);
        res.json(data);
      } catch (err: any) {
        res.status(500).json({ message: err.message });
      }
    };
  };

  app.get("/api/companies/:companyId/reports/branch-performance", requireAuthOrApiKey, async (req: any, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!companyId) return res.status(400).json({ message: "Invalid companyId" });

      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) {
        return res.status(403).json({ message: "Forbidden" });
      }

      const range = parseReportRange(req.query);
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const role = await storage.getCompanyUserRole(req.user.id, companyId);
      const canSeeAllBranches = req.user.isSuperAdmin || role === "owner" || role === "admin";
      const assignedBranches = canSeeAllBranches ? [] : await storage.getUserBranches(req.user.id);
      const assignedBranchIds = assignedBranches
        .filter((branch: any) => Number(branch.companyId) === companyId)
        .map((branch: any) => Number(branch.id));
      const branchScope =
        canSeeAllBranches
          ? undefined
          : assignedBranchIds.length > 0
            ? assignedBranchIds
            : [-1];

      const companyBranches = (await storage.getBranches(companyId)).filter((branch: any) =>
        !branchScope || branchScope.includes(Number(branch.id)),
      );
      const rowsByKey = new Map<string, any>();
      const ensureRow = (branchId: number | null, name?: string | null) => {
        const key = branchId == null ? "warehouse" : String(branchId);
        if (!rowsByKey.has(key)) {
          rowsByKey.set(key, {
            branchId,
            branchName: name || (branchId == null ? "Warehouse / Unassigned" : `Branch ${branchId}`),
            salesTotal: 0,
            invoiceCount: 0,
            paymentsTotal: 0,
            paymentCount: 0,
            expensesTotal: 0,
            stockValue: 0,
            stockQuantity: 0,
            transferOutCount: 0,
            transferInCount: 0,
            pendingTransferOutCount: 0,
            pendingTransferInCount: 0,
            adjustmentCount: 0,
            adjustmentQuantity: 0,
          });
        }
        return rowsByKey.get(key);
      };

      ensureRow(null, "Warehouse / Unassigned");
      companyBranches.forEach((branch: any) => ensureRow(branch.id, branch.name));

      const scopedBranchCondition = (column: any) =>
        branchScope ? inArray(column, branchScope) : undefined;

      const invoiceFilters: any[] = [
        bookCompany(invoices, companyId),
        gte(invoices.issueDate, startDate),
        lte(invoices.issueDate, endDate),
        inArray(invoices.status, ["issued", "paid", "fiscalized"]),
      ];
      if (branchScope) invoiceFilters.push(inArray(invoices.branchId, branchScope));

      const salesRows = await db
        .select({
          branchId: invoices.branchId,
          total: sql<string>`coalesce(sum(case when ${invoices.transactionType} = 'CreditNote' then -1 * ${invoices.total}::numeric else ${invoices.total}::numeric end), 0)`,
          count: sql<number>`count(*)`,
        })
        .from(invoices)
        .where(and(...invoiceFilters))
        .groupBy(invoices.branchId);
      salesRows.forEach((row) => {
        const item = ensureRow(row.branchId as number | null);
        item.salesTotal = Number(row.total || 0);
        item.invoiceCount = Number(row.count || 0);
      });

      const paymentFilters: any[] = [
        bookCompany(payments, companyId),
        gte(payments.paymentDate, startDate),
        lte(payments.paymentDate, endDate),
      ];
      if (branchScope) paymentFilters.push(inArray(payments.branchId, branchScope));
      const paymentRows = await db
        .select({
          branchId: payments.branchId,
          total: sql<string>`coalesce(sum(${payments.amount}::numeric), 0)`,
          count: sql<number>`count(*)`,
        })
        .from(payments)
        .where(and(...paymentFilters))
        .groupBy(payments.branchId);
      paymentRows.forEach((row) => {
        const item = ensureRow(row.branchId as number | null);
        item.paymentsTotal = Number(row.total || 0);
        item.paymentCount = Number(row.count || 0);
      });

      const expenseFilters: any[] = [
        bookCompany(expenses, companyId),
        gte(expenses.expenseDate, startDate),
        lte(expenses.expenseDate, endDate),
      ];
      if (branchScope) expenseFilters.push(inArray(expenses.branchId, branchScope));
      const expenseRows = await db
        .select({
          branchId: expenses.branchId,
          total: sql<string>`coalesce(sum(${expenses.amount}::numeric), 0)`,
        })
        .from(expenses)
        .where(and(...expenseFilters))
        .groupBy(expenses.branchId);
      expenseRows.forEach((row) => {
        ensureRow(row.branchId as number | null).expensesTotal = Number(row.total || 0);
      });

      const branchStockRows = await db
        .select({
          branchId: branchStocks.branchId,
          quantity: sql<string>`coalesce(sum(${branchStocks.stockLevel}::numeric), 0)`,
          value: sql<string>`coalesce(sum(${branchStocks.stockLevel}::numeric * coalesce(${products.costPrice}::numeric, 0)), 0)`,
        })
        .from(branchStocks)
        .innerJoin(products, eq(products.id, branchStocks.productId))
        .innerJoin(branches, eq(branches.id, branchStocks.branchId))
        .where(and(
          eq(branches.companyId, companyId),
          ...(branchScope ? [inArray(branchStocks.branchId, branchScope)] : []),
        ))
        .groupBy(branchStocks.branchId);
      branchStockRows.forEach((row) => {
        const item = ensureRow(row.branchId as number);
        item.stockQuantity = Number(row.quantity || 0);
        item.stockValue = Number(row.value || 0);
      });

      if (canSeeAllBranches) {
        const [warehouseStock] = await db
          .select({
            quantity: sql<string>`coalesce(sum(${products.stockLevel}::numeric), 0)`,
            value: sql<string>`coalesce(sum(${products.stockLevel}::numeric * coalesce(${products.costPrice}::numeric, 0)), 0)`,
          })
          .from(products)
          .where(eq(products.companyId, companyId));
        const warehouse = ensureRow(null, "Warehouse / Unassigned");
        warehouse.stockQuantity = Number(warehouseStock?.quantity || 0);
        warehouse.stockValue = Number(warehouseStock?.value || 0);
      }

      const transferRows = await db
        .select({
          fromBranchId: stockTransfers.fromBranchId,
          toBranchId: stockTransfers.toBranchId,
          status: stockTransfers.status,
          count: sql<number>`count(*)`,
        })
        .from(stockTransfers)
        .where(and(
          eq(stockTransfers.companyId, companyId),
          gte(stockTransfers.createdAt, startDate),
          lte(stockTransfers.createdAt, endDate),
        ))
        .groupBy(stockTransfers.fromBranchId, stockTransfers.toBranchId, stockTransfers.status);
      transferRows.forEach((row) => {
        const fromAllowed = row.fromBranchId == null ? canSeeAllBranches : !branchScope || branchScope.includes(Number(row.fromBranchId));
        const toAllowed = row.toBranchId == null ? canSeeAllBranches : !branchScope || branchScope.includes(Number(row.toBranchId));
        if (fromAllowed) {
          const from = ensureRow(row.fromBranchId as number | null);
          from.transferOutCount += Number(row.count || 0);
          if (row.status === "IN_TRANSIT") from.pendingTransferOutCount += Number(row.count || 0);
        }
        if (toAllowed) {
          const to = ensureRow(row.toBranchId as number | null);
          to.transferInCount += Number(row.count || 0);
          if (row.status === "IN_TRANSIT") to.pendingTransferInCount += Number(row.count || 0);
        }
      });

      const adjustmentRows = await db
        .select({
          branchId: inventoryTransactions.branchId,
          count: sql<number>`count(*)`,
          quantity: sql<string>`coalesce(sum(${inventoryTransactions.quantity}::numeric), 0)`,
        })
        .from(inventoryTransactions)
        .where(and(
          eq(inventoryTransactions.companyId, companyId),
          gte(inventoryTransactions.createdAt, startDate),
          lte(inventoryTransactions.createdAt, endDate),
          inArray(inventoryTransactions.type, ["ADJUSTMENT", "SHRINKAGE", "CORRECTION", "DAMAGE", "EXPIRY"]),
          ...(branchScope ? [inArray(inventoryTransactions.branchId, branchScope)] : []),
        ))
        .groupBy(inventoryTransactions.branchId);
      adjustmentRows.forEach((row) => {
        const item = ensureRow(row.branchId as number | null);
        item.adjustmentCount = Number(row.count || 0);
        item.adjustmentQuantity = Number(row.quantity || 0);
      });

      const [pendingGdn] = await db
        .select({ count: sql<number>`count(*)` })
        .from(goodsDeliveryNotes)
        .where(and(eq(goodsDeliveryNotes.companyId, companyId), eq(goodsDeliveryNotes.status, "DRAFT")));

      const branchRows = Array.from(rowsByKey.values())
        .filter((row) => canSeeAllBranches || row.branchId !== null)
        .map((row) => ({
          ...row,
          grossActivity: Number(row.salesTotal || 0) - Number(row.expensesTotal || 0),
        }))
        .sort((a, b) => {
          if (a.branchId === null) return -1;
          if (b.branchId === null) return 1;
          return String(a.branchName).localeCompare(String(b.branchName));
        });

      res.json({
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        pendingGdnCount: Number(pendingGdn?.count || 0),
        totals: branchRows.reduce((acc: any, row: any) => {
          acc.salesTotal += row.salesTotal;
          acc.invoiceCount += row.invoiceCount;
          acc.paymentsTotal += row.paymentsTotal;
          acc.expensesTotal += row.expensesTotal;
          acc.stockValue += row.stockValue;
          acc.stockQuantity += row.stockQuantity;
          acc.pendingTransferOutCount += row.pendingTransferOutCount;
          acc.pendingTransferInCount += row.pendingTransferInCount;
          acc.adjustmentCount += row.adjustmentCount;
          return acc;
        }, {
          salesTotal: 0,
          invoiceCount: 0,
          paymentsTotal: 0,
          expensesTotal: 0,
          stockValue: 0,
          stockQuantity: 0,
          pendingTransferOutCount: 0,
          pendingTransferInCount: 0,
          adjustmentCount: 0,
        }),
        branches: branchRows,
      });
    } catch (error: any) {
      console.error("Branch Performance Report Error:", error);
      res.status(500).json({ message: error.message || "Failed to build branch report" });
    }
  });

  app.get("/api/companies/:companyId/reports/sales-summary", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportSalesSummary(id, s, e)));

  app.get("/api/companies/:companyId/reports/sales-by-customer", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportSalesByCustomer(id, s, e)));

  app.get("/api/companies/:companyId/reports/sales-by-item", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportSalesByItem(id, s, e)));


  app.get("/api/companies/:companyId/reports/ar-aging-summary", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportArAgingSummary(id, s, e)));


  app.get("/api/companies/:companyId/reports/invoice-details", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportInvoiceDetails(id, s, e)));


  app.get("/api/companies/:companyId/reports/customer-balance-summary", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportCustomerBalanceSummary(id, s, e)));


  app.get("/api/companies/:companyId/reports/receivable-details", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportReceivableDetails(id, s, e)));

  app.get("/api/companies/:companyId/reports/bad-debts", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportBadDebts(id, s, e)));


  app.get("/api/companies/:companyId/reports/time-to-get-paid", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportTimeToGetPaid(id, s, e)));


  app.get("/api/companies/:companyId/reports/withholding-tax", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportWithholdingTax(id, s, e)));

  app.get("/api/companies/:companyId/reports/expense-details", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportExpenseDetails(id, s, e)));

  app.get("/api/companies/:companyId/reports/expenses-by-category", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportExpensesByCategory(id, s, e)));




  app.get("/api/companies/:companyId/reports/tax-summary", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportTaxSummary(id, s, e)));

  // Operational reports (daily / weekly / monthly / stock movement)
  app.get("/api/companies/:companyId/reports/operational-daily", requireAuthOrApiKey, async (req: any, res: any) => {
    try {
      const companyId = parseInt(req.params.companyId);
      if (isNaN(companyId)) return res.status(400).json({ message: "Invalid companyId" });
      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });

      const range = parseReportRange(req.query);
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getOperationalDailyReport(companyId, startDate, endDate);
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/reports/operational-weekly", requireAuthOrApiKey, async (req: any, res: any) => {
    try {
      const companyId = parseInt(req.params.companyId);
      if (isNaN(companyId)) return res.status(400).json({ message: "Invalid companyId" });
      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });

      const range = parseReportRange(req.query);
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getOperationalWeeklyReport(companyId, startDate, endDate);
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/reports/operational-monthly", requireAuthOrApiKey, async (req: any, res: any) => {
    try {
      const companyId = parseInt(req.params.companyId);
      if (isNaN(companyId)) return res.status(400).json({ message: "Invalid companyId" });
      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });

      const range = parseReportRange(req.query, { default: "year" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getOperationalMonthlyReport(companyId, startDate, endDate);
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/reports/stock-movement", requireAuthOrApiKey, async (req: any, res: any) => {
    try {
      const companyId = parseInt(req.params.companyId);
      if (isNaN(companyId)) return res.status(400).json({ message: "Invalid companyId" });
      const hasAccess = await checkCompanyAccess(storage, req.user, companyId);
      if (!hasAccess) return res.status(403).json({ message: "Forbidden" });

      const range = parseReportRange(req.query);
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;

      const data = await storage.getStockMovementReport(companyId, startDate, endDate);
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Inventory analytics reports
  app.get("/api/companies/:companyId/reports/profit-margins", requireAuthOrApiKey,
    reportRouteHandler((id, s, e, branch) => storage.getReportProfitMargins(id, s, e, branch)));
  app.get("/api/companies/:companyId/reports/purchase-report", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportPurchaseHistory(id, s, e)));
  app.get("/api/companies/:companyId/reports/dead-stock", requireAuthOrApiKey,
    reportRouteHandler((id, s, e) => storage.getReportDeadStock(id, s, e)));

  // Currency-aware reports for Dashboard
  app.get("/api/companies/:companyId/reports/fiscal-year-stats", requireAuthOrApiKey, async (req: any, res: any) => {
    try {
      const companyId = parseInt(req.params.companyId);
      if (isNaN(companyId)) return res.status(400).json({ message: "Invalid companyId" });
      if (!(await resolveAccountingCompanyId(req))) return res.status(403).json({ message: "Forbidden" });
      const currency = typeof req.query.currency === "string" ? req.query.currency.trim().toUpperCase() : undefined;
      const data = await storage.getFiscalYearStats(companyId, currency || undefined);
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Sage Business Cloud webhook
  app.use("/api/webhooks/sage", sageWebhookRouter);

  // Zoho Books "invoice sent" webhook
  app.use("/api/webhooks/zoho-books", zohoWebhookRouter);

  // Meta and TikTok inbound social capture. Deliberately not rate limited: a 429
  // here is read as a broken subscription and the platforms stop sending, so the
  // app-secret signature is what rejects unwanted traffic instead.
  app.use("/api/webhooks/social", socialWebhookRouter);

  // Public QR image referenced by the Zoho Books invoice template
  app.use("/api/public/fiscal", publicFiscalRouter);

  // Sage OAuth 2.0 (connect / callback / status / disconnect)
  app.use("/api/sage/oauth", requireAuthOrApiKey, sageOAuthRouter);

  // Bus Ticketing direct web-admin access
  app.use("/api/companies/:companyId/bus-ticketing", requireAuthOrApiKey, busTicketingRouter);

  // Time-limited employee payslip links. The token is the only credential.
  app.use("/api/public/payroll", publicPayrollRouter);

  // Payroll & HR direct access
  app.use("/api/companies/:companyId/payroll", requireAuthOrApiKey, payrollRouter);

  // Manufacturing & BOM direct access
  app.use("/api/companies/:companyId/manufacturing", requireAuthOrApiKey, manufacturingRouter);

  // --- ACCOUNTING ROUTES ---

  const resolveAccountingCompanyId = async (req: any): Promise<number | null> => {
    const requested =
      req.params?.companyId ?? req.query?.companyId ?? req.body?.companyId ?? req.headers?.["x-company-id"];
    const companyId = Number(requested ?? req.user?.companyId);
    if (!Number.isInteger(companyId) || companyId <= 0) return null;

    // requireAuthOrApiKey pins API-key traffic to the key's own company.
    if (req.apiKeyCompanyId) {
      return companyId === Number(req.apiKeyCompanyId) ? companyId : null;
    }

    return (await checkCompanyAccess(storage, req.user, companyId)) ? companyId : null;
  };

  const normalBalance = (accountType: string) =>
    accountType === "ASSET" || accountType === "EXPENSE" ? "DEBIT" : "CREDIT";

  const presentationBalance = (line: any) => {
    const rawBalance = Number(line.balance || 0);
    return normalBalance(line.accountType || line.type) === "DEBIT" ? rawBalance : -rawBalance;
  };

  const getClosedPeriodForDate = async (companyId: number, value: Date | string | null | undefined) => {
    const postingDate = value ? new Date(value) : new Date();
    if (Number.isNaN(postingDate.getTime())) throw new Error("Posting date is invalid");
    const periods = await db.select().from(financialPeriods).where(eq(financialPeriods.companyId, companyId));
    return periods.find((period: any) => {
      const start = new Date(period.startDate);
      // A period covers the whole of its end date, not midnight at its start.
      const end = throughEndOfDay(new Date(period.endDate));
      return postingDate >= start && postingDate <= end
        && (period.status === "CLOSED" || period.status === "LOCKED" || period.glLocked === true);
    });
  };

  const assertOpenAccountingPeriod = async (companyId: number, value: Date | string | null | undefined, action: string) => {
    const closedPeriod = await getClosedPeriodForDate(companyId, value);
    if (closedPeriod) {
      const glOnly = String(closedPeriod.status).toUpperCase() === "OPEN" && closedPeriod.glLocked === true;
      const reason = glOnly ? "GL locked" : String(closedPeriod.status).toLowerCase();
      throw new Error(`${action} is blocked because ${closedPeriod.name} is ${reason}.`);
    }
  };

  // Several accounting screens are wired to endpoints whose posting logic was never
  // written. Report that instead of a success the ledger cannot back up.
  const accountingSettingsOf = (company: any) =>
    company?.accountingSettings && typeof company.accountingSettings === "object" ? company.accountingSettings : {};

  const listAccountingAccounts = async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const accs = await storage.getAccounts(companyId);
      res.json(accs);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  };

  const createAccountingAccount = async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.coa.manage"))) return;

      const body = req.body && typeof req.body === "object" ? req.body : {};
      const code = String(body.code || "").trim();
      const name = String(body.name || "").trim();
      const type = String(body.type || "").trim().toUpperCase();
      if (!code || !name) return res.status(400).json({ message: "Account code and name are required" });
      if (!["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"].includes(type)) {
        return res.status(400).json({ message: "Account type must be ASSET, LIABILITY, EQUITY, REVENUE, or EXPENSE" });
      }
      const defaultNormal = ["ASSET", "EXPENSE"].includes(type) ? "DEBIT" : "CREDIT";
      const normalBalanceVal = body.normalBalance ? String(body.normalBalance).trim().toUpperCase() : defaultNormal;
      if (!["DEBIT", "CREDIT"].includes(normalBalanceVal)) {
        return res.status(400).json({ message: "normalBalance must be DEBIT or CREDIT" });
      }

      if (body.parentId != null && body.parentId !== "") {
        const parent = await storage.getAccountById(companyId, Number(body.parentId));
        if (!parent) return res.status(400).json({ message: "Parent account not found for this company" });
      }
      if (body.defaultCostCenterId != null && body.defaultCostCenterId !== "") {
        const cc = await storage.getCostCenter(Number(body.defaultCostCenterId));
        if (!cc || cc.companyId !== companyId) return res.status(400).json({ message: "Default cost center not found for this company" });
      }
      if (body.defaultDepartmentId != null && body.defaultDepartmentId !== "") {
        const [dept] = await db.select({ id: departments.id }).from(departments)
          .where(and(eq(departments.id, Number(body.defaultDepartmentId)), eq(departments.companyId, companyId))).limit(1);
        if (!dept) return res.status(400).json({ message: "Default department not found for this company" });
      }

      const account = await storage.createAccount({
        companyId,
        code,
        name,
        type,
        subType: body.subType ?? null,
        category: body.category ?? null,
        normalBalance: normalBalanceVal,
        ifrsMappingTag: body.ifrsMappingTag ?? null,
        cashFlowCategory: body.cashFlowCategory ?? null,
        parentId: body.parentId ? Number(body.parentId) : null,
        defaultCostCenterId: body.defaultCostCenterId ? Number(body.defaultCostCenterId) : null,
        defaultDepartmentId: body.defaultDepartmentId ? Number(body.defaultDepartmentId) : null,
        description: body.description ?? null,
        isActive: body.isActive ?? true,
        isControlAccount: !!body.isControlAccount,
        isSystem: false,
      } as any);
      res.status(201).json(account);
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  };

  app.get("/api/accounting/accounts", requireAuth, listAccountingAccounts);
  app.post("/api/accounting/accounts", requireAuth, createAccountingAccount);
  app.get("/api/companies/:companyId/accounting/accounts", requireAuthOrApiKey, listAccountingAccounts);
  app.post("/api/companies/:companyId/accounting/accounts", requireAuthOrApiKey, createAccountingAccount);

  // Budget and price-list routers carry their own tenant and permission guards.
  // The company access middleware is declared later in this file, so use an
  // equivalent local guard for these mounts.
  const budgetAndPricingCompanyAccess = async (req: any, res: any, next: any) => {
    const requested =
      req.params?.companyId ?? req.query?.companyId ?? req.body?.companyId ?? req.headers?.["x-company-id"];
    const companyId = Number(requested ?? req.user?.companyId);
    if (!Number.isInteger(companyId) || companyId <= 0) {
      return res.status(400).json({ message: "Invalid company" });
    }
    if (!(await checkCompanyAccess(storage as any, req.user, companyId))) {
      return res.status(403).json({ message: "Forbidden: no access to this company" });
    }
    req.params.companyId = String(companyId);
    next();
  };
  app.use("/api", createBudgetsRouter(requireAuth, budgetAndPricingCompanyAccess));
  app.use("/api", createPriceListsRouter(requireAuth, budgetAndPricingCompanyAccess));
  app.use("/api", createProcurementRouter(requireAuth, budgetAndPricingCompanyAccess));

  app.get("/api/accounting/allocations", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      res.json(await accountingOps.listRules(companyId));
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/allocations", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.budgets"))) return;
      res.status(201).json(await accountingOps.addRule(companyId, req.user.id, req.body));
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/allocations/run", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.budgets"))) return;
      if (!(await requireAccountingPermission(req,res,companyId,"accounting.journal.post.direct"))) return;
      res.json(await accountingOps.allocate(companyId, req.user.id, req.body));
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });
  app.get("/api/accounting/cost-centers", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const rows = await db.select().from(costCenters).where(eq(costCenters.companyId, companyId)).orderBy(costCenters.code);
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/cost-centers", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.coa.manage"))) return;
      const code = String(req.body.code || "").trim();
      const name = String(req.body.name || "").trim();
      if (!code || !name) return res.status(400).json({ message: "Cost center code and name are required" });
      let parentId: number | null = null;
      if (req.body.parentId != null && req.body.parentId !== "") {
        parentId = Number(req.body.parentId);
        if (!Number.isInteger(parentId) || parentId <= 0) return res.status(400).json({ message: "Invalid parentId" });
        const parent = await storage.getCostCenter(parentId);
        if (!parent || parent.companyId !== companyId) return res.status(400).json({ message: "Parent cost center not found for this company" });
      }
      const [row] = await db.insert(costCenters).values({
        companyId,
        parentId,
        code,
        name,
        description: req.body.description || null,
        isActive: req.body.isActive ?? true,
      }).returning();
      res.status(201).json(row);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/segments", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const rows = await db.select().from(accountingSegments).where(eq(accountingSegments.companyId, companyId)).orderBy(accountingSegments.type, accountingSegments.code);
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/segments", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.coa.manage"))) return;
      const [row] = await db.insert(accountingSegments).values({
        companyId,
        type: String(req.body.type || "CUSTOM").trim().toUpperCase(),
        code: String(req.body.code || "").trim(),
        name: String(req.body.name || "").trim(),
        description: req.body.description || null,
        isActive: req.body.isActive ?? true,
      }).returning();
      res.status(201).json(row);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/journal", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      
      const { from, to } = req.query;
      const dateFrom = from ? new Date(from as string) : undefined;
      const dateTo = to ? new Date(to as string) : undefined;
      if ((dateFrom && Number.isNaN(dateFrom.getTime())) || (dateTo && Number.isNaN(dateTo.getTime()))) {
        return res.status(400).json({ message: "Invalid date filter" });
      }
      
      const branchId = getBranchId(req);
      const entries = await storage.getJournalEntries(companyId, dateFrom, dateTo, branchId);
      res.json(entries);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/journal-drafts", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;

      const drafts = await storage.getJournalEntryDrafts(companyId);
      res.json(drafts);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/journal-drafts", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.journal.create"))) return;

      const sanitized = sanitizeManualJournalPayload(req.body);
      const draft = await storage.createJournalEntryDraft(companyId, {
        ...sanitized,
        createdBy: req.user?.id,
      });
      res.json(draft);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/journal-drafts/:id/post", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.journal.post"))) return;

      const userId = req.user?.id;
      const isSuperAdmin = !!req.user?.isSuperAdmin;
      const draftId = Number(req.params.id);
      if (!Number.isInteger(draftId) || draftId <= 0) {
        return res.status(400).json({ message: "Invalid journal draft ID" });
      }
      const drafts = await storage.getJournalEntryDrafts(companyId);
      const draft = drafts.find((d) => d.id === draftId);
      if (!draft) {
        return res.status(404).json({ message: "Journal draft not found" });
      }
      if (draft.status !== "DRAFT") {
        return res.status(409).json({ message: `Only DRAFT journal entries can be posted (current: ${draft.status})` });
      }
      // Evaluate voucher amount in base currency (sum of debits = 1x voucher value)
      const draftLines: any[] = Array.isArray((draft as any).lines) ? (draft as any).lines : [];
      const draftAmount = draftLines.reduce((sum: number, line: any) => {
        const rate = Number(line.exchangeRate || 1);
        const validRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
        if (line.type === "DEBIT") return sum + Number(line.amount || 0) / validRate;
        if (line.debit) return sum + Number(line.debit || 0) / validRate;
        return sum;
      }, 0);
      const access = await resolveActionAccess(
        userId,
        companyId,
        APPROVAL_TYPES.JOURNAL_POST,
        isSuperAdmin,
        { amount: draftAmount }
      );
      if (!access.allowed) {
        return res.status(403).json({ message: "You do not have permission to post journal entries." });
      }

      if (access.requiresApproval) {
        const approval = await createApprovalRequest({
          companyId,
          type: APPROVAL_TYPES.JOURNAL_POST,
          title: `Journal posting: ${draft?.description || `Draft #${draftId}`}`,
          description: draft?.description || undefined,
          payload: { draftId },
          referenceType: "journal_draft",
          referenceId: String(draftId),
          requestedBy: userId,
        });
        return res.status(202).json({
          message: "Journal posting submitted for approval",
          requiresApproval: true,
          approvalId: approval.id,
        });
      }

      const entry = await storage.postJournalEntryDraft(companyId, draftId, userId);
      res.json(entry);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/journal", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.journal.post"))) return;

      const userId = req.user?.id;
      const isSuperAdmin = !!req.user?.isSuperAdmin;
      const rawPayload = req.body && typeof req.body === "object" ? req.body : {};
      const journalLines = Array.isArray(rawPayload.lines) ? rawPayload.lines : [];
      // Approval thresholds are calculated as 1x the voucher total (max of debits/credits in base currency).
      const headerRate = Number(rawPayload.exchangeRate || 1);
      const validHeaderRate = Number.isFinite(headerRate) && headerRate > 0 ? headerRate : 1;
      let totalDebitBase = 0;
      let totalCreditBase = 0;
      for (const line of journalLines) {
        const lineRate = Number(line?.exchangeRate || validHeaderRate);
        const validRate = Number.isFinite(lineRate) && lineRate > 0 ? lineRate : 1;
        const d = Number(line?.debit || 0);
        const c = Number(line?.credit || 0);
        const amt = Number(line?.amount || 0);
        if (d > 0) totalDebitBase += d / validRate;
        else if (c > 0) totalCreditBase += c / validRate;
        else if (amt > 0) {
          if (String(line?.type || "").toUpperCase() === "CREDIT") totalCreditBase += amt / validRate;
          else totalDebitBase += amt / validRate;
        }
      }
      const journalAmount = Math.max(totalDebitBase, totalCreditBase);
      const description = String(rawPayload.description || "Manual entry");
      const manualEntry = sanitizeManualJournalPayload(rawPayload);
      if (manualEntry.entryDate) {
        manualEntry.entryDate = new Date(manualEntry.entryDate);
        if (isNaN(manualEntry.entryDate.getTime())) throw new Error("Invalid posting date");
      }
      // Belt-and-braces: these fields are never client-owned on a manual journal.
      delete manualEntry.reference;
      delete manualEntry.referenceId;
      delete manualEntry.deduplicate;
      manualEntry.description = description;
      const headerKey = req.headers?.["idempotency-key"] ?? req.headers?.["x-idempotency-key"];
      const clientKey = typeof headerKey === "string"
        ? headerKey.trim()
        : Array.isArray(headerKey) ? String(headerKey[0] || "").trim() : "";
      if (clientKey) {
        manualEntry.postingKey = `manual-journal:${clientKey}`;
      } else if (!manualEntry.postingKey) {
        // No explicit key: keep retries from the same requester/description distinct
        // unless the caller supplies an idempotency header or body idempotencyKey.
        manualEntry.postingKey = `manual-journal:${companyId}:${userId || "system"}:${description}:${Date.now()}`;
      }
      const postingKey = manualEntry.postingKey;
      const access = await resolveActionAccess(
        userId,
        companyId,
        APPROVAL_TYPES.JOURNAL_POST,
        isSuperAdmin,
        { amount: journalAmount }
      );
      if (!access.allowed) {
        return res.status(403).json({ message: "You do not have permission to post journal entries." });
      }

      if (access.requiresApproval) {
        const approval = await createApprovalRequest({
          companyId,
          type: APPROVAL_TYPES.JOURNAL_POST,
          title: `Journal posting: ${description}`,
          description: manualEntry.description,
          payload: { manualEntry },
          requestedBy: userId,
        });
        return res.status(202).json({
          message: "Journal posting submitted for approval",
          requiresApproval: true,
          approvalId: approval.id,
        });
      }
      
      const entry = await storage.postToLedger(companyId, {
        ...manualEntry,
        postingKey,
        createdBy: userId
      });
      res.json(entry);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/trial-balance", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      
      const { date } = req.query;
      const asOfDate = date ? new Date(date as string) : undefined;
      if (asOfDate && Number.isNaN(asOfDate.getTime())) {
        return res.status(400).json({ message: "Invalid trial balance date" });
      }
      
      const branchId = getBranchId(req);
      const costCenterId = await getCostCenterId(req, companyId);
      const lines = await storage.getTrialBalance(companyId, asOfDate, branchId, costCenterId);
      res.json({
        asOfDate: asOfDate || new Date(),
        lines,
        totalDebit: lines.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0),
        totalCredit: lines.reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0)
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/companies/:companyId/accounting/consolidated-trial-balance", requireAuthOrApiKey, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const ids = accountingOps.groupIds(companyId, req.query.companyIds);
      for (const member of ids) {
        if (!(await checkCompanyAccess(storage,req.user,member))) return res.status(403).json({message:"Group access denied"});
        if (!(await requireAccountingPermission(req,res,member,"accounting.view"))) return;
      }
      res.json(await accountingOps.groupTrial(ids, req.query.asOfDate));
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.post("/api/companies/:companyId/accounting/run-eliminations", requireAuthOrApiKey, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.budgets"))) return;
      const ids = accountingOps.groupIds(companyId, req.body.companyIds);
      for (const member of ids) {
        if (!(await checkCompanyAccess(storage,req.user,member))) return res.status(403).json({message:"Group access denied"});
        if (!(await requireAccountingPermission(req,res,member,"accounting.view"))) return;
      }
      res.json(await accountingOps.groupTrial(ids, req.body.asOfDate, req.body.adjustments ?? []));
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/ledger", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      
      const { accountId, from, to, scope } = req.query;
      if (scope !== undefined && scope !== "cashbook" && scope !== "credit-sales") {
        return res.status(400).json({ message: "Invalid ledger scope" });
      }
      const accId = accountId && accountId !== 'all' ? Number(accountId) : undefined;
      if (accId !== undefined && (!Number.isInteger(accId) || accId <= 0)) {
        return res.status(400).json({ message: "Invalid accountId" });
      }
      const dateFrom = from ? new Date(from as string) : undefined;
      const dateTo = to ? new Date(to as string) : undefined;
      if ((dateFrom && Number.isNaN(dateFrom.getTime())) || (dateTo && Number.isNaN(dateTo.getTime()))) {
        return res.status(400).json({ message: "Invalid date filter" });
      }
      
      const branchId = getBranchId(req);
      const costCenterId = await getCostCenterId(req, companyId);
      const entries = await storage.getLedgerEntries(companyId, accId, dateFrom, dateTo, branchId, costCenterId, scope);
      res.json(entries);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/transfer", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.cashbook"))) return;

      const { fromAccountId, toAccountId, amount, reference, date, notes, currency = "USD", exchangeRate = 1 } = req.body;
      const parsedFromId = Number(fromAccountId);
      const parsedToId = Number(toAccountId);
      const parsedAmount = Number(amount);
      const parsedRate = await documentRate(db, companyId, String(currency), exchangeRate);
      if (!Number.isInteger(parsedFromId) || parsedFromId <= 0 || !Number.isInteger(parsedToId) || parsedToId <= 0) {
        return res.status(400).json({ message: "Valid source and destination account IDs are required" });
      }
      if (parsedFromId === parsedToId) {
        return res.status(400).json({ message: "Source and destination accounts must be different" });
      }
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({ message: "Transfer amount must be a positive finite number" });
      }
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
        return res.status(400).json({ message: "Exchange rate must be a positive finite number" });
      }
      const entryDate = date ? new Date(date) : new Date();
      if (Number.isNaN(entryDate.getTime())) {
        return res.status(400).json({ message: "A valid transfer date is required" });
      }

      const fromAcc = await storage.getAccountById(companyId, parsedFromId);
      const toAcc = await storage.getAccountById(companyId, parsedToId);

      if (!fromAcc || !toAcc) return res.status(404).json({ message: "Source or destination account not found" });

      const curr = String(currency || "USD").trim().toUpperCase();
      const entry = await storage.postToLedger(companyId, {
        referenceType: "TRANSFER",
        referenceId: reference || `TRF-${Date.now()}`,
        entryDate,
        branchId: getBranchId(req),
        description: notes || "Funds Transfer",
        currency: curr,
        exchangeRate: parsedRate,
        lines: [
          { accountCode: fromAcc.code, type: 'CREDIT', amount: parsedAmount, currency: curr, exchangeRate: parsedRate },
          { accountCode: toAcc.code, type: 'DEBIT', amount: parsedAmount, currency: curr, exchangeRate: parsedRate }
        ],
        createdBy: req.user?.id
      });
      res.json(entry);
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/cashbook", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const costCenterId = await getCostCenterId(req, companyId);
      const entryFilters: any[] = [eq(cashbookEntries.companyId, companyId)];
      if (costCenterId) {
        const taggedEntries = db.select({ id: cashbookEntryLines.cashbookEntryId })
          .from(cashbookEntryLines)
          .where(eq(cashbookEntryLines.costCenterId, costCenterId));
        entryFilters.push(inArray(cashbookEntries.id, taggedEntries));
      }

      const rows = await db
        .select({
          entry: cashbookEntries,
          bankAccountCode: accounts.code,
          bankAccountName: accounts.name,
        })
        .from(cashbookEntries)
        .leftJoin(accounts, eq(cashbookEntries.bankAccountId, accounts.id))
        .where(and(...entryFilters))
        .orderBy(desc(cashbookEntries.entryDate));
      res.json(rows.map((row: any) => ({ ...row.entry, bankAccountCode: row.bankAccountCode, bankAccountName: row.bankAccountName })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/cashbook", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.cashbook"))) return;
      const type = String(req.body.type || "").toUpperCase();
      if (type !== "PAYMENT" && type !== "RECEIPT") {
        return res.status(400).json({ message: "Cashbook entry type must be RECEIPT or PAYMENT" });
      }
      const bankAccountId = Number(req.body.bankAccountId);
      const counterpartyAccountId = Number(req.body.counterpartyAccountId);
      const amount = Number(req.body.amount);
      const entryDate = req.body.date ? new Date(req.body.date) : new Date();
      if (!Number.isInteger(bankAccountId) || bankAccountId <= 0 || !Number.isInteger(counterpartyAccountId) || counterpartyAccountId <= 0) {
        return res.status(400).json({ message: "Valid bankAccountId and counterpartyAccountId are required" });
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ message: "A positive finite amount is required" });
      }
      if (Number.isNaN(entryDate.getTime())) {
        return res.status(400).json({ message: "A valid entry date is required" });
      }
      const entry = await storage.createCashTransaction({
        companyId,
        type,
        bankAccountId,
        counterpartyAccountId,
        amount,
        date: entryDate,
        description: String(req.body.description || "Cashbook entry").trim() || "Cashbook entry",
        reference: req.body.reference,
        currency: req.body.currency,
        exchangeRate: req.body.exchangeRate != null ? Number(req.body.exchangeRate) : undefined,
        branchId: req.body.branchId ? Number(req.body.branchId) : getBranchId(req),
        method: req.body.method,
        counterpartyName: req.body.counterpartyName,
        createdBy: req.user?.id,
      });
      res.status(201).json(entry);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reports/ar-aging", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const asOf = parseAsOfDate(req.query);
      if (!asOf.ok) return res.status(400).json({ message: asOf.message });
      const asOfDate = asOf.date;
      const report = await storage.getARAgingReport(companyId, asOfDate, String(req.query.currency || "").trim().toUpperCase());
      res.json(report);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reports/ap-aging", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const asOf = parseAsOfDate(req.query);
      if (!asOf.ok) return res.status(400).json({ message: asOf.message });
      const asOfDate = asOf.date;
      const report = await storage.getAPAgingReport(companyId, asOfDate, String(req.query.currency || "").trim().toUpperCase());
      res.json(report);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reports/cost-centers", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const range = parseOptionalRange(req.query, { startKey: "from", endKey: "to" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const costCenterId = await getCostCenterId(req, companyId);
      const report = await storage.getCostCenterReport(companyId, startDate, endDate, costCenterId);
      res.json(report);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reports/balance-sheet", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const asOf = parseAsOfDate(req.query);
      if (!asOf.ok) return res.status(400).json({ message: asOf.message });
      const asOfDate = asOf.date;
      const queryBranchId = req.query?.branchId && req.query.branchId !== "all" ? Number(req.query.branchId) : undefined;
      let branchId = getBranchId(req);
      if (!branchId && queryBranchId && Number.isInteger(queryBranchId) && queryBranchId > 0) {
        const [b] = await db.select({ id: branches.id }).from(branches)
          .where(and(eq(branches.id, queryBranchId), eq(branches.companyId, companyId))).limit(1);
        if (b) branchId = b.id;
      }
      const costCenterId = await getCostCenterId(req, companyId);

      // Use trial balance as the base data, narrowed by branch and/or cost center
      // when either filter is supplied.
      let tb: any[];
      if (branchId) {
        const tbFilters: any[] = [
          bookCompany(journalEntries, companyId),
          inArray(journalEntries.status, ["POSTED", "REVERSED"]),
          or(eq(ledgerEntries.branchId, branchId), eq(journalEntries.branchId, branchId)),
          lte(journalEntries.entryDate, throughEndOfDay(asOfDate)),
        ];
        if (costCenterId) tbFilters.push(eq(ledgerEntries.costCenterId, costCenterId));
        const rows = await db
          .select({
            accountId: accounts.id,
            accountCode: accounts.code,
            accountName: accounts.name,
            accountType: accounts.type,
            accountCategory: accounts.category,
            debit: sql<number>`sum(case when ${ledgerEntries.type} = 'DEBIT' then coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) else 0 end)`,
            credit: sql<number>`sum(case when ${ledgerEntries.type} = 'CREDIT' then coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) else 0 end)`,
          })
          .from(ledgerEntries)
          .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
          .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
          .where(and(...tbFilters))
          .groupBy(accounts.id, accounts.code, accounts.name, accounts.type, accounts.category)
          .orderBy(accounts.code);
        tb = rows.map((row: any) => ({
          accountId: row.accountId,
          accountCode: row.accountCode,
          accountName: row.accountName,
          accountType: row.accountType,
          accountCategory: row.accountCategory,
          debit: Number(row.debit || 0),
          credit: Number(row.credit || 0),
          balance: Number(row.debit || 0) - Number(row.credit || 0),
        }));
      } else {
        tb = await storage.getTrialBalance(companyId, asOfDate, undefined, costCenterId);
      }
      
      const reportLines = tb.map((line: any) => ({
        ...line,
        id: line.accountId,
        code: line.accountCode,
        name: line.accountName,
        type: line.accountType,
        category: line.accountCategory,
        normalBalance: normalBalance(line.accountType),
        balance: presentationBalance(line),
      }));
      const assets = reportLines.filter(a => a.type === 'ASSET');
      const liabilities = reportLines.filter(a => a.type === 'LIABILITY');
      // Exclude 3100 (Current Year Earnings) from general equity list to prevent double counting
      const equity = reportLines.filter(a => a.type === 'EQUITY' && a.code !== '3100');
      const revenue = reportLines.filter(a => a.type === 'REVENUE');
      const expenses = reportLines.filter(a => a.type === 'EXPENSE');

      const totalAssets = assets.reduce((sum, a) => sum + Number(a.balance), 0);
      const totalLiabilities = liabilities.reduce((sum, a) => sum + Number(a.balance), 0);
      const totalEquity = equity.reduce((sum, a) => sum + Number(a.balance), 0);
      const totalRevenue = revenue.reduce((sum, a) => sum + Number(a.balance), 0);
      const totalExpenses = expenses.reduce((sum, a) => sum + Number(a.balance), 0);
      
      const cyeLine = reportLines.find(a => a.code === '3100');
      const cyeLedgerBalance = cyeLine ? Number(cyeLine.balance) : 0;
      const currentYearEarnings = (totalRevenue - totalExpenses) + cyeLedgerBalance;
      
      const totalLiabilitiesAndEquity = totalLiabilities + totalEquity + currentYearEarnings;

      res.json({
        date: asOfDate,
        branchId: branchId || null,
        assets,
        liabilities,
        equity,
        revenue,
        expenses,
        currentYearEarnings,
        totals: {
          assets: totalAssets,
          liabilities: totalLiabilities,
          equity: totalEquity,
          liabilitiesAndEquity: totalLiabilitiesAndEquity,
          equationDifference: totalAssets - totalLiabilitiesAndEquity,
        }
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/dashboard-alerts", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;

      const company = await storage.getCompany(companyId);
      const settings = accountingSettingsOf(company);
      const branchId = getBranchId(req);
      const tb = await storage.getTrialBalance(companyId, new Date(), branchId);
      const totalDebit = tb.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
      const totalCredit = tb.reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
      const alerts: any[] = [];

      if (Math.abs(totalDebit - totalCredit) >= 0.01) {
        alerts.push({ type: "critical", code: "TRIAL_BALANCE_OUT", title: "Trial balance is out of balance", detail: `Difference: ${(totalDebit - totalCredit).toFixed(2)}` });
      }

      const requiredPostingKeys = ["cashAccountCode", "accountsReceivableCode", "accountsPayableCode", "salesRevenueCode", "inventoryAccountCode", "vatOutputAccountCode", "vatInputAccountCode"];
      const missingPostingKeys = requiredPostingKeys.filter((key) => !settings?.[key]);
      if (missingPostingKeys.length) {
        alerts.push({ type: "warning", code: "MISSING_POSTING_SETUP", title: "Posting setup is incomplete", detail: missingPostingKeys.join(", ") });
      }

      const unreconciledBankLines = await db
        .select({ count: sql<number>`count(*)` })
        .from(bankStatementLines)
        .innerJoin(bankStatements, eq(bankStatementLines.statementId, bankStatements.id))
        .where(and(eq(bankStatements.companyId, companyId), eq(bankStatementLines.isReconciled, false)));
      const unreconciledCount = Number(unreconciledBankLines[0]?.count || 0);
      if (unreconciledCount > 0) {
        alerts.push({ type: "info", code: "UNRECONCILED_BANK", title: "Unreconciled bank lines", detail: `${unreconciledCount} statement line${unreconciledCount === 1 ? "" : "s"} are unmatched.` });
      }

      if (!settings?.vatReturns?.length) {
        alerts.push({ type: "info", code: "VAT_NOT_REVIEWED", title: "VAT returns not reviewed", detail: "No VAT return has been marked as reviewed or submitted yet." });
      }

      const cashAccounts = (await storage.getAccounts(companyId)).filter((account: any) => account.type === "ASSET" && String(account.code).startsWith("10"));
      const negativeCash = tb.filter((line: any) => cashAccounts.some((account: any) => account.id === line.accountId) && Number(line.balance || 0) < -0.005);
      if (negativeCash.length) {
        alerts.push({ type: "warning", code: "NEGATIVE_CASH", title: "Negative cash or bank balance", detail: negativeCash.map((line: any) => `${line.accountCode} ${line.accountName}`).join(", ") });
      }

      res.json({ alerts, totalDebit, totalCredit });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/dashboard", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const company = await storage.getCompany(companyId);
      const settings = accountingSettingsOf(company);
      const today = new Date();
      const [tb, ar, ap, vat, periods, statements] = await Promise.all([
        storage.getTrialBalance(companyId, today, getBranchId(req)),
        storage.getARAgingReport(companyId, today),
        storage.getAPAgingReport(companyId, today),
        storage.getVatReturn(companyId, new Date(today.getFullYear(), today.getMonth(), 1), today),
        storage.getFinancialPeriods(companyId),
        storage.getBankStatements(companyId),
      ]);
      const alertsPayload = {
        totalDebit: tb.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0),
        totalCredit: tb.reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0),
      };

      const cashBalance = tb
        .filter((line: any) => String(line.accountCode).startsWith("10"))
        .reduce((sum: number, line: any) => sum + Number(line.balance || 0), 0);
      const currentPeriod = periods.find((period: any) => today >= new Date(period.startDate) && today <= throughEndOfDay(new Date(period.endDate))) || null;
      const unreconciledBankLines = await db.select({ count: sql<number>`count(*)` })
        .from(bankStatementLines)
        .innerJoin(bankStatements, eq(bankStatementLines.statementId, bankStatements.id))
        .where(and(eq(bankStatements.companyId, companyId), eq(bankStatementLines.isReconciled, false)));

      const unallocatedReceipts = await db.select({
        paymentId: payments.id,
        amount: payments.amount,
        allocated: sql<number>`coalesce(sum(${paymentAllocations.amount}), 0)`,
      })
        .from(payments)
        .leftJoin(paymentAllocations, and(eq(paymentAllocations.paymentId, payments.id), isNull(paymentAllocations.reversedAt)))
        .where(bookCompany(payments, companyId))
        .groupBy(payments.id, payments.amount);

      const unallocatedSupplierPayments = await db.select({
        paymentId: supplierPayments.id,
        amount: supplierPayments.amount,
        allocated: sql<number>`coalesce(sum(${supplierPaymentAllocations.amount}), 0)`,
      })
        .from(supplierPayments)
        .leftJoin(supplierPaymentAllocations, and(eq(supplierPaymentAllocations.supplierPaymentId, supplierPayments.id), isNull(supplierPaymentAllocations.reversedAt)))
        .where(eq(supplierPayments.companyId, companyId))
        .groupBy(supplierPayments.id, supplierPayments.amount);

      const alerts: any[] = [];
      if (Math.abs(alertsPayload.totalDebit - alertsPayload.totalCredit) >= 0.01) {
        alerts.push({ type: "critical", title: "Trial balance is out of balance" });
      }
      if (!settings.vatReturns?.some((row: any) => row.status === "SUBMITTED")) {
        alerts.push({ type: "info", title: "No submitted VAT return snapshot found" });
      }
      const unallocatedReceiptsTotal = unallocatedReceipts.reduce((sum, row: any) => sum + Math.max(0, Number(row.amount || 0) - Number(row.allocated || 0)), 0);
      const unallocatedSupplierTotal = unallocatedSupplierPayments.reduce((sum, row: any) => sum + Math.max(0, Number(row.amount || 0) - Number(row.allocated || 0)), 0);

      res.json({
        cashBalance,
        receivables: ar.reduce((sum: number, row: any) => sum + Number(row.total || 0), 0),
        payables: ap.reduce((sum: number, row: any) => sum + Number(row.total || 0), 0),
        vatDue: vat.netVat,
        unallocatedReceipts: unallocatedReceiptsTotal,
        unallocatedSupplierPayments: unallocatedSupplierTotal,
        unreconciledBankLines: Number(unreconciledBankLines[0]?.count || 0),
        currentPeriod,
        latestStatement: statements[0] || null,
        alerts,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/opening-balances", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const company = await storage.getCompany(companyId);
      const openingBalances = accountingSettingsOf(company).openingBalances || null;
      res.json(openingBalances || { locked: false, date: null, journalEntryId: null, customerBalances: [], supplierBalances: [], inventoryValue: 0 });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/opening-balances", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "settings.accounting"))) return;

      const company = await storage.getCompany(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      const settings = accountingSettingsOf(company);
      if (settings.openingBalances?.locked) {
        return res.status(409).json({ message: "Opening balances are already locked. Reverse the opening balance journal before reposting." });
      }

      const openingDate = req.body.date ? new Date(req.body.date) : new Date();
      if (Number.isNaN(openingDate.getTime())) {
        return res.status(400).json({ message: "A valid opening balance date is required" });
      }
      await assertOpenAccountingPeriod(companyId, openingDate, "Opening balance posting");

      const validationErrors: string[] = [];
      const accountsById = new Map((await storage.getAccounts(companyId)).map((account: any) => [Number(account.id), account]));
      const lines: any[] = [];
      const trialBalanceLines = Array.isArray(req.body.trialBalanceLines) ? req.body.trialBalanceLines : [];
      trialBalanceLines.forEach((line: any, index: number) => {
        const row = line && typeof line === "object" ? line : {};
        const account = accountsById.get(Number(row.accountId));
        const debit = Number(row.debit || 0);
        const credit = Number(row.credit || 0);
        const label = `Trial balance line ${index + 1}`;
        if (!account) {
          validationErrors.push(`${label}: account ${row.accountId ?? "(missing)"} was not found for this company.`);
          return;
        }
        if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) {
          validationErrors.push(`${label}: debit and credit must be non-negative numbers.`);
          return;
        }
        if (debit <= 0 && credit <= 0) {
          validationErrors.push(`${label}: a debit or credit amount is required.`);
          return;
        }
        if (debit > 0 && credit > 0) {
          validationErrors.push(`${label}: cannot have both debit and credit.`);
          return;
        }
        lines.push({ accountCode: account.code, type: debit > 0 ? "DEBIT" : "CREDIT", amount: debit > 0 ? debit : credit });
      });

      const customerBalances = Array.isArray(req.body.customerBalances) ? req.body.customerBalances : [];
      const supplierBalances = Array.isArray(req.body.supplierBalances) ? req.body.supplierBalances : [];
      customerBalances.forEach((row: any, index: number) => {
        if (!String(row?.name || "").trim()) validationErrors.push(`Customer balance ${index + 1}: name is required.`);
        const amount = Number(row?.amount || 0);
        if (!Number.isFinite(amount) || amount <= 0) validationErrors.push(`Customer balance ${index + 1}: a positive amount is required.`);
      });
      supplierBalances.forEach((row: any, index: number) => {
        if (!String(row?.name || "").trim()) validationErrors.push(`Supplier balance ${index + 1}: name is required.`);
        const amount = Number(row?.amount || 0);
        if (!Number.isFinite(amount) || amount <= 0) validationErrors.push(`Supplier balance ${index + 1}: a positive amount is required.`);
      });
      const inventoryValue = Number(req.body.inventoryValue || 0);
      if (!Number.isFinite(inventoryValue) || inventoryValue < 0) {
        validationErrors.push("Inventory value must be a non-negative number.");
      }
      if (validationErrors.length) {
        return res.status(400).json({ message: "Opening balance validation failed", details: validationErrors });
      }
      const customerTotal = customerBalances.reduce((sum: number, row: any) => sum + Number(row.amount || 0), 0);
      const supplierTotal = supplierBalances.reduce((sum: number, row: any) => sum + Number(row.amount || 0), 0);

      const arAccount = settings.accountsReceivableCode ? await storage.getAccountByCode(companyId, settings.accountsReceivableCode) : await storage.getAccountByCode(companyId, "1100");
      const apAccount = settings.accountsPayableCode ? await storage.getAccountByCode(companyId, settings.accountsPayableCode) : await storage.getAccountByCode(companyId, "2000");
      const inventoryAccount = settings.inventoryAccountCode ? await storage.getAccountByCode(companyId, settings.inventoryAccountCode) : await storage.getAccountByCode(companyId, "1300");

      if (customerTotal > 0) {
        if (!arAccount) throw new Error("Accounts receivable control account is not configured.");
        lines.push({ accountCode: arAccount.code, type: "DEBIT", amount: customerTotal });
      }
      if (supplierTotal > 0) {
        if (!apAccount) throw new Error("Accounts payable control account is not configured.");
        lines.push({ accountCode: apAccount.code, type: "CREDIT", amount: supplierTotal });
      }
      if (inventoryValue > 0) {
        if (!inventoryAccount) throw new Error("Inventory control account is not configured.");
        lines.push({ accountCode: inventoryAccount.code, type: "DEBIT", amount: inventoryValue });
      }

      const totalDebit = lines.filter((line) => line.type === "DEBIT").reduce((sum, line) => sum + Number(line.amount), 0);
      const totalCredit = lines.filter((line) => line.type === "CREDIT").reduce((sum, line) => sum + Number(line.amount), 0);
      const difference = Number((totalDebit - totalCredit).toFixed(2));
      let equityAccount: any = null;
      if (Math.abs(difference) >= 0.01) {
        if (!req.body.openingEquityAccountId) {
          return res.status(400).json({
            message: "openingEquityAccountId is required when opening balances do not balance.",
            details: [`A plug of ${difference.toFixed(2)} must be posted to an explicitly selected equity account.`],
          });
        }
        equityAccount = await storage.getAccountById(companyId, Number(req.body.openingEquityAccountId));
        if (!equityAccount || equityAccount.type !== "EQUITY") {
          return res.status(400).json({
            message: "Invalid openingEquityAccountId",
            details: ["Select an equity account belonging to this company."],
          });
        }
        lines.push({ accountCode: equityAccount.code, type: difference > 0 ? "CREDIT" : "DEBIT", amount: Math.abs(difference) });
      }

      if (lines.length < 2) {
        return res.status(400).json({ message: "Add at least two opening balance lines.", details: [] });
      }

      const result = await db.transaction(async (tx) => {
        const [lockedCompany] = await tx.select().from(companies).where(eq(companies.id, companyId)).for("update");
        const lockedSettings = accountingSettingsOf(lockedCompany);
        if (lockedSettings.openingBalances?.locked) {
          throw Object.assign(new Error("Opening balances are already posted and locked. Reverse the opening journal to make changes."), { statusCode: 409 });
        }

        const entry = await storage.postToLedger(companyId, {
          entryDate: openingDate,
          description: `Opening balances as of ${format(openingDate, "yyyy-MM-dd")}`,
          referenceType: "OPENING_BALANCE",
          referenceId: `OB-${companyId}-${format(openingDate, "yyyyMMdd")}`,
          postingKey: `opening-balance:${companyId}:${format(openingDate, "yyyyMMdd")}`,
          createdBy: req.user?.id,
          deduplicate: true,
          lines,
        }, tx);

        const customerSubledgerDocs: Array<{ customerId: number; customerName: string; invoiceId: number; amount: number }> = [];
        for (const row of customerBalances) {
          const amount = Number(row.amount || 0);
          const name = String(row.name || "").trim();
          if (!name || amount <= 0) continue;

          let [customer] = await tx.select().from(customers).where(and(eq(customers.companyId, companyId), ilike(customers.name, name))).limit(1);
          if (!customer) {
            [customer] = await tx.insert(customers).values({
              companyId,
              name,
              email: row.email || null,
              phone: row.phone || null,
              currency: row.currency || company.currency || "USD",
              notes: "Created from opening balance import",
            }).returning();
          }

          const obIndex = customerSubledgerDocs.length + 1;
          const [invoice] = await tx.insert(invoices).values({
            companyId,
            customerId: customer.id,
            invoiceNumber: `OB-AR-${customer.id}-${entry.id}-${obIndex}`,
            issueDate: openingDate,
            dueDate: row.dueDate ? new Date(row.dueDate) : openingDate,
            subtotal: amount.toFixed(2),
            taxAmount: "0.00",
            total: amount.toFixed(2),
            status: "issued",
            paidAmount: "0.00",
            taxInclusive: false,
            currency: row.currency || customer.currency || company.currency || "USD",
            paymentMethod: "OPENING",
            transactionType: "OpeningBalance",
            notes: `Opening receivable balance imported on ${format(openingDate, "yyyy-MM-dd")}`,
            isFiscalized: false,
            syncedWithFdms: false,
            createdBy: req.user?.id,
          } as any).returning();

          await tx.insert(invoiceItems).values({
            invoiceId: invoice.id,
            description: "Opening receivable balance",
            quantity: "1.00",
            unitPrice: amount.toFixed(2),
            taxRate: "0.00",
            lineTotal: amount.toFixed(2),
          });

          customerSubledgerDocs.push({ customerId: customer.id, customerName: customer.name, invoiceId: invoice.id, amount });
        }

        const supplierSubledgerDocs = [];
        for (const row of supplierBalances) {
          const amount = Number(row.amount || 0);
          const name = String(row.name || "").trim();
          if (!name || amount <= 0) continue;

          let [supplier] = await tx.select().from(suppliers).where(and(eq(suppliers.companyId, companyId), ilike(suppliers.name, name))).limit(1);
          if (!supplier) {
            [supplier] = await tx.insert(suppliers).values({
              companyId,
              name,
              email: row.email || null,
              phone: row.phone || null,
            }).returning();
          }

          const [supplierInvoice] = await tx.insert(supplierInvoices).values({
            companyId,
            supplierId: supplier.id,
            invoiceNumber: `OB-AP-${supplier.id}-${entry.id}`,
            date: openingDate,
            dueDate: row.dueDate ? new Date(row.dueDate) : openingDate,
            totalAmount: amount.toFixed(2),
            taxAmount: "0.00",
            currency: row.currency || company.currency || "USD",
            status: "unpaid",
            paidAmount: "0.00",
            notes: `Opening payable balance imported on ${format(openingDate, "yyyy-MM-dd")}`,
          } as any).returning();

          await tx.insert(supplierInvoiceItems).values({
            supplierInvoiceId: supplierInvoice.id,
            description: "Opening payable balance",
            quantity: "1.0000",
            unitPrice: amount.toFixed(2),
            totalPrice: amount.toFixed(2),
            taxRate: "0.00",
            taxAmount: "0.00",
          });

          supplierSubledgerDocs.push({ supplierId: supplier.id, supplierName: supplier.name, supplierInvoiceId: supplierInvoice.id, amount });
        }

        const nextSettings = {
          ...settings,
          openingBalances: {
            locked: true,
            date: openingDate.toISOString(),
            journalEntryId: entry.id,
            openingEquityAccountId: equityAccount?.id ?? null,
            customerBalances,
            supplierBalances,
            customerSubledgerDocs,
            supplierSubledgerDocs,
            inventoryValue,
            lockedAt: new Date().toISOString(),
            lockedBy: req.user?.id || "system",
          },
        };

        await tx.update(companies).set({ accountingSettings: nextSettings } as any).where(eq(companies.id, companyId));
        return { entry, openingBalances: nextSettings.openingBalances };
      });

      res.json({ success: true, entry: result.entry, openingBalances: result.openingBalances });
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/audit-trail", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const branchId = getBranchId(req);
      const entries = await storage.getJournalEntries(companyId, undefined, undefined, branchId);
      const reversalIds = new Set(entries.filter((entry: any) => entry.referenceType === "REVERSAL").map((entry: any) => String(entry.referenceId)));
      res.json(entries.map((entry: any) => ({
        ...entry,
        sourceDocument: entry.referenceType && entry.referenceId ? `${entry.referenceType} #${entry.referenceId}` : "Manual journal",
        postingDate: entry.entryDate,
        actor: entry.createdBy || "system",
        reversalStatus: entry.referenceType === "REVERSAL" ? "REVERSAL" : reversalIds.has(String(entry.id)) ? "REVERSED" : "ACTIVE",
      })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/journal/:id/reverse", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.journal.reverse"))) return;
      const originalId = Number(req.params.id);
      if (!Number.isInteger(originalId) || originalId <= 0) {
        return res.status(400).json({ message: "Valid journal entry ID is required" });
      }
      const reversalDate = req.body.date ? new Date(req.body.date) : new Date();
      if (Number.isNaN(reversalDate.getTime())) {
        return res.status(400).json({ message: "A valid reversal date is required" });
      }
      await assertOpenAccountingPeriod(companyId, reversalDate, "Journal reversal");

      const [original] = await db.select().from(journalEntries).where(and(eq(journalEntries.id, originalId), eq(journalEntries.companyId, companyId)));
      if (!original) return res.status(404).json({ message: "Journal entry not found" });
      if (["PURCHASE_RETURN_REVERSAL","PurchaseReturn","SupplierInvoice"].includes(original.referenceType||""))
        return res.status(409).json({message:"Reverse through the source document so payables and stock remain synchronized"});
      if (original.referenceType === "REVERSAL") return res.status(400).json({ message: "Reversal journals cannot be reversed again." });
      if (original.status !== "POSTED") {
        return res.status(400).json({ message: `Only POSTED journal entries can be reversed (current status: ${original.status}).` });
      }

      const company = await storage.getCompany(companyId);
      const settings = accountingSettingsOf(company);
      const isOpeningBalanceReversal = settings.openingBalances?.journalEntryId === originalId;
      const reversalPostingKey = `reversal:${companyId}:${originalId}`;

      // Lock the original journal while checking and posting, so two concurrent
      // reversals of the same entry cannot both pass the already-reversed check.
      // Opening-balance subledger cancellation and the settings unlock are in this
      // same transaction: a failed posting must not leave them half-reversed.
      const reversal = await db.transaction(async (tx) => {
        await tx.select({ id: journalEntries.id })
          .from(journalEntries)
          .where(and(eq(journalEntries.id, originalId), eq(journalEntries.companyId, companyId)))
          .for("update");

        const alreadyReversed = await tx.select({ id: journalEntries.id })
          .from(journalEntries)
          .where(and(
            eq(journalEntries.companyId, companyId),
            eq(journalEntries.referenceType, "REVERSAL"),
            eq(journalEntries.referenceId, String(originalId)),
          ))
          .limit(1);
        if (alreadyReversed.length) {
          throw Object.assign(new Error("This journal has already been reversed."), { statusCode: 409 });
        }

        const originalLines = await tx.select({
          accountCode: accounts.code,
          type: ledgerEntries.type,
          amount: ledgerEntries.amount,
          baseAmount: ledgerEntries.baseAmount,
          currency: ledgerEntries.currency,
          exchangeRate: ledgerEntries.exchangeRate,
          memo: ledgerEntries.memo,
          branchId: ledgerEntries.branchId,
          departmentId: ledgerEntries.departmentId,
          costCenterId: ledgerEntries.costCenterId,
          segmentId: ledgerEntries.segmentId,
          vatTypeId: ledgerEntries.vatTypeId,
          vatAmount: ledgerEntries.vatAmount,
        })
          .from(ledgerEntries)
          .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
          .where(eq(ledgerEntries.journalEntryId, originalId));

        const firstLine = originalLines[0];
        const posted = await storage.postToLedger(companyId, {
          entryDate: reversalDate,
          description: req.body.reason || `Reversal of journal ${originalId}: ${original.description}`,
          referenceType: "REVERSAL",
          referenceId: String(originalId),
          branchId: original.branchId ?? undefined,
          currency: firstLine?.currency || "USD",
          exchangeRate: firstLine?.exchangeRate != null ? Number(firstLine.exchangeRate) : 1,
          postingKey: reversalPostingKey,
          createdBy: req.user?.id,
          deduplicate: true,
          lines: originalLines.map((line: any) => ({
            accountCode: line.accountCode,
            type: line.type === "DEBIT" ? "CREDIT" : "DEBIT",
            amount: Number(line.amount),
            baseAmount: line.baseAmount != null ? Number(line.baseAmount) : undefined,
            currency: line.currency || "USD",
            exchangeRate: line.exchangeRate != null ? Number(line.exchangeRate) : 1,
            memo: line.memo ?? undefined,
            branchId: line.branchId ?? undefined,
            departmentId: line.departmentId ?? undefined,
            costCenterId: line.costCenterId ?? undefined,
            segmentId: line.segmentId ?? undefined,
            vatTypeId: line.vatTypeId ?? undefined,
            vatAmount: line.vatAmount != null ? Number(line.vatAmount) : undefined,
          })),
        }, tx);

        await tx.update(journalEntries)
          .set({ status: "REVERSED" })
          .where(and(eq(journalEntries.id, originalId), eq(journalEntries.companyId, companyId)));
        await tx.update(journalEntries)
          .set({ reversalOfJournalEntryId: originalId })
          .where(and(eq(journalEntries.id, posted.id), eq(journalEntries.companyId, companyId)));

        if (isOpeningBalanceReversal) {
          const customerDocIds = (settings.openingBalances.customerSubledgerDocs || []).map((doc: any) => Number(doc.invoiceId)).filter(Boolean);
          const supplierDocIds = (settings.openingBalances.supplierSubledgerDocs || []).map((doc: any) => Number(doc.supplierInvoiceId)).filter(Boolean);
          if (customerDocIds.length) {
            await tx.update(invoices)
              .set({ status: "cancelled", notes: "Cancelled by opening balance reversal" } as any)
              .where(and(eq(invoices.companyId, companyId), inArray(invoices.id, customerDocIds)));
          }
          if (supplierDocIds.length) {
            await tx.update(supplierInvoices)
              .set({ status: "cancelled", notes: "Cancelled by opening balance reversal" } as any)
              .where(and(eq(supplierInvoices.companyId, companyId), inArray(supplierInvoices.id, supplierDocIds)));
          }
          await tx.update(companies).set({
            accountingSettings: {
              ...settings,
              openingBalances: {
                ...settings.openingBalances,
                locked: false,
                reversedAt: new Date().toISOString(),
                reversalJournalEntryId: posted.id,
              },
            },
          } as any).where(eq(companies.id, companyId));
        }

        return posted;
      });

      res.json({ success: true, reversal });
    } catch (err: any) {
      res.status(err?.statusCode ?? 400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reports/profit-and-loss", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;

      const range = parseOptionalRange(req.query, { startKey: "from", endKey: "to" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const branchId = getBranchId(req) ?? (req.query.branchId ? Number(req.query.branchId) : undefined);
      if (branchId !== undefined && (!Number.isInteger(branchId) || branchId <= 0)) return res.status(400).json({ message: "Invalid branch" });
      const costCenterId = await getCostCenterId(req, companyId);

      const filters: any[] = [
        bookCompany(journalEntries, companyId),
        inArray(journalEntries.status, ["POSTED", "REVERSED"]),
        // Exclude automated year-end P&L closing sweeps so closed fiscal years show real P&L performance.
        sql`NOT (coalesce(${journalEntries.referenceType}, '') = 'SYSTEM' AND coalesce(${journalEntries.referenceId}, '') = 'YEC-SWEEP')`,
        inArray(accounts.type, ["REVENUE", "EXPENSE"]),
      ];
      if (startDate) filters.push(gte(journalEntries.entryDate, startDate));
      if (endDate) filters.push(lte(journalEntries.entryDate, endDate));
      if (branchId) filters.push(or(eq(ledgerEntries.branchId, branchId), eq(journalEntries.branchId, branchId)));
      if (costCenterId) filters.push(eq(ledgerEntries.costCenterId, costCenterId));

      const rows = await db
        .select({
          accountId: accounts.id,
          accountCode: accounts.code,
          accountName: accounts.name,
          accountType: accounts.type,
          accountCategory: accounts.category,
          debit: sql<number>`sum(case when ${ledgerEntries.type} = 'DEBIT' then coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) else 0 end)`,
          credit: sql<number>`sum(case when ${ledgerEntries.type} = 'CREDIT' then coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) else 0 end)`,
        })
        .from(ledgerEntries)
        .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
        .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
        .where(and(...filters))
        .groupBy(accounts.id, accounts.code, accounts.name, accounts.type, accounts.category)
        .orderBy(accounts.code);

      const lines = rows.map((row) => {
        const debit = Number(row.debit || 0);
        const credit = Number(row.credit || 0);
        const amount = row.accountType === "REVENUE" ? credit - debit : debit - credit;
        return {
          accountId: row.accountId,
          code: row.accountCode,
          name: row.accountName,
          type: row.accountType,
          category: row.accountCategory || (row.accountType === "REVENUE" ? "Revenue" : "Operating Expenses"),
          debit,
          credit,
          amount,
        };
      }).filter((line) => Math.abs(line.amount) >= 0.005);

      const revenue = lines.filter((line) => line.type === "REVENUE" && line.category !== "Other Income");
      const otherIncome = lines.filter((line) => line.type === "REVENUE" && line.category === "Other Income");
      const costOfSales = lines.filter((line) => line.type === "EXPENSE" && line.category === "Cost of Sales");
      const operatingExpenses = lines.filter((line) => line.type === "EXPENSE" && !["Cost of Sales", "Finance Costs", "Other Expenses"].includes(line.category));
      const financeCosts = lines.filter((line) => line.type === "EXPENSE" && line.category === "Finance Costs");
      const otherExpenses = lines.filter((line) => line.type === "EXPENSE" && line.category === "Other Expenses");

      const total = (items: Array<{ amount: number }>) => items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
      const totalRevenue = total(revenue);
      const totalOtherIncome = total(otherIncome);
      const totalCostOfSales = total(costOfSales);
      const totalOperatingExpenses = total(operatingExpenses);
      const totalFinanceCosts = total(financeCosts);
      const totalOtherExpenses = total(otherExpenses);
      const grossProfit = totalRevenue - totalCostOfSales;
      const netProfit = grossProfit + totalOtherIncome - totalOperatingExpenses - totalFinanceCosts - totalOtherExpenses;

      if (req.query.export === "xlsx") {
        const base = baseCurrencyOf(await storage.getCompany(companyId));
        const currency = String(req.query.currency || base).trim().toUpperCase();
        const rate = await documentRate(db, companyId, currency);
        const money = (amount: number) => Number((amount * rate).toFixed(2));
        const book = XLSX.utils.book_new();
        const summary = [
          ["Revenue", totalRevenue], ["Cost of sales", totalCostOfSales], ["Gross profit", grossProfit],
          ["Other income", totalOtherIncome], ["Operating expenses", totalOperatingExpenses],
          ["Finance costs", totalFinanceCosts], ["Other expenses", totalOtherExpenses], ["Net profit", netProfit],
        ].map(([label, value]) => ({ Category: label, Amount: money(Number(value)), Currency: currency, Base: base, Rate: rate }));
        XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(summary), "Profit and Loss");
        XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(lines.map(line => ({
          Code: line.code, Account: line.name, Category: line.category, Amount: money(line.amount), Currency: currency
        }))), "Accounts");
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", "attachment; filename=profit-and-loss.xlsx");
        return res.send(XLSX.write(book, { type: "buffer", bookType: "xlsx" }));
      }
      res.json({
        startDate,
        endDate,
        branchId: branchId || null,
        costCenterId: costCenterId || null,
        sections: {
          revenue,
          costOfSales,
          otherIncome,
          operatingExpenses,
          financeCosts,
          otherExpenses,
        },
        totals: {
          revenue: totalRevenue,
          costOfSales: totalCostOfSales,
          grossProfit,
          otherIncome: totalOtherIncome,
          operatingExpenses: totalOperatingExpenses,
          financeCosts: totalFinanceCosts,
          otherExpenses: totalOtherExpenses,
          netProfit,
        },
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reports/cash-flow", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      
      const range = parseOptionalRange(req.query, { startKey: "from", endKey: "to" });
      if (!range.ok) return res.status(400).json({ message: range.message });
      const { start: startDate, end: endDate } = range;
      const branchId = getBranchId(req);
      const costCenterId = await getCostCenterId(req, companyId);

      // Build filters for journal entries in the period
      const jeFilters: any[] = [
        bookCompany(journalEntries, companyId),
        inArray(journalEntries.status, ["POSTED", "REVERSED"]),
      ];
      if (startDate) jeFilters.push(gte(journalEntries.entryDate, startDate));
      if (endDate) jeFilters.push(lte(journalEntries.entryDate, endDate));
      if (branchId) jeFilters.push(or(eq(ledgerEntries.branchId, branchId), eq(journalEntries.branchId, branchId)));
      if (costCenterId) jeFilters.push(eq(ledgerEntries.costCenterId, costCenterId));

      // Query cash/bank (10xx) movements in base currency
      const rows = await db
        .select({
          journalEntryId: journalEntries.id,
          accountId: accounts.id,
          accountCode: accounts.code,
          accountName: accounts.name,
          accountType: accounts.type,
          cashFlowCategory: accounts.cashFlowCategory,
          entryDate: journalEntries.entryDate,
          description: journalEntries.description,
          referenceType: journalEntries.referenceType,
          referenceId: journalEntries.referenceId,
          ledgerType: ledgerEntries.type,
          amount: sql<string>`coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount})`,
        })
        .from(ledgerEntries)
        .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
        .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
        .where(and(
          ...jeFilters,
          eq(accounts.type, 'ASSET'),
          like(accounts.code, '10%'),
          or(isNull(journalEntries.referenceType), ne(journalEntries.referenceType, 'TRANSFER')),
        ))
        .orderBy(journalEntries.entryDate);

      // Classify each cash movement by its offsetting (non-10xx) account(s) per IAS 7
      const journalIds = Array.from(new Set(rows.map((r) => r.journalEntryId)));
      const contraCategoryByJournal = new Map<number, string>();
      if (journalIds.length > 0) {
        const contraRows = await db
          .select({
            journalEntryId: ledgerEntries.journalEntryId,
            accountCode: accounts.code,
            accountType: accounts.type,
            accountCategory: accounts.category,
            cashFlowCategory: accounts.cashFlowCategory,
          })
          .from(ledgerEntries)
          .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
          .where(and(
            inArray(ledgerEntries.journalEntryId, journalIds),
            sql`NOT (${accounts.type} = 'ASSET' AND ${accounts.code} LIKE '10%')`,
          ));

        const classifyContra = (c: { accountCode: string; accountType: string; accountCategory: string | null; cashFlowCategory: string | null }): "Investing" | "Financing" | "Operating" => {
          const explicit = String(c.cashFlowCategory || "").toLowerCase();
          if (explicit.includes("invest")) return "Investing";
          if (explicit.includes("financ")) return "Financing";
          const codeNum = parseInt(c.accountCode, 10);
          const catLower = String(c.accountCategory || "").toLowerCase();
          if (c.accountType === "ASSET" && (catLower.includes("non-current") || (Number.isFinite(codeNum) && codeNum >= 1500 && codeNum <= 1999))) {
            return "Investing";
          }
          if (c.accountType === "EQUITY" || (c.accountType === "LIABILITY" && (catLower.includes("non-current") || (Number.isFinite(codeNum) && codeNum >= 2300 && codeNum <= 2999)))) {
            return "Financing";
          }
          return "Operating";
        };

        for (const c of contraRows) {
          const cat = classifyContra(c);
          const existing = contraCategoryByJournal.get(c.journalEntryId);
          // Prefer Investing / Financing over default Operating when a journal has multiple contra lines
          if (!existing || (existing === "Operating" && cat !== "Operating")) {
            contraCategoryByJournal.set(c.journalEntryId, cat);
          }
        }
      }

      // DEBIT on a cash account = cash in, CREDIT = cash out.
      type CfLine = {
        date: Date;
        description: string;
        accountCode: string;
        accountName: string;
        category: string;
        type: 'inflow' | 'outflow';
        amount: number;
        referenceType: string | null;
        referenceId: string | null;
      };

      const operatingInflows: CfLine[] = [];
      const operatingOutflows: CfLine[] = [];
      const investingInflows: CfLine[] = [];
      const investingOutflows: CfLine[] = [];
      const financingInflows: CfLine[] = [];
      const financingOutflows: CfLine[] = [];

      for (const row of rows) {
        const isInflow = row.ledgerType === 'DEBIT';
        const amount = Number(row.amount);
        const resolvedCategory = contraCategoryByJournal.get(row.journalEntryId) || row.cashFlowCategory || 'Operating';
        const cat = resolvedCategory.toLowerCase();
        const line: CfLine = {
          date: row.entryDate,
          description: row.description,
          accountCode: row.accountCode,
          accountName: row.accountName,
          category: resolvedCategory,
          type: isInflow ? 'inflow' : 'outflow',
          amount,
          referenceType: row.referenceType,
          referenceId: row.referenceId,
        };
        if (cat.includes('invest')) {
          isInflow ? investingInflows.push(line) : investingOutflows.push(line);
        } else if (cat.includes('financ')) {
          isInflow ? financingInflows.push(line) : financingOutflows.push(line);
        } else {
          // Operating (default)
          isInflow ? operatingInflows.push(line) : operatingOutflows.push(line);
        }
      }

      const sumAmount = (lines: CfLine[]) => lines.reduce((s, l) => s + l.amount, 0);
      const netOperating = sumAmount(operatingInflows) - sumAmount(operatingOutflows);
      const netInvesting = sumAmount(investingInflows) - sumAmount(investingOutflows);
      const netFinancing = sumAmount(financingInflows) - sumAmount(financingOutflows);
      const netCashFlow = netOperating + netInvesting + netFinancing;

      // Legacy flat format for backward compat with old frontend
      const inflows = [...operatingInflows, ...investingInflows, ...financingInflows];
      const outflows = [...operatingOutflows, ...investingOutflows, ...financingOutflows];

      res.json({
        startDate,
        endDate,
        branchId: branchId || null,
        // Structured IAS 7 format
        operating: { inflows: operatingInflows, outflows: operatingOutflows, net: netOperating },
        investing: { inflows: investingInflows, outflows: investingOutflows, net: netInvesting },
        financing: { inflows: financingInflows, outflows: financingOutflows, net: netFinancing },
        // Flat format for backward compat
        inflows,
        outflows,
        netCashFlow,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // Payment GL audit trail lookup
  app.get("/api/accounting/payments/:paymentId/journal-entry", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;

      const paymentId = Number(req.params.paymentId);
      const [payment] = await db
        .select()
        .from(payments)
        .where(and(eq(payments.id, paymentId), eq(payments.companyId, companyId)));

      if (!payment) return res.status(404).json({ message: "Payment not found" });

      // Try to find the journal entry: first by the stored journalEntryId, then by referenceId fallback
      let je: any = null;
      if ((payment as any).journalEntryId) {
        const [found] = await db
          .select()
          .from(journalEntries)
          .where(and(eq(journalEntries.id, (payment as any).journalEntryId), eq(journalEntries.companyId, companyId)));
        je = found || null;
      }
      if (!je) {
        // Fallback: look up by PAYMENT referenceType + paymentId
        const [found] = await db
          .select()
          .from(journalEntries)
          .where(and(
            eq(journalEntries.companyId, companyId),
            eq(journalEntries.referenceType, 'PAYMENT'),
            eq(journalEntries.referenceId, paymentId.toString())
          ));
        je = found || null;
      }

      if (!je) return res.status(404).json({ message: "No journal entry found for this payment" });

      // Fetch ledger lines
      const lines = await db
        .select({
          id: ledgerEntries.id,
          type: ledgerEntries.type,
          amount: ledgerEntries.amount,
          accountCode: accounts.code,
          accountName: accounts.name,
          accountType: accounts.type,
          branchId: ledgerEntries.branchId,
          memo: ledgerEntries.memo,
        })
        .from(ledgerEntries)
        .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
        .where(eq(ledgerEntries.journalEntryId, je.id));

      res.json({ payment, journalEntry: je, lines });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/fixed-assets", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const assets = await storage.getFixedAssets(companyId);
      res.json(assets);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/fixed-assets/depreciation-runs", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const runs = await storage.getDepreciationRuns(companyId);
      res.json(runs);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/inventory/valuation-snapshots", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const rows = await db
        .select()
        .from(inventoryValuationSnapshots)
        .where(eq(inventoryValuationSnapshots.companyId, companyId))
        .orderBy(desc(inventoryValuationSnapshots.asOfDate));
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/inventory/valuation-snapshots", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.fixedassets"))) return;
      const snapshot = await storage.createInventoryValuationSnapshot(
        companyId,
        req.body.asOfDate ? new Date(req.body.asOfDate) : new Date(),
        req.user?.id,
        req.body.branchId ? Number(req.body.branchId) : undefined
      );
      res.status(201).json(snapshot);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/fixed-assets", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.fixedassets"))) return;

      const body = req.body && typeof req.body === "object" ? req.body : {};
      const name = String(body.name || "").trim();
      const purchaseDate = body.purchaseDate ? new Date(body.purchaseDate) : null;
      const purchasePrice = Number(body.purchasePrice);
      const salvageValue = Number(body.salvageValue ?? 0);
      const usefulLifeYears = Number(body.usefulLifeYears);
      const assetAccountId = Number(body.assetAccountId);
      const depreciationExpenseAccountId = Number(body.depreciationExpenseAccountId);
      const accumulatedDepreciationAccountId = Number(body.accumulatedDepreciationAccountId);

      if (!name) return res.status(400).json({ message: "Asset name is required" });
      if (!purchaseDate || Number.isNaN(purchaseDate.getTime())) {
        return res.status(400).json({ message: "A valid purchaseDate is required" });
      }
      if (!Number.isFinite(purchasePrice) || purchasePrice <= 0) {
        return res.status(400).json({ message: "purchasePrice must be a positive finite number" });
      }
      if (!Number.isFinite(salvageValue) || salvageValue < 0 || salvageValue > purchasePrice) {
        return res.status(400).json({ message: "salvageValue must be between 0 and purchasePrice" });
      }
      if (!Number.isFinite(usefulLifeYears) || usefulLifeYears <= 0) {
        return res.status(400).json({ message: "usefulLifeYears must be greater than zero" });
      }
      if (!Number.isInteger(assetAccountId) || assetAccountId <= 0 ||
          !Number.isInteger(depreciationExpenseAccountId) || depreciationExpenseAccountId <= 0 ||
          !Number.isInteger(accumulatedDepreciationAccountId) || accumulatedDepreciationAccountId <= 0) {
        return res.status(400).json({ message: "Asset, Depreciation Expense, and Accumulated Depreciation accounts are required" });
      }

      const [assetAcc, deprExpAcc, accumDeprAcc] = await Promise.all([
        storage.getAccountById(companyId, assetAccountId),
        storage.getAccountById(companyId, depreciationExpenseAccountId),
        storage.getAccountById(companyId, accumulatedDepreciationAccountId),
      ]);
      if (!assetAcc || !deprExpAcc || !accumDeprAcc) {
        return res.status(400).json({ message: "All fixed asset GL accounts must belong to this company" });
      }

      let branchId: number | null = null;
      if (body.branchId != null && body.branchId !== "") {
        branchId = Number(body.branchId);
        const [b] = await db.select({ id: branches.id }).from(branches)
          .where(and(eq(branches.id, branchId), eq(branches.companyId, companyId))).limit(1);
        if (!b) return res.status(400).json({ message: "Branch not found for this company" });
      }

      const depreciationMethod = ["STRAIGHT_LINE", "DECLINING_BALANCE"].includes(String(body.depreciationMethod || "").toUpperCase())
        ? String(body.depreciationMethod).toUpperCase()
        : "STRAIGHT_LINE";

      const requestId = z.string().uuid().parse(body.requestId);
      const fundingId = Number(body.fundingId);
      if (!Number.isSafeInteger(fundingId) || fundingId <= 0) throw new Error("Funding account required");
      const asset = await storage.createFixedAsset({
        companyId,
        branchId,
        name,
        serialNumber: body.serialNumber ? String(body.serialNumber).trim() : null,
        description: body.description ? String(body.description).trim() : null,
        purchaseDate,
        purchasePrice: purchasePrice.toFixed(2),
        salvageValue: salvageValue.toFixed(2),
        usefulLifeYears: Math.round(usefulLifeYears),
        depreciationMethod,
        assetAccountId,
        depreciationExpenseAccountId,
        accumulatedDepreciationAccountId,
      }, fundingId, req.user.id, requestId);
      res.status(201).json(asset);
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/fixed-assets/depreciate", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.fixedassets"))) return;
      
      const asOfDate = req.body.date ? new Date(req.body.date) : new Date();
      if (Number.isNaN(asOfDate.getTime())) {
        return res.status(400).json({ message: "A valid depreciation date is required" });
      }
      const userId = req.user?.id || 'system';
      
      if (asOfDate > throughEndOfDay(new Date())) return res.status(400).json({message:"Choose today or an earlier depreciation date"});
      const result = await storage.runDepreciation(companyId, asOfDate, userId);
      res.json(result);
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/fixed-assets/:id/dispose", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.fixedassets"))) return;
      
      const assetId = parseInt(req.params.id);
      if (isNaN(assetId)) return res.status(400).json({ message: "Invalid asset ID" });
      if (!(await requireAccountingPermission(req,res,companyId,"accounting.journal.post.direct"))) return;
      res.json(await accountingOps.dispose(companyId,req.user.id,assetId,req.body));
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  // Financial Periods
  app.get("/api/accounting/periods", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const periods = await storage.getFinancialPeriods(companyId);
      res.json(periods);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/periods", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.periods"))) return;
      const role = await storage.getCompanyUserRole((req.user as any)?.id, companyId);
      if (role !== "owner" && role !== "admin" && !(req.user as any)?.isSuperAdmin) {
        return res.status(403).json({ message: "Only owner/admin can create financial periods." });
      }

      const startDate = req.body.startDate ? new Date(req.body.startDate) : null;
      const rawEndDate = req.body.endDate ? new Date(req.body.endDate) : null;
      if (!req.body.name || !startDate || !rawEndDate || Number.isNaN(startDate.getTime()) || Number.isNaN(rawEndDate.getTime())) {
        return res.status(400).json({ message: "Period name, start date, and end date are required" });
      }
      const endDate = throughEndOfDay(rawEndDate);
      const status = String(req.body.status || "OPEN").toUpperCase();
      if (!["OPEN", "CLOSED", "LOCKED"].includes(status)) {
        return res.status(400).json({ message: "Invalid period status. Allowed: OPEN, CLOSED, LOCKED." });
      }
      const actorId = (req.user as any)?.id || null;

      const payload: any = {
        name: String(req.body.name).trim(),
        startDate,
        endDate,
        status,
        companyId,
        ...(status === "CLOSED" ? { closedBy: actorId, closedAt: new Date() } : {}),
        ...(status === "LOCKED" ? { lockedBy: actorId, lockedAt: new Date() } : {}),
      };
      const period = await storage.createFinancialPeriod(payload);
      res.json(period);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.patch("/api/accounting/periods/:id/toggle", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.periods"))) return;
      const role = await storage.getCompanyUserRole((req.user as any)?.id, companyId);
      if (role !== "owner" && role !== "admin" && !(req.user as any)?.isSuperAdmin) {
        return res.status(403).json({ message: "Only owner/admin can update financial periods." });
      }
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) return res.status(400).json({ message: "Invalid period id." });
      const [existing] = await db.select().from(financialPeriods)
        .where(and(eq(financialPeriods.id, id), eq(financialPeriods.companyId, companyId)));
      if (!existing) return res.status(404).json({ message: "Financial period not found for this company." });

      const allowedStatus = new Set(["OPEN", "CLOSED", "LOCKED"]);
      const updates: Record<string, any> = {};
      if (req.body?.status !== undefined) {
        const s = String(req.body.status).toUpperCase();
        if (!allowedStatus.has(s)) return res.status(400).json({ message: "Invalid period status." });
        updates.status = s;
      }
      for (const key of ["apLocked", "arLocked", "inventoryLocked", "glLocked"] as const) {
        if (req.body?.[key] !== undefined) updates[key] = !!req.body[key];
      }
      if (req.body?.reopenJustification !== undefined) {
        updates.reopenJustification = String(req.body.reopenJustification).slice(0, 500);
      }
      const actorId = (req.user as any)?.id || null;
      if (updates.status === "CLOSED") {
        updates.closedBy = actorId;
        updates.closedAt = new Date();
      } else if (updates.status === "LOCKED") {
        updates.lockedBy = actorId;
        updates.lockedAt = new Date();
      } else if (updates.status === "OPEN") {
        updates.closedBy = null;
        updates.closedAt = null;
        updates.lockedBy = null;
        updates.lockedAt = null;
      }
      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ message: "No valid fields to update." });
      }
      if (updates.status === "OPEN" && (existing as any).status !== "OPEN" && !updates.reopenJustification && !(existing as any).reopenJustification) {
        return res.status(400).json({ message: "A justification is required to reopen a closed period." });
      }
      const [period] = await db.update(financialPeriods).set(updates)
        .where(and(eq(financialPeriods.id, id), eq(financialPeriods.companyId, companyId)))
        .returning();
      res.json(period);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/periods/year-end-close", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.periods"))) return;
      const asOfDate = req.body?.asOfDate ? new Date(req.body.asOfDate) : null;
      if (!asOfDate || Number.isNaN(asOfDate.getTime())) {
        return res.status(400).json({ message: "A valid asOfDate is required" });
      }
      await assertOpenAccountingPeriod(companyId, asOfDate, "Year-end close");

      const year = asOfDate.getFullYear();
      const postingKey = `year-end-close:${companyId}:${year}:${format(asOfDate, "yyyy-MM-dd")}`;
      const companyBefore = await storage.getCompany(companyId);
      const settingsBefore = accountingSettingsOf(companyBefore);
      const alreadyClosed = (settingsBefore.yearEndCloses || []).some((row: any) => row?.postingKey === postingKey);
      const [priorSweep] = await db.select({ id: journalEntries.id })
        .from(journalEntries)
        .where(and(
          bookCompany(journalEntries, companyId),
          eq(journalEntries.referenceType, "SYSTEM"),
          eq(journalEntries.referenceId, "YEC-SWEEP"),
          eq(journalEntries.entryDate, asOfDate),
        ))
        .limit(1);
      if (alreadyClosed || priorSweep) {
        return res.json({
          success: true,
          message: "Year-End closing sweep already completed.",
          idempotent: true,
          postingKey,
        });
      }

      await storage.runYearEndClose(companyId, asOfDate);
      await db.transaction(async (tx) => {
        const [comp] = await tx.select().from(companies).where(eq(companies.id, companyId)).for("update");
        const settingsAfter = accountingSettingsOf(comp);
        const existingCloses = settingsAfter.yearEndCloses || [];
        if (!existingCloses.some((row: any) => row?.postingKey === postingKey)) {
          await tx.update(companies).set({
            accountingSettings: {
              ...settingsAfter,
              yearEndCloses: [
                ...existingCloses,
                {
                  postingKey,
                  year,
                  asOfDate: asOfDate.toISOString(),
                  createdAt: new Date().toISOString(),
                  createdBy: req.user?.id || "system",
                },
              ],
            },
          } as any).where(eq(companies.id, companyId));
        }
      });
      res.json({ success: true, message: "Year-End closing sweep completed.", postingKey });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/revaluation", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.periods"))) return;
      
      const { cutOffDate } = req.body;
      if (!cutOffDate) return res.status(400).json({ message: "cutOffDate is required" });

      if (!(await requireAccountingPermission(req,res,companyId,"accounting.journal.post.direct"))) return;
      res.json(await accountingOps.revalue(companyId,req.user.id,req.body));
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  // VAT Return
  app.get("/api/accounting/reports/vat-return", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      
      const { startDate, endDate } = req.query;
      const from = startDate ? new Date(startDate) : undefined;
      const rawTo = endDate ? new Date(endDate) : undefined;
      if ((from && Number.isNaN(from.getTime())) || (rawTo && Number.isNaN(rawTo.getTime()))) {
        return res.status(400).json({ message: "Invalid startDate or endDate" });
      }
      if (from && rawTo && rawTo < from) {
        return res.status(400).json({ message: "endDate cannot be earlier than startDate" });
      }
      const to = rawTo ? throughEndOfDay(rawTo) : undefined;

      const report = await storage.getVatReturn(companyId, from, to);
      res.json(report);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/vat-returns", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      const company = await storage.getCompany(companyId);
      res.json(accountingSettingsOf(company).vatReturns || []);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/vat-returns/draft", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      const startDate = req.body.startDate ? new Date(req.body.startDate) : null;
      const rawEndDate = req.body.endDate ? new Date(req.body.endDate) : null;
      if (!startDate || !rawEndDate || Number.isNaN(startDate.getTime()) || Number.isNaN(rawEndDate.getTime())) {
        return res.status(400).json({ message: "Valid startDate and endDate are required" });
      }
      if (rawEndDate < startDate) {
        return res.status(400).json({ message: "endDate cannot be earlier than startDate" });
      }
      const endDate = throughEndOfDay(rawEndDate);

      const report = await storage.getVatReturn(companyId, startDate, endDate);
      const draftId = `VAT-${companyId}-${format(startDate, "yyyyMMdd")}-${format(endDate, "yyyyMMdd")}`;

      const draft = await db.transaction(async (tx) => {
        const [company] = await tx.select().from(companies).where(eq(companies.id, companyId)).for("update");
        if (!company) throw Object.assign(new Error("Company not found"), { statusCode: 404 });
        const settings = accountingSettingsOf(company);
        const existing = (settings.vatReturns || []).find((row: any) => row.id === draftId);
        if (existing?.status === "SUBMITTED") {
          throw Object.assign(new Error("A submitted VAT return already exists for this period."), { statusCode: 409 });
        }
        const nextDraft = {
          id: draftId,
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          status: "DRAFT",
          snapshot: report,
          reviewedAt: null,
          submittedAt: null,
          createdAt: new Date().toISOString(),
          createdBy: req.user?.id || "system",
        };
        const vatReturns = [...(settings.vatReturns || []).filter((row: any) => row.id !== nextDraft.id), nextDraft];
        await tx.update(companies).set({ accountingSettings: { ...settings, vatReturns } } as any).where(eq(companies.id, companyId));
        return nextDraft;
      });
      res.status(201).json(draft);
    } catch (err: any) {
      res.status(err?.statusCode ?? 400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/vat-returns/:id/review", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      const updated = await db.transaction(async (tx) => {
        const [company] = await tx.select().from(companies).where(eq(companies.id, companyId)).for("update");
        if (!company) throw Object.assign(new Error("Company not found"), { statusCode: 404 });
        const settings = accountingSettingsOf(company);
        const target = (settings.vatReturns || []).find((row: any) => row.id === req.params.id);
        if (!target) throw Object.assign(new Error("VAT return draft not found"), { statusCode: 404 });
        if (target.status !== "DRAFT") {
          throw Object.assign(new Error(`Only DRAFT VAT returns can be reviewed (current status: ${target.status}).`), { statusCode: 409 });
        }
        const next = {
          ...target,
          status: "REVIEWED",
          reviewedAt: new Date().toISOString(),
          reviewedBy: req.user?.id || "system",
        };
        const vatReturns = (settings.vatReturns || []).map((row: any) => row.id === req.params.id ? next : row);
        await tx.update(companies).set({ accountingSettings: { ...settings, vatReturns } } as any).where(eq(companies.id, companyId));
        return next;
      });
      res.json(updated);
    } catch (err: any) {
      res.status(err?.statusCode ?? 400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/vat-returns/:id/submit", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      const submitted = await db.transaction(async (tx) => {
        const [company] = await tx.select().from(companies).where(eq(companies.id, companyId)).for("update");
        if (!company) throw Object.assign(new Error("Company not found"), { statusCode: 404 });
        const settings = accountingSettingsOf(company);
        const target = (settings.vatReturns || []).find((row: any) => row.id === req.params.id);
        if (!target) throw Object.assign(new Error("VAT return not found"), { statusCode: 404 });
        if (target.status !== "REVIEWED") {
          throw Object.assign(new Error(`Only REVIEWED VAT returns can be submitted (current status: ${target.status}).`), { statusCode: 409 });
        }
        const next = {
          ...target,
          status: "SUBMITTED",
          submittedAt: new Date().toISOString(),
          submittedBy: req.user?.id || "system",
          submissionReference: req.body.submissionReference || null,
          submittedSnapshot: target.snapshot,
        };
        const vatReturns = (settings.vatReturns || []).map((row: any) => row.id === req.params.id ? next : row);
        await tx.update(companies).set({ accountingSettings: { ...settings, vatReturns } } as any).where(eq(companies.id, companyId));
        return next;
      });
      res.json(submitted);
    } catch (err: any) {
      res.status(err?.statusCode ?? 400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/wht/rates", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      const rows = await db
        .select()
        .from(withholdingTaxRates)
        .where(or(isNull(withholdingTaxRates.companyId), eq(withholdingTaxRates.companyId, companyId)))
        .orderBy(withholdingTaxRates.code);
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/wht/rates", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      const code = String(req.body.code || "").trim();
      const name = String(req.body.name || "").trim();
      const parsedRate = Number(req.body.rate);
      if (!code || !name) return res.status(400).json({ message: "WHT rate code and name are required" });
      if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 100) {
        return res.status(400).json({ message: "WHT rate must be a finite percentage between 0 and 100" });
      }
      const [row] = await db.insert(withholdingTaxRates).values({
        companyId,
        code,
        name,
        rate: parsedRate.toFixed(2),
        category: String(req.body.category || "CONTRACT").trim().toUpperCase(),
        effectiveFrom: req.body.effectiveFrom || format(new Date(), "yyyy-MM-dd"),
        effectiveTo: req.body.effectiveTo || null,
        isActive: req.body.isActive ?? true,
      }).returning();
      res.status(201).json(row);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/wht/certificates", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      const rows = await db
        .select({
          certificate: withholdingTaxCertificates,
          supplierName: suppliers.name,
          invoiceNumber: supplierInvoices.invoiceNumber,
        })
        .from(withholdingTaxCertificates)
        .leftJoin(suppliers, eq(withholdingTaxCertificates.supplierId, suppliers.id))
        .leftJoin(supplierInvoices, eq(withholdingTaxCertificates.supplierInvoiceId, supplierInvoices.id))
        .where(eq(withholdingTaxCertificates.companyId, companyId))
        .orderBy(desc(withholdingTaxCertificates.createdAt));
      res.json(rows.map((row: any) => ({ ...row.certificate, supplierName: row.supplierName, invoiceNumber: row.invoiceNumber })));
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/accounting/wht/certificates/:id/remit", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      const certificateId = Number(req.params.id);
      if (!Number.isInteger(certificateId)) return res.status(400).json({ message: "Invalid WHT certificate id" });
      const [existing] = await db.select({ id: withholdingTaxCertificates.id, status: withholdingTaxCertificates.status })
        .from(withholdingTaxCertificates)
        .where(and(eq(withholdingTaxCertificates.id, certificateId), eq(withholdingTaxCertificates.companyId, companyId)))
        .limit(1);
      if (!existing) return res.status(404).json({ message: "WHT certificate not found" });
      if (existing.status !== "ISSUED") {
        return res.status(409).json({ message: `Only ISSUED WHT certificates can be remitted (current status: ${existing.status}).` });
      }
      const [row] = await db
        .update(withholdingTaxCertificates)
        .set({
          status: "REMITTED",
          remittanceReference: req.body.remittanceReference || null,
          remittedAt: new Date(),
        })
        .where(and(
          eq(withholdingTaxCertificates.id, certificateId),
          eq(withholdingTaxCertificates.companyId, companyId),
          eq(withholdingTaxCertificates.status, "ISSUED"),
        ))
        .returning();
      if (!row) return res.status(409).json({ message: "WHT certificate status changed; reload and retry." });
      res.json(row);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  const accountingEntityRoutes = [
    { path: "approval-requests", table: approvalRequests, order: approvalRequests.createdAt, readPermission: "approvals.view", writePermission: "approvals.action" },
    { path: "tax-obligations", table: taxObligations, order: taxObligations.dueDate, readPermission: "reports.tax", writePermission: "reports.tax" },
    { path: "mobile-money", table: mobileMoneyTransactions, order: mobileMoneyTransactions.createdAt, readPermission: "accounting.view", writePermission: "accounting.receipts" },
    { path: "provisions", table: provisions, order: provisions.createdAt, readPermission: "accounting.view", writePermission: "accounting.journal.create" },
    { path: "revenue-contracts", table: revenueContracts, order: revenueContracts.createdAt, readPermission: "accounting.view", writePermission: "settings.accounting" },
  ] as const;

  // Reads remain table-driven, but every entity now carries an explicit permission.
  for (const entityRoute of accountingEntityRoutes) {
    app.get(`/api/accounting/${entityRoute.path}`, requireAuth, async (req: any, res: any) => {
      try {
        const companyId = await resolveAccountingCompanyId(req);
        if (!companyId) return res.status(401).json({ message: "No company profile selected" });
        if (!(await requireAccountingPermission(req, res, companyId, entityRoute.readPermission))) return;
        const rows = await db
          .select()
          .from(entityRoute.table as any)
          .where(eq((entityRoute.table as any).companyId, companyId))
          .orderBy(desc(entityRoute.order as any));
        res.json(rows);
      } catch (err: any) {
        res.status(500).json({ message: err.message });
      }
    });
  }

  const requireEntityString = (value: any, field: string): string => {
    const text = String(value ?? "").trim();
    if (!text) throw new Error(`${field} is required`);
    return text;
  };
  const requireEntityDate = (value: any, field: string): Date => {
    if (!value) throw new Error(`${field} is required`);
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw new Error(`${field} must be a valid date`);
    return parsed;
  };
  const requireEntityAmount = (value: any, field: string, allowZero = true): string => {
    const amount = Number(value ?? 0);
    if (!Number.isFinite(amount) || amount < 0 || (!allowZero && amount <= 0)) {
      throw new Error(`${field} must be a non-negative number`);
    }
    return amount.toFixed(2);
  };

  // Legacy accounting entry point. It must use the same trusted approval path
  // as /api/companies/:companyId/approvals: validated type, request permission,
  // server-derived amount and no caller-controlled workflow state.
  app.post("/api/accounting/approval-requests", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "approvals.action"))) return;
      const requestedBy = req.user?.id;
      if (!requestedBy) throw new Error("An authenticated user is required");

      const body = z.object({
        type: z.enum(Object.values(APPROVAL_TYPES) as [ApprovalType, ...ApprovalType[]]),
        title: z.string().trim().min(3),
        description: z.string().trim().optional(),
        payload: z.record(z.unknown()),
        referenceType: z.string().trim().optional(),
        referenceId: z.string().trim().optional(),
      }).parse(req.body);

      const requestPerm = REQUEST_ACTION_PERMISSION[body.type];
      if (requestPerm && !(await requireAccountingPermission(req, res, companyId, requestPerm))) return;

      const derivedAmount = deriveApprovalAmount(body.type, body.payload);
      const access = await resolveActionAccess(
        requestedBy,
        companyId,
        body.type,
        Boolean(req.user?.isSuperAdmin),
        { amount: derivedAmount },
      );
      if (!access.allowed) {
        return res.status(403).json({ message: "You do not have permission to submit this approval" });
      }

      const trustedPayload = { ...body.payload };
      delete trustedPayload.__approvalAmount;
      if (derivedAmount != null) trustedPayload.__approvalAmount = derivedAmount;

      const row = await createApprovalRequest({
        companyId,
        type: body.type,
        title: body.title,
        description: body.description,
        payload: trustedPayload,
        referenceType: body.referenceType,
        referenceId: body.referenceId,
        requestedBy,
      });
      res.status(201).json(row);
    } catch (err: any) {
      res.status(err.statusCode || 400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/tax-obligations", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "reports.tax"))) return;
      if (req.body?.snapshot != null && (typeof req.body.snapshot !== "object" || Array.isArray(req.body.snapshot))) {
        throw new Error("snapshot must be an object");
      }
      const inserted: any = await db.insert(taxObligations).values({
        companyId,
        taxType: requireEntityString(req.body.taxType, "taxType").toUpperCase(),
        periodStart: requireEntityDate(req.body.periodStart, "periodStart"),
        periodEnd: requireEntityDate(req.body.periodEnd, "periodEnd"),
        dueDate: requireEntityDate(req.body.dueDate, "dueDate"),
        amountDue: requireEntityAmount(req.body.amountDue, "amountDue"),
        amountPaid: "0.00",
        status: "OPEN",
        reference: req.body.reference != null ? String(req.body.reference) : null,
        snapshot: req.body.snapshot ?? null,
        submittedAt: null,
        paidAt: null,
        createdAt: new Date(),
      } as any).returning();
      const row = Array.isArray(inserted) ? inserted[0] : inserted?.rows?.[0];
      res.status(201).json(row);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/mobile-money", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.receipts"))) return;
      if (req.body?.rawPayload != null && (typeof req.body.rawPayload !== "object" || Array.isArray(req.body.rawPayload))) {
        throw new Error("rawPayload must be an object");
      }
      const inserted: any = await db.insert(mobileMoneyTransactions).values({
        companyId,
        network: requireEntityString(req.body.network, "network").toUpperCase(),
        reference: requireEntityString(req.body.reference, "reference"),
        amount: requireEntityAmount(req.body.amount, "amount", false),
        currency: req.body.currency ? String(req.body.currency).toUpperCase() : "USD",
        status: "PENDING",
        paymentId: null,
        cashbookEntryId: null,
        rawPayload: req.body.rawPayload ?? null,
        signatureHash: req.body.signatureHash != null ? String(req.body.signatureHash) : null,
        confirmedAt: null,
        reconciledAt: null,
        reversedAt: null,
        createdAt: new Date(),
      } as any).returning();
      const row = Array.isArray(inserted) ? inserted[0] : inserted?.rows?.[0];
      res.status(201).json(row);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/provisions", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.journal.create"))) return;
      const inserted: any = await db.insert(provisions).values({
        companyId,
        type: requireEntityString(req.body.type, "type").toUpperCase(),
        description: requireEntityString(req.body.description, "description"),
        openingBalance: requireEntityAmount(req.body.openingBalance, "openingBalance"),
        additions: requireEntityAmount(req.body.additions, "additions"),
        reversals: requireEntityAmount(req.body.reversals, "reversals"),
        utilisation: requireEntityAmount(req.body.utilisation, "utilisation"),
        closingBalance: requireEntityAmount(req.body.closingBalance, "closingBalance"),
        probability: req.body.probability ? String(req.body.probability).toUpperCase() : "PROBABLE",
        status: "ACTIVE",
        journalEntryId: null,
        createdAt: new Date(),
      } as any).returning();
      const row = Array.isArray(inserted) ? inserted[0] : inserted?.rows?.[0];
      res.status(201).json(row);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/revenue-contracts", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "settings.accounting"))) return;
      const customerId = req.body.customerId != null ? Number(req.body.customerId) : null;
      if (customerId != null) {
        if (!Number.isInteger(customerId)) throw new Error("customerId must be a valid customer");
        const [customer] = await db.select({ id: customers.id }).from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)))
          .limit(1);
        if (!customer) throw new Error("customerId was not found for this company");
      }
      const recognitionMethod = req.body.recognitionMethod ? String(req.body.recognitionMethod).toUpperCase() : "POINT_IN_TIME";
      if (!["POINT_IN_TIME", "OVER_TIME"].includes(recognitionMethod)) {
        throw new Error("recognitionMethod must be POINT_IN_TIME or OVER_TIME");
      }
      const obligations = Array.isArray(req.body.obligations)
        ? req.body.obligations.map((item: any) => ({
            name: requireEntityString(item?.name, "obligation name"),
            amount: Number(requireEntityAmount(item?.amount, "obligation amount", false)),
            status: item?.status != null ? String(item.status) : undefined,
          }))
        : [];
      const inserted: any = await db.insert(revenueContracts).values({
        companyId,
        customerId,
        contractNumber: requireEntityString(req.body.contractNumber, "contractNumber"),
        description: req.body.description != null ? String(req.body.description) : null,
        totalValue: requireEntityAmount(req.body.totalValue, "totalValue", false),
        currency: req.body.currency ? String(req.body.currency).toUpperCase() : "USD",
        recognitionMethod,
        deferredRevenue: "0.00",
        recognizedRevenue: "0.00",
        obligations,
        status: "ACTIVE",
        createdAt: new Date(),
      } as any).returning();
      const row = Array.isArray(inserted) ? inserted[0] : inserted?.rows?.[0];
      res.status(201).json(row);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  // Debtor/Creditor Analysis
  app.get("/api/accounting/reports/debtors/:id", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) return res.status(400).json({ message: "Invalid customer ID" });
      const analysis = await storage.getDebtorAnalysis(companyId, customerId, req.query.currency);
      res.json(analysis);
    } catch (err: any) {
      const status = /not found/i.test(String(err?.message)) ? 404 : (err?.statusCode || 500);
      res.status(status).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reports/creditors/:id", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const supplierId = Number(req.params.id);
      if (!Number.isInteger(supplierId) || supplierId <= 0) return res.status(400).json({ message: "Invalid supplier ID" });
      const analysis = await storage.getCreditorAnalysis(companyId, supplierId, req.query.currency);
      res.json(analysis);
    } catch (err: any) {
      const status = /not found/i.test(String(err?.message)) ? 404 : (err?.statusCode || 500);
      res.status(status).json({ message: err.message });
    }
  });

  // Bank Reconciliation
  app.post("/api/accounting/reconciliation/statements", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.cashbook"))) return;
      
      const { statementDate, closingBalance, accountId, lines } = req.body;
      const parsedStatementDate = statementDate ? new Date(statementDate) : null;
      if (!parsedStatementDate || Number.isNaN(parsedStatementDate.getTime())) {
        return res.status(400).json({ message: "A valid statementDate is required" });
      }
      const parsedClosingBalance = Number(closingBalance);
      if (!Number.isFinite(parsedClosingBalance)) {
        return res.status(400).json({ message: "A valid closingBalance is required" });
      }
      if (!Array.isArray(lines)) return res.status(400).json({ message: "lines must be an array" });
      // A statement has to be filed against one of this company's own bank accounts,
      // otherwise it would sit there waiting to be matched against money it cannot see.
      const bankAccount = await storage.getAccountById(companyId, Number(accountId));
      if (!bankAccount) return res.status(400).json({ message: "Bank account not found for this company" });
      await assertOpenAccountingPeriod(companyId, parsedStatementDate, "Bank statement import");

      const statementLines: any[] = [];
      const lineErrors: string[] = [];
      sanitizeBankStatementLines(lines).forEach((line: any, index: number) => {
        const label = `Bank statement line ${index + 1}`;
        const date = line.date ? new Date(line.date) : null;
        if (!date || Number.isNaN(date.getTime())) {
          lineErrors.push(`${label}: a valid date is required.`);
          return;
        }
        const description = String(line.description || "").trim();
        if (!description) {
          lineErrors.push(`${label}: a description is required.`);
          return;
        }
        const amount = Number(line.amount);
        if (!Number.isFinite(amount) || amount === 0) {
          lineErrors.push(`${label}: a non-zero amount is required.`);
          return;
        }
        statementLines.push({ date, description, amount: amount.toFixed(2) });
      });
      if (lineErrors.length) {
        return res.status(400).json({ message: "Bank statement validation failed", details: lineErrors });
      }

      const currency = String(req.body.currency || "").trim().toUpperCase();
      if (!/^[A-Z]{3,5}$/.test(currency)) return res.status(400).json({ message: "Select the bank statement currency" });
      const stmt = await storage.uploadBankStatement({
        currency,
        companyId,
        accountId: Number(accountId),
        statementDate: parsedStatementDate,
        closingBalance: parsedClosingBalance.toFixed(2),
      }, statementLines as any);
      
      res.json(stmt);
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reconciliation/statements", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const { accountId } = req.query;
      let parsedAccountId: number | undefined;
      if (accountId !== undefined && accountId !== "") {
        parsedAccountId = Number(accountId);
        if (!Number.isInteger(parsedAccountId) || parsedAccountId <= 0) {
          return res.status(400).json({ message: "Invalid accountId" });
        }
      }
      const stmts = await storage.getBankStatements(companyId, parsedAccountId);
      res.json(stmts);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reconciliation/statements/:id/lines", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const statementId = Number(req.params.id);
      if (!Number.isInteger(statementId) || statementId <= 0) {
        return res.status(400).json({ message: "Invalid bank statement ID" });
      }
      const lines = await storage.getBankStatementLines(companyId, statementId);
      res.json(lines);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/accounting/reconciliation/ledger", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.view"))) return;
      const accountId = Number(req.query.accountId);
      if (!Number.isInteger(accountId) || accountId <= 0) {
        return res.status(400).json({ message: "Valid accountId is required" });
      }
      const entries = await storage.getUnreconciledLedger(companyId, accountId);
      res.json(entries);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  // A statement line has no company column of its own; ownership is only provable
  // through its statement. Resolved here so each route that accepts a line ID checks
  // the same thing rather than remembering to.
  const bankStatementLineOf = async (companyId: number, lineId: number) => {
    const rows = await db
      .select({ line: bankStatementLines })
      .from(bankStatementLines)
      .innerJoin(bankStatements, eq(bankStatementLines.statementId, bankStatements.id))
      .where(and(eq(bankStatementLines.id, lineId), eq(bankStatements.companyId, companyId)))
      .limit(1);
    return rows[0]?.line ?? null;
  };

  app.post("/api/accounting/reconciliation/match", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.cashbook"))) return;
      const { lineId, ledgerEntryId } = req.body;
      if (!Number.isInteger(Number(lineId)) || !Number.isInteger(Number(ledgerEntryId)) || Number(ledgerEntryId) <= 0) {
        return res.status(400).json({ message: "Valid lineId and ledgerEntryId are required" });
      }
      const line = await bankStatementLineOf(companyId, Number(lineId));
      if (!line) return res.status(404).json({ message: "Bank statement line not found for this company" });
      await assertOpenAccountingPeriod(companyId, line.date || new Date(), "Bank reconciliation");
      await storage.reconcileBankLine(companyId, Number(lineId), Number(ledgerEntryId));
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/reconciliation/create-match", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.cashbook"))) return;
      const { statementLineId } = req.body;
      if (!Number.isInteger(Number(statementLineId))) {
        return res.status(400).json({ message: "A valid statementLineId is required" });
      }
      const line = await bankStatementLineOf(companyId, Number(statementLineId));
      if (!line) return res.status(404).json({ message: "Bank statement line not found for this company" });
      await assertOpenAccountingPeriod(companyId, line.date || new Date(), "Bank reconciliation entry");
      if (!(await requireAccountingPermission(req,res,companyId,"accounting.journal.post.direct"))) return;
      res.json(await accountingOps.matchBank(companyId,req.user.id,req.body));
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });
  app.post("/api/accounting/reconciliation/statements/:id/currency", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(403).json({ message: "Company access required" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.cashbook"))) return;
      const currency = String(req.body.currency || "").trim().toUpperCase();
      if (!/^[A-Z]{3,5}$/.test(currency)) return res.status(400).json({ message: "Select a currency" });
      const [updated] = await db.update(bankStatements).set({ currency }).where(and(
        eq(bankStatements.companyId, companyId), eq(bankStatements.id, Number(req.params.id)), isNull(bankStatements.currency)
      )).returning();
      if (!updated) return res.status(409).json({ message: "Statement unavailable or currency already assigned" });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.post("/api/accounting/reconciliation/statements/:id/auto-match", requireAuth, async (req: any, res: any) => {
    try {
      const companyId = await resolveAccountingCompanyId(req);
      if (!companyId) return res.status(401).json({ message: "No company profile selected" });
      if (!(await requireAccountingPermission(req, res, companyId, "accounting.cashbook"))) return;
      if (!Number.isInteger(Number(req.params.id))) {
        return res.status(400).json({ message: "Invalid bank statement id" });
      }
      const [statement] = await db.select().from(bankStatements)
        .where(and(eq(bankStatements.id, Number(req.params.id)), eq(bankStatements.companyId, companyId)));
      if (!statement) return res.status(404).json({ message: "Bank statement not found for this company" });
      await assertOpenAccountingPeriod(companyId, statement?.statementDate || new Date(), "Bank auto-reconciliation");
      const matched = await storage.autoReconcile(companyId, Number(req.params.id));
      res.json({ success: true, matchedCount: matched });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ message: err.message });
    }
  });

  app.use('/api/v1', v1Router);
  app.use("/api", createRolesPermissionsRouter(requireAuth));
  app.use("/api", createPartnershipsRouter(requireAuthOrApiKey));
  // Sales orders, customer products, statements and related customer-flow
  // endpoints are addressed by the client as /api/<resource> (e.g.
  // /api/customers/:id/statement-view). Mount at /api so those paths resolve;
  // keep the legacy /api/customer-flow prefix for any existing callers.
  app.use("/api", createCustomerFlowRouter(requireAuth));
  app.use("/api/customer-flow", createCustomerFlowRouter(requireAuth));
  app.use("/api", createFreightRouter(requireAuthOrApiKey));
  // Tenant guard for routers whose paths carry :companyId — requireAuth alone
  // only proves the user is logged in, not that they belong to that company.
  const requireCompanyAccess = guardMiddleware("requireCompanyAccess", async (req: any, res: any, next: any) => {
    const companyId = parseInt(req.params.companyId);
    if (!companyId) return res.status(400).json({ message: "Invalid company" });
    if (!(await checkCompanyAccess(storage as any, req.user, companyId))) {
      return res.status(403).json({ message: "Forbidden: no access to this company" });
    }
    next();
  });
  app.use("/api", createCrmRouter(requireAuth, requireCompanyAccess));
  app.use("/api", createSocialRouter(requireAuth, requireCompanyAccess));
  app.use("/api", createVehiclesRouter(requireAuth, requireCompanyAccess));
  app.use(
    "/api/public/leads",
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }),
  );
  app.use("/api", createPublicLeadRouter());

  return httpServer;

}


// Helper to seed database if empty
async function seedDatabase() {
  const testUserEmail = "demo@zimra.com";
  const user = await storage.getUserByEmail(testUserEmail);

  if (!user) {
    console.log("Seeding database...");
    // Create seed logic here if needed
  }
}
