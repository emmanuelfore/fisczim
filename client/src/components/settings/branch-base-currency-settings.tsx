import { useState } from "react";
import { useBranches, useUpdateBranch } from "@/hooks/use-branches";
import { useCurrencies } from "@/hooks/use-currencies";
import { useToast } from "@/hooks/use-toast";

interface BranchBaseCurrencySettingsProps {
  companyId: number;
}

export function BranchBaseCurrencySettings({ companyId }: BranchBaseCurrencySettingsProps) {
  const { data: branches } = useBranches(companyId);
  const { data: currencies } = useCurrencies(companyId);
  const updateBranch = useUpdateBranch(companyId);
  const { toast } = useToast();
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const selectedBranch = branches?.find((branch) => String(branch.id) === selectedBranchId);
  const currencyCodes = Array.from(new Set([
    "USD",
    "ZAR",
    ...(currencies || []).map((currency) => currency.code),
  ])).sort();

  const changeBaseCurrency = async (baseCurrency: string) => {
    if (!selectedBranch) return;
    try {
      await updateBranch.mutateAsync({
        id: selectedBranch.id,
        baseCurrency: baseCurrency || null,
      });
      toast({
        title: "Branch currency saved",
        description: `${selectedBranch.name} now uses ${baseCurrency || "the company currency"} for branch reports.`,
      });
    } catch (error: any) {
      toast({
        title: "Could not save branch currency",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div>
        <h3 className="font-bold text-slate-900">Branch base currency</h3>
        <p className="text-sm text-slate-500">Select a branch to see its single base currency. The currencies below are available options shared by the company.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-1 text-sm font-medium" htmlFor="currency-settings-branch">
          <span>Branch</span>
          <select
            id="currency-settings-branch"
            className="w-full rounded-lg border border-slate-200 bg-white p-2"
            value={selectedBranchId}
            onChange={(event) => setSelectedBranchId(event.target.value)}
          >
            <option value="">Select a branch</option>
            {branches?.map((branch) => (
              <option key={branch.id} value={String(branch.id)}>{branch.name}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium" htmlFor="currency-settings-branch-base">
          <span>Base currency for this branch</span>
          <select
            id="currency-settings-branch-base"
            className="w-full rounded-lg border border-slate-200 bg-white p-2"
            value={selectedBranch?.baseCurrency || ""}
            disabled={!selectedBranch || updateBranch.isPending}
            onChange={(event) => void changeBaseCurrency(event.target.value)}
          >
            <option value="">Use company currency</option>
            {currencyCodes.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}
