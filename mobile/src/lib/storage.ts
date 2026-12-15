import { getAccountStorage } from "./accountStorage";

const KEYS = {
  selectedCompanyId: "selectedCompanyId",
  selectedBranchId: "selectedBranchId",
  pausedState: "pausedState",
  fiscalizationEnabled: "fiscalizationEnabled",
  showStockOnPos: "showStockOnPos",
  blockOutOfStock: "blockOutOfStock",
  showSaleDateOnPos: "showSaleDateOnPos",
  allowPriceEditOnPos: "allowPriceEditOnPos"
} as const;

export const DEFAULT_QUICK_TENDERS: Record<string, number[]> = {
  ZAR: [10, 20, 50, 100, 200],
  USD: [1, 2, 5, 10, 20],
  ZWG: [5, 10, 20, 50],
};

export const QUICK_TENDER_DENOMINATIONS: Record<string, number[]> = {
  ZAR: [5, 10, 20, 50, 100, 200],
  USD: [1, 2, 5, 10, 20, 50, 100],
  ZWG: [1, 2, 5, 10, 20, 50, 100, 200],
};

const quickTenderKey = (companyId: number, branchId?: number | null) => `quickTenders:${companyId}:${branchId || "terminal"}`;

export async function getQuickTenders(companyId: number, branchId?: number | null): Promise<Record<string, number[]>> {
  const raw = await AsyncStorage.getItem(quickTenderKey(companyId, branchId));
  if (!raw) return { ...DEFAULT_QUICK_TENDERS };
  try {
    const parsed = JSON.parse(raw);
    return Object.fromEntries(Object.entries({ ...DEFAULT_QUICK_TENDERS, ...parsed }).map(([code, values]) => [code, (values as unknown[]).map(Number).filter(Number.isFinite).sort((a, b) => a - b)]));
  } catch { return { ...DEFAULT_QUICK_TENDERS }; }
}

export async function setQuickTenders(companyId: number, branchId: number | null | undefined, value: Record<string, number[]>): Promise<void> {
  await AsyncStorage.setItem(quickTenderKey(companyId, branchId), JSON.stringify(value));
}

export async function getSelectedCompanyId(): Promise<number | null> {
  const raw = await getAccountStorage().getItem(KEYS.selectedCompanyId);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function getSelectedBranchId(): Promise<number | null> {
  const raw = await getAccountStorage().getItem(KEYS.selectedBranchId);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function setSelectedBranchId(branchId: number | null) {
  if (branchId === null) {
    await getAccountStorage().removeItem(KEYS.selectedBranchId);
  } else {
    await getAccountStorage().setItem(KEYS.selectedBranchId, String(branchId));
  }
}

export async function setSelectedCompanyId(companyId: number | null) {
  const storage = getAccountStorage();
  const previous = await storage.getItem(KEYS.selectedCompanyId);
  if (previous !== (companyId === null ? null : String(companyId))) {
    await storage.removeItem(KEYS.selectedBranchId);
  }
  if (companyId === null) {
    await storage.removeItem(KEYS.selectedCompanyId);
  } else {
    await storage.setItem(KEYS.selectedCompanyId, String(companyId));
  }
}

export async function clearSelectedCompanyId() {
  await getAccountStorage().removeItem(KEYS.selectedCompanyId);
}

export type PausedState = {
  paused: boolean;
  pausedAt: string | null;
};

export async function getPausedState(): Promise<PausedState> {
  const raw = await getAccountStorage().getItem(KEYS.pausedState);
  if (!raw) return { paused: false, pausedAt: null };
  try {
    const parsed = JSON.parse(raw) as PausedState;
    return {
      paused: !!parsed.paused,
      pausedAt: parsed.pausedAt ?? null
    };
  } catch {
    return { paused: false, pausedAt: null };
  }
}

export async function setPausedState(next: PausedState) {
  await getAccountStorage().setItem(KEYS.pausedState, JSON.stringify(next));
}

export async function getFiscalizationEnabled(companyId: number): Promise<boolean> {
  const raw = await getAccountStorage().getItem(`${KEYS.fiscalizationEnabled}:${companyId}`);
  if (raw === null) return true;
  return raw !== "false";
}

export async function setFiscalizationEnabled(companyId: number, enabled: boolean): Promise<void> {
  await getAccountStorage().setItem(`${KEYS.fiscalizationEnabled}:${companyId}`, enabled ? "true" : "false");
}

export async function getShowStockOnPos(companyId: number): Promise<boolean> {
  const raw = await getAccountStorage().getItem(`${KEYS.showStockOnPos}:${companyId}`);
  if (raw === null) return true;
  return raw !== "false";
}

export async function setShowStockOnPos(companyId: number, enabled: boolean): Promise<void> {
  await getAccountStorage().setItem(`${KEYS.showStockOnPos}:${companyId}`, enabled ? "true" : "false");
}

export async function getBlockOutOfStock(companyId: number): Promise<boolean> {
  const raw = await getAccountStorage().getItem(`${KEYS.blockOutOfStock}:${companyId}`);
  if (raw === null) return false;
  return raw === "true";
}

export async function setBlockOutOfStock(companyId: number, enabled: boolean): Promise<void> {
  await getAccountStorage().setItem(`${KEYS.blockOutOfStock}:${companyId}`, enabled ? "true" : "false");
}

export async function getShowSaleDateOnPos(companyId: number): Promise<boolean> {
  const raw = await AsyncStorage.getItem(`${KEYS.showSaleDateOnPos}:${companyId}`);
  return raw !== "false";
}

export async function setShowSaleDateOnPos(companyId: number, enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(`${KEYS.showSaleDateOnPos}:${companyId}`, enabled ? "true" : "false");
}

export async function getAllowPriceEditOnPos(companyId: number): Promise<boolean> {
  const raw = await AsyncStorage.getItem(`${KEYS.allowPriceEditOnPos}:${companyId}`);
  return raw !== "false";
}

export async function setAllowPriceEditOnPos(companyId: number, enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(`${KEYS.allowPriceEditOnPos}:${companyId}`, enabled ? "true" : "false");
}
