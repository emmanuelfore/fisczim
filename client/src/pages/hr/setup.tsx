import {EmployerSetup} from "./employer"
import {PayrollControls} from "./payroll-controls";
import { useState } from "react";
import { useSearch } from "wouter";
import { CalendarDays, Calculator, Briefcase, DollarSign, MinusCircle, Scale, Mail, Landmark, Settings2 } from "lucide-react";
import { HRLayout } from "./layout";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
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

const groups = [
  { title: "Administration", items: [
    { id: "employer", label: "Employer & logo",description:"Payroll identity",icon:Briefcase },
    { id: "numbering", label: "Employee numbers", description: "Staff number sequence", icon: Settings2 },
    { id: "approvals", label: "Approval policy", description: "Payroll approvals", icon: Settings2 },
  ] },
  { title: "Payroll operations", items: [
    { id: "calendar", label: "Calendar & pay dates", description: "Frequency, pay day and cut-offs", icon: CalendarDays },
    { id: "pay-grades", label: "Pay grades", description: "Salary bands and structures", icon: Briefcase },
    { id: "incomes", label: "Earnings", description: "Income and allowance types", icon: DollarSign },
    { id: "deductions", label: "Deductions", description: "Company and voluntary deductions", icon: MinusCircle },
  ] },
  { title: "Tax & statutory", items: [
    { id: "taxes", label: "Tax tables", description: "PAYE bands and tax schedules", icon: Calculator },
    { id: "employee-rules", label: "Deductions & contributions", description: "Employee and employer rates", icon: Scale },
    { id: "credits", label: "Tax credit claims", description: "Employee claims and approvals", icon: Scale },
    { id: "credit-rules", label: "Credit rules", description: "Tax credits and exemptions", icon: Scale },
  ] },
  { title: "Delivery", items: [
    { id: "bank", label: "Bank templates", description: "Payroll payment file layout", icon: Landmark },
    { id: "email", label: "Payslip email", description: "Sender and delivery credentials", icon: Mail },
  ] },
];
type TabId = string;
const allItems = groups.flatMap(group => group.items);

export default function HRSetup() {
  const search = useSearch();
  const params = new URLSearchParams(search);
  const requested = params.get("tab") === "employer-rules" ? "employee-rules" : params.get("tab");
  const [tab, setTab] = useState<TabId>(() => allItems.some(item => item.id === requested) ? requested as TabId : "calendar");
  const { activeCompany } = useActiveCompany();
  const activeGroup = groups.find(group => group.items.some(item => item.id === tab)) ?? groups[0];
  const select = (next: TabId) => { setTab(next); window.history.replaceState(null, "", `/hr/setup?tab=${next}`); };
  return <HRLayout><div className="space-y-6">
    <div><h1 className="flex items-center gap-3 text-3xl font-bold"><Settings2 className="h-8 w-8 text-blue-600" />Payroll setup</h1><p className="mt-1 text-muted-foreground">Choose an area to review or update. Review employee deductions and employer costs together.</p></div>
    <div className="sm:hidden"><label className="mb-1 block text-sm font-medium">Setup area</label><Select value={tab} onValueChange={select}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{groups.map(group => <SelectGroup key={group.title}><SelectLabel>{group.title}</SelectLabel>{group.items.map(item => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}</SelectGroup>)}</SelectContent></Select></div>
    <nav aria-label="Payroll setup sections" className="hidden overflow-hidden rounded-2xl border bg-white shadow-sm dark:bg-slate-950 sm:block">
      <div className="flex gap-2 overflow-x-auto border-b px-3 py-2 sm:px-5">{groups.map(group => <button key={group.title} type="button" onClick={() => select(group.items[0].id)} aria-current={group === activeGroup ? "true" : undefined} className={cn("min-h-11 shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold", group === activeGroup ? "bg-[#702261] text-white" : "text-muted-foreground hover:bg-slate-50")}>{group.title}</button>)}</div>
      <div className="flex flex-wrap gap-2 px-3 py-3 sm:px-5">{activeGroup.items.map(item => <button key={item.id} type="button" onClick={() => select(item.id)} aria-current={tab === item.id ? "page" : undefined} className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold", tab === item.id ? "bg-[#f6edf4] text-[#702261]" : "text-muted-foreground hover:bg-slate-50")}><item.icon className="h-4 w-4" />{item.label}</button>)}</div>
    </nav>
    <main className="min-w-0 rounded-2xl border bg-white p-4 shadow-sm dark:bg-slate-950 sm:p-6">
        {tab==="employer"&&activeCompany&&<EmployerSetup key={activeCompany.id} companyId={activeCompany.id}/>}
        {tab === "calendar" && <PayrollCalendarTab />}
        {tab === "taxes" && <TaxTablesTab />}
        {tab === "pay-grades" && <PayGradesTab />}
        {tab === "incomes" && <IncomesTab />}
        {tab === "deductions" && <DeductionsTab />}
        {tab === "employee-rules" && <StatutoryTab category="EMPLOYEE_DEDUCTION" />}
        {tab === "credits" && activeCompany && <TaxCreditClaimsSection companyId={activeCompany.id}
          key={activeCompany.id} initialEmployee={params.get("employeeId") ?? ""} />}
        {tab === "credit-rules" && <StatutoryTab category="TAX_CREDIT" />}
        {tab === "email" && <PayrollEmailSetup />}
        {activeCompany && ["bank","numbering","approvals"].includes(tab) && <PayrollControls key={tab+activeCompany.id} companyId={activeCompany.id} section={tab}/>}
        {tab === "bank" && <Card><CardHeader><CardTitle>Company default CSV</CardTitle><CardDescription>Configure the columns used for payroll payment files.</CardDescription></CardHeader><CardContent>{activeCompany && <BankExportSettingsModal companyId={activeCompany.id} />}</CardContent></Card>}
    </main>
  </div></HRLayout>;
}
