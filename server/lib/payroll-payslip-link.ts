import jwt from "jsonwebtoken";

export type PayslipLinkClaims = { companyId: number; runId: number; employeeId: number; emailHash: string };

function secret(): string {
  const raw = process.env.PAYROLL_LINK_SECRET || process.env.JWT_SECRET;
  if (!raw || raw.length < 32) throw new Error("A strong PAYROLL_LINK_SECRET or JWT_SECRET is required");
  return raw;
}

export function createPayslipLinkToken(claims: PayslipLinkClaims): string {
  return jwt.sign(claims, secret(), { algorithm: "HS256", expiresIn: "7d", audience: "payroll-payslip", issuer: "fiscalstack-payroll" });
}

export function verifyPayslipLinkToken(token: string): PayslipLinkClaims {
  const value = jwt.verify(token, secret(), { algorithms: ["HS256"], audience: "payroll-payslip", issuer: "fiscalstack-payroll" });
  if (typeof value === "string") throw new Error("Invalid payslip link");
  const { companyId, runId, employeeId, emailHash } = value as Record<string, unknown>;
  if (![companyId, runId, employeeId].every((id) => Number.isSafeInteger(id) && Number(id) > 0) || typeof emailHash !== "string") throw new Error("Invalid payslip link");
  return { companyId: Number(companyId), runId: Number(runId), employeeId: Number(employeeId), emailHash };
}
