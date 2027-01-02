/**
 * Keeps everyone registered on the platform in the customer list of the company that runs it.
 *
 * Only active where PLATFORM_OWNER_COMPANY_ID names that company. Each business is one
 * customer however many logins it has; a person who signed up without a business is a customer
 * until they set one up, and then that same record becomes the business.
 *
 * Never creates documents, and never overwrites what the owner typed: a field follows the
 * sender's profile only while it still holds the value last copied from it.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db.js";
import { companies, companyUsers, customers, invoices, platformCustomerLinks, quotations, users } from "../../shared/schema.js";
import { isNonOperational } from "../../shared/client-status.js";

const FIELDS = ["name", "email", "phone", "address", "city", "country", "tin", "vatNumber", "bpNumber", "notes"] as const;
type Field = (typeof FIELDS)[number];
export type Details = Record<Field, string>;
type CustomerRow = typeof customers.$inferSelect;

export const FORMER_CLIENT = "Former client";

const clean = (value: unknown) => String(value ?? "").replace(/[\u200e\u200f\u202a-\u202e]/g, "").trim();
const digits = (value: unknown) => clean(value).replace(/\D/g, "");
/** Country codes and leading zeros differ between records, so the last nine digits are compared. */
const phoneKey = (value: unknown) => { const d = digits(value); return d.length >= 9 ? d.slice(-9) : ""; };

export function nameKey(value: unknown): string {
  return clean(value).toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(pvt|pty|private|ltd|limited)\b/g, " ")
    .replace(/\s+/g, " ").trim();
}

export function isTestAccount(name: unknown, email: unknown): boolean {
  const key = nameKey(name);
  return /^(tests?|demo|archived company)\b/.test(key) || /\btest (company|co|user|customer)$/.test(key)
    || /@(example\.(com|org|net|test)|test\.com|democompany\.co\.zw|demo\.com)$/i.test(clean(email));
}

/** Catch-all customers such as "Walk-in" stand for nobody in particular. */
const isCatchAll = (name: unknown) => /^(walk ?in|general|cash)( customers?)?$/.test(nameKey(name));

/** ZIMRA refuses an invoice whose buyer has a malformed number, so only well-formed ones are copied. */
const tinOf = (value: unknown) => { const v = clean(value).replace(/\s/g, ""); return /^\d{10}$/.test(v) ? v : ""; };
const vatOf = (value: unknown) => { const v = clean(value).replace(/\s/g, ""); return /^\d{9}$/.test(v) ? v : ""; };

const phoneOf = (value: unknown) => (digits(value).length >= 6 ? clean(value) : "");

type CompanySource = Pick<typeof companies.$inferSelect, "name" | "tradingName" | "email" | "phone" | "address" | "city" | "country"
  | "tin" | "vatNumber" | "bpNumber" | "subscriptionStatus">;

export function companyDetails(company: CompanySource): Details {
  return {
    name: clean(company.name) || clean(company.tradingName), email: clean(company.email), phone: phoneOf(company.phone),
    address: clean(company.address), city: clean(company.city), country: clean(company.country),
    tin: tinOf(company.tin), vatNumber: vatOf(company.vatNumber), bpNumber: clean(company.bpNumber),
    notes: isNonOperational(company) ? FORMER_CLIENT : "",
  };
}

export function personDetails(user: { name: string | null; email: string }): Details {
  return {
    name: clean(user.name) || clean(user.email), email: clean(user.email), phone: "", address: "", city: "", country: "",
    tin: "", vatNumber: "", bpNumber: "", notes: "",
  };
}

/**
 * What to change on a linked customer. `before` is what the profile said last time. Blank
 * profile fields never clear the customer, except the former-client mark when a client returns.
 */
export function changesFor(customer: Partial<Record<Field, unknown>>, before: Partial<Record<string, string>>, now: Details): Partial<Details> {
  const changes: Partial<Details> = {};
  for (const field of FIELDS) {
    const was = clean(before[field]);
    if (now[field] === was || clean(customer[field]) !== was) continue;
    if (now[field] || field === "notes") changes[field] = now[field];
  }
  return changes;
}

