import { EmployerSetup } from "./employer";
import { PayrollControls } from "./payroll-controls";
import { useState } from "react";
import { useSearch } from "wouter";
import {
  CalendarDays,
  Calculator,
  Briefcase,
  DollarSign,
  MinusCircle,
  Scale,
  Mail,
  Landmark,
  Settings2,
  Hash,
  ShieldCheck,
  Award,
} from "lucide-react";
import { HRLayout } from "./layout";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useActiveCompany } from "@/hooks/use-active-company";
import { BankExportSettingsModal } from "@/components/hr/BankExportSettingsModal";
import { PayrollCalendarTab } from "./calendar-setup";
import { TaxTablesTab } from "./tax-setup";
import { PayGradesTab } from "./pay-grades";
import { IncomesTab } from "./incomes-setup";
import { DeductionsTab } from "./deductions-setup";
import { StatutoryTab, TaxCreditClaimsSection } from "./statutory-setup";
import { PayrollEmailSetup } from "./email-setup";

type SetupItem = {
  id: string;
  label: string;
  description: string;
  icon: any;
  essential?: boolean;
};

const groups: { title: string; items: SetupItem[] }[] = [
  {
    title: "Company & Controls",
    items: [
      { id: "employer", label: "Employer & Logo", description: "Company name, TIN, NSSA employer code & payslip logo", icon: Briefcase, essential: true },
      { id: "numbering", label: "Employee Numbers", description: "Automatic staff number prefix and sequence", icon: Hash },
      { id: "approvals", label: "Approval Policy", description: "Who reviews and locks monthly pay runs", icon: ShieldCheck },
    ],
  },
  {
    title: "Pay Structure",
    items: [
      { id: "calendar", label: "Pay Calendar & Dates", description: "Pay frequency, cut-off day, pay day & public holidays", icon: CalendarDays, essential: true },
      { id: "pay-grades", label: "Pay Grades", description: "Salary bands and grade structures", icon: Award },
      { id: "incomes", label: "Earnings & Allowances", description: "Housing, transport, overtime & bonus types", icon: DollarSign },
      { id: "deductions", label: "Voluntary Deductions", description: "Medical aid, funeral cover, union & staff deductions", icon: MinusCircle },
    ],
  },
  {
    title: "Zimbabwe Statutory & Tax",
    items: [
      { id: "taxes", label: "PAYE Tax Tables", description: "Effective-dated USD & ZiG PAYE bands and FDS tables", icon: Calculator, essential: true },
      { id: "employee-rules", label: "NSSA, ZIMDEF & APWCS", description: "Statutory employee deductions & employer contribution rates", icon: Scale, essential: true },
      { id: "credit-rules", label: "Tax Credit Rules", description: "Elderly, blind, disabled & medical aid tax credit rules", icon: Scale },
      { id: "credits", label: "Employee Tax Credits", description: "Approve individual employee tax credit claims", icon: Scale },
    ],
  },
  {
    title: "Payments & Delivery",
    items: [
      { id: "bank", label: "Bank & EcoCash Files", description: "Custom bank CSV layouts (Nedbank, CBZ, Stanbic & EcoCash built-in)", icon: Landmark },
      { id: "email", label: "Payslip Email (SMTP)", description: "Sender details for automated 7-day private payslip links", icon: Mail },
    ],
  },
];

const allItems = groups.flatMap((g) => g.items);

export default function HRSetup() {
  const search = useSearch();
  const params = new URLSearchParams(search);
  const requested = params.get("tab") === "employer-rules" ? "employee-rules" : params.get("tab");
  const [tab, setTab] = useState<string>(() =>
    allItems.some((item) => item.id === requested) ? (requested as string) : "employer",
  );
  const { activeCompany } = useActiveCompany();
  const activeItem = allItems.find((i) => i.id === tab) ?? allItems[0];

  const select = (next: string) => {
    setTab(next);
    window.history.replaceState(null, "", `/hr/setup?tab=${next}`);
  };

  return (
    <HRLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              <Settings2 className="h-6 w-6 text-[#6545df]" />
              Payroll Setup
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Verify the 4 <span className="font-medium text-[#6545df]">Essential</span> items first before running your first Zimbabwe payroll.
            </p>
          </div>
        </div>

        {/* Mobile selector */}
        <div className="lg:hidden">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Setup Section
          </label>
          <Select value={tab} onValueChange={select}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {groups.map((group) => (
                <SelectGroup key={group.title}>
                  <SelectLabel>{group.title}</SelectLabel>
                  {group.items.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.label} {item.essential ? "· Essential" : ""}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Clean Left-Rail + Active Settings Panel */}
        <div className="grid gap-6 lg:grid-cols-[248px_minmax(0,1fr)] items-start">
          <aside className="hidden lg:block sticky top-6 rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-950 space-y-4">
            {groups.map((group) => (
              <div key={group.title}>
                <p className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {group.title}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => select(item.id)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors",
                          active
                            ? "bg-[#f3f0ff] text-[#6545df] font-semibold dark:bg-[#6545df]/20 dark:text-[#b4a0ff]"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
                        )}
                      >
                        <Icon className={cn("h-3.5 w-3.5 shrink-0", active ? "text-[#6545df]" : "text-slate-400")} />
                        <span className="truncate flex-1">{item.label}</span>
                        {item.essential && (
                          <span className="shrink-0 rounded-full bg-[#6545df]/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#6545df]">
                            Core
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </aside>

          <section className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-950 overflow-hidden">
            <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {activeItem.label}
                </h2>
                {activeItem.essential && (
                  <span className="rounded-full bg-[#f3f0ff] px-2 py-0.5 text-[10px] font-semibold text-[#6545df]">
                    Essential
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {activeItem.description}
              </p>
            </div>
            <div className="p-4 sm:p-6 space-y-5">
              {tab === "employer" && activeCompany && (
                <EmployerSetup key={activeCompany.id} companyId={activeCompany.id} />
              )}
              {tab === "calendar" && <PayrollCalendarTab />}
              {tab === "taxes" && <TaxTablesTab />}
              {tab === "pay-grades" && <PayGradesTab />}
              {tab === "incomes" && <IncomesTab />}
              {tab === "deductions" && <DeductionsTab />}
              {tab === "employee-rules" && <StatutoryTab category="EMPLOYEE_DEDUCTION" />}
              {tab === "credits" && activeCompany && (
                <TaxCreditClaimsSection
                  companyId={activeCompany.id}
                  key={activeCompany.id}
                  initialEmployee={params.get("employeeId") ?? ""}
                />
              )}
              {tab === "credit-rules" && <StatutoryTab category="TAX_CREDIT" />}
              {tab === "email" && <PayrollEmailSetup />}
              {activeCompany && ["bank", "numbering", "approvals"].includes(tab) && (
                <PayrollControls key={tab + activeCompany.id} companyId={activeCompany.id} section={tab} />
              )}
              {tab === "bank" && (
                <Card>
                  <CardHeader>
                    <CardTitle>Company Default CSV</CardTitle>
                    <CardDescription>
                      Configure custom columns for bank files. Nedbank, CBZ, Stanbic &amp; EcoCash layouts are already built in.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {activeCompany && <BankExportSettingsModal companyId={activeCompany.id} />}
                  </CardContent>
                </Card>
              )}
            </div>
          </section>
        </div>
      </div>
    </HRLayout>
  );
}
