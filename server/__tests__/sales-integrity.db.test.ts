/**
 * Till sales end to end against a real PostgreSQL database: routes, storage, ledger triggers
 * and fiscalization, with a stand-in for the ZIMRA gateway that applies its published checks.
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

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const cents = (value: number) => Math.round(value * 100);
/** The tax list ZIMRA gives real devices. */
const liveTaxes = [
  { taxID: 2, taxName: "Zero rate 0%", taxPercent: 0 }, { taxID: 3, taxName: "Exempt" },
  { taxID: 514, taxName: "Non-VAT Withholding Tax", taxPercent: 5 }, { taxID: 515, taxName: "Standard rated 15.5%", taxPercent: 15.5 },
];
const harareNow = () => new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 19);

type FakeDevice = {
  open: boolean; day: number; openedAt: string; counter: number; global: number; hash: string | null;
  receipts: any[]; signatures: string[]; closed: any[];
};
const fdms = vi.hoisted(() => ({ devices: new Map<string, any>(), problems: [] as string[] }));
const deviceOf = (id: string): FakeDevice => {
  if (!fdms.devices.has(id)) {
    fdms.devices.set(id, { open: false, day: 0, openedAt: "", counter: 0, global: 0, hash: null, receipts: [], signatures: [], closed: [] });
  }
  return fdms.devices.get(id);
};

function countersOf(receipts: any[]) {
  const totals = new Map<string, number>();
  const add = (key: string, value: number) => totals.set(key, (totals.get(key) || 0) + cents(value));
  for (const receipt of receipts) {
    const kind = receipt.receiptType === "CreditNote" ? "CreditNote" : "Sale";
    for (const tax of receipt.receiptTaxes) {
      add(`${kind}ByTax-${tax.taxID}`, tax.salesAmountWithTax);
      if (tax.taxPercent) add(`${kind}TaxByTax-${tax.taxID}`, tax.taxAmount);
    }
    for (const payment of receipt.receiptPayments) add(`BalanceByMoneyType-${payment.moneyTypeCode}`, payment.paymentAmount);
  }
  return Object.fromEntries([...totals].filter(([, value]) => value !== 0).sort());
}

