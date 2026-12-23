/**
 * Spreads an order-level discount over the lines it applies to.
 *
 * A discount given at the point of sale lowers the taxable value, so it has to reach the
 * lines: tax, the ledger and the fiscal receipt are all built from line amounts. Taking it
 * off the grand total alone leaves VAT (and the receipt total) at the undiscounted value.
 *
 * `discount` is what the customer saves, tax included. `amount` is the line amount as
 * stored: tax inclusive or exclusive according to `taxInclusive`. Returns the reduction for
 * each line in the same terms, in whole cents. Negative (adjustment) lines get none.
 *
 * The till signs receipts with this result and the server recomputes it, so both must use
 * this one function.
 */
export function allocateOrderDiscount(
  lines: Array<{ amount: number; taxRate: number }>,
  discount: number,
  taxInclusive: boolean,
): number[] {
  const cents = lines.map((line) => Math.max(0, toCents(line.amount)));
  const gross = lines.map((line, i) => (taxInclusive ? cents[i] : cents[i] * (1 + (Number(line.taxRate) || 0) / 100)));
  const grossSum = gross.reduce((sum, value) => sum + value, 0);
  const base = cents.reduce((sum, value) => sum + value, 0);
  if (!(discount > 0) || grossSum <= 0) return lines.map(() => 0);

  const share = Math.min(1, toCents(discount) / grossSum);
  const target = Math.min(base, Math.round(base * share));
  const exact = cents.map((value) => value * share);
  const allocated = exact.map(Math.floor);

  // Hand the leftover cents to the lines that lost most to rounding down.
  let left = target - allocated.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, i) => ({ i, lost: value - allocated[i] }))
    .sort((a, b) => b.lost - a.lost || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    if (allocated[i] >= cents[i]) continue;
    allocated[i] += 1;
    left -= 1;
  }

  return allocated.map((value) => value / 100);
}

const toCents = (value: number) => Math.round((Number(value) || 0) * 100 + 1e-7);

/**
 * Moves an order discount that an older sale kept only on its header onto its lines.
 *
 * Sales saved before order discounts were spread over the lines (including ones still waiting
 * to be fiscalized) have a total below subtotal + tax. New sales have no such gap and come
 * back unchanged.
 */
export function linesWithOrderDiscount<T extends Record<string, any>>(
  invoice: { subtotal?: unknown; taxAmount?: unknown; total?: unknown; discountAmount?: unknown; taxInclusive?: boolean | null },
  items: T[],
): T[] {
  const gap = Number(invoice.subtotal) + Number(invoice.taxAmount) - Number(invoice.total);
  const discount = Math.min(Number(invoice.discountAmount) || 0, gap);
  // One cent can be rounding between subtotal and tax.
  if (!(discount > 0.011)) return items;

  const reductions = allocateOrderDiscount(
    items.map((item) => ({ amount: Number(item.lineTotal), taxRate: Number(item.taxRate) || 0 })),
    discount,
    Boolean(invoice.taxInclusive),
  );
  return items.map((item, i) => ({
    ...item,
    discountAmount: ((Number(item.discountAmount) || 0) + reductions[i]).toFixed(2),
    lineTotal: (Number(item.lineTotal) - reductions[i]).toFixed(2),
  }));
}
