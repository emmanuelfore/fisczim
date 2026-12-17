import { and, eq, ne, notInArray } from "drizzle-orm";
import { invoices, invoiceItems } from "@shared/schema";

// Serialize approval, issue and direct entry against the same original.
// Drafts are checked but do not reserve credit until issued.
export async function checkCreditCapacity(tx: any, note: any, items: any[], draftId?: number) {
  const fail = (message: string): never => { throw Object.assign(new Error(message), { statusCode: 409 }); };
  if (!note.relatedInvoiceId) fail("Select the original invoice for a credit note");
  const [source] = await tx.select().from(invoices).where(and(
    eq(invoices.id, note.relatedInvoiceId), eq(invoices.companyId, note.companyId)
  )).for("update");
  if (!source || source.transactionType === "CreditNote" ||
      !["issued","paid","partial","partially_paid","sent","overdue","fiscalized"].includes(source.status) ||
      (source.customerId ?? null) !== (note.customerId ?? null) ||
      source.currency !== (note.currency || source.currency)) fail("Credit requires an issued invoice for this customer and currency");

  const used = await tx.select().from(invoices).where(and(
    eq(invoices.companyId, note.companyId), eq(invoices.relatedInvoiceId, source.id),
    eq(invoices.transactionType, "CreditNote"), ne(invoices.id, draftId || -1),
    notInArray(invoices.status, ["draft","pending_approval","cancelled","void","voided","rejected"])
  ));
  for (const field of ["total","subtotal","taxAmount"]) {
    const cents = (row: any) => Math.round(Number(row[field] ?? 0) * 100);
    const amount = used.reduce((sum: number, row: any) => sum + cents(row), cents(note));
    if (!Number.isFinite(amount) || cents(note) < 0 || amount > cents(source)) fail("Credit exceeds remaining invoice " + field);
  }
  const key = (line: any) => JSON.stringify([line.productId || String(line.description).trim(), Number(line.unitPrice), Number(line.taxRate || 0)]);
  const balances = new Map<string, {qty:number, value:number, cost:number, original:number}>();
  const lines = (id: number) => tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId,id));
  for (const line of await lines(source.id)) {
    const k = key(line);
    const b = balances.get(k) || {qty:0, value:0, cost:0, original:0};
    b.qty += Number(line.quantity);
    b.original += Number(line.quantity);
    b.value += Math.round(Number(line.lineTotal) * 100);
    b.cost += Number(line.cogsAmount || 0);
    balances.set(k,b);
  }
  function apply(line: any) {
    const b = balances.get(key(line));
    const qty = Number(line.quantity), value = Math.round(Number(line.lineTotal)*100);
    if (!b || !Number.isFinite(qty) || qty <= 0 || qty > b.qty + 1e-8 ||
        !Number.isFinite(value) || value < 0 || value > b.value) return fail("Credit exceeds remaining quantity or value for " + line.description);
    b.qty -= qty;
    b.value -= value;
    return b.cost / b.original;
  }
  for (const old of used) for (const line of await lines(old.id)) apply(line);
  return new Map(items.map(line => [line,apply(line)] as const));
}
