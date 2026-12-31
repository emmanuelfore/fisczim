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
  currency,
  onClose,
}: {
  companyId: number;
  run: number;
  currency?: string;
  onClose: () => void;
}) {
  const key = "/api/companies/" + companyId + "/payroll";
  const { data, isError } = useQuery<{ bankTemplates: BankTemplate[] }>({
    queryKey: [key + "/settings"],
    refetchOnMount: "always",
  });
  const isSplit = String(currency || "").toUpperCase() === "SPLIT";
  const [choice, choose] = useState("");
  const [leg, setLeg] = useState<"USD" | "ZIG">("USD");
  const [error, fail] = useState("");
  const [busy, start] = useState(false);
  const template = data?.bankTemplates?.find(
    (t) => choice === "template=" + t.id,
  );
  async function download() {
    start(true);
    fail("");
    try {
      const params: string[] = [];
      if (choice && choice !== "custom") params.push(choice);
      if (isSplit) params.push("leg=" + leg);
      const qs = params.length ? "?" + params.join("&") : "";
      const res = await apiRequest(
        "GET",
        key + "/runs/" + run + "/bank-export" + qs,
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await res.blob());
      const baseSlug =
        template?.id ??
        (choice === "custom"
          ? "company"
          : choice.replace("format=", "").toLowerCase());
      link.download =
        "payroll_" +
        run +
        "_" +
        baseSlug +
        (isSplit ? "_" + leg.toLowerCase() : "") +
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
        {isSplit && (
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Split Payroll Currency Leg</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setLeg("USD")}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  leg === "USD"
                    ? "border-[#6545df] bg-[#6545df]/10 text-[#6545df]"
                    : "border-slate-200 bg-background text-slate-600 hover:bg-slate-50"
                }`}
              >
                USD Nostro Leg
              </button>
              <button
                type="button"
                onClick={() => setLeg("ZIG")}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  leg === "ZIG"
                    ? "border-[#6545df] bg-[#6545df]/10 text-[#6545df]"
                    : "border-slate-200 bg-background text-slate-600 hover:bg-slate-50"
                }`}
              >
                ZiG (ZWG) FCA Leg
              </button>
            </div>
          </div>
        )}
        <label className="text-sm font-medium">
          Payment layout
          <select
            className="mt-2 block w-full rounded-md border bg-background p-2 font-normal"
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
        <a className="text-primary underline text-sm" href="/hr/setup?tab=bank">
          Manage bank templates
        </a>
        {(error || isError) && (
          <p role="alert" className="text-destructive text-sm">
            {error || "Unable to load saved templates."}
          </p>
        )}
        <Button disabled={!choice || busy} onClick={download}>
          {busy ? "Preparing…" : isSplit ? `Download ${leg === "USD" ? "USD" : "ZiG (ZWG)"} CSV` : "Download CSV"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
