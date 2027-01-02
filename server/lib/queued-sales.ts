import { and, eq, gte, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";
import { invoices, posShifts } from "../../shared/schema.js";
import { db } from "../db.js";
import { storage } from "../storage.js";

/** The number the phone app gives a sale at checkout: POS- and the time in milliseconds. */
const PHONE_NUMBER = /^POS-(\d{13})$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const LOCAL_OFFSET_MS = 2 * 60 * 60 * 1000; // Harare and Maseru, no daylight saving

export const isPhoneSaleNumber = (value: unknown) => PHONE_NUMBER.test(String(value || ""));

/**
 * When a sale was rung up, if it waited on the till and is only now being sent; otherwise null.
 * The desktop till says so itself. The phone app marks sales made offline, and sends any other
 * waiting sale without the key it uses at checkout.
 */
export function queuedSaleTime(body: any, hasIdempotencyKey: boolean, now = new Date()): Date | null {
  const phone = PHONE_NUMBER.exec(String(body?.invoiceNumber || ""));
  if (!body?.isPos || body.status === "draft") return null;
  if (body.isOfflineSync !== true && body._offline !== true && (hasIdempotencyKey || !phone)) return null;
  const desktop = /^pos-\d+-(\d{13})-/.exec(String(body.idempotencyKey || ""));
  const stamp = phone?.[1] ?? desktop?.[1];
  const soldAt = new Date(stamp ? Number(stamp) : body.issueDate || now);
  return Number.isNaN(soldAt.getTime()) || soldAt > now ? now : soldAt;
}

/** The local calendar day a moment falls on. */
export function localDay(at: Date) {
  const start = Math.floor((at.getTime() + LOCAL_OFFSET_MS) / DAY_MS) * DAY_MS - LOCAL_OFFSET_MS;
  return { start: new Date(start), end: new Date(start + DAY_MS) };
}

/** The shift that was running at that moment, or else the nearest one. */
export function nearestShift<T extends { startTime: Date | string; endTime: Date | string | null }>(shifts: T[], at: Date): T | undefined {
  const distance = (shift: T) => Math.max(0,
    new Date(shift.startTime).getTime() - at.getTime(),
    shift.endTime ? at.getTime() - new Date(shift.endTime).getTime() : 0);
  return [...shifts].sort((a, b) => distance(a) - distance(b) ||
    new Date(b.startTime).getTime() - new Date(a.startTime).getTime())[0];
}

/**
 * The cashier's shift on the day a queued sale was made. Yesterday's sale must never land on
 * today's shift, where the cash in the drawer would no longer match. A past day without a
 * shift gets a closed one to hold its late sales.
 */
export async function shiftForQueuedSale(companyId: number, userId: string, soldAt: Date, branchId?: number | null) {
  const day = localDay(soldAt);
  const find = async (reader: any) => nearestShift(await reader.select().from(posShifts).where(and(
    eq(posShifts.companyId, companyId),
    eq(posShifts.userId, userId),
    branchId ? eq(posShifts.branchId, branchId) : undefined,
    lt(posShifts.startTime, day.end),
    or(isNull(posShifts.endTime), gte(posShifts.endTime, day.start)),
  )) as (typeof posShifts.$inferSelect)[], soldAt);
  const shift = await find(db);
  if (shift) return shift;
  const values = { companyId, userId, branchId: branchId || null, startTime: soldAt, openingBalance: "0" };
  if (Date.now() < day.end.getTime()) {
    return storage.createPosShift({ ...values, status: "open", notes: "Auto-opened on first POS sale" } as any);
  }
  return db.transaction(async (tx) => {
    // The phone app may send its queue twice at once; both must end up on one shift.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`pos-shift:${companyId}:${userId}`}, 0))`);
    const made = await find(tx);
    if (made) return made;
    const [created] = await tx.insert(posShifts).values({
      ...values, status: "closed", endTime: soldAt, notes: "Holds sales that reached the server after this day",
    }).returning();
    return created;
  });
}

/** A moment written the way the database writes its own created_at values. */
export const asCreatedAt = (at: Date) => sql`to_timestamp(${at.getTime() / 1000}::double precision)::timestamp`;

/**
 * The till sales that count towards a shift. Sales name their shift; only old ones that do not
 * are placed by the time they were saved.
 */
export const salesOfShift = (shift: { id: number; companyId: number; userId: string; startTime: Date | string; endTime: Date | string | null }) => and(
  eq(invoices.companyId, shift.companyId),
  eq(invoices.isPos, true),
  notInArray(invoices.status, ["cancelled", "draft"]),
  or(
    eq(invoices.shiftId, shift.id),
    and(
      isNull(invoices.shiftId),
      eq(invoices.createdBy, shift.userId),
      gte(invoices.createdAt, new Date(shift.startTime)),
      shift.endTime ? lte(invoices.createdAt, new Date(shift.endTime)) : undefined,
    ),
  ),
);

/** Whether a receipt numbered on an offline till is still exactly the next one for its device. */
export function offlineNumbersStillNext(input: any, state: any): boolean {
  const lastHash = state?.lastFiscalHash || null;
  return Number(input.receiptGlobalNo) === Number(state?.lastReceiptGlobalNo ?? 0) + 1 &&
    Number(input.receiptCounter) === Number(state?.dailyReceiptCount ?? 0) + 1 &&
    (Number(input.receiptCounter) === 1 || !input.offlinePreviousHash || !lastHash || input.offlinePreviousHash === lastHash);
}

export const OFFLINE_RECEIPT_FIELDS = [
  "fiscalSignature", "receiptDeviceSignature", "verificationCode", "qrCodeData", "receiptGlobalNo",
  "receiptCounter", "fiscalDayNo", "offlinePreviousHash", "offlineDate",
] as const;
