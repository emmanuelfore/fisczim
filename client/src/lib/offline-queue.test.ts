import { beforeEach, describe, expect, test, vi } from "vitest";

const queue = { sales: [] as any[], shifts: [] as any[] };

vi.mock("idb", () => ({ openDB: vi.fn() }));
vi.mock("./offline-db", async (importOriginal) => ({
  isDueForSync: (await importOriginal<typeof import("./offline-db")>()).isDueForSync,
  refusedSaleDelayMs: (await importOriginal<typeof import("./offline-db")>()).refusedSaleDelayMs,
  getPendingSales: vi.fn(async () => queue.sales),
  updatePendingSaleStatus: vi.fn(async () => {}),
  removePendingSale: vi.fn(async (id: string) => {
    queue.sales = queue.sales.filter((s) => s.id !== id);
  }),
  getPendingShifts: vi.fn(async () => queue.shifts),
  updatePendingShiftStatus: vi.fn(async () => {}),
  removePendingShift: vi.fn(async () => {}),
  getPendingCustomers: vi.fn(async () => []),
  removePendingCustomer: vi.fn(async () => {}),
  addSalesHistory: vi.fn(async () => {}),
}));
vi.mock("./auth", () => ({
  auth: { getAccessTokenExpiresIn: () => 3600, getAccessToken: () => "token", refreshTokens: vi.fn() },
}));
vi.mock("./api", () => ({ apiFetch: vi.fn() }));
vi.mock("./online-state", () => ({ getIsOnline: () => true }));

import { isDueForSync, refusedSaleDelayMs, updatePendingSaleStatus } from "./offline-db";
import { syncPendingSales } from "./offline-sync";

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const sale = (over: any = {}) => ({
  id: "pos-1-1", companyId: 1, invoiceData: { items: [] }, status: "pending", attempts: 0, ...over,
});

describe("isDueForSync", () => {
  test("waiting and failed entries are due", () => {
    expect(isDueForSync({ status: "pending" })).toBe(true);
    expect(isDueForSync({ status: "failed" })).toBe(true);
  });

  test("a refused entry waits for its next try", () => {
    expect(isDueForSync({ status: "failed", retryAt: minutesAgo(-5) })).toBe(false);
    expect(isDueForSync({ status: "failed", retryAt: minutesAgo(1) })).toBe(true);
  });

  test("the wait grows and stops at an hour", () => {
    expect([1, 2, 3, 7, 50].map((n) => refusedSaleDelayMs(n) / 60_000)).toEqual([1, 2, 4, 60, 60]);
  });

  test("an entry being sent right now is left alone", () => {
    expect(isDueForSync({ status: "syncing", statusChangedAt: minutesAgo(1) })).toBe(false);
  });

  test("an entry whose request died is picked up again", () => {
    expect(isDueForSync({ status: "syncing", statusChangedAt: minutesAgo(6) })).toBe(true);
    // Rows written before statusChangedAt existed are already stuck.
    expect(isDueForSync({ status: "syncing" })).toBe(true);
  });
});

describe("syncPendingSales", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    queue.sales = [];
    queue.shifts = [];
    fetchMock.mockReset().mockImplementation(async () => new Response(JSON.stringify({ id: 9, items: [{}] }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  test("a queued branch sale names its branch and its idempotency key", async () => {
    queue.sales = [sale({ branchId: 7 })];
    const result = await syncPendingSales(1);

    expect(result).toMatchObject({ synced: 1, failed: 0 });
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get("X-Branch-ID")).toBe("7");
    expect(headers.get("Idempotency-Key")).toBe("pos-1-1");
    expect(queue.sales).toHaveLength(0);
  });

  test("a head office sale names no branch", async () => {
    queue.sales = [sale({ branchId: null })];
    await syncPendingSales(1);
    expect((fetchMock.mock.calls[0][1].headers as Headers).has("X-Branch-ID")).toBe(false);
  });

  test.each([[409, true], [400, true], [500, false], [401, false], [429, false]])("a %i answer counts as a refusal: %s", async (status, refused) => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ message: "No" }), { status }));
    queue.sales = [sale()];
    expect(await syncPendingSales(1)).toMatchObject({ synced: 0, failed: 1 });
    expect(updatePendingSaleStatus).toHaveBeenLastCalledWith("pos-1-1", "failed", "No", refused);
    expect(queue.sales).toHaveLength(1);
  });

  test("a sale waiting for its next try goes only when the cashier asks", async () => {
    queue.sales = [sale({ status: "failed", retryAt: minutesAgo(-30) })];
    await syncPendingSales(1);
    expect(fetchMock).not.toHaveBeenCalled();
    await syncPendingSales(1, undefined, true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("a sale stranded mid-sync is sent, one in flight is not", async () => {
    queue.sales = [
      sale({ id: "stranded", status: "syncing", statusChangedAt: minutesAgo(30) }),
      sale({ id: "in-flight", status: "syncing", statusChangedAt: minutesAgo(0) }),
    ];
    await syncPendingSales(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(queue.sales.map((s) => s.id)).toEqual(["in-flight"]);
  });
});
