import {Automation} from "./automation";
import {Governance} from "./governance";
import { Link, useSearch } from "wouter";
import { Building2, Hash, ShieldCheck, Landmark, Mail } from "lucide-react";
import { useActiveCompany } from "@/hooks/use-active-company";
import { HRLayout } from "./layout";
import { EmployerSetup } from "./employer";
import { PayrollControls } from "./payroll-controls";
import { PayrollEmailSetup } from "./email-setup";
import { BankExportSettingsModal } from "@/components/hr/BankExportSettingsModal";

const sections = [
  ["automation","Automation",ShieldCheck],
  ["methods","PAYE methods",Landmark],
  ["access","Permissions",ShieldCheck],
  ["audit","Audit trail",ShieldCheck],
  ["employer", "Employer numbers & logo", Building2],
  ["numbering", "Employee numbers", Hash],
  ["approvals", "Approval policy", ShieldCheck],
  ["bank", "Bank templates", Landmark],
  ["alerts","Dashboard alerts",Mail],
  ["email", "Payslip email", Mail],
] as const;

export default function PayrollSettings() {
  const { activeCompany } = useActiveCompany();
  const requested = new URLSearchParams(useSearch()).get("tab");
  const tab = sections.find(([id]) => id === requested)?.[0] ?? "employer";
  const id = activeCompany?.id;
  return (
    <HRLayout>
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">Payroll settings</h1>
        <nav
          aria-label="Payroll settings"
          className="flex flex-wrap gap-2 rounded-xl border bg-card p-2"
        >
          {sections.map(([key, name, Icon]) => (
            <Link
              key={key}
              href={
                key === "employer" ? "/hr/settings" : "/hr/settings?tab=" + key
              }
              aria-current={tab === key ? "page" : undefined}
              className={
                "inline-flex items-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold " +
                (key === tab
                  ? "bg-[#702261] text-white"
                  : "text-muted-foreground hover:bg-muted")
              }
            >
              <Icon size={17} />
              {name}
            </Link>
          ))}
        </nav>
        <section
          key={String(id) + tab}
          className="space-y-5 rounded-xl border bg-card p-4 md:p-6"
        >
          {!id ? (
            <p>Select a company to manage payroll settings.</p>
          ) : tab === "automation" ? (
            <Automation companyId={id}/>
          ) : ["methods","access","audit","alerts"].includes(tab) ? (
            <Governance companyId={id} tab={tab}/>
          ) : tab === "employer" ? (
            <EmployerSetup companyId={id} />
          ) : tab === "email" ? (
            <PayrollEmailSetup />
          ) : (
            <>
              <PayrollControls section={tab} companyId={id} />
              {tab === "bank" && (
                <div className="border-t pt-4">
                  <h3 className="mb-2 font-semibold">Company default CSV</h3>
                  <BankExportSettingsModal companyId={id} />
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </HRLayout>
  );
}
