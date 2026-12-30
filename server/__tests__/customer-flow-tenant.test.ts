/**
 * Tenant and approval controls for the customer-flow router.
 *
 * The router is mounted at both /api and /api/customer-flow, and most of its
 * routes address records by a global id. These tests exercise the real router
 * (with a stubbed db/storage) through both mounts and assert that ownership is
 * resolved from the authenticated user, that id filters also carry company_id,
 * and that fulfilment/approval writes are refused where they must be.
 */
import express from "express";
import { createServer } from "http";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const state = vi.hoisted(() => ({
  memberships: [] as any[],
  companies: new Map<number, any>(),
  user: { id: "u1", isSuperAdmin: false } as any,
  apiKeyCompanyId: undefined as number | undefined,
  canApprove: true,
  quoteQueue: [] as any[],
  orderQueue: [] as any[],
  orderListQueue: [] as any[][],
  selectQueue: [] as any[][],
  selectChains: [] as any[],
  reads: [] as any[],
  writes: [] as any[],
}));

const dialect = new PgDialect();
const render = (condition: any): string => condition ? dialect.sqlToQuery(condition).sql : "";

function thenableOf(rows: any[]) {
  return {
    then: (ok: any, err?: any) => Promise.resolve(rows).then(ok, err),
    catch: (err: any) => Promise.resolve(rows).catch(err),
    finally: (fn: any) => Promise.resolve(rows).finally(fn),
  };
}

vi.mock("../db.js", () => {
  function selectChain() {
    const chain: any = {
      conditions: [] as any[],
      from: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: (condition: any) => {
        chain.conditions.push(condition);
        state.reads.push(condition);
        return chain;
      },
      groupBy: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      for: () => {
        chain.then = (ok: any, err?: any) => Promise.resolve([state.quoteQueue.shift()].filter(Boolean)).then(ok, err);
        return chain;
      },
      then: (ok: any, err?: any) => Promise.resolve(state.selectQueue.shift() ?? []).then(ok, err),
      catch: (err: any) => Promise.resolve(state.selectQueue.shift() ?? []).catch(err),
    };
    state.selectChains.push(chain);
    return chain;
  }

  function updateChain(conditionReceiver: (condition: any) => void) {
    return {
      set: (values: any) => {
        const chain: any = {
          where: (condition: any) => {
            conditionReceiver(condition);
            state.writes.push({ kind: "update", values, condition });
            return chain;
          },
          returning: () => thenableOf([{ id: 1 }]),
          then: (ok: any, err?: any) => Promise.resolve([]).then(ok, err),
        };
        return chain;
      },
    };
  }

  function insertChain() {
    return {
      values: (values: any) => {
        state.writes.push({ kind: "insert", values });
        return { returning: () => thenableOf([{ id: 1, companyId: values.companyId }]) };
      },
    };
  }

  const query = {
    quotations: {
      findFirst: vi.fn(async ({ where }: any = {}) => {
        state.reads.push(where);
        return state.quoteQueue.shift() ?? undefined;
      }),
    },
    salesOrders: {
      findFirst: vi.fn(async ({ where }: any = {}) => {
        state.reads.push(where);
        return state.orderQueue.shift() ?? undefined;
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        state.reads.push(where);
        return state.orderListQueue.shift() ?? [];
      }),
    },
    products: { findFirst: vi.fn(async () => undefined) },
    customers: { findFirst: vi.fn(async () => undefined) },
    customerProducts: { findFirst: vi.fn(async () => undefined), findMany: vi.fn(async () => []) },
    salesOrderSettings: { findFirst: vi.fn(async () => undefined) },
    layBySchedules: { findFirst: vi.fn(async () => undefined) },
    stockReservations: { findMany: vi.fn(async () => []) },
    compoundProducts: { findFirst: vi.fn(async () => undefined), findMany: vi.fn(async () => []) },
  };

  const makeDb = () => ({
    query,
    select: vi.fn(() => selectChain()),
    update: vi.fn(() => updateChain(() => {})),
    insert: vi.fn(() => insertChain()),
    delete: vi.fn(() => updateChain(() => {})),
    execute: vi.fn(async () => ({ rows: [] })),
    transaction: vi.fn(async (fn: any) => fn(makeDb())),
  });

  return { db: makeDb() };
});

