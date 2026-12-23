import express from "express";
import { createServer } from "http";
import type { AddressInfo } from "net";
import { describe, expect, test, vi } from "vitest";
import { clientFault, explainClientFaults, forwardAsyncErrors } from "../lib/http-errors.js";
import { insertPaymentSchema } from "../../shared/schema.js";

describe("clientFault", () => {
  test.each([
    ["Insufficient stock for Tea. Available: 1; requested: 2.", 409],
    ['duplicate key value violates unique constraint "x"', 409],
    ['null value in column "table_name" of relation "t" violates not-null constraint', 400],
    ["numeric field overflow", 400],
    ["No values to set", 400],
    ['[{"code":"invalid_type","path":["ids"],"message":"Required"}]', 400],
  ])("%s", (message, status) => expect(clientFault(message)?.status).toBe(status));

  test("names the field and hides database wording", () => {
    expect(clientFault('[{"code":"invalid_type","path":["ids"],"message":"Required"}]')?.message).toBe("ids: Required");
    expect(clientFault('null value in column "table_name" of relation "t"')?.message).toBe("A required field is missing: table_name.");
  });

  test("a fault of ours stays a server error", () => {
    for (const message of ["connect ECONNREFUSED", 'relation "x" does not exist', "Cannot read properties of undefined", undefined]) {
      expect(clientFault(message)).toBeNull();
    }
  });
});

test("a handler that rejects gets an answer instead of hanging", async () => {
  forwardAsyncErrors();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const app = express();
  app.use(explainClientFaults);
  app.get("/rejects", async () => { throw new Error("nope"); });
  app.get("/stock", (_req, res) => { res.status(500).json({ message: "Insufficient stock for Tea.", detail: "row" }); });
  app.use((err: any, _req: any, res: any, _next: any) => { res.status(500).json({ message: err.message }); });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const rejected = await fetch(`${base}/rejects`, { signal: AbortSignal.timeout(2000) });
  expect([rejected.status, await rejected.json()]).toEqual([500, { message: "nope" }]);
  const stock = await fetch(`${base}/stock`);
  expect([stock.status, await stock.json()]).toEqual([409, { message: "Insufficient stock for Tea." }]);
  server.close();
});

test("a payment that waited for approval keeps its date", () => {
  const paymentDate = "2026-12-20T10:00:00.000Z";
  const parsed = insertPaymentSchema.parse({ invoiceId: 1, amount: "5.00", paymentMethod: "CASH", paymentDate });
  expect(new Date(parsed.paymentDate as any).toISOString()).toBe(paymentDate);
});
