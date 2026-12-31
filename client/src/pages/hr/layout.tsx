import { isHrOnly } from "@/lib/product-scope";
import { Link, useLocation } from "wouter";
import {
  Users,
  CalendarCheck,
  Banknote,
  FileSpreadsheet,
  Settings,
  UserCog,
  PieChart,
  Briefcase,
  FileBarChart2,
  Landmark,
  ClipboardCheck,
} from "lucide-react";
import { Layout } from "@/components/layout";
import { cn } from "@/lib/utils";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectLabel } from "@/components/ui/select";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";

const hrNavigation = [
  { name: "Home", href: "/hr", icon: PieChart },
  { name: "Employees", href: "/hr/employees", icon: Users },
  { name: "Positions & Vacancies", href: "/hr/positions", icon: Briefcase },
  { name: "Pay Runs", href: "/hr/payroll", icon: FileSpreadsheet },
  { name: "Leave", href: "/hr/leave", icon: CalendarCheck },
  { name: "Loans & Advances", href: "/hr/loans", icon: Banknote },
  { name: "Procedures & Sign-offs", href: "/hr/sop", icon: ClipboardCheck },
];

const hrSetupNav = [
  { name: "Settings", href: "/hr/setup", icon: Settings },
  { name: "Users & Roles", href: "/team-settings", icon: UserCog },
  { name: "Activity & Support", href: "/hr/operations", icon: ClipboardCheck },
];

