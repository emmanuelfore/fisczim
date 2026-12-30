import { db } from "../db.js";
import { companies, payrollCompanySettings } from "../../shared/schema.js";
import { resolveEmployer } from "../../shared/payroll-employer.js";
import { eq } from "drizzle-orm";
import { readFile } from "node:fs/promises";
export async function employerProfile(companyId: number) {
  const [company] = await db
    .select({
      name: companies.name,
      bpNumber: companies.bpNumber,
      tin: companies.tin,
      nssaEmployerNumber: companies.nssaEmployerNumber,
      address: companies.address,
      email: companies.email,
      phone: companies.phone,
      logoUrl: companies.logoUrl,
    })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (!company) throw Error("Company unavailable");
  const [row] = await db
    .select({ profile: payrollCompanySettings.statutoryProfile })
    .from(payrollCompanySettings)
    .where(eq(payrollCompanySettings.companyId, companyId))
    .limit(1);
  const overrides = row?.profile ?? {};
  return {
    defaults: resolveEmployer(company),
    overrides,
    employer: resolveEmployer(company, overrides),
  };
}
export async function payrollLogo(src: string) {
  if (src.startsWith("data:image/"))
    return Buffer.from(src.split(",")[1], "base64");
  if (/^\/uploads\/(?:logos\/)?[\w.-]+\.(png|jpe?g)$/i.test(src))
    return readFile(process.cwd() + src).catch(() => undefined);
}
