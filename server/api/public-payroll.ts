import { Router } from "express";
import crypto from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "../db.js";
import { employees, payrollRuns, payrollRunEmployees } from "../../shared/schema.js";
import { reportService } from "../services/reportService.js";
import { verifyPayslipLinkToken } from "../lib/payroll-payslip-link.js";

const router = Router();
router.get("/payslip/:token", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  let claims;
  try { claims = verifyPayslipLinkToken(req.params.token); }
  catch { return res.status(403).json({ message: "This payslip link is invalid or expired." }); }

  const [run] = await db.select({ id: payrollRuns.id, companyId: payrollRuns.companyId, status: payrollRuns.status, periodStart: payrollRuns.periodStart })
    .from(payrollRuns).where(and(eq(payrollRuns.id, claims.runId), eq(payrollRuns.companyId, claims.companyId))).limit(1);
  if (!run || !["APPROVED", "LOCKED"].includes(run.status)) return res.status(404).json({ message: "Payslip not available." });

  const [line] = await db.select({ id: payrollRunEmployees.id })
    .from(payrollRunEmployees).where(and(eq(payrollRunEmployees.payrollRunId, run.id), eq(payrollRunEmployees.employeeId, claims.employeeId))).limit(1);
  const [employee] = await db.select({ email: employees.email }).from(employees)
    .where(and(eq(employees.companyId, claims.companyId), eq(employees.id, claims.employeeId))).limit(1);
  const currentHash = crypto.createHash("sha256").update(String(employee?.email || "").trim().toLowerCase()).digest("hex");
  if (!line || !employee?.email || currentHash !== claims.emailHash) return res.status(404).json({ message: "Payslip not available." });

  try {
    const pdf = await reportService.generatePayslip(claims.companyId, claims.employeeId, run.periodStart.slice(0, 7), run.id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'inline; filename="payslip.pdf"');
    return res.send(Buffer.from(pdf));
  } catch {
    return res.status(500).json({ message: "Payslip could not be generated." });
  }
});
export default router;
