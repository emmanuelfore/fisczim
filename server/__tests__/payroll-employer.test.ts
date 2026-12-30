import { expect, test } from "vitest";
import {
  employerLines,
  resolveEmployer,
  employerSchema,
} from "../../shared/payroll-employer";
import { generatePayslipPdf } from "../utils/pdfHelper";
import { PDFDocument, PDFName } from "pdf-lib";

test("payroll overrides preserve the base company and omit missing values", () => {
  const company = { name: "Example", tin: "00040", bpNumber: "00010" };
  const employer = resolveEmployer(company, { tin: "", bpNumber: "00020" });
  expect(employerLines(employer)).toEqual(["Employer BP 00020  |  TIN 00040"]);
  expect(company.bpNumber).toBe("00010");
  expect(
    employerSchema.safeParse({
      ...employer,
      logoUrl: "https://example.org/logo.svg",
    }).success,
  ).toBe(false);
});
test("a payslip with a logo and registration details fits one A4 page", async () => {
  const bytes = await generatePayslipPdf({
    companyName: "Example",
    employeeId: "E-1",
    employeeName: "Example name",
    period: "2026-12",
    currency: "$",
    currencyCode: "USD",
    auditRef: "Ref",
    employeeBpNumber: "001",
    employerInfo: ["Employer BP 100 | NSSA registration 200 | TIN 300"],
    logo: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
    earnings: [{ name: "Basic", amount: 100 }],
    deductions: [{ name: "Tax", amount: 10 }],
    grossPay: 100,
    netPay: 90,
  });
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBe(1);
  expect(
    doc.getPage(0).node.Resources()?.get(PDFName.of("XObject"))?.toString(),
  ).toContain("Image");
});
