/**
 * CRM enquiry -> quotation capture, plus the deferred approval executors.
 *
 * The real router/executor code is driven with a table-scripted fake db, so the
 * assertions cover the values actually handed to Drizzle and to the approval
 * gate — including the dimensions that must survive an approval round trip.
 */
import express from "express";
import { createServer } from "http";
import { beforeEach, describe, expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({
  queues: new Map<string, any[][]>(),
  writes: [] as Array<{ op: string; table: string; values?: any }>,
  gatePayloads: [] as any[],
  approvalRequired: false,
  quotationData: undefined as any,
}));

function tableNameOf(table: any): string {
  return table?.[Symbol.for("drizzle:Name")] ?? String(table?.name ?? table);
}

function script(table: string, ...batches: any[][]) {
  state.queues.set(table, batches);
}

function nextBatch(table: string): any[] {
  const queue = state.queues.get(table);
  return queue?.length ? queue.shift()! : [];
}

function thenableOf(rows: any[]) {
  return {
    then: (ok: any, err?: any) => Promise.resolve(rows).then(ok, err),
    catch: (err: any) => Promise.resolve(rows).catch(err),
  };
}

function selectChain(): any {
  let table = "unknown";
  const chain: any = {
    from(target: any) { table = tableNameOf(target); return chain; },
    innerJoin() { return chain; },
    leftJoin() { return chain; },
    rightJoin() { return chain; },
    where() { return chain; },
    groupBy() { return chain; },
    orderBy() { return chain; },
    limit() { return chain; },
    offset() { return chain; },
    for() { return chain; },
    execute() { return Promise.resolve(nextBatch(table)); },
    then(ok: any, err?: any) { return Promise.resolve(nextBatch(table)).then(ok, err); },
    catch(err: any) { return Promise.resolve(nextBatch(table)).catch(err); },
  };
  return chain;
}

function writeChain(table: string, op: string): any {
  const entry: { op: string; table: string; values?: any } = { op, table };
  state.writes.push(entry);
  const chain: any = {
    set(values: any) { entry.values = values; return chain; },
    values(values: any) { entry.values = values; return chain; },
    onConflictDoNothing() { return chain; },
    onConflictDoUpdate() { return chain; },
    where() { return chain; },
    returning() { return thenableOf(nextBatch(table)); },
    then(ok: any, err?: any) { return Promise.resolve(nextBatch(table)).then(ok, err); },
    catch(err: any) { return Promise.resolve(nextBatch(table)).catch(err); },
  };
  return chain;
}

function makeFakeDb(): any {
  return {
    select: vi.fn(() => selectChain()),
    update: vi.fn((target: any) => writeChain(tableNameOf(target), "update")),
    insert: vi.fn((target: any) => writeChain(tableNameOf(target), "insert")),
    delete: vi.fn((target: any) => writeChain(tableNameOf(target), "delete")),
    execute: vi.fn(async () => ({ rows: [] })),
    transaction: vi.fn(async (fn: any) => fn(makeFakeDb())),
    query: {},
  };
}

vi.mock("../db.js", () => ({ db: makeFakeDb() }));

vi.mock("../lib/permissions.js", () => ({
  userHasPermission: vi.fn(async () => true),
}));

vi.mock("../lib/approval-policies.js", () => ({
  resolveActionAccess: vi.fn(async () => ({ allowed: true, requiresApproval: false })),
}));

vi.mock("../lib/approvals.js", () => ({
  approveRequest: vi.fn(async () => ({})),
  createApprovalRequest: vi.fn(async () => ({ id: 1 })),
  rejectRequest: vi.fn(async () => ({})),
}));

vi.mock("../lib/approval-gate.js", () => ({
  requireApprovalOrContinue: vi.fn(async (input: any) => {
    state.gatePayloads.push(input.payload);
    return state.approvalRequired
      ? { requiresApproval: true as const, request: { id: 1 } }
      : { requiresApproval: false as const, request: null };
  }),
}));

vi.mock("../lib/lead-capture.js", () => ({
  captureLead: vi.fn(async () => ({})),
  ensureStages: vi.fn(async () => {}),
  findPriorEnquiry: vi.fn(async () => undefined),
  linkCustomer: vi.fn(async () => {}),
}));

