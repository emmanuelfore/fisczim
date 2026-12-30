import { z } from "zod";
export const bankFields = {
  name: "Employee name",
  staff: "Employee number",
  account: "Account number",
  bank: "Bank name",
  branch: "Branch code",
  amount: "Net amount",
  currency: "Currency",
  reference: "Salary reference",
  constant: "Fixed text",
};
const safeText = z
  .string()
  .trim()
  .max(80)
  .refine((x) => !/[\r\n\0]/.test(x) && !/^[-=+@]/.test(x), "Use plain text");
export const templateSchema = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/),
    name: safeText.refine(Boolean, "Enter a template name"),
    separator: z.enum([",", ";", "\t"]),
    header: z.boolean(),
    columns: z
      .array(
        z.object({
          label: safeText.refine(Boolean, "Enter a heading"),
          field: z.enum([
            "name",
            "staff",
            "account",
            "bank",
            "branch",
            "amount",
            "currency",
            "reference",
            "constant",
          ]),
          value: safeText.optional(),
        }),
      )
      .min(2)
      .max(30),
  })
  .refine(
    (t) =>
      ["amount", "account"].every(
        (field) => t.columns.filter((c) => c.field === field).length === 1,
      ),
    "Use one account column and one amount column",
  );
export const bankTemplates = z
  .array(templateSchema)
  .max(20)
  .refine(
    (rows) =>
      new Set(rows.map((t) => t.id)).size === rows.length &&
      new Set(rows.map((t) => t.name.toLowerCase())).size === rows.length,
    "Use unique template names",
  );
export type BankTemplate = z.infer<typeof templateSchema>;
export function paymentFile(t: BankTemplate, run: any, records: any[]) {
  const field = (v: unknown) => {
    const x = String(v ?? "").trim();
    if (/[\r\n\0]/.test(x) || /^[-=+@]/.test(x))
      throw Error("Remove unsafe spreadsheet characters from bank data.");
    return '"' + x.replaceAll('"', '""') + '"';
  };
  const rows = t.header
    ? [t.columns.map((c) => field(c.label)).join(t.separator)]
    : [];
  if (
    run.currency === "SPLIT" &&
    !t.columns.some((c) => c.field === "currency")
  )
    throw Error("Add a currency column for split payroll.");
  let count = 0;
  for (const { employee: e, runData: l } of records) {
    const legs =
      run.currency === "SPLIT"
        ? [
            ["USD", l.netSalaryUsd],
            ["ZiG", l.netSalaryZig],
          ]
        : [[run.currency, l.netSalary]];
    for (const [currency, raw] of legs) {
      const amount = Number(raw);
      if (raw == null || !Number.isFinite(amount) || amount < 0)
        throw Error("Invalid net pay for " + e.employeeNumber);
      if (amount === 0) continue;
      const values = {
        name: [e.firstName, e.lastName].join(" "),
        staff: e.employeeNumber,
        account: e.bankAccountNumber,
        bank: e.bankName,
        branch: e.bankBranch,
        amount: amount.toFixed(2),
        currency,
        reference: "SALARY " + run.periodStart,
      };
      rows.push(
        t.columns
          .map((c) => {
            const v = c.field === "constant" ? c.value : values[c.field];
            if (c.field !== "constant" && !String(v ?? "").trim())
              throw Error(
                "Missing " + bankFields[c.field] + " for " + e.employeeNumber,
              );
            return field(v);
          })
          .join(t.separator),
      );
      count++;
    }
  }
  if (!count) throw Error("No payable rows.");
  return rows.join("\r\n") + "\r\n";
}
