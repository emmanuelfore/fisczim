type SearchableEmployee = {
  firstName?: string | null;
  lastName?: string | null;
  employeeNumber?: string | null;
};
const normalize = (value: string | null | undefined) =>
  (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
export function matchesEmployeeSearch(employee: SearchableEmployee, query: string): boolean {
  const term = normalize(query);
  const fullName = normalize([employee.firstName, employee.lastName].filter(Boolean).join(" "));
  return fullName.includes(term) || normalize(employee.employeeNumber).includes(term);
}
