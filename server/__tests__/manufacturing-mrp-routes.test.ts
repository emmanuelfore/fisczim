import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("../db.js", () => ({ db: { transaction: vi.fn() } }));
vi.mock("../storage.js", () => ({ storage: {} }));
vi.mock("../lib/permissions.js", () => ({ userHasPermission: vi.fn() }));
vi.mock("../lib/productionCosting.js", () => ({ snapshotPlannedCosts: vi.fn(), accumulateMaterialCost: vi.fn(), accumulateLaborCost: vi.fn(), calculateVariances: vi.fn(), buildCostSummary: vi.fn() }));
import router from "../api/v1/manufacturing.js";
import { db } from "../db.js";
import { purchaseOrders, purchaseOrderItems, manufacturingMrpRecommendations } from "../../shared/schema.js";

function setup(results: any[][]) {
  const chain: any = {};
  for (const name of ["from", "where", "for", "limit", "orderBy"]) chain[name] = vi.fn(() => chain);
  chain.then = (resolve: any, reject: any) => Promise.resolve(results.shift() || []).then(resolve, reject);
  const writes: { table: any; data: any }[] = [];
  const tx = {
    select: vi.fn(() => chain),
    insert: vi.fn((table: any) => ({ values: (data: any) => {
      writes.push({ table, data });
      return Object.assign(Promise.resolve(), { returning: async () => [{ id: 42 }] });
    } })),
    update: vi.fn((table: any) => ({ set: (data: any) => {
      writes.push({ table, data });
      return { where: () => ({ returning: async () => [{ id: 1, ...data }] }) };
    } })),
  };
  vi.mocked(db.transaction).mockImplementation(async (fn: any) => fn(tx));
  return { tx, writes, chain };
}
async function approve(body: any = { supplierId: 7 }) {
  const route = (router as any).stack.find((layer: any) => layer.route?.path === "/mrp/recommendations/:id/approve").route;
  const res: any = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  await route.stack.at(-1).handle({ params: { companyId: "10", id: "1" }, body }, res);
  return res;
}
const rec = { id: 1, mrpRunId: 2, status: "PENDING", type: "PURCHASE", productId: 3, quantity: "12" };
const product = { id: 3, name: "Timber", costPrice: "4.50" };
beforeEach(() => vi.clearAllMocks());
describe("MRP approval", () => {
  it("creates a purchase order with quantity and unit cost before approving", async () => {
    const { writes, chain } = setup([[rec], [{ id: 2 }], [product], [{ id: 7 }]]);
    const res = await approve();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: "APPROVED", referenceId: 42 }));
    expect(chain.for).toHaveBeenCalledWith("update");
    expect(writes.map(w => w.table)).toEqual([purchaseOrders, purchaseOrderItems, manufacturingMrpRecommendations]);
    expect(writes[1].data).toMatchObject({ purchaseOrderId: 42, productId: 3, quantity: "12", unitCost: "4.50" });
  });
  it("rejects duplicate approval without creating another document", async () => {
    const { writes } = setup([[{ ...rec, status: "APPROVED" }], [{ id: 2 }]]);
    const res = await approve();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(writes).toHaveLength(0);
  });
  it("rejects a foreign-company MRP run before creating documents", async () => {
    const { writes } = setup([[rec], []]);
    const res = await approve();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(writes).toHaveLength(0);
  });
  it.each([undefined, 9])("rejects missing or foreign supplier %s", async supplierId => {
    const { writes } = setup([[rec], [{ id: 2 }], [product], []]);
    const res = await approve({ supplierId });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(writes).toHaveLength(0);
  });
  it("does not approve a production recommendation with no active BOM", async () => {
    const { writes } = setup([[{ ...rec, type: "PRODUCTION_RUN" }], [{ id: 2 }], [product], []]);
    const res = await approve({});
    expect(res.status).toHaveBeenCalledWith(400);
    expect(writes).toHaveLength(0);
  });
});
