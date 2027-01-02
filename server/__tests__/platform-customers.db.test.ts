/**
 * Sign-ups, new companies and profile changes reaching the platform owner's customer list,
 * through a real PostgreSQL database.
 *
 * Skipped unless TEST_DATABASE_URL names a disposable local database whose name contains
 * "qa" or "test" and which already has the schema. It writes data and does not clean up.
 */
import crypto from "crypto";
import { beforeAll, describe, expect, test, vi } from "vitest";

const testUrl = process.env.TEST_DATABASE_URL || "";
const target = testUrl ? new URL(testUrl) : null;
const enabled = !!target && ["localhost", "127.0.0.1"].includes(target.hostname) && /qa|test/i.test(target.pathname);
if (testUrl && !enabled) throw new Error("TEST_DATABASE_URL must be a local database with qa or test in its name");
if (enabled) process.env.DATABASE_URL = testUrl;

describe.skipIf(!enabled)("platform customers on a real database", () => {
  let db: any, s: any, eq: any, sync: any, storage: any, owner: any;
  const tag = crypto.randomUUID().slice(0, 8);
  const tin = () => "3" + String(crypto.randomInt(1e9)).padStart(9, "0");
  const person = async (name: string, extra: object = {}) => (await db.insert(s.users)
    .values({ name, email: `${name}-${tag}@mail.zw`.replace(/ /g, ""), password: "x", passwordChanged: true, ...extra }).returning())[0];
  const company = async (name: string, extra: object = {}) => (await db.insert(s.companies)
    .values({ name: `${name} ${tag}`, email: `${name}-${tag}@biz.zw`.replace(/ /g, ""), phone: "0770000001", address: "1 Road", city: "Harare", ...extra }).returning())[0];
  const join = (user: any, c: any, role: string) => db.insert(s.companyUsers).values({ userId: user.id, companyId: c.id, role });
  const named = async (name: string) => (await db.select().from(s.customers).where(eq(s.customers.companyId, owner.id))).filter((c: any) => c.name.includes(name) && c.name.includes(tag) || c.email?.startsWith(`${name}-${tag}`));
  const set = (id: number, values: object) => db.update(s.customers).set(values).where(eq(s.customers.id, id));
  const change = (id: number, values: object) => db.update(s.companies).set(values).where(eq(s.companies.id, id));

  beforeAll(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    s = await import("../../shared/schema.js");
    ({ eq } = await import("drizzle-orm"));
    ({ db } = await import("../db.js"));
    ({ storage } = await import("../storage.js"));
    ({ syncPlatformCustomers: sync } = await import("../lib/platform-customers.js"));
    owner = await company("Owner");
    process.env.PLATFORM_OWNER_COMPANY_ID = String(owner.id);
  }, 60_000);

  test("does nothing when no owner is set", async () => {
    delete process.env.PLATFORM_OWNER_COMPANY_ID;
    expect(await sync()).toEqual({ created: 0, matched: 0, updated: 0, failed: 0 });
    process.env.PLATFORM_OWNER_COMPANY_ID = String(owner.id);
  });

  test("a person who signs up becomes a customer, and their company takes over that record", async () => {
    const user = await person("Signup");
    await sync();
    const [first] = await named("Signup");
    expect(first).toMatchObject({ customerType: "individual", email: user.email });
    const number = tin();
    const c = await storage.createCompany({ name: `Newbiz ${tag}`, email: `newbiz-${tag}@biz.zw`, phone: "0771112223", address: "2 Road", city: "Gweru", tin: number }, user.id);
    await sync();
    const all = await named("Newbiz");
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: first.id, customerType: "business", tin: number, email: c.email, phone: "0771112223" });
    expect(await named("Signup")).toHaveLength(0);
  });

  test("staff logins are not customers, and a sign-up who joins as staff is retired", async () => {
    const c = await company("Employer");
    const staff = await person("Cashierone", { passwordChanged: false });
    const joiner = await person("Joiner");
    await sync();
    expect(await named("Cashierone")).toHaveLength(0);
    expect((await named("Joiner"))[0].isActive).toBe(true);
    await join(staff, c, "cashier"); await join(joiner, c, "cashier");
    await sync();
    expect((await named("Joiner"))[0].isActive).toBe(false);
    expect(await named("Employer")).toHaveLength(1);
  });

  test("an existing customer is matched, filled in and never overwritten", async () => {
    const number = tin();
    const [mine] = await db.insert(s.customers).values({ companyId: owner.id, name: `My name for it ${tag}`, tin: number, phone: "0719999999" }).returning();
    const c = await company("Official", { tin: number, vatNumber: "220000001" });
    await sync({ reviewed: true });
    const read = async () => (await db.select().from(s.customers).where(eq(s.customers.id, mine.id)))[0];
    expect(await read()).toMatchObject({ name: mine.name, phone: "0719999999", vatNumber: "220000001", address: "1 Road", email: c.email });
    expect(await named("Official")).toHaveLength(1);
    await change(c.id, { phone: "0780000000", address: "9 New Road" });
    await sync();
    expect(await read()).toMatchObject({ phone: "0719999999", address: "9 New Road" });
  });

  test("a later profile change carries over unless the owner edited it; leaving and returning is marked", async () => {
    const c = await company("Mover");
    await sync();
    const [made] = await named("Mover");
    await set(made.id, { address: "Typed by owner" });
    await change(c.id, { phone: "0712345678", address: "3 Other", subscriptionStatus: "non_operational" });
    await sync();
    expect((await named("Mover"))[0]).toMatchObject({ phone: "0712345678", address: "Typed by owner", notes: "Former client" });
    await change(c.id, { subscriptionStatus: "active" });
    await sync();
    expect((await named("Mover"))[0].notes || "").toBe("");
  });

  test("signing up under a known name cannot put an address on that customer", async () => {
    await db.insert(s.customers).values({ companyId: owner.id, name: `Target ${tag}` });
    await company("Target");
    await sync();
    const all = await named("Target");
    expect(all).toHaveLength(1);
    expect(all[0].email).toBeNull();
  });

  test("a deleted or left-out customer does not come back, and repeats or simultaneous runs add nothing", async () => {
    await company("Removed");
    await sync();
    const [gone] = await named("Removed");
    await db.delete(s.customers).where(eq(s.customers.id, gone.id));
    const count = async () => (await db.select().from(s.customers).where(eq(s.customers.companyId, owner.id))).length;
    const before = await count();
    await company("Together");
    const runs = await Promise.all([sync(), sync(), sync()]);
    expect(runs.reduce((n: number, r: any) => n + r.created, 0)).toBe(1);
    expect(runs.every((r: any) => r.failed === 0)).toBe(true);
    expect(await count()).toBe(before + 1);
    expect(await named("Removed")).toHaveLength(0);
  });

  test("no other company's customers change", async () => {
    const rival = await company("Rival");
    const [theirs] = await db.insert(s.customers).values({ companyId: rival.id, name: `Together ${tag}` }).returning();
    await sync();
    const rows = await db.select().from(s.customers).where(eq(s.customers.companyId, rival.id));
    expect(rows).toEqual([theirs]);
  });
});
