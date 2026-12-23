/**
 * Product and till routes that take their company from the caller.
 *
 * Runs the real route table over a stubbed db/storage: a signed-in user who belongs to
 * company 21 only must not be able to read or change company 91 by naming it, or by using
 * the id of one of its products, and must still be able to work in their own company.
 */
import express from "express";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({
  productCompany: 91,
  calls: [] as { name: string; args: any[] }[],
  shiftQueries: [] as any[],
  role: "manager",
  shift: undefined as any,
  shiftWrites: [] as any[],
}));

vi.mock("../db.js", () => {
  const rows = () => [{ id: 5, companyId: state.productCompany, price: "10.00" }];
  const chain = (result: () => any[]): any => {
    const c: any = new Proxy(() => c, {
      get: (_t, key) => (key === "then" ? (ok: any, err: any) => Promise.resolve(result()).then(ok, err) : () => c),
    });
    return c;
  };
  const db: any = {
    select: () => chain(rows),
    insert: () => chain(rows),
    update: () => chain(rows),
    delete: () => chain(() => []),
    execute: async () => ({ rows: [] }),
    query: {
      posShifts: { findMany: async (q: any) => { state.shiftQueries.push(q); return []; }, findFirst: async () => state.shift },
    },
  };
  db.transaction = async (fn: any) => fn(db);
  return { db, pool: { query: async () => ({ rows: [] }), on: () => {}, connect: async () => ({ query: async () => ({ rows: [] }), release: () => {} }) } };
});

vi.mock("../storage.js", () => {
  const known: Record<string, any> = {
    getCompanies: async () => [{ id: 21, role: "owner" }],
    getCompany: async (id: number) => ({ id, name: `co-${id}`, cfg1: true }),
    getCompanyUserRole: async () => state.role,
  };
  const storage = new Proxy(known, {
    get: (target, name: string) => target[name] ?? (async (...args: any[]) => {
      state.calls.push({ name, args });
      return { id: 1 };
    }),
  });
  return { storage };
});

// The real helper caches each user's permissions for a minute.
vi.mock("../lib/permissions.js", async (original) => {
  const { LEGACY_ROLE_PERMISSIONS } = await import("../../shared/permissions.js");
  return {
    ...(await original() as object),
    userHasPermission: async (_user: string, _company: number, permission: string) =>
      LEGACY_ROLE_PERMISSIONS[state.role].includes(permission),
  };
});

vi.mock("../lib/pos-scope.js", async (original) => ({
  ...(await original() as object),
  resolveShiftCompanyId: async () => 21,
}));

vi.mock("../lib/pos.js", async (original) => ({
  ...(await original() as object),
  endPosShift: async (...args: any[]) => { state.shiftWrites.push(args); return undefined; },
}));

vi.mock("../auth.js", () => ({
  setupAuth: (app: any) => app.use((req: any, _res: any, next: any) => {
    req.user = { id: "11111111-1111-4111-8111-111111111111", email: "cashier@example.test", isSuperAdmin: false };
    req.isAuthenticated = () => true;
    next();
  }),
}));

let server: Server;
let base = "";

