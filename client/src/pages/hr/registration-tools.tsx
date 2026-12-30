import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePermissions } from "@/hooks/use-permissions";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import {
  ListPagination,
  useListPagination,
} from "@/components/ui/list-pagination";
import {
  compact,
  prepare,
  fields,
  selectRows,
  values,
  type Employee,
  type Mode,
  type Plan,
} from "./registration-data";

const guide = {
  nssa: [
    "NSSA portal",
    "https://selfservice.nssa.org.zw/",
    "https://www.nssa.org.zw/new-company-registration-online/",
  ],
  zimra: [
    "TaRMS portal",
    "https://mytaxselfservice.zimra.co.zw/",
    "https://www.zimra.co.zw/downloads/9-domestic-taxes?download=4220%3Apaye-return-submission-employee-management-menu-paths#page=6",
  ],
};
export default function RegistrationTools({
  staff,
  id,
}: {
  staff: Employee[];
  id: number;
}) {
  const { can } = usePermissions();
  const client = useQueryClient();
  const [mode, setMode] = useState<Mode>("zimra");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<string[][]>([]);
  const [plan, setPlan] = useState<Plan[]>([]);
  const [original, setOriginal] = useState<ArrayBuffer>();
  const [failed, setFailed] = useState(false);
  const [batch, setBatch] = useState(0);
  const page = useListPagination(plan, [batch]);
  const writable = can("payroll.write");
  const selected = selectRows(staff, mode);
  const url = "/api/companies/" + id + "/payroll/employees";
  const ready = plan.filter((p) => !p.error && Object.keys(p.patch).length);
  const errors = plan.filter((p) => p.error);
  const eligible =
    mode === "results"
      ? selected
      : selected.filter(
          (e) =>
            compact(e.nationalId) &&
            compact(e.firstName) &&
            compact(e.lastName) &&
            compact(e.dateOfBirth) &&
            compact(e.joiningDate),
        );
  const ids = new Set(eligible.map((e) => e.id));
  const excluded = selected.filter((e) => !ids.has(e.id));
  const fileName =
    mode === "results"
      ? "FiscalStack-issued-numbers"
      : mode === "nssa"
        ? "NSSA-preparation"
        : "TaRMS-employees";
  function reset() {
    setPlan([]);
    setSource([]);
    setOriginal(undefined);
    setMessage("");
    setFailed(false);
    setBatch((b) => b + 1);
  }
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      await task();
    } catch (err) {
      setFailed(true);
      setMessage(
        err instanceof Error ? err.message : "Could not process file.",
      );
    } finally {
      setBusy(false);
    }
  }
  function load(file: File) {
    reset();
    void run(async () => {
      const files = await import("./registration-files");
      if (mode === "results") {
        const rows = await files.importRows(file);
        setPlan(prepare(rows, staff, id));
        setSource(rows);
      } else {
        const filled = await files.fillOriginal(file, mode, eligible, id);
        setOriginal(filled.bytes);
        setMessage(
          "Original worksheet prepared for " +
            eligible.length +
            " employees. Review all data before upload." +
            (filled.manual.length
              ? " Check unfilled columns including " +
                filled.manual.join(", ") +
                "."
              : ""),
        );
      }
    });
  }
  async function apply() {
    const latest = await (await apiRequest("GET", url)).json();
    const checked = prepare(source, latest, id);
    const compare = (items: Plan[]) =>
      JSON.stringify(
        items.map((p) => [p.row, p.employee?.id, p.error, p.patch]),
      );
    if (compare(checked) !== compare(plan)) {
      setPlan(checked);
      setBatch((b) => b + 1);
      await client.invalidateQueries({ queryKey: [url] });
      throw Error(
        "Employee records changed. Review the updated preview before saving.",
      );
    }
    let saved = 0;
    try {
      for (const entry of ready) {
        const e = entry.employee!;
        setMessage("Updating " + (saved + 1) + " of " + ready.length);
        const path = url + "/" + e.id;
        const current = await (await apiRequest("GET", path)).json();
        if (
          current.employeeNumber !== e.employeeNumber ||
          current.status !== "ACTIVE" ||
          current.updatedAt !== e.updatedAt ||
          Object.keys(entry.patch).some((k) => compact(current[k]))
        )
          throw Error("Employee changed");
        const result = await (
          await apiRequest("PUT", path, entry.patch)
        ).json();
        if (!Object.entries(entry.patch).every(([k, v]) => result[k] === v))
          throw Error("Update unconfirmed");
        saved++;
      }
      setMessage(
        "Updated " +
          saved +
          " employees. Outstanding counts have been refreshed.",
      );
    } catch {
      throw Error(
        saved +
          " updates confirmed. Stopped at row " +
          ready[saved].row +
          ". Check that employee and preview the file again. Earlier updates are retained.",
      );
    } finally {
      setPlan([]);
      setSource([]);
      await client.invalidateQueries({ queryKey: [url] });
    }
  }
  return (
    <section className="rounded-xl border bg-card p-5 space-y-4">
      <div className="flex flex-wrap gap-2">
        {(["zimra", "nssa", "results"] as const).map((k) => (
          <button
            key={k}
            disabled={busy}
            aria-pressed={mode === k}
            className="rounded-lg border px-3 py-2 text-sm font-medium aria-pressed:bg-[#702261] aria-pressed:text-white"
            onClick={() => {
              reset();
              setMode(k);
            }}
          >
            {
              {
                zimra: "ZIMRA registration",
                nssa: "NSSA registration",
                results: "Import issued numbers",
              }[k]
            }
          </button>
        ))}
      </div>
      <div className="space-y-2 text-sm">
        <h2 className="font-semibold text-lg">
          {selected.length} active employees missing{" "}
          {mode === "nssa"
            ? "an NSSA number"
            : mode === "zimra"
              ? "a ZIMRA TIN"
              : "one or both numbers"}
        </h2>
        {mode === "results" ? (
          <p>
            Enter issued numbers as text in the return sheet. Leave unknown
            numbers blank. You can also import a CSV or the first sheet of an
            Excel file using Employee Number or National ID plus NSSA Number or
            ZIMRA TIN. Existing numbers cannot be replaced here.
          </p>
        ) : (
          <>
            <p>
              {mode === "zimra"
                ? "The workbook follows the eight columns in ZIMRA’s published employee guide. Check dates and positions against the current TaRMS template before filing."
                : "Use this preparation sheet to collect employee details. NSSA supplies the original Excel template during employer registration. For previously registered staff, update their employment on the portal."}
            </p>
            <div className="flex gap-4 text-[#84276f]">
              <a
                href={guide[mode][1]}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                {guide[mode][0]} ↗
              </a>
              <a
                href={guide[mode][2]}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                Official guide ↗
              </a>
            </div>
            {excluded.length > 0 && (
              <details>
                <summary className="cursor-pointer font-medium">
                  {excluded.length} excluded for missing ID, name, birth or
                  start date
                </summary>
                <p>{excluded.map((e) => e.employeeNumber).join(", ")}</p>
              </details>
            )}
            {eligible.some((e) => !values(e, id, mode).occupation) && (
              <p>
                Some positions are blank. Complete these in the workbook before
                submitting.
              </p>
            )}
          </>
        )}
        <details>
          <summary className="cursor-pointer">Workbook columns</summary>
          <p className="mt-2 text-muted-foreground">
            {fields[mode].join(" · ")}
          </p>
        </details>
      </div>
      <div className="flex flex-wrap gap-2">
        {[false, true].map((blank) => (
          <Button
            key={String(blank)}
            disabled={busy || (!blank && (!writable || !eligible.length))}
            variant={blank ? "outline" : "default"}
            onClick={() =>
              run(async () => {
                const { save, createBook } =
                  await import("./registration-files");
                save(
                  createBook(mode, blank ? [] : eligible, id),
                  fileName + (blank ? "-blank" : "-" + id),
                );
              })
            }
          >
            {blank ? "Blank workbook" : "Download " + eligible.length + " rows"}
          </Button>
        ))}
      </div>
      {mode !== "results" && (
        <p className="text-sm text-muted-foreground">
          Have the portal workbook? Choose a blank .xlsx to fill its first sheet
          and preserve the original layout. Review blank fields and date
          formats. Nothing is submitted automatically.
        </p>
      )}
      {writable ? (
        <label className="block text-sm font-medium">
          {mode === "results"
            ? "Preview issued numbers (.xlsx or .csv)"
            : "Fill original workbook (.xlsx)"}
          <input
            type="file"
            disabled={busy || (mode !== "results" && !eligible.length)}
            accept={mode === "results" ? ".xlsx,.csv" : ".xlsx"}
            className="block mt-2 max-w-full text-sm file:border file:rounded-md file:p-2 file:mr-3 file:bg-transparent file:text-current"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) load(f);
            }}
          />
        </label>
      ) : (
        <p>
          Payroll write access is required to prepare employee files or import
          numbers.
        </p>
      )}
      {message && (
        <p role={failed ? "alert" : "status"} className="text-sm font-medium">
          {message}
        </p>
      )}
      {original && (
        <Button
          disabled={busy}
          onClick={() =>
            run(async () => {
              (await import("./registration-files")).save(
                original,
                mode + "-filled-" + id,
              );
            })
          }
        >
          Download filled original
        </Button>
      )}
      {plan.length > 0 && (
        <div className="space-y-3">
          <p className="font-medium">
            {ready.length} ready · {errors.length} conflicts ·{" "}
            {plan.length - ready.length - errors.length} unchanged
          </p>
          <div className="overflow-auto">
            <table className="min-w-max w-full text-left text-sm">
              <thead>
                <tr>
                  {["Row", "Employee", "NSSA", "ZIMRA", "Review"].map((h) => (
                    <th className="p-2" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.rows.map((p) => (
                  <tr key={p.row} className="border-t">
                    <td className="p-2">{p.row}</td>
                    <td className="p-2">
                      {p.employee
                        ? [
                            p.employee.employeeNumber,
                            p.employee.firstName,
                            p.employee.lastName,
                          ].join(" ")
                        : "Unmatched"}
                    </td>
                    <td className="p-2">{p.patch.nssaNumber || "—"}</td>
                    <td className="p-2">{p.patch.zimraTaxNumber || "—"}</td>
                    <td className="p-2">
                      {p.error ||
                        (Object.keys(p.patch).length ? "Ready" : "Unchanged")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ListPagination {...page.controls} />
          {errors.length > 0 && (
            <p>
              Correct all conflicts and choose the file again before saving.
            </p>
          )}
          <div className="flex gap-2">
            <Button
              disabled={busy || !writable || !!errors.length || !ready.length}
              onClick={() => run(apply)}
            >
              Save {ready.length} updates
            </Button>
            <Button variant="outline" disabled={busy} onClick={reset}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
