/**
 * Company boundaries, staff permissions, simultaneous use and invoice corrections, through
 * the real routes and a real PostgreSQL database.
 *
 * Skipped unless TEST_DATABASE_URL names a disposable local database whose name contains
 * "qa" or "test" and which already has the schema. It writes data and does not clean up.
 */
import crypto from "crypto";
import express from "express";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const testUrl = process.env.TEST_DATABASE_URL || "";
const target = testUrl ? new URL(testUrl) : null;
const enabled = !!target && ["localhost", "127.0.0.1"].includes(target.hostname) && /qa|test/i.test(target.pathname);
if (testUrl && !enabled) throw new Error("TEST_DATABASE_URL must be a local database with qa or test in its name");
if (enabled) process.env.DATABASE_URL = testUrl;

vi.mock("../auth.js", () => ({
  setupAuth: (app: any) => app.use((req: any, _res: any, next: any) => {
    const id = req.headers["x-test-user"];
    req.user = id ? { id, email: `${id}@example.test`, isSuperAdmin: req.headers["x-test-super"] === "yes" } : undefined;
    req.isAuthenticated = () => !!id;
    next();
  }),
}));

describe.skipIf(!enabled)("company integrity on a real database", () => {
  let server: Server, base = "", db: any, storage: any, schema: any, sql: any, eq: any;
  let company: any, rival: any, customer: any, tea: any, milk: any;
  const suffix = String(Date.now()).slice(-7);
  const owner = crypto.randomUUID(), cashier = crypto.randomUUID(), rivalOwner = crypto.randomUUID();

  const call = async (user: string, method: string, path: string, body?: any, headers: any = {}) => {
    const res = await fetch(base + path, {
      method, headers: { "Content-Type": "application/json", "X-Test-User": user, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) as any };
  };
  const at = (path: string) => `/api/companies/${company.id}${path}`;
  const together = <T,>(count: number, run: (index: number) => Promise<T>) => Promise.all(Array.from({ length: count }, (_, i) => run(i)));
  const statuses = (results: { status: number }[]) => results.map((r) => r.status).sort();

  let minute = 0;
  const line = (product: any, quantity: number, price = Number(product.price)) => ({
    productId: product.id, description: product.name, quantity: String(quantity), unitPrice: String(price), taxRate: "15.50",
    lineTotal: (quantity * price).toFixed(2), discountAmount: "0",
  });
  const invoice = (items: any[], extra: any = {}) => ({
    customerId: customer.id, issueDate: new Date(Date.now() - 60_000 * ++minute).toISOString(), dueDate: new Date().toISOString(),
    currency: "USD", exchangeRate: "1", paymentMethod: "CASH", status: "issued", isFiscalized: false, transactionType: "FiscalInvoice",
    taxInclusive: true, subtotal: "0", taxAmount: "0", total: "0", items, ...extra,
  });
  const create = async (body: any, user = owner) => {
    const res = await call(user, "POST", at("/invoices"), body, { "Idempotency-Key": crypto.randomUUID() });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body;
  };
  const stockOf = async (product: any) => {
    const [row] = await db.select({ stock: schema.products.stockLevel }).from(schema.products).where(eq(schema.products.id, product.id));
    return Number(row.stock);
  };
  const ledgerOf = async (id: number) => {
    const { rows } = await db.execute(sql`
      SELECT coalesce(sum(l.base_amount) FILTER (WHERE l.type = 'DEBIT'), 0)::float AS debit,
             coalesce(sum(l.base_amount) FILTER (WHERE l.type = 'CREDIT'), 0)::float AS credit
      FROM journal_entries j JOIN ledger_entries l ON l.journal_entry_id = j.id
      WHERE j.company_id = ${company.id} AND j.reference_type = 'INVOICE' AND j.reference_id = ${String(id)}`);
    return rows[0] as { debit: number; credit: number };
  };

  beforeAll(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    schema = await import("../../shared/schema.js");
    ({ sql, eq } = await import("drizzle-orm"));
    ({ db } = await import("../db.js"));
    ({ storage } = await import("../storage.js"));
    await db.insert(schema.users).values([owner, cashier, rivalOwner].map((id) => ({ id, email: `${id}@example.test`, password: "x", name: "Test" })) as any);
    const details = { address: "1 Test St", city: "Harare", phone: "0", email: "qa@example.test", vatNumber: "220000000" };
    company = await storage.createCompany({ name: `Integrity ${suffix}`, ...details }, owner);
    rival = await storage.createCompany({ name: `Rival ${suffix}`, ...details }, rivalOwner);
    await storage.updateCompany(company.id, { zimraPrivateKey: "SIGNING-KEY", fdmsApiKey: "FISCAL-KEY", emailSettings: { provider: "smtp", apiKey: "MAIL-KEY" } } as any);
    await db.insert(schema.companyUsers).values({ companyId: company.id, userId: cashier, role: "cashier" } as any);
    customer = await storage.createCustomer({ companyId: company.id, name: "Walk-in Customer" } as any);

    const { registerRoutes } = await import("../routes.js");
    const { explainClientFaults } = await import("../lib/http-errors.js");
    const app = express();
    app.use(express.json());
    app.use("/api", explainClientFaults);
    server = createServer(app);
    await registerRoutes(server, app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    [tea, milk] = await Promise.all(["Tea", "Milk"].map(async (name) => {
      const made = await call(owner, "POST", at("/products"), { name, sku: name + suffix, price: "10", costPrice: "4", taxRate: "15.50", isTracked: true });
      expect(made.status, JSON.stringify(made.body)).toBe(201);
      const stocked = await call(owner, "POST", at("/inventory/adjust"), { productId: made.body.id, quantity: "500", type: "ADJUSTMENT", notes: "Opening count" });
      expect(stocked.status, JSON.stringify(stocked.body)).toBe(201);
      return made.body;
    }));
  }, 90_000);

  afterAll(async () => { await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())); });

  describe("company boundaries", () => {
    test.each([
      ["GET", "/partners"], ["GET", "/freight/forwarders"], ["GET", "/freight/consignments"], ["GET", "/reports/partnership-sales"], ["GET", "/reports/sales"],
    ])("another company cannot %s %s", async (method, path) => {
      expect((await call(rivalOwner, method, at(path))).status).toBe(403);
    });

    test("another company cannot change a tax type", async () => {
      const [tax] = await db.insert(schema.taxTypes).values({ companyId: company.id, code: "S", name: "Standard", rate: "15.50", effectiveFrom: "2020-01-01" } as any).returning();
      const res = await call(rivalOwner, "PATCH", `/api/tax/types/${tax.id}?companyId=${rival.id}`, { rate: "0" }, { "X-Company-ID": String(rival.id) });
      expect([403, 404]).toContain(res.status);
      const [saved] = await db.select().from(schema.taxTypes).where(eq(schema.taxTypes.id, tax.id));
      expect(Number(saved.rate)).toBe(15.5);
    });

    test("editing a shared statutory rule gives this company its own and leaves the shared one alone", async () => {
      const [shared] = await db.insert(schema.payrollStatutoryRules).values({
        companyId: null, countryCode: "ZW", ruleCode: `T${suffix}`, name: "Shared rule", effectiveFrom: "2026-01-01", employeeRate: "0.045",
      } as any).returning();
      const res = await call(owner, "PATCH", at(`/payroll/statutory-rules/${shared.id}`), { name: "Ours" });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body).toMatchObject({ companyId: company.id, name: "Ours" });
      const [after] = await db.select().from(schema.payrollStatutoryRules).where(eq(schema.payrollStatutoryRules.id, shared.id));
      expect(after.name).toBe("Shared rule");
      await db.delete(schema.payrollStatutoryRules).where(eq(schema.payrollStatutoryRules.ruleCode, `T${suffix}`));
    });
  });

  test("only a super admin marks a client as non-operational, and it can be undone", async () => {
    const path = `/api/admin/companies/${company.id}/operational`;
    const superAdmin = { "X-Test-Super": "yes" };
    const status = async () => (await storage.getCompany(company.id)).subscriptionStatus;
    const before = await status();
    expect((await call(owner, "PATCH", path, { operational: false })).status).toBe(403);
    await call(owner, "PATCH", at(""), { subscriptionStatus: "non_operational" });
    expect(await status()).toBe(before);

    expect((await call(owner, "PATCH", path, {}, superAdmin)).status).toBe(400);
    expect((await call(owner, "PATCH", "/api/admin/companies/999999999/operational", { operational: false }, superAdmin)).status).toBe(404);

    expect((await call(owner, "PATCH", path, { operational: false }, superAdmin)).status).toBe(200);
    expect(await status()).toBe("non_operational");
    const listed = await call(owner, "GET", "/api/companies?view=summary");
    expect(listed.body.find((c: any) => c.id === company.id).subscriptionStatus).toBe("non_operational");

    await storage.updateCompany(company.id, { subscriptionEndDate: new Date(Date.now() + 86_400_000) });
    expect((await call(owner, "PATCH", path, { operational: true }, superAdmin)).status).toBe(200);
    expect(await status()).toBe("active");
    await storage.updateCompany(company.id, { subscriptionEndDate: new Date(Date.now() - 86_400_000) });
    await call(owner, "PATCH", path, { operational: false }, superAdmin);
    await call(owner, "PATCH", path, { operational: true }, superAdmin);
    expect(await status()).toBe("inactive");
  });

  describe("staff permissions", () => {
    test("the signing key is in no company response, and other keys only for those who manage them", async () => {
      for (const path of ["/api/companies", at("")]) {
        const forCashier = JSON.stringify((await call(cashier, "GET", path)).body);
        expect(forCashier).not.toMatch(/SIGNING-KEY|FISCAL-KEY|MAIL-KEY/);
        expect(JSON.stringify((await call(owner, "GET", path)).body)).not.toContain("SIGNING-KEY");
      }
      expect(JSON.stringify((await call(cashier, "GET", `/api/fiscal-context?companyId=${company.id}`)).body)).not.toContain("SIGNING-KEY");
    });

    test.each([
      ["DELETE", "/products/bulk-delete", { ids: [] }], ["GET", "/reports/profit-margins", undefined], ["GET", "/audit-logs", undefined],
    ])("a cashier cannot %s %s", async (method, path, body) => {
      const prefix = path === "/audit-logs" ? `/api/companies/${company.id}${path}` : at(path);
      expect((await call(cashier, method, prefix, body)).status).toBe(403);
    });

    test("a cashier can still sell, but not rewrite the sale", async () => {
      const sold = await create(invoice([line(tea, 1)], { isPos: true }), cashier);
      expect(sold.status).toBe("paid");
      expect((await call(cashier, "PUT", `/api/invoices/${sold.id}`, { items: [line(tea, 1, 1)] })).status).toBe(403);
      expect(Number((await storage.getInvoice(sold.id)).total)).toBe(10);
    });

    test("a sale below zero is refused", async () => {
      const res = await call(cashier, "POST", at("/invoices"), invoice([line(tea, -5)], { isPos: true }));
      expect(res.status).toBe(400);
    });
  });

  describe("simultaneous use", () => {
    test("a new company's first goods, added by five people at once, share one warehouse", async () => {
      const results = await together(5, async (i) => {
        const made = await call(rivalOwner, "POST", `/api/companies/${rival.id}/products`, { name: `First ${i}`, sku: `F${i}${suffix}`, price: "1", taxRate: "0", isTracked: true });
        expect(made.status, JSON.stringify(made.body)).toBe(201);
        return call(rivalOwner, "POST", `/api/companies/${rival.id}/inventory/adjust`, { productId: made.body.id, quantity: "5", type: "ADJUSTMENT", notes: "Opening count" });
      });
      expect(statuses(results)).toEqual(Array(5).fill(201));
      const places = await db.select().from(schema.inventoryLocations).where(eq(schema.inventoryLocations.companyId, rival.id));
      expect(places.filter((place: any) => place.type === "WAREHOUSE")).toHaveLength(1);
    });

    test("ten stock adjustments all count", async () => {
      const before = await stockOf(tea);
      const results = await together(10, () => call(owner, "POST", at("/inventory/adjust"), { productId: tea.id, quantity: "5", type: "ADJUSTMENT", notes: "Recount" }));
      expect(statuses(results)).toEqual(Array(10).fill(201));
      expect(await stockOf(tea)).toBe(before + 50);
    });

    test("tills selling the same goods in opposite order all succeed", async () => {
      const before = [await stockOf(tea), await stockOf(milk)];
      await together(12, (i) => create(invoice(i % 2 ? [line(tea, 1), line(milk, 1)] : [line(milk, 1), line(tea, 1)], { isPos: true, total: "20.00" })));
      expect([await stockOf(tea), await stockOf(milk)]).toEqual([before[0] - 12, before[1] - 12]);
    });

    test("the same sale sent five times at once is one sale", async () => {
      const before = await stockOf(tea);
      const key = crypto.randomUUID(), body = invoice([line(tea, 1)], { isPos: true });
      const results = await together(5, () => call(owner, "POST", at("/invoices"), body, { "Idempotency-Key": key }));
      expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
      expect(await stockOf(tea)).toBe(before - 1);
    });

    test("a lay-by paid in full six times at once is paid once", async () => {
      const layby = await call(owner, "POST", at("/laybys"), {
        customerId: customer.id, total: "100.00", subtotal: "100.00", taxAmount: "0", currency: "USD", balance: "100.00", status: "ACTIVE",
        items: [{ ...line(milk, 10), taxRate: "0" }],
      });
      expect(layby.status, JSON.stringify(layby.body)).toBeLessThan(300);
      const results = await together(6, () => call(owner, "POST", at(`/laybys/${layby.body.id}/payments`), { laybyId: layby.body.id, amount: "100.00", currency: "USD", paymentMethod: "CASH" }));
      expect(results.filter((r) => r.status < 300)).toHaveLength(1);
      const [saved] = await db.select().from(schema.laybys).where(eq(schema.laybys.id, layby.body.id));
      expect(Number(saved.paidAmount)).toBe(100);
    });

    test("opening a till shift three times at once opens one", async () => {
      await together(3, () => storage.createPosShift({ companyId: company.id, userId: cashier, openingBalance: "10", status: "open" }));
      const rows = await db.select().from(schema.posShifts).where(eq(schema.posShifts.userId, cashier));
      expect(rows).toHaveLength(1);
    });
  });

  describe("invoices", () => {
    test("issuing a draft takes stock and posts the ledger once", async () => {
      const before = await stockOf(tea);
      const draft = await create(invoice([line(tea, 2)], { status: "draft" }));
      expect(await stockOf(tea)).toBe(before);
      const issued = await call(owner, "PUT", `/api/invoices/${draft.id}`, { status: "issued" });
      expect(issued.status, JSON.stringify(issued.body)).toBe(200);
      expect(await stockOf(tea)).toBe(before - 2);
      const ledger = await ledgerOf(draft.id);
      expect(ledger.debit).toBeGreaterThanOrEqual(20);
      expect(ledger.credit).toBe(ledger.debit);
      const direct = await create(invoice([line(tea, 2)]));
      expect(await ledgerOf(direct.id)).toEqual(ledger);
    });

    test("an issued invoice keeps its amounts, while harmless details can change", async () => {
      const issued = await create(invoice([line(tea, 3)]));
      const locked = await call(owner, "PUT", `/api/invoices/${issued.id}`, { items: [line(tea, 1, 1)] });
      expect(locked.status).toBe(409);
      expect((await call(owner, "PUT", `/api/invoices/${issued.id}`, { notes: "Deliver on Friday" })).status).toBe(200);
      const saved = await storage.getInvoice(issued.id);
      expect([Number(saved.total), saved.notes]).toEqual([30, "Deliver on Friday"]);
    });

    test("a restaurant table stays open until it is paid", async () => {
      const [section] = await db.insert(schema.restaurantSections).values({ companyId: company.id, name: "Main" } as any).returning();
      const [table] = await db.insert(schema.restaurantTables).values({ sectionId: section.id, tableName: "T1" } as any).returning();
      const before = await stockOf(tea);
      // As "Send to Kitchen" sends it: no dates and no payment method.
      const ticket = await create({
        companyId: company.id, customerId: customer.id, status: "draft", orderStatus: "pending", isPos: true, tableId: table.id, covers: 2,
        subtotal: "8.66", taxAmount: "1.34", total: "10", currency: "USD", items: [line(tea, 1)],
      }, cashier);
      expect(ticket.status).toBe("draft");
      expect(await ledgerOf(ticket.id)).toEqual({ debit: 0, credit: 0 });
      expect((await call(cashier, "PATCH", `/api/restaurant/tables/${table.id}`, { status: "occupied", currentInvoiceId: ticket.id })).status).toBe(200);
      const second = await call(cashier, "POST", at("/invoices"), invoice([line(milk, 1)], { isPos: true, status: "draft", tableId: table.id }));
      expect(second.status, JSON.stringify(second.body)).toBe(409);

      const more = await call(cashier, "PUT", `/api/invoices/${ticket.id}`, { status: "draft", items: [line(tea, 1), line(milk, 1)] });
      expect(more.status, JSON.stringify(more.body)).toBe(200);
      const paid = await call(cashier, "PUT", `/api/invoices/${ticket.id}`, invoice([line(tea, 1), line(milk, 1)], { isPos: true, tableId: table.id, total: "20.00" }));
      expect(paid.status, JSON.stringify(paid.body)).toBeLessThan(300);
      const saved = await storage.getInvoice(paid.body.id);
      expect([saved.id, saved.status, Number(saved.total)]).toEqual([ticket.id, "paid", 20]);
      expect(await stockOf(tea)).toBe(before - 1);
    });

    test("one document with an unusable rate does not stop the reports", async () => {
      const broken = await create(invoice([line(tea, 1)]));
      await db.update(schema.invoices).set({ exchangeRate: "-1" }).where(eq(schema.invoices.id, broken.id));
      const start = new Date(Date.now() - 86_400_000 * 2), end = new Date(Date.now() + 86_400_000);
      await expect(storage.getReportProfitMargins(company.id, start, end)).resolves.not.toHaveLength(0);
      await expect(storage.getARAgingReport(company.id, end)).resolves.toBeDefined();
      await expect(storage.getSalesByPaymentMethod(company.id, start, end)).resolves.toBeDefined();
    });

    test("selling more than there is answers 409, not a server fault", async () => {
      const res = await call(owner, "POST", at("/invoices"), invoice([line(tea, 1_000_000)], { isPos: true }));
      expect(res.status, JSON.stringify(res.body)).toBe(409);
      expect(res.body.message).toMatch(/Insufficient stock/);
    });

    test("produced stock is still there after the next sale", async () => {
      const [milkBefore, teaBefore] = [await stockOf(milk), await stockOf(tea)];
      const run = await call(owner, "POST", at("/production-runs"), {
        inputs: [{ productId: milk.id, quantity: 4 }], outputs: [{ productId: tea.id, quantity: 30 }],
      });
      expect(run.status, JSON.stringify(run.body)).toBe(201);
      await create(invoice([line(tea, 1), line(milk, 1)]));
      expect(await stockOf(tea)).toBe(teaBefore + 29);
      expect(await stockOf(milk)).toBe(milkBefore - 5);
    });

    test("the dashboard deducts what has been paid from what is pending", async () => {
      const { pendingAmount: before } = await storage.getCompanyStats(company.id);
      const issued = await create(invoice([line(tea, 2)]));
      const paid = await call(owner, "POST", `/api/invoices/${issued.id}/payments`, { amount: "5.00", paymentMethod: "CASH", paymentDate: new Date().toISOString() });
      expect(paid.status, JSON.stringify(paid.body)).toBe(201);
      expect((await storage.getCompanyStats(company.id)).pendingAmount).toBeCloseTo(before + 15, 2);
    });

    test("a customer statement adds up", async () => {
      const buyer = await storage.createCustomer({ companyId: company.id, name: "Account customer" } as any);
      await create(invoice([line(tea, 2)], { customerId: buyer.id }));
      const res = await call(owner, "GET", `/api/customers/${buyer.id}/statement-view?companyId=${company.id}`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.balance_due).toBe(20);
    });

    test("the sales report agrees with the invoices", async () => {
      const start = new Date(Date.now() - 86_400_000 * 2), end = new Date(Date.now() + 86_400_000);
      const rows = await storage.getSalesReport(company.id, start, end);
      const { rows: [expected] } = await db.execute(sql`
        SELECT count(*)::int AS n, sum(total)::float AS total FROM invoices
        WHERE company_id = ${company.id} AND id = ANY(${sql.raw(`ARRAY[${rows.map((r: any) => Number(r.invoiceId)).join(",")}]`)})`);
      expect(new Set(rows.map((r: any) => r.invoiceId)).size).toBe(expected.n);
      expect(rows.reduce((sum: number, r: any) => sum + Number(r.total), 0)).toBeCloseTo(expected.total, 2);
      expect(rows[0]).toHaveProperty("validationStatus");
    });
  });
});
