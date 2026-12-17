/** Payment and allocation columns store two decimal places. */
export function isMoney(value: unknown): boolean {
  if (typeof value !== "number" && typeof value !== "string") return false;
  const n = Number(value);
  return /^\d+(?:\.\d+)?$/.test(String(value).trim()) &&
    Number.isSafeInteger(Math.round(n * 100)) && Math.round(n * 100) / 100 === n;
}

type DocumentBalance = {
  status?: string | null;
  transactionType?: string | null;
  currency?: string | null;
  total?: unknown;
  totalAmount?: unknown;
  paidAmount?: unknown;
};

export function assertAllocation(doc: DocumentBalance, amount: unknown, currency: unknown) {
  const reject = (message: string) => {
    throw Object.assign(new Error(message), { status: 409, statusCode: 409 });
  };
  const status = String(doc.status || "").trim().toLowerCase();
  if (["paid", "draft", "quote", "cancelled", "canceled", "void", "voided", "rejected", "pending_approval"].includes(status))
    reject("Cannot allocate a payment to a document marked " + status);
  if (String(doc.transactionType).toLowerCase() === "creditnote")
    reject("Apply credit notes separately from payments");
  const code = String(doc.currency || "USD").trim().toUpperCase();
  if (!code || code !== String(currency ?? "USD").trim().toUpperCase())
    reject("Payment currency must match the document currency (" + code + ")");
  const total = doc.totalAmount ?? doc.total;
  const paid = doc.paidAmount ?? 0;
  if (!isMoney(total) || !isMoney(paid) || !isMoney(amount) || Number(amount) <= 0)
    reject("Check the document balance and enter a positive payment with at most two decimal places");
  const remaining = Math.round(Number(total) * 100) - Math.round(Number(paid) * 100);
  if (Math.round(Number(amount) * 100) > remaining)
    reject("Allocation exceeds remaining balance of " + code + " " + (remaining / 100).toFixed(2) + ". Refresh the document and try again.");
}

export function paymentStatsByCurrency(
  rows: ReadonlyArray<{ amount: string | number; currency?: string | null }>,
  fallback: string,
) {
  const groups = new Map<string, { cents: number; count: number }>();
  for (const row of rows) {
    const code = row.currency?.trim().toUpperCase() || fallback;
    const group = groups.get(code) ?? { cents: 0, count: 0 };
    group.cents += Math.round(Number(row.amount) * 100);
    group.count++;
    groups.set(code, group);
  }
  if (!groups.size) groups.set(fallback, { cents: 0, count: 0 });
  return Array.from(groups, ([currency, { cents, count }]) => ({
    currency, total: cents / 100, average: count ? Math.round(cents / count) / 100 : 0,
  })).sort((a, b) => a.currency.localeCompare(b.currency));
}