export function HRLayout({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();
  const fa = useFiscalAuthority();
  const hrReportsNav = [
    { name: "All Payroll Reports", href: "/hr/reports", icon: FileSpreadsheet },
    { name: `${fa.authorityShortName} Compliance`, href: "/hr/reports/zimra", icon: FileBarChart2 },
    { name: "Statutory Remittances", href: "/hr/reports/remittances", icon: Landmark },
    { name: "Registration Gaps", href: "/hr/reports/registrations", icon: Users },
    { name: "Report Builder", href: "/hr/reports/builder", icon: FileBarChart2 },
  ];

  if (isHrOnly) {
    if (!location.startsWith("/hr/reports")) return <Layout headerSubtitle="HR & Payroll">{children}</Layout>;
    const groups = [
      { title: "Payroll", items: [{ name: "Salary register", href: "/hr/reports", icon: FileSpreadsheet }, { name: "Net pay schedule", href: "/hr/reports/net", icon: FileSpreadsheet }, { name: "Deductions register", href: "/hr/reports/deductions", icon: FileSpreadsheet }, { name: "Tax analysis", href: "/hr/reports/tax", icon: FileSpreadsheet }, { name: "Employer cost", href: "/hr/reports/cost", icon: FileSpreadsheet }, { name: "Year-to-date summary", href: "/hr/reports/ytd", icon: FileSpreadsheet }] },
      { title: "Compliance", items: [{ name: "NSSA contributions", href: "/hr/reports/nssa", icon: Landmark }, { name: "Employee registration gaps", href: "/hr/reports/registrations", icon: Landmark }, { name: "P2 monthly return", href: "/hr/reports/p2", icon: Landmark }, { name: "ITF16 annual return", href: "/hr/reports/itf16", icon: Landmark }, { name: "P6 certificates", href: "/hr/reports/p6", icon: Landmark }, { name: "ZIMDEF and standards levy", href: "/hr/reports/zimdef", icon: Landmark }, { name: "Remittances", href: "/hr/reports/remittances", icon: Landmark }] },
      { title: "Custom", items: [{ name: "Report builder", href: "/hr/reports/builder", icon: FileBarChart2 }] },
    ];
    const currentReport = location === "/hr/reports/zimra" ? "/hr/reports/p2" : location;
    const activeGroup = groups.find(group => group.items.some(item => item.href === currentReport)) ?? groups[0];
    return <Layout headerSubtitle="HR & Payroll"><div className="space-y-5">
      <div className="sm:hidden"><label className="mb-1 block text-sm font-medium">Reports area</label><Select value={currentReport} onValueChange={setLocation}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{groups.map(group => <SelectGroup key={group.title}><SelectLabel>{group.title}</SelectLabel>{group.items.map(item => <SelectItem key={item.href} value={item.href}>{item.name}</SelectItem>)}</SelectGroup>)}</SelectContent></Select></div>
      <nav aria-label="Payroll reports sections" className="hidden overflow-hidden rounded-2xl border bg-white shadow-sm dark:bg-slate-950 sm:block">
        <div className="flex gap-2 overflow-x-auto border-b px-3 py-2 sm:px-5">{groups.map(group => <Link key={group.title} href={group.items[0].href} className={cn("inline-flex min-h-11 items-center rounded-xl px-4 py-2.5 text-sm font-semibold", group === activeGroup ? "bg-[#6545df] text-white" : "text-muted-foreground hover:bg-slate-50")}>{group.title}</Link>)}</div>
        <div className="flex flex-wrap gap-2 px-3 py-3 sm:px-5">{activeGroup.items.map(item => <Link key={item.href} href={item.href} aria-current={item.href === currentReport ? "page" : undefined} className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold", item.href === currentReport ? "bg-[#f3f0ff] text-[#6545df]" : "text-muted-foreground hover:bg-slate-50")}><item.icon className="h-4 w-4" />{item.name}</Link>)}</div>
      </nav>
      <main className="min-w-0">{children}</main>
    </div></Layout>;
  }

  function NavItem({ item }: { item: { name: string; href: string; icon: any } }) {
    const isActive = location === item.href || (item.href !== "/hr" && location.startsWith(item.href + "/"));
    return (
      <Link href={item.href}>
        <a className={cn(
          "flex items-center gap-2.5 rounded-lg px-3 py-2 text-base font-medium transition-all duration-200 group relative",
          isActive
            ? "bg-blue-50/60 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400 shadow-sm ring-1 ring-blue-500/10"
            : "text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-800"
        )}>
          {isActive && <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-600 rounded-r-full" />}
          <item.icon className={cn("h-4 w-4 shrink-0", isActive ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground")} />
          {item.name}
        </a>
      </Link>
    );
  }


  return (
    <Layout>
      <div className="hr-dashboard relative flex flex-col md:flex-row gap-6 min-h-[calc(100vh-8rem)]">
        <img src="/logo.svg" alt="FiscalStack" className="hr-dashboard-logo absolute right-6 top-2 hidden sm:block h-8 w-auto object-contain" />
        {/* Sidebar */}
        <aside className="hr-product-sidebar w-full md:w-56 shrink-0">
          <div className="hidden md:flex h-14 items-center px-3 mb-3">
            <img src="/logo.svg" alt="FiscalStack" className="h-9 w-auto object-contain" />
          </div>
          {/* Mobile Navigation */}
          <div className="md:hidden sticky top-4 z-10 mb-4 bg-white/80 backdrop-blur-md rounded-2xl p-4 shadow-sm border border-slate-200">
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 py-1 mb-2">HR Menu</h4>
            <Select 
              value={[...hrNavigation, ...hrSetupNav, ...hrReportsNav].find(item => location === item.href || (item.href !== "/hr" && location.startsWith(item.href + "/")))?.href || "/hr"} 
              onValueChange={(href) => setLocation(href)}
            >
              <SelectTrigger className="w-full h-12 bg-slate-50 border border-slate-200 rounded-xl px-4 font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
                <SelectValue placeholder="Select section" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>Main</SelectLabel>
                  {hrNavigation.map(item => <SelectItem key={item.name} value={item.href}>{item.name}</SelectItem>)}
                </SelectGroup>
                <SelectGroup>
                  <SelectLabel>Setup</SelectLabel>
                  {hrSetupNav.map(item => <SelectItem key={item.name} value={item.href}>{item.name}</SelectItem>)}
                </SelectGroup>
                <SelectGroup>
                  <SelectLabel>Reports</SelectLabel>
                  {hrReportsNav.map(item => <SelectItem key={item.name} value={item.href}>{item.name}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          {/* Desktop Navigation */}
          <div className="hidden md:flex sticky top-6 flex-col gap-1">
            <div className="mb-3 px-3 py-2">
              <h2 className="text-xl font-bold tracking-tight bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                HR &amp; Payroll
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">Enterprise Management</p>
            </div>

            <nav className="flex flex-col gap-0.5 px-1">
              {hrNavigation.map(item => <NavItem key={item.name} item={item} />)}
            </nav>

            <div className="mt-3 px-3">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5 px-2">Setup</p>
              <nav className="flex flex-col gap-0.5">
                {hrSetupNav.map(item => <NavItem key={item.name} item={item} />)}
              </nav>
            </div>

            <div className="mt-3 px-3">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5 px-2">Reports</p>
              <nav className="flex flex-col gap-0.5">
                {hrReportsNav.map(item => <NavItem key={item.name} item={item} />)}
              </nav>
            </div>

          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 min-w-0 bg-white/50 dark:bg-slate-950/50 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm backdrop-blur-xl">
          <div className="p-6 md:p-8">{children}</div>
        </main>
      </div>
    </Layout>
  );
}
