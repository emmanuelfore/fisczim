type Stock = { productId: number; name: string; sku: string | null; stockLevel: string };
type Movement = { productId: number; referenceType?: string | null; type: string; quantity: string; createdAt: string | Date | null };

export function projectInventory(stock: Stock[], movements: Movement[], start: string, end: string, horizon: number) {
  const from = new Date(`${start}T00:00:00`);
  const until = new Date(`${end}T23:59:59.999`);
  const days = Math.round((Date.UTC(until.getFullYear(), until.getMonth(), until.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86400000) + 1;
  if (!Number.isFinite(days) || days <= 0 || horizon <= 0) return [];
  const sold = new Map<number, number>();
  for (const movement of movements) {
    const date = movement.createdAt ? new Date(movement.createdAt) : null;
    if (!date || date < from || date > until || Number.isNaN(date.getTime())) continue;
    if (movement.referenceType !== "INVOICE" || movement.type !== "STOCK_OUT") continue;
    sold.set(movement.productId, (sold.get(movement.productId) || 0) + Math.max(0, -Number(movement.quantity)));
  }
  return stock.map(product => {
    const unitsSold = sold.get(product.productId) || 0;
    const daily = unitsSold / days;
    const projected = daily * horizon;
    const onHand = Number(product.stockLevel);
    return { product: product.name, sku: product.sku || "", onHand, unitsSold, daily: Number(daily.toFixed(2)), projected: Number(projected.toFixed(2)), cover: daily > 0 ? Number((Math.max(0, onHand) / daily).toFixed(1)) : "No sales history", replenish: Math.max(0, Math.ceil(projected - onHand)) };
  });
}
