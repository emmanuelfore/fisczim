import { expect, test } from "vitest";
import {
  templateSchema,
  paymentFile,
} from "../../../../shared/payroll-bank-templates";
import { filterRows, emptyFilters } from "./report-filters";

const layout = templateSchema.parse({
  name: "Test",
  id: "test",
  header: true,
  separator: ";",
  columns: [
    { field: "account", label: "Account" },
    { field: "amount", label: "Value" },
  ],
});
const row = {
  employee: {
    firstName: "Sam",
    branchId: 36,
    bankAccountNumber: "00102",
    nssaNumber: "N",
  },
  runData: { netSalary: "170.10", netSalaryUsd: "100", netSalaryZig: "250" },
};
test("preserve leading zeros and reject missing payment accounts", () => {
  expect(paymentFile(layout, { currency: "USD" }, [row])).toContain(
    '"00102";"170.10"',
  );
  expect(() =>
    paymentFile(layout, { currency: "USD" }, [{ ...row, employee: {} }]),
  ).toThrow(/Missing/);
  expect(() =>
    paymentFile(layout, { currency: "USD" }, [
      { ...row, employee: { bankAccountNumber: "=X" } },
    ]),
  ).toThrow();
});
test("split net requires labelled currency legs", () => {
  expect(() => paymentFile(layout, { currency: "SPLIT" }, [row])).toThrow(
    /currency/,
  );
  const file = paymentFile(
    {
      ...layout,
      columns: [...layout.columns, { field: "currency", label: "Currency" }],
    },
    { currency: "SPLIT" },
    [row],
  );
  expect(file).toContain('"100.00";"USD"');
  expect(file).toContain('"250.00";"ZiG"');
});
test("combine staff, branch, registration and inclusive pay filters", () => {
  const filters = {
    ...emptyFilters,
    branchId: "36",
    registration: "tin",
    min: "170.1",
  };
  expect(filterRows([row], "sam", filters)).toEqual([row]);
  for (const change of [
    { registration: "both" },
    { branchId: "2" },
    { max: "160" },
    { min: "171" },
  ])
    expect(filterRows([row], "sam", { ...filters, ...change })).toEqual([]);
});
