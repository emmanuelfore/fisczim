import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db.js";
import {
  branches,
  compoundProducts,
  currencies,
  invoices,
  productCategories,
  products,
  recurringInvoices,
  restaurantSections,
  stockTakes,
} from "../../shared/schema.js";
import type { PermissionKey } from "../../shared/permissions.js";
import { getUserPermissions } from "./permissions.js";
import { guardMiddleware } from "./guard-middleware.js";

/**
 * Permission rules for endpoints whose own handlers only prove that the caller
 * belongs to the company. Each rule lists the permissions of which ANY ONE is
 * enough. The lists are deliberately wide: they keep every office role working
 * as before and stop till-only and unrelated roles.
 *
 * Paths are matched by Express itself, so a rule matches exactly the requests
 * that its handler would receive (letter case, trailing slash, encoding).
 */
export const PERMISSION_SETS = {
  catalogWrite: [
    "nav.inventory", "settings.organization", "sales.price-lists.manage",
    "stock.adjust.request", "stock.adjust.direct", "stock.adjust.approve",
    "grn.create", "grn.confirm", "grn.confirm.direct",
    "purchasing.po.request", "manufacturing.bom",
  ],
  productCreate: [
    "nav.inventory", "settings.organization", "sales.price-lists.manage",
    "stock.adjust.request", "stock.adjust.direct", "stock.adjust.approve",
    "grn.create", "grn.confirm", "grn.confirm.direct",
    "purchasing.po.request", "manufacturing.bom",
    // Quick-create inside the invoice screen
    "invoices.create",
  ],
  catalogBulk: ["settings.organization", "stock.adjust.direct", "stock.adjust.approve"],
  stockMove: ["stock.transfer", "stock.adjust.request", "stock.adjust.direct", "stock.adjust.approve", "grn.create", "grn.confirm", "grn.confirm.direct"],
  stockCount: ["stock.count", "stock.adjust.request", "stock.adjust.direct", "stock.adjust.approve"],
  stockWrite: ["settings.organization", "stock.adjust.direct", "stock.adjust.approve", "grn.confirm.direct"],
  currencyWrite: ["settings.organization", "settings.accounting"],
  taxWrite: ["settings.organization", "settings.accounting", "settings.zimra", "compliance.manage"],
  organization: ["settings.organization"],
  fiscalDevice: ["settings.zimra", "compliance.manage"],
  fiscalQueue: ["settings.zimra", "compliance.manage", "invoices.fiscalize"],
  fiscalLogs: ["settings.zimra", "compliance.manage", "compliance.logs", "compliance.test", "nav.compliance", "invoices.fiscalize"],
  invoiceWrite: ["invoices.create", "invoices.issue", "invoices.issue.direct"],
  invoiceLock: ["invoices.issue", "invoices.issue.direct", "invoices.approve", "invoices.void", "accounting.periods"],
  freightWrite: ["grn.create", "grn.confirm", "grn.confirm.direct", "purchasing.po.request", "purchasing.po.approve", "purchasing.po.approve.direct", "stock.transfer"],
  freightRead: ["nav.inventory", "nav.vehicles", "vehicles.view", "stock.view", "grn.view", "grn.create", "purchasing.po.request", "purchasing.po.approve"],
  restaurantLayout: ["restaurant.layout", "settings.organization"],
  production: ["manufacturing.work_orders", "manufacturing.bom", "stock.adjust.request", "stock.adjust.direct", "stock.adjust.approve"],
  aftersales: ["nav.inventory", "stock.view", "stock.adjust.request", "invoices.create", "sales.order.create", "settings.organization"],
  customerLinks: ["nav.customers", "nav.inventory", "sales.order.create", "settings.organization"],
  reports: ["nav.dashboard", "nav.reports", "reports.sales", "reports.inventory", "reports.financial", "reports.tax", "accounting.view"],
  auditRead: ["settings.organization", "users.view", "roles.view", "compliance.logs", "accounting.view"],
  purchasingRead: [
    "nav.inventory", "stock.view", "grn.view", "grn.create", "grn.confirm", "purchasing.supplier.create",
    "purchasing.po.request", "purchasing.po.approve", "purchasing.requisition.request", "purchasing.requisition.approve",
    "purchasing.quote.manage", "purchasing.quote.select", "accounting.view", "nav.accounting", "nav.expenses", "nav.vehicles",
    "nav.manufacturing", "manufacturing.view",
  ],
  customerCredit: ["nav.customers", "accounting.receipts", "settings.organization", "settings.accounting", "invoices.approve"],
} satisfies Record<string, PermissionKey[]>;