vi.mock("../lib/commissions.js", () => ({
  accrueVehicleCommission: vi.fn(async () => {}),
  applyCommissionDecision: vi.fn(async () => {}),
  computeCommissionAmounts: vi.fn(() => ({})),
  consumePendingPenalties: vi.fn(async () => 0),
  getCommissionSettings: vi.fn(async () => null),
  netOf: vi.fn((value: any) => value),
  penaliseLateTask: vi.fn(async () => {}),
  pendingPenaltyTotal: vi.fn(() => 0),
  resolveCommissionRule: vi.fn(() => undefined),
  settingsForClient: vi.fn(async () => null),
  sweepOverdueTaskPenalties: vi.fn(async () => {}),
  taskResponseDeadline: vi.fn(() => new Date()),
  workingPolicyOf: vi.fn(() => undefined),
}));

vi.mock("../storage.js", () => ({
  storage: {
    createQuotation: vi.fn(async (data: any) => {
      state.quotationData = data;
      return { id: 1, quotationNumber: "QT-1" };
    }),
    assertCustomerCreditWithinLimit: vi.fn(async () => {}),
    getSystemAccountCode: vi.fn(async () => "2200"),
    createInvoice: vi.fn(),
  },
}));

vi.mock("../lib/approved-invoice-fiscalization.js", () => ({
  enqueueApprovedInvoiceFiscalization: vi.fn(async () => {}),
}));

const { createCrmRouter } = await import("../routes/crm.js");
const { createVehiclesRouter } = await import("../routes/vehicles.js");
const { executeDeferredApprovalAction } = await import("../lib/approval-executors.js");
const { resolveInvoiceAnalytics } = await import("../lib/departmental.js");
const { storage } = await import("../storage.js");

const enquiry = {
  id: 5,
  companyId: 21,
  branchId: 2,
  customerId: 3,
  name: "A Customer",
  phone: null,
  email: null,
  interest: "generator",
};
const quotationRow = {
  id: 9,
  companyId: 21,
  branchId: 2,
  customerId: 3,
  quotationNumber: "QT-1",
  subtotal: "10.00",
  taxAmount: "0.00",
  total: "10.00",
  notes: "Raised from CRM enquiry: generator",
};
const body = {
  items: [{ productId: 11, description: "Generator", quantity: 1, unitPrice: 10, taxRate: 0 }],
};
const pass = (_req: any, _res: any, next: any) => next();

let app: express.Express;

beforeEach(() => {
  state.queues.clear();
  state.writes = [];
  state.gatePayloads = [];
  state.approvalRequired = false;
  state.quotationData = undefined;

  app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    req.user = { id: "u1", isSuperAdmin: false };
    next();
  });
  app.use("/api", createCrmRouter(pass, pass));
  app.use("/api", createVehiclesRouter(pass, pass));
});

