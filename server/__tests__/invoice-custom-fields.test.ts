import { describe, expect, it } from "vitest";
import { invoiceFieldDefinitions, normalizeCustomFields, customFieldValuesSchema } from "../../shared/invoice-custom-fields";
import { inflateSync } from "node:zlib";
import { renderInvoicePdf } from "../lib/invoice-pdf-server";
const settings = { invoiceCustomFields: [{ key: "vehicle_number", label: "Vehicle Number" }] };
const value = { key: "vehicle_number", label: "Untrusted label", value: " ABC 1234 " };

describe("Company-specific invoice fields", () => {
  it("keeps other companies disabled and rejects foreign field keys", () => {
    expect(invoiceFieldDefinitions(null)).toEqual([]);
    expect(normalizeCustomFields({}, [])).toEqual([]);
    expect(() => normalizeCustomFields({}, [value])).toThrow("not configured");
  });
  it("uses company labels, omits empty values and bounds input", () => {
    expect(normalizeCustomFields(settings, [value])).toEqual([{ key: "vehicle_number", label: "Vehicle Number", value: "ABC 1234" }]);
    expect(normalizeCustomFields(settings, [{ ...value, value: " " }])).toEqual([]);
    expect(() => normalizeCustomFields(settings, [value, value])).toThrow("Duplicate");
    expect(customFieldValuesSchema.safeParse([{ ...value, value: "x".repeat(201) }]).success).toBe(false);
  });
  it("prints saved fields and BP numbers without consulting current settings", async () => {
    const buffer = await renderInvoicePdf({ invoiceNumber: "INV-1", issueDate: new Date(), currency: "USD", status: "issued", items: [], customFields: normalizeCustomFields(settings, [value]) }, { name: "Glorious Tire Services", bpNumber: "1234567890", featureSettings: {} }, { name: "Client", bpNumber: "0987654321" });
    expect(buffer.subarray(0,4).toString()).toBe("%PDF");
    const raw = buffer.toString("latin1");
    const streams = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap(match => { try { return [inflateSync(Buffer.from(match[1], "latin1")).toString()]; } catch { return []; } }).join("\n");
    const decoded = [...streams.matchAll(/<([0-9a-f]+)>/gi)].map(match => Buffer.from(match[1], "hex").toString()).join("");
    expect(decoded).toContain("Vehicle Number");
    expect(decoded).toContain("ABC 1234");
    expect(decoded).toContain("1234567890");
    expect(decoded).toContain("0987654321");
  });
});
