import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import express from "express";
import { createServer, request as nodeRequest, type Server } from "http";

const state = vi.hoisted(() => ({ rows: [] as any[] }));
vi.mock("../db.js", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => [state.rows.shift()] }),
      }),
    }),
  },
}));
vi.mock("../services/reportService.js", () => ({
  reportService: { generatePayslip: vi.fn(async () => Buffer.from("pdf")) },
}));
import router from "../api/public-payroll.js";
import { createPayslipLinkToken } from "../lib/payroll-payslip-link.js";

let server: Server;
let port: number;
beforeAll(async () => {
  const app = express();
  app.use("/api/public/payroll", router);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  port = (server.address() as any).port;
});
afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); });
beforeEach(() => {
  vi.stubEnv("PAYROLL_LINK_SECRET", "a-strong-payroll-test-secret-at-least-32-characters");
  state.rows = [];
});

function get(path: string): Promise<{ status: number; body: string; headers: any }> {
  return new Promise((resolve, reject) => {
    const req = nodeRequest({ host: "127.0.0.1", port, path }, (res) => {
      let body = "";
      res.on("data", (chunk) => { body += chunk.toString(); });
      res.on("end", () => resolve({ status: res.statusCode || 0, body, headers: res.headers }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("emailed link opens private payslip and payment status without login", async () => {
  const crypto = await import("crypto");
  const emailHash = crypto.createHash("sha256").update("employee@example.com").digest("hex");
  const token = createPayslipLinkToken({ companyId: 12, runId: 40, employeeId: 7, emailHash });
  state.rows = [
    { id: 40, companyId: 12, status: "LOCKED", periodStart: "2026-12-01", periodEnd: "2026-12-31" },
    { id: 8, isPaid: true },
    { email: "employee@example.com" },
  ];
  const result = await get(`/api/public/payroll/view/${token}`);
  expect(result.status).toBe(200);
  expect(result.body).toContain("Payment status: <strong>Paid</strong>");
  expect(result.body).toContain(`/api/public/payroll/payslip/${token}`);
  expect(result.headers["cache-control"]).toBe("private, no-store");
});