async function request(method: string, path: string, payload?: any) {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  try {
    const port = (server.address() as any).port;
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: payload ? { "content-type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const quotationWrites = () => state.writes.filter((w) => w.table === "quotations" && w.op === "insert");

describe("vehicle imports and CRM handoff", () => {
  const vehicle = { id: 7, companyId: 21, status: "available", stage: "cleared", accountingModel: "agent" };
  const url = "/api/companies/21/vehicles/7";

  test("issues an agency vehicle invoice with unassigned ledger lines in a company that uses dimensions", async () => {
    const { DatabaseStorage } = await vi.importActual<typeof import("../storage.js")>("../storage.js");
    const ledger = new DatabaseStorage();
    const invoice = { id: 13, invoiceNumber: "INV-13", total: "5000.00", syncedWithFdms: true };
    script("vehicles", [{ ...vehicle, customerId: 3, salePrice: "5000.00" }], [], [{ ...vehicle, invoiceId: 13 }]);
    script("vehicle_sales_agreements", [{ id: 9, processingFeeAmount: "500.00" }]);
    script("vehicle_costs", [{ category: "purchase", customerChargeBaseAmount: "4000.00" },
      { category: "shipping", customerChargeBaseAmount: "500.00" }]);
    script("invoices", [invoice]);
    script("accounts", [{ id: 1, code: "1200", name: "Trade Receivables" }], [{ id: 2, code: "2200" }], [{ id: 3, code: "2200" }]);
    script("departments", [{ id: 7 }]);
    script("cost_centers", [{ id: 8 }]);

    vi.mocked(storage.createInvoice).mockImplementationOnce(async (data, tx) => {
      expect(data).toMatchObject({
        customerId: 3, total: "5000.00", revenueAccountCode: "2200",
        agencyDisbursements: { amount: 4500 },
        items: [
          { description: "purchase", lineTotal: "4000.00" },
          { description: "shipping", lineTotal: "500.00" },
          { description: "Vehicle import processing fee", lineTotal: "500.00" },
        ],
      });
      const lines = await ledger["normalizeLedgerLines"](21, [
        { accountCode: "1200", debit: Number(data.total) },
        { accountCode: "2200", credit: 500 },
        { accountCode: "2200", credit: 4500 },
      ], tx);
      expect(lines).toMatchObject([
        { accountCode: "1200", type: "DEBIT", amount: 5000, departmentId: null, costCenterId: null },
        { type: "CREDIT", amount: 500, departmentId: null, costCenterId: null },
        { type: "CREDIT", amount: 4500, departmentId: null, costCenterId: null },
      ]);
      return invoice as Awaited<ReturnType<typeof storage.createInvoice>>;
    });

    const result = await request("POST", `${url}/invoice`, {});
    expect(result.status).toBe(201);
    expect(result.body.invoice).toMatchObject(invoice);
  });

  test("returns the saved fee invoice when the post-commit fiscalization lookup fails", async () => {
    const invoice = { id: 13, invoiceNumber: "INV-13", total: "50.00", syncedWithFdms: false, isFiscalized: false };
    const reserved = { ...vehicle, status: "reserved", customerId: 3, salePrice: "5000.00" };
    script("vehicles", [reserved], [], [{ ...reserved, status: "sold", invoiceId: invoice.id }]);
    script("vehicle_sales_agreements", [{ id: 9, processingFeeAmount: "50.00" }]);
    script("invoices", [invoice], []);
    vi.mocked(storage.createInvoice).mockResolvedValueOnce(invoice as Awaited<ReturnType<typeof storage.createInvoice>>);

    const result = await request("POST", `${url}/invoice`, {});
    expect(result.status).toBe(201);
    expect(result.body).toMatchObject({
      invoice: { id: 13, invoiceNumber: "INV-13" },
      fiscalizationWarning: expect.stringContaining("The invoice was saved"),
    });
    expect(state.writes.find(write => write.table === "vehicles")?.values).toMatchObject({ invoiceId: 13 });
  });

  test("a new reservation cannot overwrite an existing reservation", async () => {
    script("vehicles", [{ ...vehicle, status: "reserved", customerId: 3 }]);
    const result = await request("POST", `${url}/reserve`, { customerId: 4 });
    expect(result.status).toBe(409);
    expect(state.writes).toHaveLength(0);
  });

  test("a reservation requires a company-owned customer", async () => {
    script("vehicles", [vehicle]);
    script("customers", []);
    const result = await request("POST", `${url}/reserve`, { customerId: 4 });
    expect(result.status).toBe(400);
    expect(state.writes).toHaveLength(0);
  });

  test("agreement terms are locked once a vehicle has an invoice", async () => {
    script("vehicles", [{ ...vehicle, customerId: 3, invoiceId: 13 }]);
    const result = await request("POST", `${url}/agreement`, {
      agreedPrice: 2000, months: 4, startDate: "2026-11-24",
    });
    expect(result.status).toBe(409);
    expect(state.writes).toHaveLength(0);
  });

  test("agency handover records agreement completion and one delivery event", async () => {
    const agreement = { id: 9, status: "draft", accountingModel: "agent", feeRecognition: "on_collection" };
    const completed = { ...agreement, status: "completed", handoverAt: new Date("2026-11-24") };
    const event = { id: 2, vehicleId: 7, stage: "delivered" };
    script("vehicles", [vehicle], [], [{ ...vehicle, status: "delivered", stage: "delivered" }]);
    script("vehicle_sales_agreements", [agreement], [completed], [completed]);
    script("vehicle_stage_events", [event], [event]);

    expect((await request("POST", `${url}/agreement/handover`, {})).status).toBe(200);
    expect((await request("POST", `${url}/stage`, { stage: "delivered" })).body).toMatchObject(event);
    expect(state.writes.filter((write) => write.table === "vehicle_stage_events")).toHaveLength(1);
    expect(state.writes.find((write) => write.table === "vehicles")?.values)
      .toMatchObject({ stage: "delivered", status: "delivered" });
  });

  test("blocks unpaid handover through both entry points unless a reason is recorded", async () => {
    const reserved = { ...vehicle, status: "reserved", salePrice: "5000.00", saleCurrency: "USD" };
    const agreement = { id: 9, status: "draft", agreedPrice: "5000.00", accountingModel: "agent", feeRecognition: "on_collection" };
    for (const suffix of ["/agreement/handover", "/stage"]) {
      script("vehicles", [reserved]);
      script("vehicle_sales_agreements", [agreement]);
      script("vehicle_payment_schedules", [{ amount: "5500.00" }]);
      script("payments", [{ amount: "1000.00", exchangeRate: "1" }]);
      const result = await request("POST", url + suffix, { stage: "delivered" });
      expect(result.status).toBe(409);
      expect(result.body.error).toContain("4500.00");
    }
    expect(state.writes).toHaveLength(0);

    script("vehicles", [reserved]);
    script("vehicle_sales_agreements", [agreement], [{ ...agreement, status: "completed" }]);
    script("vehicle_payment_schedules", [{ amount: "5500.00" }]);
    script("payments", [{ amount: "1000.00", exchangeRate: "1" }]);
    script("vehicle_stage_events", [{ id: 1, stage: "delivered" }]);
    const result = await request("POST", url + "/agreement/handover", { earlyHandoverReason: "Release approved under the instalment agreement" });
    expect(result.status).toBe(200);
    expect(state.writes.find(write => write.table === "vehicle_stage_events")?.values.notes)
      .toContain("USD 4500.00 outstanding: Release approved under the instalment agreement");
  });

  test("validates uploaded vehicle document files before writing", async () => {
    script("vehicles", [vehicle]);
    const result = await request("POST", url + "/documents", {
      kind: "Other", name: "notes.txt", contentBase64: Buffer.from("not a supported document").toString("base64"),
    });
    expect(result.status).toBe(400);
    expect(state.writes).toHaveLength(0);
  });

  test("saves a typed PDF against the selected company's vehicle", async () => {
    const metadata = { id: 1, name: "Customs.pdf", kind: "Customs", mimeType: "application/pdf" };
    const payload = { name: metadata.name, kind: metadata.kind, contentBase64: Buffer.from("%PDF-1.7\n").toString("base64") };
    script("vehicles", [vehicle]);
    script("vehicle_documents", [metadata]);
    const result = await request("POST", url + "/documents", payload);
    expect(result).toMatchObject({ status: 201, body: metadata });
    expect(state.writes[0].values).toMatchObject({ vehicleId: 7, mimeType: metadata.mimeType, ...payload });
    expect(result.body).not.toHaveProperty("contentBase64");
    script("vehicles", []);
    expect((await request("GET", url + "/documents")).status).toBe(404);
  });

  test("agreement list reports collected funds and balance in the agreement currency", async () => {
    const agreement = { id: 9, agreedPrice: "2000", currency: "ZWG", exchangeRate: "20" };
    script("vehicle_sales_agreements", [{ agreement, vehicle }]);
    script("payments", [{ vehicleId: 7, amount: "25", exchangeRate: "1" }]);
    script("vehicle_payment_schedules", [{ vehicleId: 7, total: "2200" }]);
    const result = await request("GET", "/api/companies/21/agreements");
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject([{ collected: 500, balance: 1500, scheduledTotal: 2200, scheduledBalance: 1700 }]);
  });

  test("collections includes financing and keeps report and next-payment currencies distinct", async () => {
    script("vehicles", [{
      vehicle: { ...vehicle, salePrice: "2000.00", saleCurrency: "ZWG", saleExchangeRate: "20" },
      customerName: "Customer",
    }]);
    script("payments", [{ vehicleId: 7, total: "110.00" }]);
    script("vehicle_payment_schedules", [
      { id: 1, vehicleId: 7, type: "deposit", amount: "2250.00", dueDate: "2000-01-01" },
      { id: 2, vehicleId: 7, type: "balance", amount: "250.00", dueDate: "2099-01-01" },
    ]);
    const result = await request("GET", "/api/companies/21/vehicles-reports/outstanding");
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject([{
      totalPayable: 125, paid: 110, balance: 15, overdue: 2.5,
      nextDue: { dueDate: "2099-01-01", amount: 250, currency: "ZWG" },
    }]);
  });

  test("vehicle statement uses agreement terms and actual receipts in the deal currency", async () => {
    script("vehicles", [{ ...vehicle, customerId: 3, salePrice: "2000.00", saleCurrency: "ZWG", saleExchangeRate: "20" }]);
    script("customers", [{ name: "Customer" }]);
    script("vehicle_sales_agreements", [{
      agreementNumber: "AG-7", agreedPrice: "2000.00", currency: "ZWG", exchangeRate: "20",
      depositAmount: "500.00", interestType: "fixed_amount", interestRate: "200.00", adminFee: "0",
      status: "active", startDate: "2026-11-25", months: 1, processingFeeAmount: "100.00",
    }]);
    script("payments", [{ id: 1, amount: "30.00", exchangeRate: "1", paymentMethod: "Transfer" }]);
    script("vehicle_payment_schedules", [
      { id: 1, type: "deposit", amount: "500.00", dueDate: "2026-11-25" },
      { id: 2, type: "balance", amount: "1700.00", dueDate: "2026-12-25" },
    ]);
    const result = await request("GET", url + "/statement");
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      customerName: "Customer", agreementNumber: "AG-7", currency: "ZWG", deposit: 500,
      agreedPrice: 2000, payable: 2200, received: 600, balance: 1600, financingCharges: 200,
      schedule: [{ open: 0 }, { open: 1600 }], receipts: [{ amount: 600 }],
    });
  });

  test("retrying a completed CRM conversion reuses the customer without adding activity", async () => {
    const lead = { ...enquiry, customerId: null, assignedTo: null, phone: null, email: null };
    const linked = { ...lead, customerId: 12 };
    script("enquiries", [lead], [], [], [linked], [linked], [linked]);
    script("customers", [{ id: 12 }]);
    const url = "/api/companies/21/crm/enquiries/5/convert";
    expect((await request("POST", url)).body).toMatchObject({ customerId: 12 });
    expect((await request("POST", url)).body).toMatchObject({ customerId: 12 });
    expect(state.writes.filter((write) => write.table === "customers")).toHaveLength(1);
    expect(state.writes.filter((write) => write.table === "enquiry_activities")).toHaveLength(1);
  });
});

describe("optional invoice dimensions", () => {
  test("allows omitted or partial dimensions while validating supplied IDs", async () => {
    const departments = [{ id: 7, costCenterId: null }, { id: 9, costCenterId: 8 }];
    const costCenters = [{ id: 8 }, { id: 10 }];
    script("departments", departments, departments, departments, departments);
    script("cost_centers", costCenters, costCenters, costCenters, costCenters);

    await expect(resolveInvoiceAnalytics(21, {}, [], { optional: true })).resolves.toBeNull();
    await expect(resolveInvoiceAnalytics(21, { departmentId: 7 }, [], { optional: true }))
      .resolves.toEqual({ departmentId: 7, costCenterId: null });
    await expect(resolveInvoiceAnalytics(21, { departmentId: 9 }, [], { optional: true }))
      .resolves.toEqual({ departmentId: 9, costCenterId: 8 });
    await expect(resolveInvoiceAnalytics(21, { costCenterId: 99 }, [], { optional: true }))
      .rejects.toThrow("Cost centre 99 is not valid for this company");
  });
});

describe("CRM enquiry to quotation", () => {
  test.each([
    { vatRegistered: false, taxRate: "0.00", taxAmount: "0.00", total: "10.00" },
    { vatRegistered: true, taxRate: "15.50", taxAmount: "1.55", total: "11.55" },
  ])("VAT follows the company's registration ($vatRegistered)", async ({ vatRegistered, taxRate, taxAmount, total }) => {
    script("companies", [{ vatRegistered }]);
    script("products", [{ id: 11 }], []);
    script("quotations", [], [quotationRow]);
    script("enquiries", [enquiry], [{ ...enquiry }]);

    const result = await request("POST", "/api/companies/21/crm/enquiries/5/quotation", {
      items: [{ ...body.items[0], taxRate: 15.5 }],
    });
    expect(result.status).toBe(201);
    expect(quotationWrites()[0].values).toMatchObject({ subtotal: "10.00", taxAmount, total });
    expect(state.writes.find((w) => w.table === "quotation_items")?.values).toEqual([expect.objectContaining({ taxRate })]);
  });

  test("configured tenant without resolvable dimensions is rejected before an insert", async () => {
    script("enquiries", [enquiry]);
    script("products", [{ id: 11 }], []); // ownership check, then no product dimensions
    script("departments", [{ id: 7, costCenterId: null }]);
    script("cost_centers", []);

    const result = await request("POST", "/api/companies/21/crm/enquiries/5/quotation", body);
    expect(result.status).toBe(400);
    expect(quotationWrites()).toHaveLength(0);
    expect(state.gatePayloads).toHaveLength(0);
  });

  test("legacy tenants with no configured dimensions keep nullable values", async () => {
    script("products", [{ id: 11 }], []);
    script("departments", []);
    script("cost_centers", []);
    script("quotations", [], [quotationRow]);
    script("enquiries", [enquiry], [{ ...enquiry }]);

    const result = await request("POST", "/api/companies/21/crm/enquiries/5/quotation", body);
    expect(result.status).toBe(201);
    expect(quotationWrites()[0].values).toMatchObject({
      departmentId: null,
      costCenterId: null,
      locationId: null,
    });
    expect(state.gatePayloads[0].quotationData).toMatchObject({
      departmentId: null,
      costCenterId: null,
      locationId: null,
    });
  });

  test("product and location dimensions are persisted and sent to the approval gate", async () => {
    script("products", [{ id: 11 }], [{ id: 11, departmentId: 7, costCenterId: 8 }]);
    script("inventory_locations", [{ id: 6 }]); // location ownership validation
    script("departments", [{ id: 7, costCenterId: 8 }]);
    script("cost_centers", [{ id: 8 }]);
    script("quotations", [], [quotationRow]); // number allocation, then insert
    script("enquiries", [enquiry], [{ ...enquiry }]);

    const result = await request("POST", "/api/companies/21/crm/enquiries/5/quotation", {
      ...body,
      locationId: 6,
    });
    expect(result.status).toBe(201);

    expect(quotationWrites()).toHaveLength(1);
    expect(quotationWrites()[0].values).toMatchObject({ departmentId: 7, costCenterId: 8, locationId: 6 });
    expect(state.gatePayloads).toHaveLength(1);
    expect(state.gatePayloads[0].quotationData).toMatchObject({ departmentId: 7, costCenterId: 8, locationId: 6 });
  });
});

describe("deferred approval execution", () => {
  test("quotation creation keeps the captured analytical dimensions", async () => {
    script("departments", [{ id: 7, costCenterId: 8 }]);
    script("cost_centers", [{ id: 8 }]);

    const result = await executeDeferredApprovalAction("quotation", 21, {
      quotationData: {
        customerId: 3,
        departmentId: 7,
        costCenterId: 8,
        locationId: 6,
        subtotal: "10.00",
        taxAmount: "0.00",
        total: "10.00",
      },
      items: [],
    }, "u1");

    expect(result.quotationId).toBe(1);
    expect(state.quotationData).toMatchObject({ departmentId: 7, costCenterId: 8, locationId: 6 });
  });

  test("sales order creation persists the dimensions carried in its payload", async () => {
    script("departments", [{ id: 7, costCenterId: 8 }]);
    script("cost_centers", [{ id: 8 }]);
    script("sales_orders", [{ id: 12, orderNumber: "SO-1" }]);

    const result = await executeDeferredApprovalAction("sales_order", 21, {
      orderData: {
        customerId: 3,
        departmentId: 7,
        costCenterId: 8,
        locationId: 6,
        orderNumber: "SO-1",
        subtotal: "10.00",
        taxAmount: "0.00",
        total: "10.00",
      },
      items: [],
    }, "u1");

    expect(result.salesOrderId).toBe(12);
    const insert = state.writes.find((w) => w.op === "insert" && w.table === "sales_orders");
    expect(insert?.values).toMatchObject({ departmentId: 7, costCenterId: 8, locationId: 6 });
  });
});
