import { getAccountStorage } from "./accountStorage";

const KEYS = {
  selectedCompanyId: "selectedCompanyId",
  selectedBranchId: "selectedBranchId",
  pausedState: "pausedState",
  fiscalizationEnabled: "fiscalizationEnabled",
  showStockOnPos: "showStockOnPos",
  blockOutOfStock: "blockOutOfStock"
} as const;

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