type SetName = keyof typeof PERMISSION_SETS;
type CompanyOf = (req: any) => Promise<number | undefined> | number | undefined;

const toId = (raw: unknown): number | undefined => {
  const id = Number(raw);
  // Above int4 the lookup itself would fail; the handler answers for bad ids.
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : undefined;
};

/** Company that owns the row named in the path. */
const ownerOf = (table: any, param = "id"): CompanyOf => async (req) => {
  const id = toId(req.params[param]);
  if (!id) return undefined;
  const [row] = await db.select({ companyId: table.companyId }).from(table).where(eq(table.id, id)).limit(1);
  return row?.companyId ?? undefined;
};

const inPath: CompanyOf = (req) => toId(req.params.companyId ?? req.params.id);
// Each of these reads the company exactly where the matching handler reads it, so a
// request cannot name one company here and another one there.
const inBody: CompanyOf = (req) => toId(req.body?.companyId);
const inUserOrBody: CompanyOf = (req) => toId(req.user?.companyId || req.body?.companyId);
const inQueryOrUser: CompanyOf = (req) => toId(req.query?.companyId ? req.query.companyId : req.user?.companyId);

export function requireAnyPermission(set: SetName, companyOf: CompanyOf = inPath) {
  return guardMiddleware("routePermission", async (req: any, res: any, next: any) => {
    // Signed-out callers and API keys are dealt with by the endpoint's own guard.
    if (req.headers["x-api-key"] || req.user?.isApiKey) return next();
    if (!req.isAuthenticated?.() || !req.user?.id) return next();
    const companyId = await companyOf(req);
    // Unknown or missing record: the handler answers 400/404 as it always did.
    if (!companyId) return next();
    const held = await getUserPermissions(req.user.id, companyId, !!req.user.isSuperAdmin);
    if (PERMISSION_SETS[set].some((permission) => held.has(permission))) return next();
    return res.status(403).json({
      code: "PERMISSION_DENIED",
      message: "You do not have permission to do this. Ask an administrator to update your role.",
    });
  });
}

