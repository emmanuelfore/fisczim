import { and, eq, ne } from "drizzle-orm";
import { journalEntries } from "@shared/schema";
import { db } from "../db";

/** True once the invoice has reached the accounts. */
export async function hasInvoiceJournal(companyId: number, invoiceId: number): Promise<boolean> {
  const [journal] = await db.select({ id: journalEntries.id }).from(journalEntries).where(and(
    eq(journalEntries.companyId, companyId),
    eq(journalEntries.referenceType, "INVOICE"),
    eq(journalEntries.referenceId, String(invoiceId)),
    ne(journalEntries.status, "VOID"),
  )).limit(1);
  return Boolean(journal);
}