beforeAll(async () => {
  const { registerRoutes } = await import("../routes.js");
  const app = express();
  app.use(express.json());
  server = createServer(app);
  await registerRoutes(server, app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);

afterAll(() => new Promise<void>((resolve) => { server ? server.close(() => resolve()) : resolve(); }));

beforeEach(() => {
  state.productCompany = 91;
  state.calls = [];
  state.shiftQueries = [];
  state.role = "manager";
  state.shift = undefined;
  state.shiftWrites = [];
});

const call = (method: string, path: string, body?: any, headers: Record<string, string> = {}) =>
  fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
const called = (name: string) => state.calls.filter((c) => c.name === name);

describe("another company's records are refused", () => {
  test.each([
    ["GET", "/api/product-categories?companyId=91", undefined, "getProductCategories"],
    ["POST", "/api/product-categories", { companyId: 91, name: "Drinks" }, "createProductCategory"],
    ["POST", "/api/products/5/batches", { batchNumber: "B1", expiryDate: "2027-01-01" }, "createProductBatch"],
    ["GET", "/api/products/5/price-history", undefined, "getPriceHistory"],
    ["POST", "/api/products/5/adjust-price", { newPrice: 1 }, "updateProduct"],
    ["POST", "/api/products/bulk-adjust-price", { companyId: 91, adjustments: [{ productId: 5, newPrice: 1 }] }, "none"],
    ["POST", "/api/pos/holds", { companyId: 91, cartData: [], holdName: "x" }, "createPosHold"],
  ])("%s %s", async (method, path, body, storageCall) => {
    const res = await call(method, path, body);
    expect(res.status).toBe(403);
    expect(called(storageCall)).toHaveLength(0);
  });

  test.each(["/api/pos/shifts/active?companyId=91", "/api/pos/reports/shifts?companyId=91"])("GET %s", async (path) => {
    expect((await call("GET", path)).status).toBe(403);
    expect(state.shiftQueries).toHaveLength(0);
  });

  test("a category cannot be deleted by naming another company", async () => {
    const res = await call("DELETE", "/api/product-categories/3", undefined, { "X-Company-ID": "91" });
    expect(res.status).toBe(403);
    expect(called("deleteProductCategory")).toHaveLength(0);
  });
});

describe("the caller's own company still works", () => {
  beforeEach(() => { state.productCompany = 21; });

  test("a category can be deleted", async () => {
    const res = await call("DELETE", "/api/product-categories/3", undefined, { "X-Company-ID": "21" });
    expect(res.status).toBe(204);
    expect(called("deleteProductCategory")[0].args).toEqual([3, 21]);
  });

  test("a price can be changed, but not to something that is not a price", async () => {
    expect((await call("POST", "/api/products/5/adjust-price", { newPrice: "12.50" })).status).toBe(200);
    expect(called("updateProduct")[0].args).toEqual([5, { price: "12.50" }]);
    state.calls = [];
    for (const newPrice of [-1, "abc", ""]) {
      expect((await call("POST", "/api/products/5/adjust-price", { newPrice })).status).toBe(400);
    }
    expect(called("updateProduct")).toHaveLength(0);
  });

  test("cashiers cannot change prices, but can save a product whose price is unchanged", async () => {
    state.role = "cashier";
    expect((await call("POST", "/api/products/5/adjust-price", { newPrice: "1" })).status).toBe(403);
    expect((await call("POST", "/api/products/bulk-adjust-price", { companyId: 21, adjustments: [{ productId: 5, newPrice: 1 }] })).status).toBe(403);
    expect((await call("PATCH", "/api/products/5", { price: "1.00" })).status).toBe(403);
    expect(called("updateProduct")).toHaveLength(0);
    expect((await call("PATCH", "/api/products/5", { name: "Tea", price: "10" })).status).toBe(200);
  });

  test("closing a shift signs it off only for someone who may reconcile", async () => {
    const someoneElse = "22222222-2222-4222-8222-222222222222";
    for (const role of ["cashier", "admin"]) {
      state.role = role;
      await call("POST", "/api/pos/shifts/3/close", { closingBalance: "50", reconciledBy: someoneElse });
    }
    expect(state.shiftWrites.map((args) => args[4])).toEqual([undefined, "11111111-1111-4111-8111-111111111111"]);
  });

  test("a cashier cannot reconcile their own shift", async () => {
    state.role = "cashier";
    state.shift = { id: 3, companyId: 21, userId: "11111111-1111-4111-8111-111111111111", startTime: new Date(), openingBalance: "0" };
    expect((await call("POST", "/api/pos/shifts/3/reconcile", { actualCash: 50 })).status).toBe(403);
  });

  test("shift lists load the cashier without credentials", async () => {
    expect((await call("GET", "/api/pos/shifts/active?companyId=21")).status).toBe(200);
    expect((await call("GET", "/api/pos/reports/shifts?companyId=21")).status).toBe(200);
    expect(state.shiftQueries).toHaveLength(2);
    for (const query of state.shiftQueries) {
      expect(Object.keys(query.with.user.columns)).not.toContain("password");
      expect(Object.keys(query.with.user.columns)).not.toContain("pin");
    }
  });
});
