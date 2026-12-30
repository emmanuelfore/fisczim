import { describe, expect, it } from "vitest";
import {
  prepare,
  selectRows,
  fields,
  type Employee,
} from "./registration-data";
import { createBook, importRows } from "./registration-files";
import * as XLSX from "xlsx";
const staff: Employee[] = Array.from({ length: 24 }, (_, i) => ({
  id: i + 1,
  employeeNumber: "E" + i,
  nationalId: "TEST-" + i,
  firstName: "Demo",
  lastName: "Person " + i,
  status: "ACTIVE",
  dateOfBirth: "1991-01-01",
  joiningDate: "2026-12-01",
  position: { title: "Tester" },
  nssaNumber: i % 2 ? "" : "A" + (i + 1),
  zimraTaxNumber: i % 3 ? "" : "T" + (i + 1),
}));
const head = ["Employee Number", "NSSA Number", "ZIMRA TIN"];
const plan = (...data: string[][]) => prepare([head, ...data], staff, 77);
describe("employee registration", () => {
  it("counts active employee gaps once", () => {
    expect(selectRows(staff, "nssa")).toHaveLength(12);
    expect(selectRows(staff, "zimra")).toHaveLength(16);
    expect(selectRows(staff, "results")).toHaveLength(20);
  });
  it("preserves ZIMRA columns, identities and Excel dates", () => {
    const wb = XLSX.read(createBook("zimra", staff, 77));
    const sheet = wb.Sheets[wb.SheetNames[0]];
    expect(XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })[0]).toEqual(
      fields.zimra,
    );
    expect(sheet.A2.v).toBe("TEST-0");
    expect(sheet.E2.t).toBe("n");
    expect(sheet.F2.w).toBe("2026-12-01");
    expect(sheet.H2.v).toBe("Tester");
  });
  it("round trips return workbooks and preserves zeros", async () => {
    const data = createBook("results", [staff[1]], 77);
    const rows = await importRows(new File([data], "test.xlsx"));
    rows[1][3] = "00012345";
    expect(prepare(rows, staff, 77)[0].patch).toEqual({
      nssaNumber: "00012345",
    });
    expect(prepare(rows, staff, 3)[0].error).toBeTruthy();
  });
  it("matches national ID in CSV", async () => {
    const rows = await importRows(
      new File(["National ID,Employee TIN\nTEST-1,00123"], "return.csv"),
    );
    expect(prepare(rows, staff, 77)[0].patch).toEqual({
      zimraTaxNumber: "00123",
    });
  });
  it("rejects mismatched or ambiguous identities", () => {
    expect(
      prepare(
        [
          ["Staff No", "ID Number", "SSN"],
          ["E1", "TEST-5", "0123"],
        ],
        staff,
        77,
      )[0].error,
    ).toBeTruthy();
    expect(plan(["unknown", "999", ""])[0].error).toBeTruthy();
    expect(plan(["E1", "88", ""], ["E1", "", "99"]).every((x) => x.error)).toBe(
      true,
    );
  });
  it("blocks conflicts, duplicates and formula input without overwriting", () => {
    expect(plan(["E1", "A1", ""])[0].error).toBeTruthy();
    expect(plan(["E0", "A99", ""])[0].error).toBeTruthy();
    expect(plan(["E0", "A1", "T1"])[0]).toMatchObject({ error: "", patch: {} });
    expect(
      plan(["E1", "123", ""], ["E3", "123", ""]).every((x) => x.error),
    ).toBe(true);
    expect(plan(["E1", "=123", ""])[0].error).toBeTruthy();
  });
});