vi.mock("../storage.js", () => ({
  storage: {
    getCompanies: vi.fn(async () => state.memberships),
    getCompany: vi.fn(async (id: number) => state.companies.get(id) ?? { id, name: `co-${id}`, cfg1: true }),
    getCompanyMembership: vi.fn(async () => undefined),
    getApprovalRequests: vi.fn(async () => []),
    getUser: vi.fn(async (id: string) => ({ id })),
    getSystemAccountCode: vi.fn(async () => "CODE"),
    postToLedger: vi.fn(async () => {}),
  },
}));

vi.mock("../lib/permissions.js", () => ({
  userHasPermission: vi.fn(async () => state.canApprove),
}));

vi.mock("../lib/approval-policies.js", () => ({
  assertNotSelfApproval: vi.fn(async (requester: string, reviewer: string) => {
    if (requester === reviewer) throw new Error("You cannot approve or reject your own sales order");
  }),
  assertCanApproveType: vi.fn(async () => {
    if (!state.canApprove) throw new Error("You do not have permission to approve this request");
  }),
}));

vi.mock("../lib/approval-gate.js", () => ({
  requireApprovalOrContinue: vi.fn(async () => ({ requiresApproval: false, request: null })),
}));

const { createCustomerFlowRouter, resolveCustomerFlowCompany, isBlockedForFulfilment, isApprovedQuotationStatus } =
  await import("../routes/customer-flow.js");
const { requireApprovalOrContinue } = await import("../lib/approval-gate.js");
const { db } = await import("../db.js");

let app: express.Express;

beforeEach(() => {
  state.memberships = [{ id: 21, role: "member" }];
  state.companies = new Map([[21, { id: 21, name: "co-21", cfg1: true }]]);
  state.user = { id: "u1", isSuperAdmin: false };
  state.apiKeyCompanyId = undefined;
  state.canApprove = true;
  state.quoteQueue = [];
  state.orderQueue = [];
  state.orderListQueue = [];
  state.selectQueue = [];
  state.selectChains = [];
  state.reads = [];
  state.writes = [];
  vi.mocked(requireApprovalOrContinue).mockClear();
  (db.query.products.findFirst as any).mockReset();
  (db.query.products.findFirst as any).mockResolvedValue(undefined);

  app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    req.isAuthenticated = () => true;
    req.user = state.user;
    req.apiKeyCompanyId = state.apiKeyCompanyId;
    next();
  });
  const requireAuth = (req: any, res: any, next: any) => (req.isAuthenticated() ? next() : res.status(401).end());
  const router = createCustomerFlowRouter(requireAuth);
  // The same router instance is deliberately mounted twice, as in routes.ts.
  app.use("/api", router);
  app.use("/api/customer-flow", router);
});

