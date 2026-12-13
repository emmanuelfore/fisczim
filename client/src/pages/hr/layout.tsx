import { usePermissions } from "@/hooks/use-permissions";
import { useState } from "react";
import { Layers3, PanelLeftClose, PanelLeftOpen, Menu, LogOut } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { isHrOnly } from "@/lib/product-scope";
import { useAuth } from "@/hooks/use-auth";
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
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { Layout } from "@/components/layout";
import { cn } from "@/lib/utils";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectLabel } from "@/components/ui/select";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";

const hrNavigation = [
  { name: "Home", href: "/hr", icon: PieChart },
  { name: "Employees", href: "/hr/employees", icon: Users },
  { name: "Positions & Vacancies", href: "/hr/positions", icon: Briefcase },
  { name: "Processing", href: "/hr/payroll", icon: FileSpreadsheet },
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
  const { logout } = useAuth();
  const { can } = usePermissions();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const hrReportsNav = [
    { name: `${fa.authorityShortName} Compliance`, href: "/hr/reports/zimra", icon: FileBarChart2 },
    { name: "Statutory Remittances", href: "/hr/reports/remittances", icon: Landmark },
  ];

  const groups = [{ name: "Workspace", items: hrNavigation }, { name: "Administration", items: hrSetupNav.filter(item => item.href === "/team-settings" ? can("users.view") || can("users.manage") : item.href === "/hr/operations" ? can("payroll.approve") : true) }, { name: "Reports", items: hrReportsNav }];
  const active = [...hrNavigation, ...hrSetupNav, ...hrReportsNav].filter(item => location === item.href || (item.href !== "/hr" && location.startsWith(item.href + "/"))).sort((a, b) => b.href.length - a.href.length)[0];
  const branding = (compact = false) => <Link href="/hr" aria-label="FiscalStack Payroll home" className="flex items-center gap-3 shrink-0">
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#6545df] text-white"><Layers3 size={24} /></span>
    {!compact && <span className="leading-tight"><b className="text-[23px] tracking-[-1px] text-slate-900">FiscalStack<span className="text-[#6545df]">.</span></b><small className="mt-1 block text-xs tracking-widest text-slate-500">Payroll</small></span>}
  </Link>;
  const navigation = (compact = false) => <nav aria-label="HR navigation" className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
    {groups.map(group => <section key={group.name}>
      {!compact && <h2 className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-widest text-slate-500">{group.name}</h2>}
      <div className="space-y-1">{group.items.map(item => <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} aria-label={item.name} title={compact ? item.name : undefined} aria-current={active?.href === item.href ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6545df]", compact && "justify-center", active?.href === item.href ? "bg-[#6545df] text-white" : "text-slate-600 hover:bg-[#f4efff] hover:text-[#6545df]")}>
        <item.icon size={19} className="shrink-0" />{!compact && <span>{item.name}</span>}
      </Link>)}</div>
    </section>)}
  </nav>;
  if (isHrOnly) return <div className="min-h-screen bg-[#f8f7fc] text-slate-900">
    <aside id="hr-desktop-sidebar" className={cn("fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-purple-100 bg-white md:flex", collapsed ? "w-20" : "w-64")}>
      <div className="flex h-20 shrink-0 items-center px-4 border-b border-purple-100">{branding(collapsed)}</div>
      {navigation(collapsed)}
      <button type="button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} aria-controls="hr-desktop-sidebar" className="m-3 flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-purple-100 text-[#6545df] hover:bg-purple-50">{collapsed ? <PanelLeftOpen size={20}/> : <><PanelLeftClose size={20}/><span>Collapse sidebar</span></>}</button>
    </aside>
    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}><SheetContent side="left" className="flex w-72 flex-col bg-white p-0">
      <SheetTitle className="sr-only">HR navigation</SheetTitle><SheetDescription className="sr-only">Payroll workspace navigation</SheetDescription>
      <div className="flex h-20 shrink-0 items-center px-4 border-b border-purple-100">{branding()}</div>{navigation()}
    </SheetContent></Sheet>
    <div className={cn("min-w-0", collapsed ? "md:ml-20" : "md:ml-64")}>
      <header className="sticky top-0 z-30 flex h-20 items-center gap-3 border-b border-purple-100 bg-white px-4 sm:px-6">
        <button type="button" aria-label="Open HR menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-[#6545df] hover:bg-purple-50 md:hidden"><Menu size={22}/></button>
        <div className="min-w-0 flex-1"><p className="text-xs text-slate-500">HR &amp; Payroll</p><p className="truncate text-lg font-semibold">{active?.name || "Payroll workspace"}</p></div>
        <button type="button" onClick={() => void logout()} aria-label="Sign out" className="rounded-lg p-2 text-slate-500 hover:bg-purple-50"><LogOut size={20}/></button>
      </header>
      <main className="min-w-0 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  </div>;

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
