import { describe, expect, test } from "vitest";
import { isNotVatRegistered } from "../lib/vat-status";

const vatDevice = [{ taxName: "Zero rate 0%", taxPercent: 0 }, { taxName: "Exempt" }, { taxName: "Non-VAT Withholding Tax", taxPercent: 5 }, { taxName: "Standard rated 15.5%", taxPercent: 15.5 }];
const noVatDevice = [{ taxName: "Non-VAT 0%", taxPercent: 0 }, { taxName: "Non-VAT Withholding Tax", taxPercent: 5 }];

describe("isNotVatRegistered", () => {
  test("a registered company keeps its VAT when the new-item default is off", () => {
    expect(isNotVatRegistered({ vatRegistered: true, vatEnabled: false }, vatDevice)).toBe(false);
    expect(isNotVatRegistered({ vatRegistered: true, vatEnabled: false })).toBe(false);
  });
  test("ZIMRA's own record keeps a taxpayer without VAT at 0% when the settings disagree", () => {
    expect(isNotVatRegistered({ vatRegistered: true, vatEnabled: false }, noVatDevice)).toBe(true);
  });
  test("companies whose settings agree are treated as before", () => {
    for (const taxes of [vatDevice, noVatDevice, undefined]) {
      expect(isNotVatRegistered({ vatRegistered: false, vatEnabled: false }, taxes)).toBe(true);
      expect(isNotVatRegistered({ vatRegistered: false, vatEnabled: true }, taxes)).toBe(true);
      expect(isNotVatRegistered({ vatRegistered: true, vatEnabled: true }, taxes)).toBe(false);
      expect(isNotVatRegistered({}, taxes)).toBe(false);
    }
  });
});