/** What to fill in when a profile is first matched to a customer the owner already had. */
export function blanksFor(customer: Partial<Record<Field, unknown>>, now: Details, includeContact: boolean): Partial<Details> {
  const changes: Partial<Details> = {};
  // The address is filled as a whole: a town from one record beside a street from another misleads.
  const hasPlace = !!(clean(customer.address) || clean(customer.city));
  for (const field of FIELDS) {
    if (!now[field] || clean(customer[field])) continue;
    if ((field === "email" || field === "phone") && !includeContact) continue;
    if ((field === "address" || field === "city") && hasPlace) continue;
    changes[field] = now[field];
  }
  return changes;
}

interface Match { customer: CustomerRow; by: "tin" | "email" | "name" }

/**
 * Finds the owner's existing customer for a profile. A customer already standing for another
 * profile is only shared when it is clearly the same business registered twice.
 */
export function findMatch(candidates: CustomerRow[], now: Details, otherName: string, linked: Set<number>): Match | undefined {
  const names = new Set([nameKey(now.name), nameKey(otherName)].filter(Boolean));
  const usable = candidates.filter((c) => !isCatchAll(c.name) && !isTestAccount(c.name, c.email));
  const sameEmail = (c: CustomerRow) => !!now.email && clean(c.email).toLowerCase() === now.email.toLowerCase();
  const samePhone = (c: CustomerRow) => !!phoneKey(now.phone) && phoneKey(c.phone) === phoneKey(now.phone);
  const sameName = (c: CustomerRow) => names.has(nameKey(c.name));
  const tinClash = (c: CustomerRow) => !!now.tin && !!tinOf(c.tin) && tinOf(c.tin) !== now.tin;

  const byTin = usable.find((c) => now.tin && tinOf(c.tin) === now.tin);
  if (byTin) return { customer: byTin, by: "tin" };
  const byBoth = usable.find((c) => sameName(c) && (sameEmail(c) || (samePhone(c) && !tinClash(c))));
  if (byBoth) return { customer: byBoth, by: sameEmail(byBoth) ? "email" : "name" };
  const free = usable.filter((c) => !linked.has(c.id) && !tinClash(c));
  const byName = free.find(sameName);
  if (byName) return { customer: byName, by: "name" };
  const byEmail = free.find(sameEmail);
  return byEmail && { customer: byEmail, by: "email" };
}

