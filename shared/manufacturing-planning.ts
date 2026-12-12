export interface MaterialLine {
  componentProductId: number;
  quantity: string | number;
  scrapPercentage?: string | number | null;
  type: string;
}
export interface MaterialIssue {
  productId: number;
  quantity: string | number;
  totalCost: string | number | null;
  type: string;
}

/** Aggregate duplicate lines before netting issues or warehouse supply. */
export function materialRequirements(lines: MaterialLine[], outputQuantity: number): Map<number, number> {
  const totals = new Map<number, number>();
  for (const line of lines) {
    if (line.type !== "COMPONENT") continue;
    const needed = Number(line.quantity) * outputQuantity * (1 + Number(line.scrapPercentage || 0) / 100);
    totals.set(line.componentProductId, (totals.get(line.componentProductId) || 0) + needed);
  }
  return totals;
}

export function remainingMaterials(lines: MaterialLine[], outputQuantity: number, issues: MaterialIssue[]) {
  const required = materialRequirements(lines, outputQuantity);
  const netIssued = new Map<number, number>();
  for (const issue of issues) {
    const sign = issue.type === "RETURN" ? -1 : 1;
    netIssued.set(issue.productId, (netIssued.get(issue.productId) || 0) + sign * Number(issue.quantity));
  }
  return Array.from(required, ([productId, quantity]) => ({
    productId,
    quantity: Math.max(0, quantity - (netIssued.get(productId) || 0)),
  })).filter(line => line.quantity > 0.00000001);
}

export function netMaterialCost(issues: MaterialIssue[]) {
  return issues.reduce((sum, issue) => sum + (issue.type === "RETURN" ? -1 : 1) * Number(issue.totalCost || 0), 0);
}

export function aggregateMaterialDemand(runs: { plannedQuantity: string | number; lines: MaterialLine[] }[]) {
  const totals = new Map<number, number>();
  for (const run of runs) {
    for (const [productId, quantity] of materialRequirements(run.lines, Number(run.plannedQuantity))) {
      totals.set(productId, (totals.get(productId) || 0) + quantity);
    }
  }
  return totals;
}
