type Mapping = {
  id: number; code: string; type: string; normalBalance: string;
  subType: string; isActive: boolean | null; name: string;
};

export function isAssetCost(a: Mapping) {
  return a.isActive && a.type === "ASSET" && a.subType === "Non-current" && a.normalBalance === "DEBIT";
}
export function isAccumulatedDepreciation(a: Mapping) {
  return a.isActive && a.type === "ASSET" && a.subType === "Non-current" && a.normalBalance === "CREDIT";
}
export function isAssetFunding(a: Mapping) {
  return a.isActive && (
    (a.type === "EQUITY" && a.code === "3105" && a.normalBalance === "CREDIT" && /opening balance/i.test(a.name)) ||
    (a.type === "ASSET" && a.subType === "Current" && a.normalBalance === "DEBIT" &&
      /\b(cash|bank)\b/i.test(a.name) && !/clearing|transit|receivable/i.test(a.name))
  );
}

export function acquisitionLines(asset: {
  assetAccountId: number; depreciationExpenseAccountId: number;
  accumulatedDepreciationAccountId: number; purchasePrice: string;
}, fundingId: number, accounts: Mapping[]) {
  const cost = accounts.find(a => a.id === asset.assetAccountId);
  const expense = accounts.find(a => a.id === asset.depreciationExpenseAccountId);
  const contra = accounts.find(a => a.id === asset.accumulatedDepreciationAccountId);
  const funding = accounts.find(a => a.id === fundingId);
  if (!cost || !isAssetCost(cost) || !contra || !isAccumulatedDepreciation(contra) ||
      !expense?.isActive || expense.type !== "EXPENSE" || expense.normalBalance !== "DEBIT") {
    throw new Error("Select active non-current asset, depreciation expense and contra-asset accounts.");
  }
  if (!funding || !isAssetFunding(funding)) throw new Error("Select the actual cash, bank or opening balance account.");
  const amount = Number(asset.purchasePrice);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Invalid asset cost");
  return [
    { accountId: cost.id, type: "DEBIT" as const, amount },
    { accountId: funding.id, type: "CREDIT" as const, amount },
  ];
}