function gateway(deviceId: string, endpoint: string, data: any) {
  const device = deviceOf(deviceId);
  const check = (ok: boolean, code: string, detail: any = "") => { if (!ok) fdms.problems.push(`${deviceId} ${code} ${JSON.stringify(detail)}`); };
  if (endpoint === "GetConfig") {
    return { applicableTaxes: liveTaxes, qrUrl: "https://fdmstest.zimra.co.zw" };
  }
  if (endpoint === "GetStatus") {
    return { fiscalDayStatus: device.closeFailed ? "FiscalDayCloseFailed" : device.open ? "FiscalDayOpened" : "FiscalDayClosed", lastFiscalDayNo: device.day, lastReceiptGlobalNo: device.global,
      ...(!device.open && device.manualQuantities ? { fiscalDayReconciliationMode: "Manual", fiscalDayDocumentQuantities: device.manualQuantities } : {}) };
  }
  if (endpoint === "OpenDay") {
    check(!device.open, "OPEN_TWICE");
    check(Math.abs(Date.parse(`${data.fiscalDayOpened}Z`) - Date.parse(`${harareNow()}Z`)) < 60_000, "OPEN_TIME", data);
    Object.assign(device, { open: true, day: data.fiscalDayNo, openedAt: data.fiscalDayOpened, counter: 0, hash: null, receipts: [] });
    return { fiscalDayNo: data.fiscalDayNo };
  }
  if (endpoint === "SubmitReceipt") {
    const r = data.receipt;
    const lines = r.receiptLines.reduce((sum: number, line: any) => sum + cents(line.receiptLineTotal), 0);
    const taxes = r.receiptTaxes.reduce((sum: number, tax: any) => sum + cents(tax.taxAmount), 0);
    const buckets = r.receiptTaxes.reduce((sum: number, tax: any) => sum + cents(tax.salesAmountWithTax), 0);
    check(device.open && r.fiscalDayNo === device.day, "DAY", r.fiscalDayNo);
    check(r.receiptCounter === device.counter + 1, "RCPT011", [r.receiptCounter, device.counter]);
    check(r.receiptGlobalNo === device.global + 1, "RCPT012", [r.receiptGlobalNo, device.global]);
    check(r.receiptDate >= device.openedAt, "RCPT014", [r.receiptDate, device.openedAt]);
    check(cents(r.receiptTotal) === lines + (r.receiptLinesTaxInclusive ? 0 : taxes), "RCPT019/037", [r.receiptTotal, lines, taxes]);
    check(cents(r.receiptTotal) === buckets, "RCPT038", [r.receiptTotal, buckets]);
    check(cents(r.receiptTotal) === r.receiptPayments.reduce((sum: number, p: any) => sum + cents(p.paymentAmount), 0), "RCPT039", r.receiptPayments);
    for (const line of r.receiptLines) {
      if (line.receiptLinePrice != null) {
        check(cents(line.receiptLinePrice * line.receiptLineQuantity) === cents(line.receiptLineTotal), "RCPT024", line);
      }
    }
    for (const tax of [...r.receiptLines, ...r.receiptTaxes]) {
      if (r.receiptType === "CreditNote") continue; // ZIMRA compares a note with its original instead (RCPT036).
      check(liveTaxes.some((live) => live.taxID === tax.taxID && live.taxPercent === tax.taxPercent), "RCPT025", [tax.taxID, tax.taxPercent]);
    }
    // Spec 13.2.1, written out here rather than taken from the code under test.
    const signed = `${deviceId}${r.receiptType.toUpperCase()}${r.receiptCurrency}${r.receiptGlobalNo}${r.receiptDate}${cents(r.receiptTotal)}`
      + [...r.receiptTaxes].sort((a: any, b: any) => a.taxID - b.taxID)
        .map((t: any) => `${t.taxCode}${t.taxPercent == null ? "" : Number(t.taxPercent).toFixed(2)}${cents(t.taxAmount)}${cents(t.salesAmountWithTax)}`).join("")
      + (device.hash || "");
    const { hash, signature } = r.receiptDeviceSignature;
    check(crypto.createHash("sha256").update(signed).digest("base64") === hash, "RCPT020 hash", signed);
    check(crypto.verify("sha256", Buffer.from(signed), publicKey, Buffer.from(signature, "base64")), "RCPT020 signature");
    Object.assign(device, { counter: r.receiptCounter, global: r.receiptGlobalNo, hash });
    device.receipts.push(r);
    device.signatures.push(signature);
    return { receiptID: device.global, operationID: "op", receiptServerSignature: { hash: "h", signature: "s" }, validationErrors: [] };
  }
  if (endpoint === "CloseDay") {
    const sent = Object.fromEntries(data.fiscalDayCounters.filter((c: any) => cents(c.fiscalCounterValue) !== 0)
      .map((c: any) => [`${c.fiscalCounterType}-${c.fiscalCounterMoneyType ?? c.fiscalCounterTaxID}`, cents(c.fiscalCounterValue)]).sort());
    const expected = countersOf(device.receipts);
    check(JSON.stringify(sent) === JSON.stringify(expected), "COUNTERS", { sent, expected });
    for (const counter of data.fiscalDayCounters.filter((c: any) => c.fiscalCounterTaxID && !c.fiscalCounterType.startsWith("CreditNote"))) {
      check(liveTaxes.some((live) => live.taxID === counter.fiscalCounterTaxID && live.taxPercent === counter.fiscalCounterTaxPercent), "COUNTER_TAX", counter);
    }
    check(data.receiptCounter === device.counter, "CLOSE_COUNTER", [data.receiptCounter, device.counter]);
    check(data.fiscalDayDate === device.openedAt.slice(0, 10), "CLOSE_DATE", [data.fiscalDayDate, device.openedAt]);
    device.closed.push(data);
    device.open = false;
    device.closeFailed = false;
    return { operationID: "op" };
  }
  throw new Error(`Unexpected gateway call ${endpoint}`);
}

vi.mock("axios", async (original) => {
  const actual: any = await original();
  const create = () => ({
    request: async ({ url, data }: any) => {
      const [, deviceId, endpoint] = url.match(/\/Device\/v1\/([^/]+)\/(\w+)/);
      return { status: 200, data: gateway(deviceId, endpoint, data) };
    },
    interceptors: { request: { use() {} }, response: { use() {} } },
  });
  return { ...actual, default: { ...actual.default, create } };
});

