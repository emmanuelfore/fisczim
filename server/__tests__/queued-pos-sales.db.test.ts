/**
 * Till sales that were queued offline and reach the server late, through the real invoice
 * route and a real PostgreSQL database.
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
    req.user = id ? { id, email: `${id}@example.test`, isSuperAdmin: false } : undefined;
    req.isAuthenticated = () => !!id;
    next();
  }),
}));

describe.skipIf(!enabled)("queued till sales", () => {
  let server: Server, base = "", db: any, storage: any, schema: any, eq: any, and: any;
  let company: any, rival: any, customer: any, tea: any, rivalTea: any;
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
  const addProduct = async (user: string, companyId: number, name: string) => {
    const made = await call(user, "POST", `/api/companies/${companyId}/products`, { name, sku: name + suffix, price: "10", costPrice: "4", taxRate: "15.50", isTracked: true });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const stocked = await call(user, "POST", `/api/companies/${companyId}/inventory/adjust`, { productId: made.body.id, quantity: "100", type: "ADJUSTMENT", notes: "Opening count" });
    expect(stocked.status, JSON.stringify(stocked.body)).toBe(201);
    return made.body;
  };
  // What loading a catalogue again does: old sale lines lose their product, which is then removed.
  const deleteProduct = async (id: number) => {
    await db.update(schema.invoiceItems).set({ productId: null }).where(eq(schema.invoiceItems.productId, id));
    await db.delete(schema.inventoryTransactions).where(eq(schema.inventoryTransactions.productId, id));
    await db.delete(schema.inventoryLocationStocks).where(eq(schema.inventoryLocationStocks.productId, id));
    await db.delete(schema.products).where(eq(schema.products.id, id));
  };
  const stockOf = async (id: number) => {
    const [row] = await db.select({ stock: schema.products.stockLevel }).from(schema.products).where(eq(schema.products.id, id));
    return Number(row.stock);
  };
  const itemsOf = (invoiceId: number) => db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, invoiceId));
  const salesAt = (issueDate: string) => db.select().from(schema.invoices)
    .where(and(eq(schema.invoices.companyId, company.id), eq(schema.invoices.issueDate, new Date(issueDate))));

  let minute = 0;
  const line = (product: { id: number; name: string }, extra: any = {}) => ({
    productId: product.id, description: product.name, quantity: "1", unitPrice: "10", discountAmount: "0", taxRate: "15.5", lineTotal: "10.00", taxTypeId: null, ...extra,
  });
  /** As the phone app queues it: a shift id made from the clock, and no key when it is sent again. */
  const phoneSale = (items: any[], extra: any = {}) => {
    const when = Date.now() - 3_600_000 * ++minute;
    return {
      customerId: customer.id, subtotal: "8.66", taxAmount: "1.34", total: "10.00", currency: "USD", exchangeRate: "1", paymentMethod: "CASH",
      status: "issued", notes: "POS Transaction (Mobile)", discountAmount: "0.00", taxInclusive: true, transactionType: "Invoice", isFiscalized: false,
      isPos: true, shiftId: when, invoiceNumber: `POS-${when}`, issueDate: new Date(when).toISOString(), dueDate: new Date(when).toISOString(), items, ...extra,
    };
  };
  const send = (body: any, headers: any = {}) => call(cashier, "POST", at("/invoices"), body, headers);
  const currentShift = async () => (await call(cashier, "GET", `/api/pos/shifts/current?companyId=${company.id}`)).body;

  beforeAll(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    schema = await import("../../shared/schema.js");
    ({ eq, and } = await import("drizzle-orm"));
    ({ db } = await import("../db.js"));
    ({ storage } = await import("../storage.js"));
    await db.insert(schema.users).values([owner, cashier, rivalOwner].map((id) => ({ id, email: `${id}@example.test`, password: "x", name: "Test" })) as any);
    const details = { address: "1 Test St", city: "Harare", phone: "0", email: "qa@example.test", vatNumber: "220000000" };
    company = await storage.createCompany({ name: `Queue ${suffix}`, ...details }, owner);
    rival = await storage.createCompany({ name: `Queue rival ${suffix}`, ...details }, rivalOwner);
    await db.insert(schema.companyUsers).values({ companyId: company.id, userId: cashier, role: "cashier" } as any);
    customer = await storage.createCustomer({ companyId: company.id, name: "Walk-in Customer" } as any);

    const { registerRoutes } = await import("../routes.js");
    const app = express();
    app.use(express.json());
    server = createServer(app);
    await registerRoutes(server, app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    tea = await addProduct(owner, company.id, "Tea");
    rivalTea = await addProduct(rivalOwner, rival.id, "Rival tea");
    const opened = await call(cashier, "POST", "/api/pos/shifts/open", { companyId: company.id, openingBalance: "0" });
    expect(opened.status, JSON.stringify(opened.body)).toBeLessThan(300);
  }, 90_000);

  afterAll(async () => { await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())); });

  test.each([["a clock time", 1_794_231_812_635], ["a queue name", "offline-shift-1"], ["another number", 2_147_483_647]])(
    "a shift id that is %s is replaced by the cashier's own shift", async (_name, shiftId) => {
      const before = await stockOf(tea.id);
      const res = await send(phoneSale([line(tea)], { shiftId }));
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body).toMatchObject({ isPos: true, status: "paid", total: "10.00", shiftId: (await currentShift()).id });
      expect(await stockOf(tea.id)).toBe(before - 1);
    });

  test("a sale sent again without a key after the shift changed is not recorded twice", async () => {
    const sale = phoneSale([line(tea)]);
    const first = await send(sale, { "Idempotency-Key": `invoice-${company.id}-${sale.invoiceNumber}` });
    expect(first.status).toBe(201);
    const shift = await currentShift();
    expect((await call(cashier, "POST", `/api/pos/shifts/${shift.id}/close`, { closingBalance: "0" })).status).toBe(200);
    expect((await call(cashier, "POST", "/api/pos/shifts/open", { companyId: company.id, openingBalance: "0" })).status).toBeLessThan(300);
    expect((await currentShift()).id).not.toBe(shift.id);

    const before = await stockOf(tea.id);
    const again = await send(sale);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ id: first.body.id, duplicateReplay: true });
    expect(await salesAt(sale.issueDate)).toHaveLength(1);
    expect(await stockOf(tea.id)).toBe(before);
  });

  test("copies sent at the same moment are recorded once", async () => {
    const sale = phoneSale([line(tea)]);
    const results = await Promise.all(Array.from({ length: 5 }, () => send(sale)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(await salesAt(sale.issueDate)).toHaveLength(1);
  });

  test("two customers buying the same thing seconds apart are two sales", async () => {
    const sale = phoneSale([line(tea)]);
    const when = new Date(sale.issueDate).getTime() + 4_000;
    const next = { ...sale, invoiceNumber: `POS-${when}`, issueDate: new Date(when).toISOString() };
    const [first, second] = [await send(sale), await send(next)];
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.id).not.toBe(first.body.id);
  });

  test("a sale of a product deleted since is kept as a text line, once", async () => {
    const old = await addProduct(owner, company.id, "Old sugar");
    await deleteProduct(old.id);
    const before = await stockOf(tea.id);
    const sale = phoneSale([line(old, { taxTypeId: 2_000_000_000 }), line(tea)], { total: "20.00" });
    const key = { "Idempotency-Key": crypto.randomUUID() };
    const res = await send(sale, key);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ total: "20.00", status: "paid" });
    const saved = await itemsOf(res.body.id);
    expect(saved.find((item: any) => item.description === "Old sugar")).toMatchObject({ productId: null, taxTypeId: null, unitPrice: "10.00", taxRate: "15.50", lineTotal: "10.00" });
    expect(saved.find((item: any) => item.description === "Tea")).toMatchObject({ productId: tea.id });
    expect(await stockOf(tea.id)).toBe(before - 1);

    const again = await send(sale, { "Idempotency-Key": crypto.randomUUID() });
    expect(again.body).toMatchObject({ id: res.body.id, duplicateReplay: true });
    expect(await salesAt(sale.issueDate)).toHaveLength(1);
    const logged = await db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.entityId, String(res.body.id)), eq(schema.auditLogs.action, "POS_SALE_WITH_DELETED_PRODUCT")));
    expect(logged).toHaveLength(1);
    expect(logged[0].details).toEqual({ lines: [{ productId: old.id, description: "Old sugar" }] });
  });

  test("a sale recorded before its product was deleted is not recorded again afterwards", async () => {
    const old = await addProduct(owner, company.id, "Old flour");
    const sale = phoneSale([line(old)]);
    const first = await send(sale);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    await deleteProduct(old.id);
    const again = await send(sale);
    expect(again.body).toMatchObject({ id: first.body.id, duplicateReplay: true });
    expect(await salesAt(sale.issueDate)).toHaveLength(1);
  });

  test("another company's product is still refused, alone or beside a deleted one", async () => {
    const old = await addProduct(owner, company.id, "Old rice");
    await deleteProduct(old.id);
    const before = await stockOf(rivalTea.id);
    for (const items of [[line(rivalTea)], [line(old), line(rivalTea)]]) {
      const sale = phoneSale(items);
      const res = await send(sale);
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(`Product ${rivalTea.id} does not belong to this company`);
      expect(await salesAt(sale.issueDate)).toHaveLength(0);
    }
    expect(await stockOf(rivalTea.id)).toBe(before);
  });

  test("a deleted product is still refused on an ordinary invoice, or with no name or a negative amount", async () => {
    const old = await addProduct(owner, company.id, "Old beans");
    await deleteProduct(old.id);
    expect((await call(owner, "POST", at("/invoices"), phoneSale([line(old)], { isPos: false }))).status).toBe(400);
    for (const extra of [{ description: " " }, { quantity: "-1" }, { unitPrice: "-10" }]) {
      expect((await send(phoneSale([line(old, extra)]))).status).toBe(400);
    }
  });
});
