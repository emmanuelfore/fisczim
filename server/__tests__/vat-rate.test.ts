import { describe, expect, test } from "vitest";
import { currentVatRate, productVatRate, standardVatRate } from "../../shared/vat-rate.js";
import { getStoredInvoiceTemplateSettings } from "../../client/src/lib/invoice-templates";

const seller = { vatRegistered: true, country: "Zimbabwe" };
const types = [
  { id: 1, name: "VAT", rate: "15.50" }, { id: 2, name: "Zero rated", rate: "0.00" },
  { id: 3, name: "Non-VAT Withholding Tax", rate: "5.00" },
];

describe("the VAT rate a document starts with", () => {
  test("is the standard rate before and after the tax setup has loaded", () => {
    for (const [company, list] of [[undefined, undefined], [seller, undefined], [seller, []], [seller, types], [seller, [types[2]]]] as any[]) {
      expect(standardVatRate(company, list)).toBe(15.5);
    }
    expect(standardVatRate({ vatRegistered: false }, types)).toBe(0);
    expect(standardVatRate({ vatRegistered: true, country: "Lesotho" })).toBe(15);
    expect(standardVatRate(seller, [{ name: "VAT", rate: 16 }, { name: "Old VAT", rate: 15 }])).toBe(16);
  });

  test("replaces the old 15% but no other rate", () => {
    expect(currentVatRate(seller, "15.00", types)).toBe(15.5);
    expect([0, 5, 15.5].map((rate) => currentVatRate(seller, rate, types))).toEqual([0, 5, 15.5]);
    expect(currentVatRate(seller, 15, [...types, { name: "Special", rate: 15 }])).toBe(15);
    expect(currentVatRate({ vatRegistered: true, country: "Lesotho" }, 15)).toBe(15);
    expect(currentVatRate({ vatRegistered: false }, 15, types)).toBe(0);
  });

  test("for a product follows its tax type, as the server does", () => {
    expect(productVatRate(seller, { taxRate: "15.00", taxTypeId: 2 }, types)).toBe(0);
    expect(productVatRate(seller, { taxRate: "15.00", taxTypeId: null }, types)).toBe(15.5);
    expect(productVatRate(seller, { taxRate: "0.00" }, types)).toBe(0);
    expect(productVatRate(seller, {}, types)).toBe(15.5);
  });
});

test("an invoice design saved with the company is the same in every browser", () => {
  const settings = getStoredInvoiceTemplateSettings(1, "teal", { invoiceDesign: { defaultTemplateId: "mono", qrPlacement: "footer", density: "compact" } });
  expect(settings).toMatchObject({ defaultTemplateId: "teal", qrPlacement: "footer", density: "compact", logoPlacement: "left" });
});