const ownerId = crypto.randomUUID();
vi.mock("../auth.js", () => ({
  setupAuth: (app: any) => app.use((req: any, _res: any, next: any) => {
    req.user = { id: ownerId, email: "owner@example.test", isSuperAdmin: false };
    req.isAuthenticated = () => true;
    next();
  }),
}));

describe.skipIf(!enabled)("till sales on a real database", () => {
  let server: Server, base = "", db: any, storage: any, schema: any, sql: any, eq: any;
  let company: any, ownDevice: any, sharedDevice: any, customer: any, tea: any, bread: any, vat: any, zero: any;
  const suffix = String(Date.now()).slice(-7);
  const companyDevice = `1${suffix}`, branchDevice = `2${suffix}`;

  // The till sends each sale's key as a header, which is what tells a repeat from a new sale.
  const call = async (method: string, path: string, { idempotencyKey, ...body }: any = {}, branchId?: number) => {
    const res = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", "X-Company-ID": String(company.id), ...(branchId ? { "X-Branch-ID": String(branchId) } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) },
      body: method === "GET" ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) as any };
  };

  /** A cart as the till sends it: `spread` is how the current till sends the discount, otherwise as older tills did. */
  const sale = async (cart: Array<[any, number]>, options: { discount?: number; spread?: boolean; inclusive?: boolean; branchId?: number; extra?: any } = {}) => {
    const { discount = 0, spread = true, inclusive = true, branchId, extra } = options;
    const { allocateOrderDiscount } = await import("../../shared/order-discount.js");
    const lines = cart.map(([product, quantity]) => ({
      productId: product.id, description: product.name, quantity: String(quantity), unitPrice: product.price,
      taxRate: product.taxRate, taxTypeId: product.taxTypeId, gross: Math.round(Number(product.price) * quantity * 100) / 100,
    }));
    const parts = spread
      ? allocateOrderDiscount(lines.map((l) => ({ amount: l.gross, taxRate: Number(l.taxRate) })), discount, inclusive)
      : lines.map(() => 0);
    return {
      companyId: company.id, customerId: customer.id, branchId, issueDate: new Date(), dueDate: new Date(), currency: "USD", exchangeRate: "1",
      paymentMethod: "CASH", status: "issued", isPos: true, isFiscalized: true, transactionType: "FiscalInvoice", taxInclusive: inclusive,
      idempotencyKey: crypto.randomUUID(), discountAmount: spread ? "0" : String(discount), subtotal: "0", taxAmount: "0", total: "0",
      items: lines.map(({ gross, ...l }, i) => ({ ...l, discountAmount: parts[i].toFixed(2), lineTotal: (gross - parts[i]).toFixed(2) })),
      ...extra,
    };
  };
  const sell = async (...args: Parameters<typeof sale>) => {
    const res = await call("POST", `/api/companies/${company.id}/invoices`, await sale(...args), args[1]?.branchId);
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    return storage.getInvoice(res.body.id);
  };
  const ledgerOf = async (invoiceId: number) => {
    const { rows } = await db.execute(sql`
      SELECT l.type, a.type AS account_type, a.name, sum(l.base_amount)::float AS amount FROM journal_entries j
      JOIN ledger_entries l ON l.journal_entry_id = j.id JOIN accounts a ON a.id = l.account_id
      WHERE j.company_id = ${company.id} AND j.reference_type = 'INVOICE' AND j.reference_id = ${String(invoiceId)}
      GROUP BY 1, 2, 3`);
    return rows as any[];
  };

  beforeAll(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    schema = await import("../../shared/schema.js");
    ({ sql, eq } = await import("drizzle-orm"));
    ({ db } = await import("../db.js"));
    ({ storage } = await import("../storage.js"));
    await db.insert(schema.users).values({ id: ownerId, email: `owner-${suffix}@example.test`, password: "x", name: "Owner" } as any);
    company = await storage.createCompany({ name: `QA ${suffix}`, address: "1 Test St", city: "Harare", phone: "0", email: "qa@example.test", vatNumber: "220000000" }, ownerId);
    const device = { zimraPrivateKey: privatePem, zimraCertificate: "cert", zimraEnvironment: "test", fdmsDeviceSerialNo: "QA", fdmsApiKey: "k" };
    company = await storage.updateCompany(company.id, { ...device, fdmsDeviceId: companyDevice } as any);
    [ownDevice, sharedDevice] = await db.insert(schema.branches).values([
      { companyId: company.id, name: "Own device", ...device, fdmsDeviceId: branchDevice }, { companyId: company.id, name: "Shared device" },
    ] as any).returning();
    [vat, zero] = await db.insert(schema.taxTypes).values([
      { companyId: company.id, code: "S", name: "Standard rated", rate: "15.50", zimraTaxId: "515", effectiveFrom: "2020-01-01" },
      { companyId: company.id, code: "Z", name: "Zero rated", rate: "0.00", zimraTaxId: "2", effectiveFrom: "2020-01-01" },
    ] as any).returning();
    customer = await storage.createCustomer({ companyId: company.id, name: "Walk-in Customer" } as any);
    [tea, bread] = await db.insert(schema.products).values([
      { companyId: company.id, name: "Tea", price: "115.50", taxRate: "15.50", taxTypeId: vat.id, isTracked: false, hsCode: "04021099" },
      { companyId: company.id, name: "Bread", price: "3.33", taxRate: "0.00", taxTypeId: zero.id, isTracked: false, hsCode: "19059000" },
    ] as any).returning();

    const { registerRoutes } = await import("../routes.js");
    const app = express();
    app.use(express.json());
    server = createServer(app);
    await registerRoutes(server, app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 90_000);

  afterAll(async () => { await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())); });

  test("an order discount lowers VAT, the ledger and the fiscal receipt alike", async () => {
    // 115.50 + 9.99 less 12.55, from the current till and from one that has not updated yet.
    const ids: number[] = [];
    for (const spread of [true, false]) {
      const invoice = await sell([[tea, 1], [bread, 3]], { discount: 12.55, spread });
      ids.push(invoice.id);
      expect(Number(invoice.total)).toBe(112.94);
      expect(Number(invoice.discountAmount)).toBe(12.55);
      expect(cents(Number(invoice.subtotal)) + cents(Number(invoice.taxAmount))).toBe(11294);
      expect(Number(invoice.taxAmount)).toBe(13.95); // 103.95 of taxable goods at 15.5%, not 15.50
      expect(invoice.fiscalCode).toBeTruthy();
      const receipt = deviceOf(companyDevice).receipts.at(-1);
      expect(receipt.receiptTotal).toBe(112.94);
      expect(receipt.receiptTaxes.find((t: any) => t.taxID === 515).taxAmount).toBe(13.95);

      const ledger = await ledgerOf(invoice.id);
      const credit = (match: RegExp) => ledger.filter((l) => l.type === "CREDIT" && match.test(l.name)).reduce((sum, l) => sum + l.amount, 0);
      expect(cents(credit(/vat|tax/i))).toBe(1395);
      expect(cents(ledger.filter((l) => l.type === "DEBIT").reduce((sum, l) => sum + l.amount, 0))).toBe(11294);
    }
    expect(new Set(ids).size).toBe(2);
    expect(fdms.problems).toEqual([]);
  });

  test("prices without tax are discounted consistently too", async () => {
    const invoice = await sell([[tea, 2], [bread, 1]], { discount: 20, spread: false, inclusive: false });
    expect(Math.abs(Number(invoice.total) - (231 * 1.155 + 3.33 - 20))).toBeLessThan(0.03);
    expect(cents(deviceOf(companyDevice).receipts.at(-1).receiptTotal)).toBe(cents(Number(invoice.total)));
    expect(fdms.problems).toEqual([]);
  });

  test("a discounted receipt signed at the till is submitted with the till's own signature", async () => {
    const { generateOfflineFiscalData } = await import("../../client/src/lib/fiscalization-offline.js");
    const { exactAdd2, exactDiv2, exactSub2 } = await import("../../shared/fiscal-money.js");
    const device = deviceOf(companyDevice);
    const body: any = await sale([[tea, 3], [tea, 1], [bread, 7]], { discount: 33.37 });
    const bucket = (rate: number) => body.items.filter((i: any) => Number(i.taxRate) === rate).reduce((sum: number, i: any) => exactAdd2(sum, i.lineTotal), 0);
    const receiptTaxes = [
      { taxID: 2, taxCode: "B", taxPercent: 0, taxAmount: 0, salesAmountWithTax: bucket(0) },
      { taxID: 515, taxCode: "A", taxPercent: 15.5, taxAmount: exactSub2(bucket(15.5), exactDiv2(bucket(15.5), 1.155)), salesAmountWithTax: bucket(15.5) },
    ];
    // A receipt must be later than the last one, whose time moves ahead when sales come fast.
    while (Date.parse(harareNow()) < Date.parse(device.receipts.at(-1).receiptDate) + 2000) await new Promise((resolve) => setTimeout(resolve, 250));
    const offlineDate = harareNow();
    const signed = await generateOfflineFiscalData({
      receiptData: { receiptType: "FISCALINVOICE", receiptCurrency: "USD", receiptGlobalNo: device.global + 1, receiptDate: offlineDate,
        receiptTotal: exactAdd2(bucket(0), bucket(15.5)), receiptTaxes },
      previousReceiptHash: device.hash, deviceId: companyDevice, privateKeyPem: privatePem,
    });
    const res = await call("POST", `/api/companies/${company.id}/invoices`, {
      ...body, fiscalSignature: signed.signature, receiptGlobalNo: device.global + 1, receiptCounter: device.counter + 1,
      fiscalDayNo: device.day, offlinePreviousHash: device.hash, offlineDate, _localSigned: true,
    });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    expect(fdms.problems).toEqual([]);
    expect(device.signatures.at(-1)).toBe(signed.signature);
  });

  test("a sale saved before the change, still waiting to be fiscalized, is submitted at the price paid", async () => {
    const old = await sell([[tea, 1]], { extra: { isFiscalized: false } });
    await db.update(schema.invoices).set({ subtotal: "100.00", taxAmount: "15.50", total: "105.50", discountAmount: "10.00" }).where(eq(schema.invoices.id, old.id));
    const { processInvoiceFiscalization } = await import("../lib/fiscalization.js");
    await processInvoiceFiscalization(old.id, company.id, ownerId, false, undefined, true);
    expect(deviceOf(companyDevice).receipts.at(-1).receiptTotal).toBe(105.5);
    expect(fdms.problems).toEqual([]);
  });

  test("a VAT-registered company sends VAT even when VAT is not the default for new items", async () => {
    await db.update(schema.companies).set({ vatEnabled: false }).where(eq(schema.companies.id, company.id));
    try {
      await sell([[tea, 1]]);
      const receipt = deviceOf(companyDevice).receipts.at(-1);
      expect(receipt.receiptTaxes).toEqual([expect.objectContaining({ taxID: 515, taxPercent: 15.5 })]);
      expect(receipt.receiptTaxes[0].taxAmount).toBeGreaterThan(0);
      expect(fdms.problems).toEqual([]);
    } finally {
      await db.update(schema.companies).set({ vatEnabled: true }).where(eq(schema.companies.id, company.id));
    }
  });

  test("each device closes its day with its own receipts only", async () => {
    await sell([[tea, 1]], { branchId: ownDevice.id });
    await sell([[bread, 2]], { branchId: ownDevice.id, discount: 1 });
    await sell([[tea, 2]], { branchId: sharedDevice.id });
    expect(deviceOf(branchDevice).day).toBe(deviceOf(companyDevice).day); // same day number, different device
    expect(deviceOf(branchDevice).receipts).toHaveLength(2);
    await new Promise((resolve) => setTimeout(resolve, 200)); // receipt logs are written in the background

    // Receipts from the test device used before going live share the day number but not the day.
    const [log] = await db.select().from(schema.zimraLogs).where(eq(schema.zimraLogs.endpoint, "Invoice Submission")).limit(1);
    const other: any = log.requestPayload;
    for (const receiptCounter of [1, 99]) {
      await storage.createZimraLog({ companyId: company.id, endpoint: "Invoice Submission", responsePayload: {},
        requestPayload: { deviceID: 1, receipt: { ...other.receipt, fiscalDayNo: 1, receiptCounter, receiptCurrency: "ZWG" } } } as any);
    }
    const companyCounters = await storage.calculateFiscalCounters(company.id, 1);
    expect(companyCounters.some((counter: any) => counter.fiscalCounterCurrency === "ZWG")).toBe(false);

    const branchCounters = await storage.calculateFiscalCounters(company.id, 1, ownDevice.id);
    const cash = (counters: any[]) => counters.find((c) => c.fiscalCounterType === "BalanceByMoneyType")?.fiscalCounterValue;
    expect(cash(branchCounters)).toBe(121.16);
    expect(cash(await storage.calculateFiscalCountersFromItems(company.id, 1, ownDevice.id))).toBe(121.16);
    const branchReceipts = await storage.getInvoicesByFiscalDay(company.id, 1, ownDevice.id);
    expect(branchReceipts).toHaveLength(2);

    // A stale day on the branch device is closed and reopened by its next sale.
    await db.update(schema.branches).set({ fiscalDayOpenedAt: new Date(Date.now() - 30 * 3600_000) }).where(eq(schema.branches.id, ownDevice.id));
    deviceOf(branchDevice).openedAt = new Date(Date.now() - 28 * 3600_000).toISOString().slice(0, 19);
    await sell([[bread, 1]], { branchId: ownDevice.id });
    expect(deviceOf(branchDevice).closed).toHaveLength(1);
    expect(deviceOf(branchDevice).day).toBe(2);

    const close = await call("POST", `/api/companies/${company.id}/zimra/day/close`, {});
    expect(close.status, JSON.stringify(close.body)).toBe(200);
    expect(deviceOf(companyDevice).closed).toHaveLength(1);
    expect(fdms.problems).toEqual([]);
  }, 40_000);

  test("the day after a manual closure starts at receipt number 1", async () => {
    // ZIMRA lists the closed day's receipt quantities only when it was closed by hand on its portal.
    const device = deviceOf(companyDevice);
    expect(device.open).toBe(false);
    device.manualQuantities = [
      { receiptType: "FiscalInvoice", receiptCurrency: "USD", receiptQuantity: 4, receiptTotalAmount: 10 },
      { receiptType: "CreditNote", receiptCurrency: "USD", receiptQuantity: 1, receiptTotalAmount: -1 },
    ];
    try {
      const status = await call("GET", `/api/companies/${company.id}/zimra/device-status`);
      expect(status.status, JSON.stringify(status.body)).toBe(200);
      expect((await storage.getCompany(company.id)).dailyReceiptCount).toBe(0);
      await sell([[tea, 1]]);
      await sell([[bread, 1]]);
      expect(device.receipts.map((receipt: any) => receipt.receiptCounter)).toEqual([1, 2]);
      expect(fdms.problems).toEqual([]);
    } finally {
      device.manualQuantities = undefined;
    }
  });

  test("an outdated rate and an exempt item are sent as ZIMRA lists them, never as a guess", async () => {
    const device = deviceOf(companyDevice);
    const [exempt] = await db.insert(schema.taxTypes).values(
      { companyId: company.id, code: "E", name: "Exempt", rate: "0.00", zimraTaxId: "3", effectiveFrom: "2020-01-01" } as any).returning();
    const [oldRate, medicine] = await db.insert(schema.products).values([
      { companyId: company.id, name: "Old rate", price: "23.10", taxRate: "15.00", isTracked: false, hsCode: "04021099" },
      { companyId: company.id, name: "Medicine", price: "5.00", taxRate: "0.00", taxTypeId: exempt.id, isTracked: false, hsCode: "30049000" },
    ] as any).returning();

    await sell([[oldRate, 1], [medicine, 2], [tea, 1]]);
    const receipt = device.receipts.at(-1);
    expect(receipt.receiptTotal).toBe(148.6); // the price paid does not change
    expect(receipt.receiptTaxes.map((tax: any) => [tax.taxID, tax.taxPercent, tax.salesAmountWithTax]).sort()).toEqual([[3, undefined, 10], [515, 15.5, 138.6]]);

    // With VAT added on top, the rate changes what the customer owes, so the sale waits for a person.
    const before = device.receipts.length;
    const held = await sell([[oldRate, 1]], { inclusive: false });
    expect(device.receipts).toHaveLength(before);
    expect(held.syncedWithFdms).toBeFalsy();
    expect(fdms.problems).toEqual([]);
  });

  test("a credit note carries the tax of the receipt it reverses, even one that is no longer valid", async () => {
    const device = deviceOf(companyDevice);
    const before = device.receipts.at(-1);
    const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.companyId, company.id)).limit(1);
    const lines = [["Old rate", 15, 3, "A", "23.00"], ["Tea bags", 15.5, 515, "A", "11.55"]] as const;
    const [original] = await db.insert(schema.invoices).values({ companyId: company.id, customerId: customer.id, invoiceNumber: "OLD-15", issueDate: new Date(), dueDate: new Date(), currency: "USD",
      subtotal: "30.00", taxAmount: "4.55", total: "34.55", taxInclusive: true, status: "issued", transactionType: "FiscalInvoice", syncedWithFdms: true, isFiscalized: true, fiscalCode: "x",
      receiptGlobalNo: before.receiptGlobalNo, fiscalDayNo: device.day } as any).returning();
    const items = lines.map(([description, rate, , , price]) => ({ description, quantity: "1.00", unitPrice: price, lineTotal: price, taxRate: rate.toFixed(2) }));
    await db.insert(schema.invoiceItems).values(items.map((item) => ({ ...item, invoiceId: original.id })) as any);
    await db.insert(schema.zimraLogs).values({ companyId: company.id, invoiceId: original.id, endpoint: "Invoice Submission", statusCode: 200, responsePayload: { receiptID: 1 },
      requestPayload: { receipt: { receiptLines: lines.map(([receiptLineName, taxPercent, taxID, taxCode]) => ({ receiptLineName, taxPercent, taxID, taxCode })) } } } as any);
    const note = await storage.createInvoice({ companyId: company.id, customerId: customer.id, issueDate: new Date(), dueDate: new Date(), currency: "USD", subtotal: "30.00", taxAmount: "4.55", total: "34.55",
      taxInclusive: true, status: "issued", transactionType: "CreditNote", relatedInvoiceId: original.id, notes: "Wrong tax", items } as any);
    const { processInvoiceFiscalization } = await import("../lib/fiscalization.js");
    await processInvoiceFiscalization(note.id, company.id, undefined, true);
    const receipt = device.receipts.at(-1);
    expect(receipt).toMatchObject({ receiptType: "CreditNote", receiptTotal: -34.55, receiptNotes: "Wrong tax" });
    expect(receipt.receiptTaxes.map((tax: any) => [tax.taxID, tax.taxPercent, tax.taxAmount, tax.salesAmountWithTax])).toEqual([[3, 15, -3, -23], [515, 15.5, -1.55, -11.55]]);
    expect(fdms.problems).toEqual([]);
  });

  test("the midnight job tries a refused closure again", async () => {
    const device: any = deviceOf(companyDevice);
    const day = device.day, closed = device.closed.length;
    device.closeFailed = true;
    await new Promise((resolve) => setTimeout(resolve, 200));
    const { closeAllFiscalDays } = await import("../jobs.js");
    // A client that has left is not worked on.
    const { subscriptionStatus } = await storage.getCompany(company.id);
    await storage.updateCompany(company.id, { subscriptionStatus: "non_operational" });
    await closeAllFiscalDays();
    expect(device.closed).toHaveLength(closed);
    await storage.updateCompany(company.id, { subscriptionStatus });
    await closeAllFiscalDays();
    expect(device.closed).toHaveLength(closed + 1);
    expect(device.closed.at(-1).fiscalDayNo).toBe(day);
    expect(await storage.getCompany(company.id)).toMatchObject({ fiscalDayOpen: false, dailyReceiptCount: 0 });
    expect(fdms.problems).toEqual([]);
  }, 60_000);

  test("the first receipt of a day never follows the day before, whatever the till signed", async () => {
    const device = deviceOf(companyDevice);
    const leftover = device.hash;
    expect(leftover).toBeTruthy();
    const fromTill = async (receiptCounter: number, fiscalDayNo: number, offlinePreviousHash: string | null) => {
      while (Date.parse(harareNow()) < Date.parse(device.receipts.at(-1)?.receiptDate || 0) + 2000) await new Promise((resolve) => setTimeout(resolve, 250));
      const res = await call("POST", `/api/companies/${company.id}/invoices`, {
        ...(await sale([[tea, 1]])), fiscalSignature: "AAAA", receiptGlobalNo: device.global + 1, receiptCounter, fiscalDayNo,
        offlinePreviousHash, offlineDate: harareNow(), _localSigned: true,
      });
      expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    };
    // The till knows the new day but still holds yesterday's hash.
    await fromTill(1, device.day + 1, leftover);
    expect(device.receipts.map((receipt: any) => receipt.receiptCounter)).toEqual([1]);
    const sequence = await call("GET", `/api/companies/${company.id}/zimra/sequence`);
    expect(sequence.body).toMatchObject({ dailyReceiptCount: 1, lastFiscalHash: device.hash });

    expect((await call("POST", `/api/companies/${company.id}/zimra/day/close`, {})).status).toBe(200);
    expect((await call("GET", `/api/companies/${company.id}/zimra/sequence`)).body.lastFiscalHash).toBeNull();
    // The till has not noticed that the day was closed and goes on counting.
    await fromTill(2, device.day, device.hash);
    expect(device.receipts.map((receipt: any) => receipt.receiptCounter)).toEqual([1]);
    expect(fdms.problems).toEqual([]);
  }, 40_000);

  test("order numbers do not repeat when sales are not fiscalized, even at once", async () => {
    // The same person cannot ring up two identical sales in one millisecond; that is a repeat.
    const start = Date.now();
    const invoices = await Promise.all(Array.from({ length: 25 }, (_, i) =>
      sell([[bread, 1]], { extra: { isFiscalized: false, issueDate: new Date(start + i) } })));
    const numbers = invoices.map((invoice) => invoice.orderNumber);
    expect(new Set(numbers).size).toBe(25);
    expect(numbers.every((number) => /^#\d{3,}$/.test(number))).toBe(true);
    expect(new Set(invoices.map((invoice) => invoice.invoiceNumber)).size).toBe(25);
  }, 40_000);

  test("invoice numbers continue past numbers typed in by hand", async () => {
    const prefix = `T${suffix}`;
    expect(await storage.getNextInvoiceNumber(company.id, prefix)).toBe(`${prefix}-001`);
    const [any] = await db.select().from(schema.invoices).where(eq(schema.invoices.companyId, company.id)).limit(1);
    const typed = { companyId: company.id, customerId: customer.id, dueDate: new Date(), subtotal: "0", taxAmount: "0", total: "0", status: "draft" };
    await db.insert(schema.invoices).values([{ ...typed, invoiceNumber: `${prefix}-002` }, { ...typed, invoiceNumber: `${prefix}-3` }, { ...typed, invoiceNumber: `${prefix}-040` }] as any);
    expect(any).toBeTruthy();
    expect(await storage.getNextInvoiceNumber(company.id, prefix)).toBe(`${prefix}-041`);
    const many = await Promise.all(Array.from({ length: 30 }, () => storage.getNextInvoiceNumber(company.id, prefix)));
    expect(new Set(many).size).toBe(30);
    expect(await storage.getNextInvoiceNumber(company.id, prefix)).toBe(`${prefix}-072`);
  }, 40_000);

  test("a credit note for a discounted sale refunds what was paid", async () => {
    const invoice = await sell([[tea, 1]], { discount: 15.5 });
    const res = await call("POST", `/api/invoices/${invoice.id}/credit-note`, { reason: "Returned goods", notes: "Returned goods" });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    const note = res.body.creditNote ?? res.body;
    expect(Math.abs(Number(note.total))).toBe(100);
  });

  test("issuing a draft that holds a header discount moves it to the lines", async () => {
    const line = { productId: tea.id, description: "Tea", quantity: "1", unitPrice: "115.50", taxRate: "15.50", taxTypeId: vat.id, discountAmount: "0.00", lineTotal: "115.50" };
    const draft = await storage.createInvoice({ companyId: company.id, customerId: customer.id, invoiceNumber: "", dueDate: new Date(), currency: "USD",
      status: "draft", taxInclusive: true, subtotal: "100.00", taxAmount: "15.50", total: "105.50", discountAmount: "10.00", items: [line] } as any);
    const res = await call("PUT", `/api/invoices/${draft.id}`, { status: "issued" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const issued = await storage.getInvoice(draft.id);
    expect(issued.items).toHaveLength(1);
    expect(issued).toMatchObject({ status: "issued", total: "105.50", taxAmount: "14.16", discountAmount: "10.00" });
    expect(issued.items[0]).toMatchObject({ lineTotal: "105.50", discountAmount: "10.00" });
  });

  test("a payout from the drawer reaches the ledger", async () => {
    const shift = await storage.getActivePosShift(company.id, ownerId);
    const { addPosTransaction } = await import("../lib/pos.js");
    await addPosTransaction(shift.id, company.id, ownerId, "PAYOUT", 7.25, "Milk");
    const { rows } = await db.execute(sql`
      SELECT l.type, sum(l.base_amount)::float AS amount FROM journal_entries j JOIN ledger_entries l ON l.journal_entry_id = j.id
      WHERE j.company_id = ${company.id} AND j.reference_type ILIKE '%EXPENSE%' GROUP BY 1 ORDER BY 1`);
    expect(rows).toEqual([{ type: "CREDIT", amount: 7.25 }, { type: "DEBIT", amount: 7.25 }]);
  });
});
