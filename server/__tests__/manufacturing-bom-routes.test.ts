import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("../db.js", () => ({ db: { transaction: vi.fn() } }));
vi.mock("../storage.js", () => ({ storage: {} }));
vi.mock("../lib/permissions.js", () => ({ userHasPermission: vi.fn() }));
vi.mock("../lib/productionCosting.js", () => ({ snapshotPlannedCosts: vi.fn(), accumulateMaterialCost: vi.fn(), accumulateLaborCost: vi.fn(), calculateVariances: vi.fn(), buildCostSummary: vi.fn() }));
import router from "../api/v1/manufacturing.js";
import { db } from "../db.js";

function setup(results: any[][]) {
  const chain: any = {};
  for (const name of ["from", "where", "for", "limit"]) chain[name] = vi.fn(() => chain);
  chain.then = (resolve: any, reject: any) => Promise.resolve(results.shift() || []).then(resolve, reject);
  const tx = {
    select: vi.fn(() => chain),
    delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })),
    update: vi.fn(() => ({ set: () => ({ where: () => ({ returning: vi.fn().mockResolvedValue([{ id: 1 }]) }) }) })),
    insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue(undefined) })),
  };
  vi.mocked(db.transaction).mockImplementation(async (fn: any) => fn(tx));
  return tx;
}
async function request(method: string, body?: any) {
  const route = (router as any).stack.find((layer: any) => layer.route?.path === "/bom/:id" && layer.route.methods[method]).route;
  const res: any = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  await route.stack.at(-1).handle({ params: { companyId: "10", id: "1" }, body }, res);
  return res;
}
const bom = { name: "Chair", productId: 2, lines: [{ componentProductId: 3, quantity: 2, unitOfMeasure: "pcs" }] };
beforeEach(() => vi.clearAllMocks());
describe("BOM edit/delete safeguards", () => {
  it.each(["put", "delete"])("%s returns 404 without mutating missing/company-inaccessible BOMs", async method => {
    const tx = setup([[]]);
    const res = await request(method, bom);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(tx.delete).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
  });
  it.each(["put", "delete"])("%s protects a recipe referenced by any production run", async method => {
    const tx = setup([[{ id: 1 }], [{ id: 20 }]]);
    const res = await request(method, bom);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(tx.delete).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
  });
  it("deletes unused BOM lines and header in one transaction", async () => {
    const tx = setup([[{ id: 1 }], []]);
    const res = await request("delete");
    expect(res.status).toHaveBeenCalledWith(200);
    expect(tx.delete).toHaveBeenCalledTimes(2);
    expect(db.transaction).toHaveBeenCalledOnce();
  });
  it("rejects foreign component products before replacing lines", async () => {
    const tx = setup([[{ id: 1 }], [], [{ id: 2 }]]);
    const res = await request("put", bom);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(tx.delete).not.toHaveBeenCalled();
  });
  it("replaces validated lines and header together", async () => {
    const tx = setup([[{ id: 1 }], [], [{ id: 2 }, { id: 3 }]]);
    const res = await request("put", bom);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(tx.update).toHaveBeenCalledOnce();
    expect(tx.delete).toHaveBeenCalledOnce();
    expect(tx.insert).toHaveBeenCalledOnce();
  });
});
