import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import { 
  ClipboardList, 
  Truck, 
  Package, 
  Factory, 
  Calculator, 
  Briefcase, 
  Users, 
  ShieldCheck,
  UserRoundCheck,
  Car,
  Utensils,
  Bus
} from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { countEnabledFeatureModules, isFeatureModuleEnabled } from "@shared/feature-modules";
import { resolveWorkspaceMode } from "@shared/app-mode";

interface Props {
  formData: any;
  setFormData: Dispatch<SetStateAction<any>>;
}

export function FeatureSettings({ formData, setFormData }: Props) {
  const { t } = useI18n();
  const fa = useFiscalAuthority();
  const features = formData.featureSettings || {};
  const featureContext = {
    appMode: resolveWorkspaceMode(formData.appMode, Boolean(formData.busSettings?.enabled)),
    busEnabled: Boolean(formData.busSettings?.enabled),
  };
  const enabledCount = countEnabledFeatureModules(features, featureContext);

  const toggleFeature = (key: string, value: boolean) => {
    setFormData((prev: any) => ({
      ...prev,
      featureSettings: {
        ...(prev.featureSettings || {}),
        [key]: value
      }
    }));
  };

  const modules = [
    {
      key: "procurement",
      label: t("Procurement"),
      description: t("Purchase orders, goods received, and supplier management."),
      icon: ClipboardList
    },
    {
      key: "freight",
      label: t("Freight & Logistics"),
      description: t("Consignments, freight forwarders, and receiving workflows."),
      icon: Truck
    },
    {
      key: "crm",
      label: t("CRM"),
      description: t("Enquiry capture, follow-ups and customer assignment."),
      icon: UserRoundCheck
    },
    {
      key: "vehicles",
      label: t("Vehicle Imports"),
      description: t("Per-vehicle landed costing, profitability, import tracking and customer balances."),
      icon: Car
    },
    {
      key: "inventory",
      label: t("Inventory"),
      description: t("Stock tracking, adjustments, transfers, and locations."),
      icon: Package
    },
    {
      key: "manufacturing",
      label: t("Manufacturing"),
      description: t("BOMs, production runs, work centers, and MRP analysis."),
      icon: Factory
    },
    {
      key: "finance",
      label: t("Finance & Accounting"),
      description: t("Journals, cashbook, trial balance, and financial reports."),
      icon: Calculator
    },
    {
      key: "fixedAssets",
      label: t("Fixed Assets"),
      description: t("Asset registry and depreciation records."),
      icon: Briefcase
    },
    {
      key: "hr",
      label: t("HR & Payroll"),
      description: t("Employees, payroll processing, leave, and loans."),
      icon: Users
    },
    {
      key: "tax",
      label: t("Tax & Compliance"),
      description: `${fa.authorityShortName} integration logs, VAT returns, and audit trails.`,
      icon: ShieldCheck
    },
    {
      key: "restaurant",
      label: t("Restaurant"),
      description: t("Live orders, kitchen display, floor plan and restaurant workspace."),
      icon: Utensils
    },
    {
      key: "bus",
      label: t("Bus Ticketing"),
      description: t("Trips, fleet, conductors, ticketing and bus reporting."),
      icon: Bus
    }
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[var(--platform-navy,#0F172A)]">{t("Modules & Features")}</h2>
        <p className="mt-1 text-sm text-[#64748B]">
          {t("Choose the modules this company sees. Disabled modules are hidden from the sidebar. Use App Mode to change the primary workspace.")}
        </p>
        <p className="mt-2 text-xs font-medium text-blue-600">
          {enabledCount} of {modules.length} modules visible
        </p>
      </div>

      <Card className="border border-[var(--platform-outline,#E5E7EB)] shadow-sm">
        <CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900">
              {t("Quantity Decimal Places")}
            </h3>
            <p className="text-sm text-slate-500">
              {t("Controls decimal precision for quantities on quotations, invoices, purchase orders, GRVs, requisitions, and POS.")}
            </p>
          </div>
          <select
            aria-label="Quantity decimal places"
            value={String(features.quantityDecimalPlaces ?? formData.posSettings?.quantityDecimalPlaces ?? 2)}
            onChange={(e) => {
              const decimals = Math.max(0, Math.min(4, parseInt(e.target.value, 10) || 0));
              setFormData((prev: any) => ({
                ...prev,
                featureSettings: {
                  ...(prev.featureSettings || {}),
                  quantityDecimalPlaces: decimals,
                },
                posSettings: {
                  ...(prev.posSettings || {}),
                  quantityDecimalPlaces: decimals,
                },
              }));
            }}
            className="h-10 min-w-[190px] rounded-[10px] border border-[var(--platform-field-border,#E5E7EB)] bg-white px-3 text-sm font-medium text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="0">0 decimals (e.g. 5)</option>
            <option value="1">1 decimal (e.g. 5.0)</option>
            <option value="2">2 decimals (e.g. 5.00)</option>
            <option value="3">3 decimals (e.g. 5.000)</option>
            <option value="4">4 decimals (e.g. 5.0000)</option>
          </select>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {modules.map((mod) => {
          const Icon = mod.icon;
          // By default, if a feature is not explicitly set to false, we consider it enabled.
          const isEnabled = isFeatureModuleEnabled(features, mod.key as any, featureContext);

          return (
            <Card key={mod.key} className="border border-[var(--platform-outline,#E5E7EB)] shadow-sm">
              <CardContent className="p-5 flex items-start gap-4">
                <div className={`mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${isEnabled ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-400"}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <h3 className={`text-base font-semibold ${isEnabled ? "text-slate-900" : "text-slate-500"}`}>
                      {mod.label}
                    </h3>
                    <Switch
                      checked={isEnabled}
                      onCheckedChange={(checked) => toggleFeature(mod.key, checked)}
                    />
                  </div>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    {mod.description}
                  </p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
