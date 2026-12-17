import { and, eq, inArray } from "drizzle-orm";
import { companies, accounts } from "../../shared/schema.js";
import { mergeAccountingSystemAccounts } from "../../shared/accounting-defaults.js";

export async function stockAccounts(tx: any, companyId: number, purpose: "count" | "production" | "conversion") {
  const [company] = await tx.select({settings:companies.accountingSettings}).from(companies)
    .where(eq(companies.id,companyId)).for("share");
  if (!company) throw new Error("Company not found");
  const settings = mergeAccountingSystemAccounts(company.settings);
  const inventory:string = settings.inventoryAccountCode;
  const wip:string = settings.workInProgressAccountCode;
  const adjustment:string = settings.stockAdjustmentAccountCode;
  const absorption:string = settings.productionAbsorptionAccountCode;
  const required = [[inventory,"ASSET"],purpose==="count"?[adjustment,"EXPENSE"]:[wip,"ASSET"]];
  if (purpose==="conversion") required.push([absorption,"EXPENSE"]);
  const codes = required.map(([code])=>code);
  const rows: (typeof accounts.$inferSelect)[] = await tx.select().from(accounts)
    .where(and(eq(accounts.companyId,companyId),inArray(accounts.code,codes),eq(accounts.isActive,true))).for("share");
  if (new Set(codes).size !== codes.length || required.some(([code,type])=>!rows.some(a=>a.code===code && a.type===type))) {
    throw new Error("Check accounting settings. Stock postings require distinct active inventory and WIP assets or applicable expense accounts.");
  }
  return { inventory, wip, adjustment, absorption };
}
