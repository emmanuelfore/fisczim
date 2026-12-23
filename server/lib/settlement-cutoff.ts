import { sql } from "drizzle-orm";
import { invoices, supplierInvoices } from "../../shared/schema.js";

// Work backwards from the current paid amount to preserve imported opening
// settlements. A split payment's header is a pointer, never a second allocation.
export function paidAtCutoff(side:"AR"|"AP", cutoff:Date) {
  const ar=side==="AR";
  const doc=ar?invoices:supplierInvoices;
  const source=ar?sql`invoices`:sql`supplier_invoices`;
  const payment=ar?sql`payments`:sql`supplier_payments`;
  const allocation=ar?sql`payment_allocations`:sql`supplier_payment_allocations`;
  const invoiceId=ar?sql`invoice_id`:sql`supplier_invoice_id`;
  const paymentId=ar?sql`payment_id`:sql`supplier_payment_id`;
  const date=cutoff.toISOString();
  // All document posting dates in this schema are timestamps without time zone.
  const effective=ar?sql`coalesce(p.cleared_at,p.payment_date)`:sql`p.payment_date`;
  return sql<string>`greatest(0, coalesce(${doc.paidAmount},0)
    - coalesce((
      select sum(a.amount) from ${allocation} a
      join ${payment} p on p.id=a.${paymentId} and p.company_id=a.company_id
      where a.company_id=${source}.company_id and a.${invoiceId}=${source}.id
        and a.reversed_at is null and ${effective}>${date}::timestamp
    ),0)
    - coalesce((
      select sum(p.amount) from ${payment} p
      where p.company_id=${source}.company_id and p.${invoiceId}=${source}.id and ${effective}>${date}::timestamp
        and not exists (select 1 from ${allocation} a where a.company_id=p.company_id and a.${paymentId}=p.id)
    ),0)
    + coalesce((
      select sum(a.amount) from ${allocation} a
      join ${payment} p on p.id=a.${paymentId} and p.company_id=a.company_id
      where a.company_id=${source}.company_id and a.${invoiceId}=${source}.id
        and a.reversed_at>${date}::timestamp and ${effective}<=${date}::timestamp
    ),0))`;
}
