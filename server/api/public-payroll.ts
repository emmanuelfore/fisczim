import { Router } from "express";
import crypto from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "../db.js";
import { employees, payrollRuns, payrollRunEmployees } from "../../shared/schema.js";
import { reportService } from "../services/reportService.js";
import { verifyPayslipLinkToken } from "../lib/payroll-payslip-link.js";

const router = Router();
type PayslipContext = {
  companyId: number;
  employeeId: number;
  runId: number;
  periodStart: string;
  periodEnd: string;
  paid: boolean;
};

async function resolvePayslip(token: string): Promise<PayslipContext | null> {
  const claims = verifyPayslipLinkToken(token);
  const [run] = await db.select({
    id: payrollRuns.id, companyId: payrollRuns.companyId, status: payrollRuns.status,
    periodStart: payrollRuns.periodStart, periodEnd: payrollRuns.periodEnd,
  }).from(payrollRuns).where(and(eq(payrollRuns.id, claims.runId), eq(payrollRuns.companyId, claims.companyId))).limit(1);
  if (!run || !["APPROVED", "LOCKED"].includes(run.status)) return null;

  const [line] = await db.select({ id: payrollRunEmployees.id, isPaid: payrollRunEmployees.isPaid })
    .from(payrollRunEmployees).where(and(eq(payrollRunEmployees.payrollRunId, run.id), eq(payrollRunEmployees.employeeId, claims.employeeId))).limit(1);
  const [employee] = await db.select({
    email: employees.email,
    phone: employees.phone,
    ecocashNumber: employees.ecocashNumber,
  }).from(employees)
    .where(and(eq(employees.companyId, claims.companyId), eq(employees.id, claims.employeeId))).limit(1);
  const idSeed = String(employee?.email || employee?.ecocashNumber || employee?.phone || `employee-${claims.employeeId}@whatsapp.local`).trim().toLowerCase();
  const currentHash = crypto.createHash("sha256").update(idSeed).digest("hex");
  if (!line || !employee || currentHash !== claims.emailHash) return null;
  return {
    companyId: claims.companyId, employeeId: claims.employeeId, runId: run.id,
    periodStart: run.periodStart, periodEnd: run.periodEnd, paid: Boolean(line.isPaid),
  };
}

function privateHeaders(res: any) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
}

router.get("/view/:token", async (req, res) => {
  privateHeaders(res);
  let context: PayslipContext | null;
  try { context = await resolvePayslip(req.params.token); }
  catch { return res.status(403).json({ message: "This payslip link is invalid or expired." }); }
  if (!context) return res.status(404).json({ message: "Payslip not available." });

  const period = `${context.periodStart} to ${context.periodEnd}`;
  const status = context.paid ? "Paid" : "Payment pending";
  const download = `/api/public/payroll/payslip/${encodeURIComponent(req.params.token)}`;
  return res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Payroll payslip</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f3fa;color:#24152d;font:16px system-ui,sans-serif;padding:20px;box-sizing:border-box}
main{max-width:520px;width:100%;background:white;border:1px solid #e8dceb;border-radius:18px;padding:32px;box-shadow:0 16px 40px #45205112}
small{font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#77318f}
h1{font-size:clamp(28px,5vw,38px);margin:12px 0}p{line-height:1.6}strong{color:#56206d}
a{display:inline-block;margin-top:12px;padding:13px 18px;border-radius:10px;background:#702385;color:white;text-decoration:none;font-weight:700}
</style></head><body><main><small>FiscalStack Payroll</small><h1>Your payslip</h1>
<p>Pay period: <strong>${period}</strong></p><p>Payment status: <strong>${status}</strong></p>
<a href="${download}">View or download payslip</a>
<p><small>This private link expires after seven days. Keep it confidential.</small></p>
</main></body></html>`);
});

router.get("/payslip/:token", async (req, res) => {
  privateHeaders(res);
  let context: PayslipContext | null;
  try { context = await resolvePayslip(req.params.token); }
  catch { return res.status(403).json({ message: "This payslip link is invalid or expired." }); }
  if (!context) return res.status(404).json({ message: "Payslip not available." });
  try {
    const pdf = await reportService.generatePayslip(context.companyId, context.employeeId, context.periodStart.slice(0, 7), context.runId);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'inline; filename="payslip.pdf"');
    return res.send(Buffer.from(pdf));
  } catch {
    return res.status(500).json({ message: "Payslip could not be generated." });
  }
});
export default router;
