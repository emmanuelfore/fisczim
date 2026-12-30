import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { usePermissions } from "@/hooks/use-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { PayrollSettingsDialog } from "@/components/hr/PayrollSettingsDialog";
import { nextStaffNumber } from "@shared/staff-file";
import {
  bankFields,
  bankTemplates,
  type BankTemplate,
} from "@shared/payroll-bank-templates";
const make = (): BankTemplate => ({
  id: crypto.randomUUID(),
  name: "",
  separator: ",",
  header: true,
  columns: (
    ["name", "account", "bank", "branch", "amount", "reference"] as const
  ).map((field) => ({ field, label: bankFields[field] })),
});
export function PayrollControls({
  companyId,
  section,
}: {
  companyId: number;
  section: string;
}) {
  const key = "/api/companies/" + companyId + "/payroll/settings";
  const { data, isError } = useQuery<any>({
    queryKey: [key],
    refetchOnMount: "always",
  });
  const { can } = usePermissions();
  const allowed = can("payroll.approve");
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, set] = useState<BankTemplate | null>(null);
  if (isError) return <p role="alert">Could not load settings.</p>;
  if (!data) return <p>Loading settings…</p>;
  const list: BankTemplate[] = data.bankTemplates ?? [];
  async function save(payload: any) {
    setSaving(true);
    try {
      if (payload.bankTemplates) {
        const result = bankTemplates.safeParse(payload.bankTemplates);
        if (!result.success) throw Error(result.error.issues[0].message);
      }
      await apiRequest("PATCH", key, payload);
      await Promise.all(
        [key, key.replace(/settings$/, "runs")].map((url) =>
          queryClient.invalidateQueries({ queryKey: [url] }),
        ),
      );
      set(null);
      toast({ title: "Payroll settings saved" });
    } catch (e: any) {
      toast({
        title: "Settings not saved",
        description: e.message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }
  if (section === "numbering")
    return (
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Employee numbering</h2>
        <p>
          Next number in sequence{" "}
          <strong>
            {nextStaffNumber(
              data.staffNumberPrefix,
              data.staffNumberDigits,
              data.staffNumberNext,
            )}
          </strong>
        </p>
        <p className="text-sm text-muted-foreground">
          Choose a prefix, digit count and starting number for new employees.
          Existing staff keep their numbers. Numbers already in use are skipped.
        </p>
        <Button disabled={!allowed} onClick={() => setOpen(true)}>
          Edit numbering and file requirements
        </Button>
        <PayrollSettingsDialog
          companyId={companyId}
          open={open}
          onOpenChange={setOpen}
        />
      </section>
    );
  if (section === "approvals")
    return (
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Payroll approvals</h2>
        <p className="font-medium">
          {data.allowRunSelfApproval
            ? "Self-approval enabled"
            : "Independent approval required"}
        </p>
        <p className="max-w-2xl text-sm">
          Submit a draft for review. After approval, request a lock to create
          the accounting journal. The run becomes locked when accounting posts
          the journal.
        </p>
        <p className="max-w-2xl rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          Self-approval lets an authorised payroll approver approve a run they
          created or submitted, including pending runs. It removes the
          independent payroll check. Journal approval remains separate.
        </p>
        {allowed && data.canSetApprovalPolicy ? (
          <Button
            variant="outline"
            disabled={saving}
            onClick={() => {
              const next = !data.allowRunSelfApproval;
              if (
                window.confirm(
                  next
                    ? "Allow authorised approvers to approve their own payroll runs for this company, including pending runs?"
                    : "Require a different approver for all pending and future runs?",
                )
              )
                save({ allowRunSelfApproval: next });
            }}
          >
            {data.allowRunSelfApproval
              ? "Require independent approval"
              : "Allow self-approval"}
          </Button>
        ) : (
          <p>
            Only owners or administrators with payroll approval access can
            change this policy.
          </p>
        )}
      </section>
    );
  const control = "rounded-md border bg-background p-2 text-sm";
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">Bank payment templates</h2>
      <p className="text-sm text-muted-foreground">
        Create a layout for each bank using its latest specification. Choose the
        template at export. The existing company CSV and Nedbank Zimbabwe format
        remain available.
      </p>
      {!draft ? (
        <>
          <div className="divide-y">
            {list.map((t) => (
              <div key={t.id} className="flex justify-between py-3">
                <span>
                  {t.name} · {t.columns.length} columns
                </span>
                <Button
                  variant="outline"
                  disabled={!allowed || saving}
                  onClick={() => set(t)}
                >
                  Edit
                </Button>
              </div>
            ))}
          </div>
          <Button
            disabled={!allowed || saving || list.length >= 20}
            onClick={() => set(make())}
          >
            New bank template
          </Button>
        </>
      ) : (
        <fieldset disabled={saving} className="space-y-4">
          <div className="flex flex-wrap gap-3 items-end">
            <label className="text-sm">
              Template name
              <Input
                value={draft.name}
                placeholder="Bank or payment service"
                maxLength={80}
                onChange={(e) => set({ ...draft, name: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Separator{" "}
              <select
                className={control}
                value={draft.separator}
                onChange={(e) =>
                  set({
                    ...draft,
                    separator: e.target.value as BankTemplate["separator"],
                  })
                }
              >
                <option value=",">Comma</option>
                <option value=";">Semicolon</option>
                <option value={"\t"}>Tab</option>
              </select>
            </label>
            <label className="text-sm">
              <input
                type="checkbox"
                checked={draft.header}
                onChange={(e) => set({ ...draft, header: e.target.checked })}
              />{" "}
              Include headings
            </label>
          </div>
          {draft.columns.map((c, i) => {
            const update = (value: Partial<typeof c>) =>
              set({
                ...draft,
                columns: draft.columns.map((v, j) =>
                  i === j ? { ...v, ...value } : v,
                ),
              });
            return (
              <div
                key={i}
                className="flex flex-wrap items-center gap-2 border-b pb-2"
              >
                <span className="text-sm">{i + 1}</span>
                <Input
                  aria-label={"Heading " + (i + 1)}
                  className="w-44"
                  value={c.label}
                  onChange={(e) => update({ label: e.target.value })}
                />
                <select
                  aria-label={"Field " + (i + 1)}
                  className={control}
                  value={c.field}
                  onChange={(e) =>
                    update({ field: e.target.value as typeof c.field })
                  }
                >
                  {Object.entries(bankFields).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
                {c.field === "constant" && (
                  <Input
                    className="w-40"
                    placeholder="Fixed text"
                    value={c.value ?? ""}
                    onChange={(e) => update({ value: e.target.value })}
                  />
                )}
                {[-1, 1].map((delta) => (
                  <Button
                    key={delta}
                    size="sm"
                    variant="outline"
                    aria-label={
                      "Move column " + (i + 1) + (delta < 0 ? " up" : " down")
                    }
                    disabled={!draft.columns[i + delta]}
                    onClick={() => {
                      const cols = draft.columns.slice();
                      cols.splice(i, 1);
                      cols.splice(i + delta, 0, c);
                      set({ ...draft, columns: cols });
                    }}
                  >
                    {delta < 0 ? "↑" : "↓"}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    set({
                      ...draft,
                      columns: draft.columns.filter((_, j) => i !== j),
                    })
                  }
                >
                  Remove
                </Button>
              </div>
            );
          })}
          <p className="text-sm">
            Use one account and one amount column. Include currency for split
            payroll.
          </p>
          <div className="flex gap-2 flex-wrap">
            <Button
              variant="outline"
              onClick={() =>
                set({
                  ...draft,
                  columns: [
                    ...draft.columns,
                    { label: "Reference", field: "constant" },
                  ],
                })
              }
            >
              Add column
            </Button>
            <Button
              onClick={() =>
                save({
                  bankTemplates: [
                    ...list.filter((t) => t.id !== draft.id),
                    draft,
                  ],
                })
              }
            >
              Save template
            </Button>
            <Button variant="ghost" onClick={() => set(null)}>
              Cancel
            </Button>
            {list.some((t) => t.id === draft.id) && (
              <Button
                variant="outline"
                onClick={() =>
                  window.confirm("Delete this saved layout?") &&
                  save({ bankTemplates: list.filter((t) => t.id !== draft.id) })
                }
              >
                Delete template
              </Button>
            )}
          </div>
        </fieldset>
      )}
    </section>
  );
}