/** Mount at /api, after authentication and before the endpoints. */
export function createRoutePermissions(customerFlowCompany: CompanyOf) {
  const router = Router();
  const need = requireAnyPermission;
  const company = "/companies/:companyId";

  // ── Products and catalogue ────────────────────────────────────────────────
  router.post(`${company}/products`, need("productCreate"));
  router.patch("/products/:id", need("catalogWrite", ownerOf(products)));
  router.delete(`${company}/products/bulk-delete`, need("catalogBulk"));
  router.post(`${company}/products/bulk-convert`, need("catalogBulk"));
  router.put(`${company}/products/:productId/lekuka-levies`, need("taxWrite"));
  for (const child of ["recipe", "variations", "batches"]) {
    router.post(`/products/:productId/${child}`, need("catalogWrite", ownerOf(products, "productId")));
  }
  router.post("/product-categories", need("productCreate", inUserOrBody));
  router.delete("/product-categories/:id", need("catalogWrite", ownerOf(productCategories)));
  for (const prefix of ["", "/customer-flow"]) {
    router.post(`${prefix}/compound-products`, need("catalogWrite", customerFlowCompany));
    router.patch(`${prefix}/compound-products/:id`, need("catalogWrite", ownerOf(compoundProducts)));
  }
  router.post(`${company}/product-serials`, need("aftersales"));
  router.patch(`${company}/product-serials/:id`, need("aftersales"));
  router.post(`${company}/warranty-claims`, need("aftersales"));
  router.patch(`${company}/warranty-claims/:id`, need("aftersales"));

  // ── Stock ─────────────────────────────────────────────────────────────────
  router.post("/branches/:branchId/stock", need("stockWrite", ownerOf(branches, "branchId")));
  router.post(`${company}/production-runs`, need("production"));
  router.post(`${company}/gdns`, need("stockMove"));
  router.post(`${company}/inventory/transfers`, need("stockMove"));
  for (const step of ["submit", "approve", "dispatch", "receive", "cancel"]) {
    router.post(`${company}/inventory/transfers/:transferId/${step}`, need("stockMove"));
  }
  router.post(`${company}/stock-takes`, need("stockCount"));
  router.patch("/stock-takes/:id", need("stockCount", ownerOf(stockTakes)));

  // ── Freight ───────────────────────────────────────────────────────────────
  router.get(`${company}/freight/*`, need("freightRead"));
  for (const method of ["post", "patch"] as const) router[method](`${company}/freight/*`, need("freightWrite"));

  // ── Money, tax and company set-up ─────────────────────────────────────────
  router.post(`${company}/currencies`, need("currencyWrite"));
  router.patch("/currencies/:id", need("currencyWrite", ownerOf(currencies)));
  router.delete("/currencies/:id", need("currencyWrite", ownerOf(currencies)));
  router.post("/tax/types", need("taxWrite", inQueryOrUser));
  router.patch("/tax/types/:id", need("taxWrite", inQueryOrUser));
  router.post(`${company}/logo`, need("organization"));
  router.post(`${company}/branches`, need("organization"));
  router.post(`${company}/subscriptions/initiate`, need("organization"));
  for (const method of ["post", "patch", "delete"] as const) {
    router[method](`${company}/partners/:partnerId?`, need("organization"));
  }
  router.patch(`${company}/partnership-settings`, need("organization"));

  // ── Invoices ──────────────────────────────────────────────────────────────
  router.post("/recurring-invoices", need("invoiceWrite", inBody));
  router.patch("/recurring-invoices/:id", need("invoiceWrite", ownerOf(recurringInvoices)));
  router.delete("/recurring-invoices/:id", need("invoiceWrite", ownerOf(recurringInvoices)));
  router.post("/invoices/:id/lock", need("invoiceLock", ownerOf(invoices)));
  router.post("/invoices/:id/unlock", need("invoiceLock", ownerOf(invoices)));
  router.post("/invoices/:id/convert", need("invoiceWrite", ownerOf(invoices)));
  router.delete("/invoices/:id", need("invoiceWrite", ownerOf(invoices)));

  // Which customer a till may sell to is open; linking private products is office work.
  for (const prefix of ["", "/customer-flow"]) {
    router.post(`${prefix}/customer-products`, need("customerLinks", customerFlowCompany));
  }

  // ── Restaurant floor plan (seating a table stays open to every till) ──────
  router.post(`${company}/restaurant/sections`, need("restaurantLayout"));
  router.post("/restaurant/sections/:sectionId/tables", need("restaurantLayout", ownerOf(restaurantSections, "sectionId")));

  // ── Fiscal device. Opening and closing the day and submitting receipts are
  //    till work and stay open. ─────────────────────────────────────────────
  for (const path of ["environment", "register", "verify-taxpayer", "issue-certificate", "config/sync"]) {
    router.post(`${company}/zimra/${path}`, need("fiscalDevice"));
  }
  for (const path of ["environment", "register", "verify-taxpayer", "config/sync", "certificate/issue", "certificate/confirm"]) {
    router.post(`${company}/lekuka/${path}`, need("fiscalDevice"));
  }
  // Raw receipt submission: tills fiscalise through the sale itself, integrations use an API key.
  for (const path of ["zimra/transact", "zimra/transact-ext", "lekuka/submit-receipt", "lekuka/offline/submit"]) {
    router.post(`${company}/${path}`, need("fiscalQueue"));
  }
  router.delete(`${company}/zimra/transactions/unprocessed`, need("fiscalQueue"));
  router.delete(`${company}/zimra/transactions/unprocessed/by-date`, need("fiscalQueue"));

  // ── Reads that show the whole business ────────────────────────────────────
  router.get(`${company}/stats/*`, need("reports"));
  const wholeBusiness = need("reports");
  router.get(`${company}/reports/*`, (req, res, next) =>
    // The till prints its own end-of-day fiscal report from this one.
    /^fiscal-data\/?$/i.test(String((req.params as any)[0])) ? next() : wholeBusiness(req, res, next));
  router.get(`${company}/audit-logs`, need("auditRead"));
  router.get(`${company}/api-logs`, need("fiscalLogs"));
  router.get(`${company}/zimra/logs`, need("fiscalLogs"));
  router.get(`${company}/purchase-orders`, need("purchasingRead"));
  router.get(`${company}/purchase-returns`, need("purchasingRead"));
  router.get(`${company}/grvs`, need("purchasingRead"));
  router.get(`${company}/grvs/:grvId`, need("purchasingRead"));

  return router;
}
