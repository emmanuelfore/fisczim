/**
 * Invoices sent in by outside software, through the real routes and a real PostgreSQL database.
 * The revenue authority is a stand-in: nothing leaves this computer.
 *
 * Skipped unless TEST_DATABASE_URL names a disposable local database whose name contains
 * "qa" or "test" and which already has the schema. It writes data and does not clean up.
 */
import crypto from "crypto";
import express from "express";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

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

describe.skipIf(!enabled)("invoices from outside software", () => {
  let server: Server, base = "", db: any, storage: any, schema: any, sql: any, company: any, send: any, sendNote: any;
  const owner = crypto.randomUUID(), suffix = String(Date.now()).slice(-7);
  let receipt = 0;

  const post = async (path: string, body: any) => {
    const res = await fetch(`${base}/api/companies/${company.id}/zimra/${path}`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Test-User": owner }, body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() as any };
  };
  const xml = (amount: string, currency: string) => ({
    items: `<ITEMS><ITEM><HH>1</HH><ITEMNAME1>Widget</ITEMNAME1><QTY>1</QTY><PRICE>${amount}</PRICE><AMT>${amount}</AMT><TAXR>15.5</TAXR></ITEM></ITEMS>`,
    currencies: `<CurrenciesReceived><Currency><Name>${currency}</Name><Amount>${amount}</Amount><Rate>1</Rate></Currency></CurrenciesReceived>`,
  });
  const transact = (number: string, extra: any = {}) => {
    const amount = extra.INVOICEAMOUNT ?? "115.50", currency = extra.CURRENCY ?? "USD";
    return post("transact", {
      CURRENCY: currency, INVOICENUMBER: number, INVOICEAMOUNT: amount, INVOICETAXAMOUNT: "15.50", INVOICEFLAG: "01", TAXINCLUSIVE: true,
      ITEMSXML: xml(amount, currency).items, CURRENCIES: xml(amount, currency).currencies, ...extra,
    });
  };
  const saved = async (number: string) => (await db.execute(sql`
    SELECT id, status, exchange_rate::float AS rate FROM invoices WHERE company_id = ${company.id} AND external_ref = ${number} ORDER BY id`)).rows;
  const entries = async (number: string) => (await db.execute(sql`
    SELECT j.id, l.type, a.code, l.amount::float AS amount, l.base_amount::float AS base
    FROM invoices i JOIN journal_entries j ON j.company_id = i.company_id AND j.reference_type = 'INVOICE' AND j.reference_id = i.id::text
    JOIN ledger_entries l ON l.journal_entry_id = j.id JOIN accounts a ON a.id = l.account_id
    WHERE i.company_id = ${company.id} AND i.external_ref = ${number}`)).rows as any[];
  const sum = (rows: any[], type: string) => rows.filter((r) => r.type === type).reduce((n, r) => n + r.base, 0);

  beforeAll(async () => {
    for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
    schema = await import("../../shared/schema.js");
    ({ sql } = await import("drizzle-orm"));
    ({ db } = await import("../db.js"));
    ({ storage } = await import("../storage.js"));
    const { ZimraDevice } = await import("../zimra.js");
    send = vi.spyOn(ZimraDevice.prototype, "fiscalizeInvoice");
    sendNote = vi.spyOn(ZimraDevice.prototype, "submitReceipt").mockImplementation(async () => {
      receipt++;
      return { response: { receiptID: receipt }, signature: "c2ln", hash: `HASH-${receipt}`, verificationCode: "V", synced: true } as any;
    });
    vi.spyOn(ZimraDevice.prototype, "getConfig").mockResolvedValue({
      qrUrl: "https://qr.test", applicableTaxes: [{ taxID: 3, taxPercent: 15.5, taxName: "Standard rated 15.5%" }, { taxID: 2, taxPercent: 0, taxName: "Zero rated 0%" }],
    } as any);
    vi.spyOn(ZimraDevice.prototype, "getStatus").mockImplementation(async () => ({
      fiscalDayStatus: "FiscalDayOpened", lastFiscalDayNo: 1, lastReceiptGlobalNo: receipt,
    }) as any);
    await db.insert(schema.users).values({ id: owner, email: `${owner}@example.test`, password: "x", name: "Test" } as any);
    company = await storage.createCompany({
      name: `Outside ${suffix}`, address: "1 Test St", city: "Harare", phone: "0", email: "qa@example.test", vatNumber: "220000000",
    }, owner);
    await storage.updateCompany(company.id, { fdmsDeviceId: "1", fdmsDeviceSerialNo: "QA", zimraEnvironment: "test", vatRegistered: true, tin: `200${suffix}`,
      zimraPrivateKey: "KEY", zimraCertificate: "CERT", fiscalDayOpen: true, currentFiscalDayNo: 1, fiscalDayOpenedAt: new Date(Date.now() - 3_600_000),
    } as any);
    const { registerRoutes } = await import("../routes.js");
    const app = express();
    app.use(express.json());
    server = createServer(app);
    await registerRoutes(server, app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 90_000);

  beforeEach(() => {
    send.mockReset();
    send.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      receipt++;
      return { hash: `HASH-${receipt}`, qrCode: `https://qr.test/${receipt}`, verificationCode: "V", receiptGlobalNo: receipt, receiptCounter: receipt };
    });
  });
  afterAll(async () => { await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())); });

  test("an accepted invoice reaches the accounts once", async () => {
    const first = await transact("OUT-1");
    expect(first.body.Code, JSON.stringify(first.body)).toBe("1");
    expect(await saved("OUT-1")).toMatchObject([{ status: "issued" }]);
    const rows = await entries("OUT-1");
    expect(sum(rows, "DEBIT")).toBeCloseTo(115.5, 2);
    expect(rows.filter((r) => r.type === "CREDIT").map((r) => r.amount).sort((a, b) => a - b)).toEqual([15.5, 100]);

    const again = await transact("OUT-1");
    expect(again.body.Code).toBe("1");
    expect(send).toHaveBeenCalledTimes(1);
    expect(await entries("OUT-1")).toHaveLength(rows.length);
    expect(await storage.postIssuedInvoice(company.id, (await saved("OUT-1"))[0].id)).toBe(false);
  });

  test("the extended format does the same", async () => {
    const { items, currencies } = xml("115.50", "USD");
    const res = await post("transact-ext", {
      Currency: "USD", InvoiceNumber: "OUT-2", InvoiceAmount: "115.50", InvoiceTaxAmount: "15.50", InvoiceFlag: "01", TaxInclusive: true,
      ItemsXML: items, Currencies: currencies, CustomerRegisteredName: "Buyer",
    });
    expect(res.body.Code, JSON.stringify(res.body)).toBe("1");
    expect(sum(await entries("OUT-2"), "DEBIT")).toBeCloseTo(115.5, 2);
  });

  test("a credit note saved with negative amounts reverses the sale", async () => {
    const [original] = await saved("OUT-1");
    const { rows: [note] } = await db.execute(sql`
      INSERT INTO invoices (company_id, customer_id, invoice_number, external_ref, issue_date, due_date, currency, subtotal, tax_amount, total, status, transaction_type, related_invoice_id)
      SELECT company_id, customer_id, 'OUT-CN', 'OUT-CN', now(), now(), 'USD', -100, -15.5, -115.5, 'issued', 'CreditNote', id FROM invoices WHERE id = ${original.id} RETURNING id`);
    expect(await storage.postIssuedInvoice(company.id, note.id)).toBe(true);
    const rows = await entries("OUT-CN");
    expect(rows.filter((r) => r.type === "DEBIT").map((r) => r.amount).sort((x, y) => x - y)).toEqual([15.5, 100]);
    expect(sum(rows, "CREDIT")).toBeCloseTo(115.5, 2);
  });

  const credit = (number: string, extra: any = {}) => transact(number, {
    INVOICEFLAG: "02", INVOICEAMOUNT: "-115.50", INVOICETAXAMOUNT: "-15.50", ORIGINALINVOICENUMBER: "OUT-20", INVOICECOMMENT: "Goods returned",
    ITEMSXML: "<ITEMS><ITEM><ITEMNAME1>Widget</ITEMNAME1><QTY>-1</QTY><PRICE>115.50</PRICE><AMT>-115.50</AMT><TAXR>15.5</TAXR></ITEM></ITEMS>", ...extra,
  });

  test("a credit note names its original, is sent like one made here, and reverses the sale", async () => {
    expect((await transact("OUT-20")).body.Code).toBe("1");
    const res = await credit("OUT-CN20");
    expect(res.body.Code, JSON.stringify(res.body)).toBe("1");
    expect(sendNote).toHaveBeenCalledTimes(1);
    const sent = sendNote.mock.calls[0][0];
    expect(sent).toMatchObject({ receiptType: "CreditNote", invoiceNo: "OUT-CN20", receiptNotes: "Goods returned", receiptTotal: -115.5 });
    expect(sent.creditDebitNote).toMatchObject({ deviceID: 1, fiscalDayNo: 1, receiptGlobalNo: expect.any(Number) });
    expect(sent.receiptLines[0].receiptLineQuantity).toBe(1);
    expect(sum(await entries("OUT-CN20"), "CREDIT")).toBeCloseTo(115.5, 2);

    const again = await credit("OUT-CN20");
    expect(again.body.Code).toBe("1");
    expect((await credit("OUT-CN21")).body.Code).toBe("0"); // the invoice is already fully credited
    expect(sendNote).toHaveBeenCalledTimes(1);
  });

  test("a credit note that does not say what it reverses is refused and not saved", async () => {
    for (const extra of [{ ORIGINALINVOICENUMBER: "" }, { ORIGINALINVOICENUMBER: "", INVOICECOMMENT: "" }, { INVOICECOMMENT: "" }, { ORIGINALINVOICENUMBER: "NOPE" }]) {
      const res = await credit("OUT-CN22", extra);
      expect(res.status, JSON.stringify(res.body)).toBe(422);
    }
    expect(await saved("OUT-CN22")).toEqual([]);
  });

  test("another company's invoice cannot be posted", async () => {
    await expect(storage.postIssuedInvoice(company.id + 1, (await saved("OUT-1"))[0].id)).resolves.toBe(false);
  });

  test("a refused invoice stays out of the accounts", async () => {
    send.mockRejectedValue(new Error("Refused"));
    expect((await transact("OUT-3")).body.Code).toBe("0");
    expect(await saved("OUT-3")).toMatchObject([{ status: "draft" }]);
    expect(await entries("OUT-3")).toEqual([]);
  });

  test("the same document sent five times at once is one sale", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => transact("OUT-4")));
    expect(results.map((r) => r.body.Code)).toEqual(Array(5).fill("1"));
    expect(new Set(results.map((r) => r.body.Data?.receipt?.hash ?? r.body.receipt?.hash)).size).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await saved("OUT-4")).toHaveLength(1);
    expect(sum(await entries("OUT-4"), "DEBIT")).toBeCloseTo(115.5, 2);
  });

  test("a foreign amount is converted at the company's rate", async () => {
    const [zwg] = (await storage.getCurrencies(company.id)).filter((c: any) => c.code === "ZWG");
    if (zwg) await storage.updateCurrency(zwg.id, { exchangeRate: "25", isActive: true });
    else await storage.createCurrency({ companyId: company.id, code: "ZWG", name: "ZiG", symbol: "ZiG", exchangeRate: "25", isActive: true });
    expect((await transact("OUT-5", { CURRENCY: "ZWG", INVOICEAMOUNT: "2500", INVOICETAXAMOUNT: "335.50" })).body.Code).toBe("1");
    expect(await saved("OUT-5")).toMatchObject([{ rate: 25 }]);
    expect(sum(await entries("OUT-5"), "DEBIT")).toBeCloseTo(100, 2);
  });

  test("when posting fails the receipt is still returned and the gap is recorded", async () => {
    const fail = vi.spyOn(storage, "postIssuedInvoice").mockRejectedValueOnce(new Error("The period is locked"));
    expect((await transact("OUT-6")).body.Code).toBe("1");
    fail.mockRestore();
    const [{ id }] = await saved("OUT-6");
    const { rows } = await db.execute(sql`SELECT details FROM audit_logs WHERE company_id = ${company.id} AND action = 'INVOICE_POSTING_FAILED' AND entity_id = ${String(id)}`);
    expect(rows).toHaveLength(1);
    expect(await storage.postIssuedInvoice(company.id, id)).toBe(true);
    expect(sum(await entries("OUT-6"), "DEBIT")).toBeCloseTo(115.5, 2);
  });
});
