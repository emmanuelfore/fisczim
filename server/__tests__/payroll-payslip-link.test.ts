import { afterAll, describe, expect, test } from "vitest";
import { createPayslipLinkToken, verifyPayslipLinkToken } from "../lib/payroll-payslip-link";

const previous = process.env.PAYROLL_LINK_SECRET;
process.env.PAYROLL_LINK_SECRET = "payroll-link-test-secret-0123456789abcdef";
afterAll(() => { if (previous === undefined) delete process.env.PAYROLL_LINK_SECRET; else process.env.PAYROLL_LINK_SECRET = previous; });

describe("private payslip links", () => {
  test("round trips only the scoped employee and run", () => {
    const scope = { companyId: 12, runId: 31, employeeId: 47, emailHash: "x".repeat(64) };
    expect(verifyPayslipLinkToken(createPayslipLinkToken(scope))).toEqual(scope);
  });
  test("rejects a tampered link", () => {
    const token = createPayslipLinkToken({ companyId: 12, runId: 31, employeeId: 47, emailHash: "x".repeat(64) });
    expect(() => verifyPayslipLinkToken(token.slice(0, -5) + "abcde")).toThrow();
  });
});
