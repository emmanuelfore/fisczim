export type Employee = {
  id: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  status: string;
  nationalId: string;
  nssaNumber?: string;
  zimraTaxNumber?: string;
  [field: string]: any;
};
export type Mode = "zimra" | "nssa" | "results";
export const compact = (x: unknown) => String(x ?? "").trim();
const key = (x: unknown) =>
  compact(x)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const identity = (x: unknown) => compact(x).toUpperCase().replace(/[ -]/g, "");
export const fields: Record<Mode, string[]> = {
  zimra: [
    "Personal ID of Employee",
    "First Name",
    "Middle Name",
    "Last Name",
    "Birth Date",
    "Employed From date",
    "Employed To date",
    "Position",
  ],
  nssa: [
    "ID Number",
    "Surname",
    "First Name",
    "Sex",
    "DOB",
    "Start Date",
    "End Date",
    "Occupation",
    "Mobile Number",
    "Email Address",
    "Physical Address",
  ],
  results: [
    "Company ID",
    "Employee Number",
    "Employee Name",
    "NSSA Number",
    "ZIMRA TIN",
  ],
};
const alias: Record<string, string> = {
  nationalid: "idnumber",
  nationalidnumber: "idnumber",
  personalidofemployee: "idnumber",
  nationalidentitynumber: "idnumber",
  idno: "idnumber",
  lastname: "surname",
  forename: "firstname",
  othernames: "middlename",
  birthdate: "dob",
  dateofbirth: "dob",
  gender: "sex",
  employedfromdate: "startdate",
  dateofemployment: "startdate",
  employmentstartdate: "startdate",
  joiningdate: "startdate",
  datejoined: "startdate",
  employedtodate: "enddate",
  employmentenddate: "enddate",
  terminationdate: "enddate",
  jobtitle: "occupation",
  position: "occupation",
  email: "emailaddress",
  phone: "mobilenumber",
  phonenumber: "mobilenumber",
  cellnumber: "mobilenumber",
  cellphone: "mobilenumber",
  staffnumber: "employeenumber",
  staffno: "employeenumber",
  employeeno: "employeenumber",
  employeecode: "employeenumber",
  worksnumber: "employeenumber",
  ssn: "nssanumber",
  ssnnumber: "nssanumber",
  nssano: "nssanumber",
  socialsecuritynumber: "nssanumber",
  nssassn: "nssanumber",
  tin: "zimratin",
  zimrataxnumber: "zimratin",
  employeetin: "zimratin",
  taxpayeridentificationnumber: "zimratin",
  taxnumber: "zimratin",
};
export const canonical = (x: unknown) => alias[key(x)] || key(x);
export function selectRows(staff: Employee[], mode: Mode) {
  return staff.filter(
    (e) =>
      e.status === "ACTIVE" &&
      ((mode !== "zimra" && !compact(e.nssaNumber)) ||
        (mode !== "nssa" && !compact(e.zimraTaxNumber))),
  );
}
export function values(
  e: Employee,
  company: number,
  mode: Mode,
): Record<string, string> {
  return {
    companyid: String(company),
    employeenumber: e.employeeNumber,
    employeename: [e.firstName, e.lastName].join(" "),
    idnumber: e.nationalId,
    firstname: e.firstName,
    middlename: e.middleName,
    surname: e.lastName,
    sex: e.gender,
    dob: e.dateOfBirth,
    startdate: e.joiningDate,
    enddate: e.terminationDate,
    occupation: e.position?.title,
    mobilenumber: e.phone,
    emailaddress: e.email,
    physicaladdress: e.physicalAddress,
    maritalstatus: e.maritalStatus,
    postaladdress: e.postalAddress,
    nssanumber: mode === "results" ? "" : compact(e.nssaNumber),
    zimratin: mode === "results" ? "" : compact(e.zimraTaxNumber),
  };
}
export type Plan = {
  row: number;
  employee?: Employee;
  patch: Partial<Record<"nssaNumber" | "zimraTaxNumber", string>>;
  error: string;
};
export function prepare(
  rows: string[][],
  staff: Employee[],
  company: number,
): Plan[] {
  const [header, ...body] = rows;
  const cols = Array.from(header || [], canonical);
  if (
    !cols.some((x) => ["employeenumber", "idnumber"].includes(x)) ||
    !cols.some((x) => ["nssanumber", "zimratin"].includes(x))
  )
    throw Error(
      "Include Employee Number or National ID and at least one NSSA Number or ZIMRA TIN column.",
    );
  if (cols.some((c, i) => c && cols.indexOf(c) !== i))
    throw Error("Duplicate column names. Keep only one column per field.");
  if (body.length > 5000)
    throw Error("Use files with at most 5,000 employees.");
  const owners = new Map<string, Employee | null>();
  for (const e of staff)
    for (const [k, v] of Object.entries({
      emp: compact(e.employeeNumber).toUpperCase(),
      id: identity(e.nationalId),
      nssaNumber: identity(e.nssaNumber),
      zimraTaxNumber: identity(e.zimraTaxNumber),
    })) {
      if (v) owners.set(k + ":" + v, owners.has(k + ":" + v) ? null : e);
    }
  const seen = new Map<string, Plan>();
  const plans: Plan[] = [];
  body.forEach((line, i) => {
    if (!line?.some((x) => compact(x))) return;
    const get = (name: string) => compact(line[cols.indexOf(name)]);
    const num = get("employeenumber").toUpperCase(),
      id = identity(get("idnumber"));
    const e = owners.get(num ? "emp:" + num : "id:" + id);
    const p: Plan = {
      row: i + 2,
      employee: e ?? undefined,
      patch: {},
      error: "",
    };
    plans.push(p);
    if (get("companyid") && get("companyid") !== String(company)) {
      p.error = "Different company";
      return;
    }
    if (
      !e ||
      e.status !== "ACTIVE" ||
      (id && owners.get("id:" + id)?.id !== e.id)
    ) {
      p.error = "No unique active employee match";
      return;
    }
    if (
      get("employeename") &&
      compact(e.firstName + " " + e.lastName).toLowerCase() !==
        get("employeename").toLowerCase()
    ) {
      p.error = "Name mismatch";
      return;
    }
    for (const [col, prop] of [
      ["firstname", "firstName"],
      ["surname", "lastName"],
    ]) {
      if (
        get(col) &&
        get(col).toLowerCase() !== compact(e[prop]).toLowerCase()
      ) {
        p.error = "Name mismatch";
        return;
      }
    }
    function unique(k: string) {
      const prev = seen.get(k);
      if (prev) {
        prev.error = p.error = "Duplicate employee or number in file";
      } else seen.set(k, p);
    }
    unique("emp:" + e.id);
    for (const k of ["nssaNumber", "zimraTaxNumber"] as const) {
      const raw = get(k === "nssaNumber" ? "nssanumber" : "zimratin");
      if (!raw) continue;
      if (
        !/^[A-Za-z0-9][A-Za-z0-9 -]{0,39}$/.test(raw) ||
        !/[1-9]/.test(raw) ||
        /^\d+e[+-]?\d+$/i.test(raw)
      ) {
        p.error = "Invalid identifier. Use text without formulas.";
        continue;
      }
      const code = k + ":" + identity(raw);
      unique(code);
      if (owners.has(code) && owners.get(code)?.id !== e.id) {
        p.error = "Number already in use";
        continue;
      }
      if (compact(e[k])) {
        if (identity(e[k]) !== identity(raw))
          p.error = "Existing number differs";
        continue;
      }
      p.patch[k] = raw;
    }
  });
  if (!plans.length) throw Error("No employee rows found.");
  return plans;
}
