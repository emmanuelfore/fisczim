import { and, eq, getTableName, sql } from "drizzle-orm";
import {
  invoices,
  payments,
  expenses,
  journalEntries,
} from "../../shared/schema.js";

type BookTable =
  typeof invoices | typeof payments | typeof expenses | typeof journalEntries;

// Membership is an explicit snapshot, never a moving date or ID cutoff.
// Fiscal counters, invoice numbering and historical document lookups use original rows.
export function bookCompany(table: BookTable, companyId: number) {
  const tenant = eq(table.companyId, companyId);
  if (Number(companyId) !== 18) return tenant;
  return and(
    tenant,
    sql`${table.id} not in (select source_id from accounting_book_history
   where company_id=${companyId} and source=${getTableName(table)})`,
  )!;
}
