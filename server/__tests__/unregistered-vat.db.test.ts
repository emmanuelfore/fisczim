/**
 * A company that is not registered for VAT must never charge it, whichever way the document is
 * made, even when its products, templates or older orders still carry a VAT rate.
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

describe.skipIf(!enabled)("VAT on documents, by registration", () => {
  let server: Server, base = "", db: any, storage: any, schema: any, eq: any;
  const owner = crypto.randomUUID(), suffix = String(Date.now()).slice(-7);
  const sides: Record<string, any> = {};

  const post = async (side: any, path: string, body: any, apiKey = false) => {
    const res = await fetch(base + path, {
      method: "POST", body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", "X-Company-ID": String(side.company.id),
        ...(apiKey ? { "X-API-Key": side.key } : { "X-Test-User": owner }) } as any,
    });
    return { status: res.status, body: await res.json().catch(() => null) as any };
  };
  const latest = async (side: any) => {
    const [row] = await db.select().from(schema.invoices).where(eq(schema.invoices.companyId, side.company.id))
      .orderBy((await import("drizzle-orm")).desc(schema.invoices.id)).limit(1);
    const lines = await db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, row.id));
    return { tax: Number(row.taxAmount), total: Number(row.total), rates: lines.map((l: any) => Number(l.taxRate)), row };
  };

  beforeAll(async () => {
    for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
    schema = await import("../../shared/schema.js");
    ({ eq } = await import("drizzle-orm"));
    ({ db } = await import("../db.js"));
    ({ storage } = await import("../storage.js"));
    await db.insert(schema.users).values({ id: owner, email: `${owner}@example.test`, password: "x", name: "Test" } as any);
    for (const registered of [true, false]) {
      let company = await storage.createCompany({
        name: `VAT ${registered} ${suffix}`, address: "1 Test St", city: "Harare", phone: "0", email: "qa@example.test", vatNumber: "",
      }, owner);
      const key = crypto.randomUUID();
      company = await storage.updateCompany(company.id, { vatRegistered: registered, vatEnabled: registered, apiKey: key } as any);
      const [tax] = await db.insert(schema.taxTypes).values(
        { companyId: company.id, code: "S", name: "Standard rated", rate: "15.50", zimraTaxId: "515", effectiveFrom: "2020-01-01" } as any).returning();
      const [product] = await db.insert(schema.products).values(
        { companyId: company.id, name: "Tea", price: "100.00", taxRate: "15.50", taxTypeId: tax.id, isTracked: false } as any).returning();
      const customer = await storage.createCustomer({ companyId: company.id, name: "Buyer" } as any);
      sides[String(registered)] = { company, tax, product, customer, key };
    }
    const { registerRoutes } = await import("../routes.js");
    const app = express();
    app.use(express.json());
    server = createServer(app);
    await registerRoutes(server, app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 90_000);
  afterAll(async () => { await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())); });

  const cases: Array<[boolean, number]> = [[true, 15.5], [false, 0]];

  test.each(cases)("invoice API, registered %s", async (registered, vat) => {
    const side = sides[String(registered)];
    for (const item of [{ description: "Tea", productId: side.product.id }, { description: "Loose", taxRate: 15.5 }]) {
      await post(side, "/api/v1/invoices", { customerId: side.customer.id, items: [{ ...item, quantity: 1, unitPrice: 100 }] }, true);
      const { row, ...amounts } = await latest(side);
      expect(amounts).toEqual({ tax: vat, total: 100 + vat, rates: [vat] });
    }
  });

  test.each(cases)("fiscalize API, registered %s", async (registered, vat) => {
    const side = sides[String(registered)];
    const send = async (item: any, extra: any = {}) => {
      const invoiceNumber = `API-${crypto.randomUUID().slice(0, 8)}`;
      await post(side, "/api/v1/fiscalize", { invoiceNumber, items: [{ name: "Tea", quantity: 1, ...item }], ...extra }, true);
      const found = await latest(side);
      expect(found.row.invoiceNumber).toBe(invoiceNumber);
      return found;
    };
    expect(await send({ unitPrice: 100 })).toMatchObject({ tax: vat, total: 100 + vat, rates: [vat] });
    // The customer pays the same when the price already includes VAT.
    expect(await send({ unitPrice: 115.5, taxInclusive: true })).toMatchObject({ tax: vat, total: 115.5 });
    // Signed at the till and printed already: the total cannot change any more.
    expect(await send({ unitPrice: 100 }, { offlineSignature: "c2ln" })).toMatchObject({ total: 115.5 });
  });

  test("a credit note still matches an older invoice that carried VAT", async () => {
    const side = sides.false, line = { quantity: 1, unitPrice: 100 }, reason = "Goods returned by the customer";
    for (const path of ["fiscalize", "invoices"]) {
      // Sold before the company's registration ended.
      const number = `OLD-${path}`;
      await post(side, "/api/v1/fiscalize", { invoiceNumber: number, items: [{ name: "Tea", ...line }] }, true);
      const { row: old } = await latest(side);
      await db.update(schema.invoices).set({ taxAmount: "15.50", total: "115.50", fiscalCode: "X" }).where(eq(schema.invoices.id, old.id));
      await db.update(schema.invoiceItems).set({ taxRate: "15.50" }).where(eq(schema.invoiceItems.invoiceId, old.id));

      const res = await post(side, `/api/v1/${path}`, path === "fiscalize"
        ? { transactionType: "CreditNote", relatedInvoiceNumber: number, creditNoteReason: reason, items: [{ name: "Tea", ...line }] }
        : { transactionType: "CreditNote", relatedInvoiceId: old.id, customerId: old.customerId, notes: reason, items: [{ description: "Tea", taxRate: 15.5, ...line }] }, true);
      expect(await latest(side), JSON.stringify(res.body)).toMatchObject({ tax: 15.5, total: 115.5, row: { transactionType: "CreditNote", relatedInvoiceId: old.id } });
    }
  });

  test.each(cases)("recurring invoices, registered %s", async (registered, vat) => {
    const side = sides[String(registered)];
    await db.insert(schema.recurringInvoices).values({
      companyId: side.company.id, customerId: side.customer.id, description: "Monthly", frequency: "monthly", nextRunDate: new Date(Date.now() - 1000),
      items: [{ productId: side.product.id, description: "Tea", quantity: 1, unitPrice: 100, taxRate: 15.5 }],
    } as any);
    await (await import("../jobs.js")).processRecurringInvoices();
    const made = await latest(side);
    expect(made.row.notes).toContain("recurring");
    expect(made).toMatchObject({ tax: vat, total: 100 + vat, rates: [vat] });
  });

  test.each(cases)("sales orders, direct and from an older quotation, registered %s", async (registered, vat) => {
    const side = sides[String(registered)];
    const direct = await post(side, "/api/sales-orders", { customerId: side.customer.id,
      items: [{ productId: side.product.id, description: "Tea", quantity: 1, unitPrice: "100", taxRate: 15.5, taxTypeId: side.tax.id }] });
    expect(direct.status, JSON.stringify(direct.body)).toBeLessThan(300);

    const [quote] = await db.insert(schema.quotations).values({
      companyId: side.company.id, customerId: side.customer.id, quotationNumber: `Q-${suffix}`, issueDate: new Date(), expiryDate: new Date(),
      subtotal: "100.00", taxAmount: "15.50", total: "115.50", status: "approved",
    } as any).returning();
    await db.insert(schema.quotationItems).values({ quotationId: quote.id, productId: side.product.id, description: "Tea", quantity: "1", unitPrice: "100",
      taxRate: "15.50", taxTypeId: side.tax.id, lineTotal: "100.00" } as any);
    const converted = await post(side, "/api/sales-orders/from-quotation", { quotationId: quote.id });
    expect(converted.status, JSON.stringify(converted.body)).toBeLessThan(300);

    const orders = await db.select().from(schema.salesOrders).where(eq(schema.salesOrders.companyId, side.company.id));
    expect(orders).toHaveLength(2);
    for (const order of orders) {
      expect([Number(order.taxAmount), Number(order.total)]).toEqual([vat, 100 + vat]);
      const lines = await db.select().from(schema.salesOrderItems).where(eq(schema.salesOrderItems.salesOrderId, order.id));
      expect(lines.map((l: any) => [Number(l.taxRate), l.taxTypeId])).toEqual([[vat, registered ? side.tax.id : null]]);
    }
  });

  test("an old 15% from an open page or an untyped product is charged at the current rate", async () => {
    const side = sides.true;
    const [old] = await db.insert(schema.products).values({ companyId: side.company.id, name: "Old stock", price: "100.00", taxRate: "15.00", isTracked: false } as any).returning();
    const make = (item: any, extra: any = {}) => post(side, `/api/companies/${side.company.id}/invoices`, {
      companyId: side.company.id, customerId: side.customer.id, issueDate: new Date(), dueDate: new Date(), currency: "USD", status: "draft",
      taxInclusive: false, subtotal: "0", taxAmount: "0", total: "0", items: [{ description: "Work", quantity: "1", unitPrice: "100", lineTotal: "100", taxRate: "15", ...item }], ...extra });
    for (const item of [{}, { productId: old.id }]) {
      const res = await make(item);
      expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
      expect(await latest(side)).toMatchObject({ tax: 15.5, total: 115.5, rates: [15.5] });
    }
    const [before] = await db.insert(schema.invoices).values({ companyId: side.company.id, customerId: side.customer.id, invoiceNumber: "AT-15", issueDate: new Date(), dueDate: new Date(),
      currency: "USD", subtotal: "100.00", taxAmount: "15.00", total: "115.00", status: "issued", transactionType: "FiscalInvoice" } as any).returning();
    await db.insert(schema.invoiceItems).values({ invoiceId: before.id, description: "Work", quantity: "1", unitPrice: "100", taxRate: "15.00", lineTotal: "100.00" } as any);
    const note = await make({}, { transactionType: "CreditNote", relatedInvoiceId: before.id, notes: "Goods returned by the customer" });
    expect(note.status, JSON.stringify(note.body)).toBeLessThan(300);
    expect(await latest(side)).toMatchObject({ tax: 15, total: 115, rates: [15] });
  });

  test.each(cases)("vehicle invoices, registered %s", async (registered, vat) => {
    const side = sides[String(registered)];
    const [vehicle] = await db.insert(schema.vehicles).values({ companyId: side.company.id, stockNumber: `S-${suffix}`, make: "Toyota", model: "Hilux",
      accountingModel: "principal", customerId: side.customer.id, salePrice: "100.00" } as any).returning();
    const res = await post(side, `/api/companies/${side.company.id}/vehicles/${vehicle.id}/invoice`, { taxTypeId: side.tax.id });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    expect(await latest(side)).toMatchObject({ tax: vat, total: 100 + vat, rates: [vat] });
  });
});