async function request(method: string, path: string, body?: any) {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  try {
    const port = (server.address() as any).port;
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const reqFor = (over: any = {}) => ({
  user: state.user,
  apiKeyCompanyId: state.apiKeyCompanyId,
  params: {},
  query: {},
  body: {},
  headers: {},
  ...over,
});

describe("company resolution", () => {
  test("an explicitly named company is used only when the user belongs to it", async () => {
    expect(await resolveCustomerFlowCompany(reqFor({ query: { companyId: "21" } }))).toBe(21);
    expect(await resolveCustomerFlowCompany(reqFor({ body: { companyId: "91" } }))).toBeUndefined();
    expect(await resolveCustomerFlowCompany(reqFor({ headers: { "x-company-id": "91" } }))).toBeUndefined();
    expect(await resolveCustomerFlowCompany(reqFor({ query: { companyId: "abc" } }))).toBeUndefined();
    expect(await resolveCustomerFlowCompany(reqFor({ query: { companyId: [] } }))).toBeUndefined();
  });

  test("a single membership is inferred, multiple memberships are not guessed", async () => {
    expect(await resolveCustomerFlowCompany(reqFor())).toBe(21);
    state.memberships = [{ id: 21 }, { id: 91 }];
    expect(await resolveCustomerFlowCompany(reqFor())).toBeUndefined();
    expect(await resolveCustomerFlowCompany(reqFor({ query: { companyId: "91" } }))).toBe(91);
  });

  test("an API key cannot be redirected to another tenant", async () => {
    state.apiKeyCompanyId = 21;
    expect(await resolveCustomerFlowCompany(reqFor({ query: { companyId: "91" } }))).toBeUndefined();
    expect(await resolveCustomerFlowCompany(reqFor())).toBe(21);
  });
});

describe("delivery invoice drafts", () => {
  test("uses dispatched quantities and creates a draft without posting or changing the order", async () => {
    state.quoteQueue = [{ id: 7, companyId: 21, customerId: 4, currency: "USD", status: "dispatched" }];
    state.selectQueue = [
      [{ id: 14, locationId: 5, status: "DISPATCHED" }],
      [],
      [{ line: { id: 10, productId: 6, description: "Item", quantity: "8", invoicedQuantity: "1", unitPrice: "10", taxRate: "15" }, delivered: "3" }],
    ];

    const response = await request("POST", "/api/sales-orders/7/draft-invoice", { itemsToInvoice: [{ quantity: 99 }] });
    expect(response.status).toBe(201);
    expect(state.writes).toEqual([
      expect.objectContaining({ kind: "insert", values: expect.objectContaining({ salesOrderId: 7, sourcePickListId: 14, status: "draft", total: "34.50" }) }),
      expect.objectContaining({ kind: "insert", values: [expect.objectContaining({ quantity: "3.00", productId: 6 })] }),
    ]);
  });

  test("leaves out VAT carried by an older order once the company is not registered for it", async () => {
    state.companies.set(21, { id: 21, vatRegistered: false });
    state.quoteQueue = [{ id: 7, companyId: 21, customerId: 4, currency: "USD", status: "dispatched" }];
    state.selectQueue = [
      [{ id: 14, locationId: 5, status: "DISPATCHED" }],
      [],
      [{ line: { id: 10, productId: 6, description: "Item", quantity: "8", invoicedQuantity: "1", unitPrice: "10", taxRate: "15", taxTypeId: 2 }, delivered: "3" }],
    ];
    const response = await request("POST", "/api/sales-orders/7/draft-invoice", {});
    state.companies.delete(21);
    expect(response.status).toBe(201);
    expect(state.writes[0].values).toMatchObject({ taxAmount: "0.00", total: "30.00" });
    expect(state.writes[1].values).toEqual([expect.objectContaining({ taxRate: "0.00", taxTypeId: null })]);
  });

  test("returns the linked invoice on retry and refuses an order without a dispatch", async () => {
    const order = { id: 7, companyId: 21, customerId: 4, status: "confirmed" };
    state.quoteQueue = [order, order];
    state.selectQueue = [[], [{ id: 41, status: "draft" }], [], []];
    const retry = await request("POST", "/api/sales-orders/7/draft-invoice", {});
    expect(retry.status).toBe(200);
    const unavailable = await request("POST", "/api/sales-orders/7/draft-invoice", {});
    expect(unavailable.status).toBe(409);
    expect(state.writes).toHaveLength(0);
  });

  test("a second delivery creates its own draft and records its exact pick line", async () => {
    state.quoteQueue = [{ id: 7, companyId: 21, customerId: 4, currency: "USD", status: "partially_invoiced" }];
    state.selectQueue = [
      [{ id: 22, locationId: 5, status: "DISPATCHED" }],
      [],
      [{ line: { id: 10, productId: 6, description: "Item", quantity: "10", invoicedQuantity: "4", unitPrice: "10", taxRate: "0" }, delivered: "6", pickItemId: 31 }],
    ];

    const response = await request("POST", "/api/sales-orders/7/draft-invoice", { deliveryId: 22 });
    expect(response.status).toBe(201);
    expect(state.writes).toEqual([
      expect.objectContaining({ values: expect.objectContaining({ sourcePickListId: 22, status: "draft", total: "60.00" }) }),
      expect.objectContaining({ values: [expect.objectContaining({ sourcePickListItemId: 31, quantity: "6.00" })] }),
    ]);
  });
});

describe("quotation conversion", () => {
  const approvedQuote = {
    id: 5,
    companyId: 21,
    customerId: 3,
    subtotal: "10.00",
    taxAmount: "0.00",
    total: "10.00",
    status: "approved",
    items: [{ id: 7, productId: 9, description: "x", quantity: "1", unitPrice: "10", taxRate: "0", lineTotal: "10" }],
  };

  test("a draft-like quotation cannot be converted on either mount", async () => {
    for (const prefix of ["/api", "/api/customer-flow"]) {
      state.quoteQueue = [{ ...approvedQuote, status: "draft" }];
      const result = await request("POST", `${prefix}/sales-orders/from-quotation`, { quotationId: 5 });
      expect(result.status).toBe(400);
    }
    expect(state.writes).toHaveLength(0);
  });

  test("a foreign quotation id is not found and the quote lookup is company-scoped", async () => {
    const result = await request("POST", "/api/sales-orders/from-quotation", { quotationId: 5, companyId: 91 });
    expect(result.status).toBe(403);
    expect(state.reads).toHaveLength(0);

    state.quoteQueue = [undefined];
    await request("POST", "/api/sales-orders/from-quotation", { quotationId: 5 });
    expect(state.reads).toHaveLength(1);
    const sql = render(state.reads[0]);
    expect(sql).toContain('"quotations"."id"');
    expect(sql).toContain('"quotations"."company_id"');
  });

  test("quote-to-order conversion waits for the sales-order approval policy", async () => {
    state.quoteQueue = [approvedQuote];
    vi.mocked(requireApprovalOrContinue).mockResolvedValueOnce({
      requiresApproval: true,
      request: { id: 42 } as any,
    });
    const result = await request("POST", "/api/sales-orders/from-quotation", { quotationId: 5 });
    expect(result.status).toBe(202);
    expect(requireApprovalOrContinue).toHaveBeenCalledWith(expect.objectContaining({
      type: "sales_order",
      companyId: 21,
      referenceId: "5",
    }));
    expect(state.writes).toHaveLength(0);
  });

  test("an approved quotation converts using the verified company", async () => {
    state.quoteQueue = [approvedQuote, approvedQuote];
    const result = await request("POST", "/api/customer-flow/sales-orders/from-quotation", { quotationId: 5 });
    expect(result.status).toBe(201);
    expect(state.writes.some((w) => w.kind === "insert" && w.values.companyId === 21)).toBe(true);
    const quoteUpdate = state.writes.find((w) => w.kind === "update" && render(w.condition).includes('"quotations"'));
    expect(quoteUpdate).toBeTruthy();
    expect(render(quoteUpdate.condition)).toContain('"quotations"."company_id"');
  });
});

describe("sales order dimension capture", () => {
  const orderBody = {
    customerId: 3,
    items: [{ productId: 9, quantity: 1, unitPrice: "10.00" }],
  };

  test("a configured tenant with no resolvable dimensions is refused with 400 before any write", async () => {
    // Product has no dimensions, one department without a cost centre and no
    // cost centres: resolveInvoiceAnalytics must reject this capture.
    state.selectQueue = [
      [],
      [{ id: 7, costCenterId: null }],
      [],
    ];
    const result = await request("POST", "/api/sales-orders", orderBody);
    expect(result.status).toBe(400);
    expect(state.writes).toHaveLength(0);
    expect(vi.mocked(requireApprovalOrContinue)).not.toHaveBeenCalled();
  });

  test("legacy tenants with no configured dimensions still capture nulls", async () => {
    state.selectQueue = [
      [], // no product dimensions
      [], // no departments
      [], // no cost centres
    ];
    const result = await request("POST", "/api/sales-orders", orderBody);
    expect(result.status).toBe(200);

    const orderInsert = state.writes.find((w) => w.kind === "insert" && w.values.orderNumber);
    expect(orderInsert?.values).toMatchObject({ departmentId: null, costCenterId: null, locationId: null });
    const approvalPayload: any = vi.mocked(requireApprovalOrContinue).mock.calls[0][0].payload;
    expect(approvalPayload.orderData).toMatchObject({ departmentId: null, costCenterId: null, locationId: null });
  });

  test("product and location fallbacks reach both the stored order and approval payload", async () => {
    (db.query.products.findFirst as any).mockResolvedValue({
      id: 9,
      price: "10.00",
      departmentId: 7,
      costCenterId: 8,
    });
    state.selectQueue = [
      [{ id: 5 }], // company-owned location check
      [{ id: 9, departmentId: 7, costCenterId: 8 }], // product dimensions
      [{ id: 7, costCenterId: 8 }], // departments
      [{ id: 8 }], // cost centres
    ];
    const result = await request("POST", "/api/sales-orders", { ...orderBody, locationId: 5 });
    expect(result.status).toBe(200);

    const orderInsert = state.writes.find((w) => w.kind === "insert" && w.values.orderNumber);
    expect(orderInsert?.values).toMatchObject({ departmentId: 7, costCenterId: 8, locationId: 5 });

    expect(vi.mocked(requireApprovalOrContinue)).toHaveBeenCalledTimes(1);
    const approvalPayload: any = vi.mocked(requireApprovalOrContinue).mock.calls[0][0].payload;
    expect(approvalPayload.orderData).toMatchObject({ departmentId: 7, costCenterId: 8, locationId: 5 });
  });
});

describe("fulfilment approval gate", () => {
  test("pending and rejected orders cannot be picked, confirmed, dispatched or invoiced", async () => {
    for (const approvalStatus of ["pending", "rejected"]) {
      for (const [method, path, body] of [
        ["POST", "/api/sales-orders/1/pick-list", {}],
        ["POST", "/api/sales-orders/1/pick-list/confirm", {}],
        ["POST", "/api/sales-orders/1/dispatch", {}],
        ["POST", "/api/invoices/from-sales-order", { salesOrderId: 1 }],
      ] as const) {
        state.orderQueue = [{ id: 1, companyId: 21, approvalStatus, status: "confirmed", items: [] }];
        const result = await request(method, path, body);
        expect(result.status, `${method} ${path} ${approvalStatus}`).toBe(403);
        expect(state.writes).toHaveLength(0);
      }
    }
  });

  test("legacy and approved orders are not blocked", () => {
    expect(isBlockedForFulfilment({ approvalStatus: undefined })).toBe(false);
    expect(isBlockedForFulfilment({ approvalStatus: "none" })).toBe(false);
    expect(isBlockedForFulfilment({ approvalStatus: "approved" })).toBe(false);
    expect(isApprovedQuotationStatus("approved")).toBe(true);
    expect(isApprovedQuotationStatus("accepted")).toBe(true);
    expect(isApprovedQuotationStatus("draft")).toBe(false);
  });

  test("pick list writes are constrained through their company-owned parent", async () => {
    const order = { id: 1, companyId: 21, locationId: 8, approvalStatus: "approved", status: "confirmed", items: [{
      id: 2, productId: 9, description: "x", quantity: "2", invoicedQuantity: "0", pickedQuantity: "0",
    }] };
    const pickList = { id: 3, salesOrderId: 1, locationId: 8, status: "DRAFT" };
    // loadPickList is called both before and after the update.
    state.orderQueue = [order, { ...order }];
    state.selectQueue = [
      [], [pickList], [{ id: 4, salesOrderItemId: 2, pickedQuantity: "0" }], [], [], [{ id: 8 }],
      [], [{ ...pickList }], [{ id: 4, salesOrderItemId: 2, pickedQuantity: "1" }], [], [],
    ];
    const result = await request("POST", "/api/sales-orders/1/pick-list", { items: [{ salesOrderItemId: 2, quantity: 1 }] });
    expect(result.status).toBe(200);
    const itemUpdate = state.writes.find((w) => render(w.condition).includes('"sales_pick_list_items"'));
    expect(itemUpdate).toBeTruthy();
    // The id equality alone is not enough; the update must also carry a scoped
    // subquery as the `in (...)` value.
    expect(render(itemUpdate.condition)).toContain('"sales_pick_list_items"."pick_list_id" in');

    const params: any[] = [];
    const collect = (node: any, depth = 0) => {
      if (!node || depth > 6) return;
      if (node.constructor?.name === "Param") params.push(node);
      const chunks = node.queryChunks ?? node.getSQL?.().queryChunks ?? [];
      for (const chunk of Array.isArray(chunks) ? chunks : []) collect(chunk, depth + 1);
    };
    collect(itemUpdate.condition);
    const subquery = params.find((p) => p.value && typeof p.value.where === "function")?.value;
    expect(subquery).toBeTruthy();
    expect(subquery.conditions.some((condition: any) => render(condition).includes('"sales_pick_lists"."company_id"'))).toBe(true);
  });
});

describe("sales order reads, patches and approvals", () => {
  test("an arbitrary companyId is refused on the list endpoint", async () => {
    for (const prefix of ["/api", "/api/customer-flow"]) {
      const forbidden = await request("GET", `${prefix}/sales-orders?companyId=91`);
      expect(forbidden.status).toBe(403);
      expect(state.reads).toHaveLength(0);
    }

    const allowed = await request("GET", "/api/sales-orders?companyId=21");
    expect(allowed.status).toBe(200);
    expect(state.reads).toHaveLength(1);
    expect(render(state.reads[0])).toContain('"sales_orders"."company_id"');
  });

  test("a patch cannot overwrite approvalStatus and is company-scoped", async () => {
    state.orderQueue = [{ id: 1, companyId: 21, status: "draft", notes: null, items: [] }];
    const result = await request("PATCH", "/api/sales-orders/1", { approvalStatus: "approved", notes: "hello" });
    expect(result.status).toBe(200);
    const update = state.writes.find((w) => w.kind === "update" && render(w.condition).includes('"sales_orders"'));
    expect(update).toBeTruthy();
    expect(update.values.approvalStatus).toBeUndefined();
    expect(render(update.condition)).toContain('"sales_orders"."company_id"');
  });

  test("approval requires permission, a different reviewer and a scoped update", async () => {
    state.canApprove = false;
    state.orderQueue = [{ id: 1, companyId: 21, approvalStatus: "pending", status: "awaiting_deposit" }];
    const forbidden = await request("POST", "/api/sales-orders/1/approve", { action: "approve" });
    expect(forbidden.status).toBe(403);
    expect(state.writes).toHaveLength(0);

    state.canApprove = true;
    state.orderQueue = [{ id: 1, companyId: 21, approvalStatus: "pending", status: "awaiting_deposit", createdBy: "u1" }];
    const selfApproval = await request("POST", "/api/sales-orders/1/approve", { action: "approve" });
    expect(selfApproval.status).toBe(403);
    expect(state.writes).toHaveLength(0);

    state.orderQueue = [{ id: 1, companyId: 21, approvalStatus: "pending", status: "awaiting_deposit", createdBy: "u2" }];
    const allowed = await request("POST", "/api/customer-flow/sales-orders/1/approve", { action: "approve" });
    expect(allowed.status).toBe(200);
    const update = state.writes.find((w) => w.kind === "update");
    expect(update.values.approvalStatus).toBe("approved");
    expect(render(update.condition)).toContain('"sales_orders"."company_id"');
  });
});

describe("proof of delivery capture", () => {
  const order = {
    id: 1,
    companyId: 21,
    approvalStatus: "approved",
    status: "picked",
    items: [],
  };
  const pickList = { id: 3, salesOrderId: 1, locationId: null, status: "PICKED" };

  function queuePickedList() {
    state.orderQueue = [order, { ...order }];
    // loadPickList: invoices, pick list, pick list items, locations — twice.
    state.selectQueue = [[], [pickList], [], [], [], [pickList], [], []];
  }

  function pickListUpdate() {
    return state.writes.find((w) => w.kind === "update" && render(w.condition).includes('"sales_pick_lists"'));
  }

  test("dispatch persists the saved POD reference and attachment URL", async () => {
    queuePickedList();
    const result = await request("POST", "/api/sales-orders/1/dispatch", {
      deliveryNumber: "DN-9",
      recipientName: "Receiver",
      podReference: "POD-77",
      podAttachmentUrl: "https://example.test/pod/77.pdf",
    });
    expect(result.status).toBe(200);
    expect(pickListUpdate()?.values).toMatchObject({
      status: "DISPATCHED",
      deliveryNumber: "DN-9",
      recipientName: "Receiver",
      podReference: "POD-77",
      podAttachmentUrl: "https://example.test/pod/77.pdf",
    });
  });

  test("blank POD values become null and legacy dispatches still succeed", async () => {
    queuePickedList();
    const result = await request("POST", "/api/customer-flow/sales-orders/1/dispatch", {
      podReference: "   ",
      podAttachmentUrl: "",
    });
    expect(result.status).toBe(200);
    expect(pickListUpdate()?.values).toMatchObject({ podReference: null, podAttachmentUrl: null });
  });

  test("a non-http(s) attachment URL is refused before any dispatch write", async () => {
    queuePickedList();
    const result = await request("POST", "/api/sales-orders/1/dispatch", {
      podAttachmentUrl: "javascript:alert(1)",
    });
    expect(result.status).toBe(400);
    expect(state.writes).toHaveLength(0);
  });
});

describe("pick list overview", () => {
  test("the overview is tenant-scoped and includes line totals", async () => {
    state.selectQueue = [
      [{
        id: 7,
        pickNumber: "PICK-7",
        status: "PICKED",
        salesOrderId: 55,
        orderNumber: "SO-55",
        customerName: "Acme",
        locationCode: "WH-REP",
        locationName: "Repairs Workshop",
        deliveryNumber: "DN-7",
        podReference: "POD-7",
        createdAt: new Date("2026-11-20T10:00:00Z"),
      }],
      [{ pickListId: 7, lineCount: 2, pickedQuantity: "5.00" }],
    ];

    const result = await request("GET", "/api/pick-lists?status=PICKED");

    expect(result.status).toBe(200);
    expect(result.body).toHaveLength(1);
    expect(result.body[0]).toMatchObject({
      id: 7,
      pickNumber: "PICK-7",
      lineCount: 2,
      pickedQuantity: 5,
    });
    expect(state.reads).toHaveLength(2);
    expect(render(state.reads[0])).toContain('"sales_pick_lists"."company_id"');
    expect(render(state.reads[0])).toContain('"sales_pick_lists"."status"');
    expect(render(state.reads[1])).toContain('"sales_pick_list_items"."pick_list_id"');
  });

  test("an arbitrary companyId is refused on the overview endpoint", async () => {
    const result = await request("GET", "/api/pick-lists?companyId=91");
    expect(result.status).toBe(403);
    expect(state.selectQueue).toHaveLength(0);
    expect(state.reads).toHaveLength(0);
  });
});