export function platformOwnerCompanyId(): number | null {
  const id = Number(process.env.PLATFORM_OWNER_COMPANY_ID);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export interface SyncResult { created: number; matched: number; updated: number; failed: number }

/**
 * Brings the owner's customer list up to date. Safe to run at any time and any number of times.
 *
 * People without a business are picked up within a day of signing up, by the password they chose
 * themselves: logins made by an employer start with a password somebody else set. `userIds` adds
 * older ones by hand. `reviewed` means a person has checked the matches, so contact details may
 * be filled in on a match by name or TIN too; otherwise anyone could put their own address on
 * somebody else's record by signing up under that name.
 */
export async function syncPlatformCustomers(options: { userIds?: string[]; reviewed?: boolean } = {}): Promise<SyncResult> {
  const result: SyncResult = { created: 0, matched: 0, updated: 0, failed: 0 };
  const ownerId = platformOwnerCompanyId();
  if (!ownerId) return result;

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('platform_customers'))`);
    const [owner] = await tx.select({ id: companies.id, currency: companies.currency }).from(companies).where(eq(companies.id, ownerId));
    if (!owner) return;

    const [sources, list, links, members, people] = [
      await tx.select({
        id: companies.id, name: companies.name, tradingName: companies.tradingName, email: companies.email, phone: companies.phone,
        address: companies.address, city: companies.city, country: companies.country, tin: companies.tin,
        vatNumber: companies.vatNumber, bpNumber: companies.bpNumber, subscriptionStatus: companies.subscriptionStatus,
      }).from(companies)
        // When a business is registered twice, the one that is paid for speaks for it.
        .orderBy(sql`${companies.subscriptionEndDate} IS NULL, ${companies.tin} IS NULL, ${companies.id}`),
      // The record with the most documents first, so an unused duplicate is not the one chosen.
      await tx.select().from(customers).where(eq(customers.companyId, ownerId))
        .orderBy(sql`${customers.isActive} IS NOT TRUE, (SELECT count(*) FROM invoices i WHERE i.customer_id = "customers"."id") DESC, ${customers.id}`),
      await tx.select().from(platformCustomerLinks),
      await tx.select({ userId: companyUsers.userId, companyId: companyUsers.companyId, role: companyUsers.role }).from(companyUsers),
      await tx.select({ id: users.id, name: users.name, email: users.email }).from(users).where(and(
        sql`${users.isSuperAdmin} IS NOT TRUE`,
        sql`((${users.passwordChanged} AND ${users.createdAt} > now() - interval '1 day')
          OR ${options.userIds?.length ? inArray(users.id, options.userIds) : sql`false`}
          OR EXISTS (SELECT 1 FROM platform_customer_links l WHERE l.source_user_id = "users"."id"))`,
      )),
    ];
    const byId = new Map(list.map((c) => [c.id, c]));
    const linked = new Set(links.flatMap((l) => (l.customerId ? [l.customerId] : [])));
    const ofCompany = new Map(links.flatMap((l) => (l.sourceCompanyId ? [[l.sourceCompanyId, l] as const] : [])));
    const ofUser = new Map(links.flatMap((l) => (l.sourceUserId ? [[l.sourceUserId, l] as const] : [])));

    /** One bad record must not hold back the rest. */
    const attempt = async (what: string, work: (sp: any) => Promise<void>) => {
      try {
        await tx.transaction(work);
      } catch (error: any) {
        result.failed++;
        console.error(`[PlatformCustomers] ${what}:`, error?.message || error);
      }
    };
    const apply = async (sp: any, customer: CustomerRow, changes: Partial<Details>, extra: Partial<CustomerRow> = {}) => {
      if (!Object.keys(changes).length && !Object.keys(extra).length) return;
      const [row] = await sp.update(customers).set({ ...changes, ...extra }).where(eq(customers.id, customer.id)).returning();
      byId.set(row.id, row);
      list[list.findIndex((c) => c.id === row.id)] = row;
    };
    const follow = async (sp: any, link: (typeof links)[number], now: Details) => {
      if (!link.customerId || FIELDS.every((f) => clean(link.synced[f]) === now[f])) return;
      const customer = byId.get(link.customerId);
      if (customer) await apply(sp, customer, changesFor(customer, link.synced, now));
      await sp.update(platformCustomerLinks).set({ synced: now, updatedAt: new Date() }).where(eq(platformCustomerLinks.id, link.id));
      result.updated++;
    };
    const add = async (sp: any, source: { sourceCompanyId?: number; sourceUserId?: string }, now: Details, otherName: string, customerType: string) => {
      const match = findMatch(list, now, otherName, linked);
      let customerId = match?.customer.id;
      if (match) {
        await apply(sp, match.customer, blanksFor(match.customer, now, !!options.reviewed || match.by === "email"));
      } else {
        const filled = Object.fromEntries(FIELDS.flatMap((f) => (now[f] ? [[f, now[f]]] : []))) as any;
        const [row] = await sp.insert(customers)
          .values({ ...filled, companyId: ownerId, customerType, isActive: true, currency: owner.currency || "USD" }).returning();
        byId.set(row.id, row);
        list.push(row);
        customerId = row.id;
      }
      await sp.insert(platformCustomerLinks).values({ ...source, customerId, synced: now });
      linked.add(customerId!);
      if (match) result.matched++; else result.created++;
    };

    for (const source of sources) {
      if (source.id === ownerId) continue;
      const now = companyDetails(source);
      const link = ofCompany.get(source.id);
      if (link) {
        await attempt(`update for company ${source.id}`, (sp) => follow(sp, link, now));
        continue;
      }
      if (!now.name || isTestAccount(now.name, now.email)) continue;
      await attempt(`add company ${source.id}`, async (sp) => {
        // The person who signed up has now set up their business: their record becomes it.
        const person = members.filter((m) => m.companyId === source.id && m.role === "owner")
          .map((m) => ofUser.get(m.userId)).find((l) => l?.customerId && byId.has(l.customerId));
        if (!person) return add(sp, { sourceCompanyId: source.id }, now, clean(source.tradingName), "business");
        const customer = byId.get(person.customerId!)!;
        const known = findMatch(list.filter((c) => c.id !== customer.id), now, clean(source.tradingName), linked);
        await sp.delete(platformCustomerLinks).where(eq(platformCustomerLinks.id, person.id));
        if (known && !(await hasDocuments(sp, customer.id))) {
          // The owner already had this business as a customer, so the person's own record is not needed.
          await apply(sp, customer, {}, { isActive: false });
          linked.delete(customer.id);
          await add(sp, { sourceCompanyId: source.id }, now, clean(source.tradingName), "business");
        } else {
          await apply(sp, customer, changesFor(customer, person.synced, now), { customerType: "business" });
          await sp.insert(platformCustomerLinks).values({ sourceCompanyId: source.id, customerId: customer.id, synced: now });
          result.updated++;
        }
        ofUser.delete(person.sourceUserId!);
      });
    }

    const hasCompany = new Set(members.map((m) => m.userId));
    for (const user of people) {
      const now = personDetails(user);
      const link = ofUser.get(user.id);
      if (link && hasCompany.has(user.id)) {
        // They joined somebody else's business as staff, which is already a customer itself.
        const customer = link.customerId ? byId.get(link.customerId) : undefined;
        if (!customer) continue;
        await attempt(`retire user ${user.id}`, async (sp) => {
          if (!(await hasDocuments(sp, customer.id))) await apply(sp, customer, {}, { isActive: false });
          await sp.delete(platformCustomerLinks).where(eq(platformCustomerLinks.id, link.id));
        });
      } else if (link) {
        await attempt(`update for user ${user.id}`, (sp) => follow(sp, link, now));
      } else if (!hasCompany.has(user.id) && !isTestAccount(now.name, now.email)) {
        await attempt(`add user ${user.id}`, (sp) => add(sp, { sourceUserId: user.id }, now, "", "individual"));
      }
    }
  });
  return result;
}

async function hasDocuments(tx: any, customerId: number): Promise<boolean> {
  const [invoice] = await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.customerId, customerId)).limit(1);
  if (invoice) return true;
  const [quote] = await tx.select({ id: quotations.id }).from(quotations).where(eq(quotations.customerId, customerId)).limit(1);
  return !!quote;
}

let running: Promise<void> | null = null, again = false;

/** Runs the update in the background. Never throws: a sign-up must not fail because of it. */
export function refreshPlatformCustomers(): void {
  if (!platformOwnerCompanyId()) return;
  if (running) { again = true; return; }
  running = syncPlatformCustomers()
    .then((r) => { if (r.created || r.matched || r.failed) console.log("[PlatformCustomers]", JSON.stringify(r)); })
    .catch((error) => console.error("[PlatformCustomers] Update failed:", error?.message || error))
    .finally(() => { running = null; if (again) { again = false; refreshPlatformCustomers(); } });
}

/** Catches anything a request missed, such as a company set up by a script. */
export function startPlatformCustomerWorker(): void {
  if (!platformOwnerCompanyId()) return;
  setTimeout(refreshPlatformCustomers, 45_000).unref();
  setInterval(refreshPlatformCustomers, 10 * 60_000).unref();
}
