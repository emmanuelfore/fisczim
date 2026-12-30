export const emptyFilters = {
  branchId: "",
  departmentId: "",
  positionId: "",
  registration: "",
  pay: "netSalary",
  min: "",
  max: "",
  sort: "",
};
export type Filters = typeof emptyFilters;
export type Field = "branchId" | "departmentId" | "positionId";
export const invalidRange = (f: Filters) =>
  [f.min, f.max].some(
    (x) => x !== "" && (!Number.isFinite(Number(x)) || Number(x) < 0),
  ) ||
  (f.min !== "" && f.max !== "" && Number(f.min) > Number(f.max));

export function filterRows(rows: any[], search: string, f: Filters) {
  if (invalidRange(f)) return [];
  const words = search.trim().toLowerCase().split(/\s+/);
  const result = rows.filter((l) => {
    const e = l.employee ?? {};
    const text = [e.employeeNumber, e.firstName, e.lastName]
      .join(" ")
      .toLowerCase();
    if (!words.every((word) => text.includes(word))) return false;
    for (const k of ["branchId", "departmentId", "positionId"] as const) {
      if (f[k] && String(e[k] ?? "none") !== f[k]) return false;
    }
    const nssa = !!e.nssaNumber?.trim(),
      tin = !!e.zimraTaxNumber?.trim();
    switch (f.registration) {
      case "nssa":
        if (nssa) return false;
        break;
      case "tin":
        if (tin) return false;
        break;
      case "either":
        if (nssa && tin) return false;
        break;
      case "both":
        if (nssa || tin) return false;
        break;
      case "complete":
        if (!nssa || !tin) return false;
        break;
    }
    const value = Number(l.runData?.[f.pay]);
    if ((f.min || f.max) && !Number.isFinite(value)) return false;
    return (
      (!f.min || value >= Number(f.min)) && (!f.max || value <= Number(f.max))
    );
  });
  if (f.sort === "asc" || f.sort === "desc") {
    result.sort(
      (a, b) =>
        (f.sort === "asc" ? 1 : -1) *
        (Number(a.runData[f.pay]) - Number(b.runData[f.pay])),
    );
  } else if (f.sort === "number") {
    result.sort((a, b) =>
      String(a.employee.employeeNumber).localeCompare(
        String(b.employee.employeeNumber),
        undefined,
        { numeric: true },
      ),
    );
  } else if (f.sort === "surname") {
    result.sort((a, b) =>
      String(a.employee.lastName).localeCompare(String(b.employee.lastName)),
    );
  }
  return result;
}

export function dimensions(
  rows: any[],
  key: Field,
  names: Map<number, string>,
) {
  return [...new Set(rows.map((l) => l.employee?.[key] ?? null))]
    .map((id) => ({
      id: String(id ?? "none"),
      name: id == null ? "Unassigned" : (names.get(id) ?? "#" + id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
