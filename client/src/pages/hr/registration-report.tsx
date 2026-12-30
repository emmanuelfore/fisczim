import {EmployerHeader} from "./employer"
import { useState } from "react";
import RegistrationTools from "./registration-tools";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useActiveCompany } from "@/hooks/use-active-company";
import {
  ListPagination,
  useListPagination,
} from "@/components/ui/list-pagination";
import { Input } from "@/components/ui/input";
import { HRLayout } from "./layout";

export function registrationRows(staff: any[]) {
  return staff
    .filter((e) => e.status === "ACTIVE")
    .map((e) => ({
      id: e.id,
      number: e.employeeNumber,
      name: [e.firstName, e.lastName].join(" "),
      nssa: !!e.nssaNumber?.trim(),
      tax: !!e.zimraTaxNumber?.trim(),
    }));
}

export default function RegistrationReport() {
  const [path] = useLocation();
  const manage = path === "/hr/employees/registration";
  const { user } = useAuth();
  const { activeCompanyId: id } = useActiveCompany(!!user, user?.id ?? null);
  const {
    data = [],
    isLoading,
    isError,
  } = useQuery<any[]>({
    queryKey: [`/api/companies/${id}/payroll/employees`],
    enabled: !!id,
    refetchOnMount: "always",
  });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("missing");
  const active = registrationRows(data);
  const rows = active.filter(
    (e) =>
      (filter === "all" ||
        (filter !== "tax" && !e.nssa) ||
        (filter !== "nssa" && !e.tax)) &&
      [e.number, e.name]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const page = useListPagination(rows, [id, filter, search]);
  const status = (ok: boolean) =>
    ok ? (
      "Recorded"
    ) : (
      <span className="font-medium text-amber-800 dark:text-amber-300">
        Missing
      </span>
    );
  return (
    <HRLayout>
      <section className="space-y-4">
        <h1 className="text-2xl font-bold">
          {manage
            ? "Employee statutory registration"
            : "Employee registration gaps"}
        </h1>
        <EmployerHeader companyId={id}/>
        {manage && id && !isLoading && !isError && (
          <RegistrationTools key={id} staff={data} id={id} />
        )}
        {!manage && (
          <Link
            className="inline-block font-medium underline"
            href="/hr/employees/registration"
          >
            Prepare registrations and import numbers
          </Link>
        )}
        {manage && (
          <h2 className="text-lg font-semibold">Outstanding registrations</h2>
        )}
        <p className="text-sm text-muted-foreground">
          Review active employees before filing. A missing number does not
          switch off deductions. Recorded numbers have not been verified with
          the authorities.
        </p>
        {isError ? (
          <p role="alert">Could not load employees.</p>
        ) : isLoading || !id ? (
          <p>Loading employees…</p>
        ) : (
          <div className="rounded-xl border bg-card p-4 space-y-4">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  [
                    "missing",
                    "Missing either",
                    active.filter((e) => !e.tax || !e.nssa),
                  ],
                  ["nssa", "Missing NSSA", active.filter((e) => !e.nssa)],
                  ["tax", "Missing ZIMRA", active.filter((e) => !e.tax)],
                  ["all", "All active", active],
                ] as const
              ).map(([k, label, list]) => (
                <button
                  key={k}
                  aria-pressed={k === filter}
                  className="rounded-lg border px-3 py-2 text-sm aria-pressed:bg-[#702261] aria-pressed:text-white"
                  onClick={() => setFilter(k)}
                >
                  {label} · {list.length}
                </button>
              ))}
            </div>
            <Input
              aria-label="Find employee"
              placeholder="Name or employee number"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {rows.length ? (
              <>
                <div className="overflow-auto">
                  <table className="w-full min-w-max text-left text-sm">
                    <thead>
                      <tr>
                        {[
                          "Staff no.",
                          "Employee",
                          "NSSA number",
                          "ZIMRA tax number",
                          "Action",
                        ].map((h) => (
                          <th key={h} className="p-3">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {page.rows.map((e) => (
                        <tr key={e.id} className="border-t">
                          <td className="p-3">{e.number}</td>
                          <td className="p-3">{e.name}</td>
                          <td className="p-3">{status(e.nssa)}</td>
                          <td className="p-3">{status(e.tax)}</td>
                          <td className="p-3">
                            <Link
                              className="underline"
                              href={
                                "/hr/employees?staff=" +
                                encodeURIComponent(e.number)
                              }
                            >
                              Find employee
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ListPagination {...page.controls} />
              </>
            ) : (
              <p>
                {!active.length
                  ? "No active employees yet."
                  : search
                    ? "No matching employees."
                    : "No missing numbers in this selection."}
              </p>
            )}
            <Link
              href="/hr/employees"
              className="inline-block text-sm font-medium underline"
            >
              Manage employees
            </Link>
          </div>
        )}
      </section>
    </HRLayout>
  );
}
