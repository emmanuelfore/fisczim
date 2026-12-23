type Movement = {quantity:string|number;unitCost:string|number|null;totalCost:string|number|null};

// Preserve receipt prices for audit. Issuing units reduces value at the pooled
// rate, even when the physical batch consumed was the cheapest or most expensive.
export function movingAverage(rows:Movement[],fallback=0) {
  let units=0, value=0, avgCost=fallback;
  for (const row of rows) {
    const qty=Number(row.quantity);
    if (!Number.isFinite(qty) || !qty) continue;
    if (qty>0) {
      const unit=row.unitCost!=null ? Number(row.unitCost) :
        row.totalCost!=null ? Number(row.totalCost)/qty : fallback;
      value+=qty*unit;
      units+=qty;
      avgCost=value/units;
    } else {
      units=Math.max(0,Math.round((units+qty)*100)/100);
      value=units*avgCost;
    }
  }
  return {avgCost,totalQuantity:units,totalCost:value};
}
