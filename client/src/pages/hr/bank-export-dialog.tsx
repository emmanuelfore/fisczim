import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { BankTemplate } from "@shared/payroll-bank-templates";
export function BankExportDialog({
  companyId,
  run,
  onClose,
}: {
  companyId: number;
  run: number;
  onClose: () => void;
}) {
  const key = "/api/companies/" + companyId + "/payroll";
  const { data, isError } = useQuery<{ bankTemplates: BankTemplate[] }>({
    queryKey: [key + "/settings"],
    refetchOnMount: "always",
  });
  const [choice, choose] = useState("");
  const [error, fail] = useState("");
  const [busy, start] = useState(false);
  const template = data?.bankTemplates?.find(
    (t) => choice === "template=" + t.id,
  );
  async function download() {
    start(true);
    fail("");
    try {
      const res = await apiRequest(
        "GET",
        key +
          "/runs/" +
          run +
          "/bank-export" +
          (choice === "custom" ? "" : "?" + choice),
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await res.blob());
      link.download =
        "payroll_" +
        run +
        "_" +
        (template?.id ?? (choice === "custom" ? "company" : choice.replace("format=", "").toLowerCase())) +
        ".csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      onClose();
    } catch (e: any) {
      fail(e.message || "Export failed");
    } finally {
      start(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogTitle>Bank file · Run #{run}</DialogTitle>
        <DialogDescription>
          Check the layout against your bank’s upload instructions. Downloading
          a file does not send payments.
        </DialogDescription>
        <label>
          Payment layout
          <select
            className="mt-2 block w-full rounded-md border bg-background p-2"
            value={choice}
            onChange={(e) => {
              choose(e.target.value);
              fail("");
            }}
          >
            <option value="">Choose a template</option>
            {data?.bankTemplates?.map((t) => (
              <option key={t.id} value={"template=" + t.id}>
                {t.name}
              </option>
            ))}
            <option value="custom">Company default CSV</option>
            <option value="format=NEDBANK_ZW">Nedbank Zimbabwe CSV</option>
            <option value="format=CBZ_ZW">CBZ Bank Zimbabwe CSV</option>
            <option value="format=STANBIC_ZW">Stanbic Bank Zimbabwe CSV</option>
            <option value="format=ECOCASH_ZW">EcoCash Bulk Payout CSV</option>
          </select>
        </label>
        {template && (
          <p className="text-sm break-words">
            {template.columns.map((c) => c.label).join(" · ")}
          </p>
        )}
        <a className="text-primary underline" href="/hr/setup?tab=bank">
          Manage bank templates
        </a>
        {(error || isError) && (
          <p role="alert" className="text-destructive">
            {error || "Unable to load saved templates."}
          </p>
        )}
        <Button disabled={!choice || busy} onClick={download}>
          {busy ? "Preparing…" : "Download CSV"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
