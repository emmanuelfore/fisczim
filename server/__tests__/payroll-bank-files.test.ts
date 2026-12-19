import { describe, expect, test } from "vitest";
import { nedbankZimbabweCsv } from "../lib/payroll-bank-files";

describe("Nedbank Zimbabwe bulk CSV", () => {
  const row = { name: "Tariro Moyo", account: "001234567890", branchCode: "70002", amount: 125.5, reference: "SALARY DEC 2026", email: "tariro@example.com" };
  test("uses the published seven columns without a heading row", () => {
    expect(nedbankZimbabweCsv([row])).toBe('"Tariro Moyo","001234567890","70002","125.50","SALARY DEC 2026","1","tariro@example.com"\r\n');
  });
  test("refuses a missing account or invalid branch code", () => {
    expect(() => nedbankZimbabweCsv([{ ...row, account: "" }])).toThrow(/account number/);
    expect(() => nedbankZimbabweCsv([{ ...row, branchCode: "123" }])).toThrow(/branch code/);
  });
});
