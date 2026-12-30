import { describe, expect, it } from "vitest";
import { matchesEmployeeSearch } from "./employee-search";
const employee = { firstName: "Sample", lastName: "Employee", employeeNumber: "0001" };
describe("employee search", () => {
  it("finds full names, partial names and numbers, ignoring case and spacing", () => {
    for (const query of ["sample employee", "  SAMPLE   EMPLOYEE ", "sample", "ployee", "0001", ""]) {
      expect(matchesEmployeeSearch(employee, query)).toBe(true);
    }
    expect(matchesEmployeeSearch(employee, "another person")).toBe(false);
  });
  it("handles missing fields", () => {
    expect(matchesEmployeeSearch({ firstName: null, lastName: "Lee" }, "lee")).toBe(true);
    expect(matchesEmployeeSearch({}, "lee")).toBe(false);
  });
});
