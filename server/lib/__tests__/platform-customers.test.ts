import { describe, expect, test } from "vitest";
import { blanksFor, changesFor, companyDetails, findMatch, isTestAccount, nameKey, personDetails } from "../platform-customers";

const details = (extra: object = {}) => ({ ...personDetails({ name: "Acme Foods", email: "info@acme.co.zw" }), ...extra });
const row = (id: number, extra: object = {}) => ({ id, name: "Someone", email: null, phone: null, tin: null, ...extra }) as any;

describe("platform customers", () => {
  test("legal endings and punctuation do not make a different business", () => {
    expect(nameKey("ACME & Sons (Pvt) Ltd ")).toBe(nameKey("Acme and Sons (Private) Limited"));
  });
  test("test accounts are recognised without catching real names", () => {
    for (const name of ["Test", "TEST COMPANY", "Demo Company (Zimbabwe)", "Archived Company 9", "Somebody Test Co"]) expect(isTestAccount(name, "")).toBe(true);
    for (const name of ["Contest Foods", "Fastest Couriers", "Demolition Experts", "Latest Trends"]) expect(isTestAccount(name, "")).toBe(false);
  });
  test("malformed tax numbers and a former client's mark", () => {
    const base = { name: "A", tradingName: null, email: "", phone: "N/A", address: "", city: "", country: "", bpNumber: null } as any;
    expect(companyDetails({ ...base, tin: "2000000001 ", vatNumber: "22000", subscriptionStatus: "non_operational" }))
      .toMatchObject({ tin: "2000000001", vatNumber: "", phone: "", notes: "Former client" });
  });
  test("only values the owner has not touched follow the profile", () => {
    const before = details({ phone: "0771", address: "Old" }), now = details({ phone: "0772", address: "New", email: "" });
    expect(changesFor({ ...before, address: "Typed by owner" }, before, now)).toEqual({ phone: "0772" });
  });
  test("a field the owner cleared stays cleared, and a returning client loses the mark", () => {
    const before = details({ phone: "0771", notes: "Former client" });
    expect(changesFor({ ...before, phone: "" }, before, details({ phone: "0771" }))).toEqual({ notes: "" });
  });
  test("a match by name alone never brings in somebody's contact details", () => {
    expect(blanksFor({ name: "Acme Foods" }, details({ tin: "2000000001", phone: "0771" }), false)).toEqual({ tin: "2000000001" });
  });
  test("matching order, clashes and shared records", () => {
    const now = details({ tin: "2000000001", phone: "0771234567" });
    const none = new Set<number>();
    expect(findMatch([row(1, { name: "Acme Foods" }), row(2, { tin: "2000000001" })], now, "", none)?.customer.id).toBe(2);
    expect(findMatch([row(1, { name: "Acme Foods", tin: "2000000009" })], now, "", none)).toBeUndefined();
    expect(findMatch([row(1, { email: "INFO@acme.co.zw" })], now, "", none)?.by).toBe("email");
    // Two businesses that share a mailbox stay apart once the first is taken.
    expect(findMatch([row(1, { email: "info@acme.co.zw" })], now, "", new Set([1]))).toBeUndefined();
    // The same business registered twice shares one customer.
    expect(findMatch([row(1, { name: "ACME FOODS PVT LTD", phone: "+263771234567" })], now, "", new Set([1]))?.customer.id).toBe(1);
    expect(findMatch([row(1, { name: "Walk-in Customer" })], details({ name: "Walk in" }), "", none)).toBeUndefined();
  });
});
