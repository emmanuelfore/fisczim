import { getAccountStorage } from "./accountStorage";

type PendingSale = {
  id: string;
  companyId: number;
  branchId?: number | null;
  createdAt: string;
  payload: any;
};

type PendingShiftAction =
  | { id: string; companyId: number; branchId?: number | null; createdAt: string; type: "open"; payload: { openingBalance: string } }
  | { id: string; companyId: number; branchId?: number | null; createdAt: string; type: "close"; payload: { shiftId: number; closingBalance: string; reconciledBy?: string } };

const KEYS = {
  pendingSales: "pendingSales",
  pendingShiftActions: "pendingShiftActions",
  provisionalShift: "provisionalShift",
  pendingNotes: "pendingNotes",
} as const;

function uid() {
  return `${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

async function readJson<T>(storage: ReturnType<typeof getAccountStorage>, key: string, fallback: T): Promise<T> {
  const raw = await storage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(storage: ReturnType<typeof getAccountStorage>, key: string, value: any) {
  await storage.setItem(key, JSON.stringify(value));
}

export async function addPendingSale(companyId: number, payload: any, branchId?: number | null): Promise<string> {
  const storage = getAccountStorage();
  const list = await readJson<PendingSale[]>(storage, KEYS.pendingSales, []);
  const id = uid();
  list.push({ id, companyId, branchId, createdAt: new Date().toISOString(), payload });
  await writeJson(storage, KEYS.pendingSales, list);
  return id;
}

export async function getPendingSales(companyId: number): Promise<PendingSale[]> {
  const list = await readJson<PendingSale[]>(getAccountStorage(), KEYS.pendingSales, []);
  return list.filter((x) => x.companyId === companyId);
}

export async function removePendingSale(id: string) {
  const storage = getAccountStorage();
  const list = await readJson<PendingSale[]>(storage, KEYS.pendingSales, []);
  await writeJson(storage,
    KEYS.pendingSales,
    list.filter((x) => x.id !== id)
  );
}

export async function addPendingShiftAction(action: Omit<PendingShiftAction, "id" | "createdAt">): Promise<string> {
  const storage = getAccountStorage();
  const list = await readJson<PendingShiftAction[]>(storage, KEYS.pendingShiftActions, []);
  const id = uid();
  list.push({ ...action, id, createdAt: new Date().toISOString() } as PendingShiftAction);
  await writeJson(storage, KEYS.pendingShiftActions, list);
  return id;
}

export async function getPendingShiftActions(companyId: number): Promise<PendingShiftAction[]> {
  const list = await readJson<PendingShiftAction[]>(getAccountStorage(), KEYS.pendingShiftActions, []);
  return list.filter((x) => x.companyId === companyId);
}

export async function removePendingShiftAction(id: string) {
  const storage = getAccountStorage();
  const list = await readJson<PendingShiftAction[]>(storage, KEYS.pendingShiftActions, []);
  await writeJson(storage,
    KEYS.pendingShiftActions,
    list.filter((x) => x.id !== id)
  );
}

export async function setProvisionalShift(companyId: number, shift: any | null) {
  const key = `${KEYS.provisionalShift}:${companyId}`;
  const storage = getAccountStorage();
  if (!shift) {
    await storage.removeItem(key);
    return;
  }
  await writeJson(storage, key, shift);
}

export async function getProvisionalShift(companyId: number): Promise<any | null> {
  const key = `${KEYS.provisionalShift}:${companyId}`;
  return readJson<any | null>(getAccountStorage(), key, null);
}


// ─── Note Queue ───────────────────────────────────────────────────────────────

type PendingNote = {
  id: string;
  companyId: number;
  branchId?: number | null;
  originalInvoiceId: number;
  noteType: "credit" | "debit";
  payload: any;
  createdAt: string;
};

export async function addPendingNote(
  companyId: number,
  originalInvoiceId: number,
  noteType: "credit" | "debit",
  payload: any,
  branchId?: number | null
): Promise<string> {
  const storage = getAccountStorage();
  const list = await readJson<PendingNote[]>(storage, KEYS.pendingNotes, []);
  const id = uid();
  list.push({ id, companyId, branchId, originalInvoiceId, noteType, payload, createdAt: new Date().toISOString() });
  await writeJson(storage, KEYS.pendingNotes, list);
  return id;
}

export async function getPendingNotes(companyId: number): Promise<PendingNote[]> {
  const list = await readJson<PendingNote[]>(getAccountStorage(), KEYS.pendingNotes, []);
  return list.filter((x) => x.companyId === companyId);
}

export async function removePendingNote(id: string): Promise<void> {
  const storage = getAccountStorage();
  const list = await readJson<PendingNote[]>(storage, KEYS.pendingNotes, []);
  await writeJson(storage, KEYS.pendingNotes, list.filter((x) => x.id !== id));
}
