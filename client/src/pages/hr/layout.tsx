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
  FileText,
  ShieldCheck,
  ArrowLeft,
} from "lucide-react";
import { Layout } from "@/components/layout";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup,
  SelectLabel,
} from "@/components/ui/select";

type PillarId = "overview" | "people" | "payroll" | "filings" | "reports" | "settings";
type TabItem = { name: string; href: string; icon: any };

const PILLARS: { id: PillarId; name: string; href: string; icon: any }[] = [
  { id: "overview", name: "Overview", href: "/hr", icon: PieChart },
  { id: "people", name: "People", href: "/hr/employees", icon: Users },
  { id: "payroll", name: "Payroll", href: "/hr/payroll", icon: FileSpreadsheet },
  { id: "filings", name: "Filings", href: "/hr/reports/p2", icon: Landmark },
  { id: "reports", name: "Reports", href: "/hr/reports", icon: FileBarChart2 },
  { id: "settings", name: "Settings", href: "/hr/setup", icon: Settings },
];

const SUB_TABS: Record<PillarId, TabItem[]> = {
  overview: [],
  people: [
    { name: "Directory", href: "/hr/employees", icon: Users },
    { name: "Leave", href: "/hr/leave", icon: CalendarCheck },
    { name: "Loans & Advances", href: "/hr/loans", icon: Banknote },
    { name: "Positions & Grades", href: "/hr/positions", icon: Briefcase },
  ],
  payroll: [
    { name: "Pay Runs", href: "/hr/payroll", icon: FileSpreadsheet },
  ],
  filings: [
    { name: "P2 Monthly", href: "/hr/reports/p2", icon: FileText },
    { name: "NSSA P4A", href: "/hr/reports/nssa", icon: Landmark },
    { name: "ZIMDEF", href: "/hr/reports/zimdef", icon: FileText },
    { name: "ITF16 Annual", href: "/hr/reports/itf16", icon: FileText },
    { name: "P6 Certificates", href: "/hr/reports/p6", icon: FileText },
    { name: "Remittances", href: "/hr/reports/remittances", icon: Landmark },
    { name: "Registration Gaps", href: "/hr/reports/registrations", icon: ShieldCheck },
  ],
  reports: [
    { name: "Salary Register", href: "/hr/reports", icon: FileSpreadsheet },
    { name: "Net Pay", href: "/hr/reports/net", icon: FileSpreadsheet },
    { name: "Deductions", href: "/hr/reports/deductions", icon: FileSpreadsheet },
    { name: "Tax Analysis", href: "/hr/reports/tax", icon: FileSpreadsheet },
    { name: "Employer Cost", href: "/hr/reports/cost", icon: FileSpreadsheet },
    { name: "YTD Summary", href: "/hr/reports/ytd", icon: FileSpreadsheet },
    { name: "Report Builder", href: "/hr/reports/builder", icon: FileBarChart2 },
  ],
  settings: [
    { name: "Payroll Setup", href: "/hr/setup", icon: Settings },
    { name: "Procedures & Sign-offs", href: "/hr/sop", icon: ClipboardCheck },
    { name: "Users & Roles", href: "/team-settings", icon: UserCog },
    { name: "Activity & Support", href: "/hr/operations", icon: ClipboardCheck },
  ],
};

function resolvePillar(pathname: string): PillarId {
  const path = pathname.split("?")[0];
  if (path === "/hr" || path === "/hr/") return "overview";
  if (
    path.startsWith("/hr/employees") ||
    path.startsWith("/hr/people") ||
    path.startsWith("/hr/leave") ||
    path.startsWith("/hr/loans") ||
    path.startsWith("/hr/positions")
  ) {
    return "people";
  }
  if (path.startsWith("/hr/payroll")) return "payroll";
  if (
    path === "/hr/reports/p2" ||
    path === "/hr/reports/nssa" ||
    path === "/hr/reports/zimdef" ||
    path === "/hr/reports/itf16" ||
    path === "/hr/reports/p6" ||
    path === "/hr/reports/zimra" ||
    path === "/hr/reports/remittances" ||
    path === "/hr/reports/registrations"
  ) {
    return "filings";
  }
  if (path.startsWith("/hr/reports")) return "reports";
  if (
    path.startsWith("/hr/setup") ||
    path.startsWith("/hr/settings") ||
    path.startsWith("/hr/sop") ||
    path.startsWith("/hr/operations") ||
    path.startsWith("/team-settings")
  ) {
    return "settings";
  }
  return "overview";
}

function SubTabBar({ pillar, location }: { pillar: PillarId; location: string }) {
  const cleanLoc = location.split("?")[0];
  const runMatch = cleanLoc.match(/^\/hr\/payroll\/(\d+)\/(payslips|report)/);
  if (pillar === "payroll" && runMatch) {
    const runId = runMatch[1];
    const sub = runMatch[2];
    return (
      <nav
        aria-label="Pay run navigation"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-950"
      >
        <Link
          href="/hr/payroll"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Pay Runs
        </Link>
        <span className="h-5 w-px bg-slate-200 dark:bg-slate-800" />
        <Link
          href={`/hr/payroll/${runId}/payslips`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            sub === "payslips"
              ? "bg-[#6545df] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
          )}
        >
          <FileText className="h-3.5 w-3.5" /> Run #{runId} Payslips
        </Link>
        <Link
          href={`/hr/payroll/${runId}/report`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            sub === "report"
              ? "bg-[#6545df] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
          )}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" /> Run #{runId} Register &amp; Report
        </Link>
      </nav>
    );
  }
  const tabs = SUB_TABS[pillar];
  if (!tabs.length) return null;
  const normalizedLoc = cleanLoc === "/hr/reports/zimra" ? "/hr/reports/p2" : cleanLoc;
  return (
    <nav
      aria-label={`${pillar} sections`}
      className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-950"
    >
      {tabs.map((tab) => {
        const active =
          normalizedLoc === tab.href ||
          (tab.href !== "/hr/reports" && tab.href !== "/hr/payroll" && normalizedLoc.startsWith(tab.href + "/")) ||
          (tab.href === "/hr/payroll" && normalizedLoc.startsWith("/hr/payroll"));
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active
                ? "bg-[#6545df] text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{tab.name}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function HRLayout({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();
  const activePillar = resolvePillar(location);

  if (isHrOnly) {
    return (
      <Layout headerSubtitle="HR & Payroll">
        <div className="hr-unified-scope space-y-4">
          <SubTabBar pillar={activePillar} location={location} />
          <main className="min-w-0">{children}</main>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="hr-dashboard hr-unified-scope relative flex flex-col md:flex-row gap-6 min-h-[calc(100vh-8rem)]">
        {/* Sidebar */}
        <aside className="hr-product-sidebar w-full md:w-52 shrink-0">
          {/* Mobile Navigation */}
          <div className="md:hidden sticky top-4 z-10 mb-4 bg-white/90 backdrop-blur-md rounded-2xl p-3.5 shadow-sm border border-slate-200 dark:bg-slate-950/90 dark:border-slate-800">
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-1.5">
              HR &amp; Payroll
            </h4>
            <Select
              value={PILLARS.find((p) => p.id === activePillar)?.href || "/hr"}
              onValueChange={(href) => setLocation(href)}
            >
              <SelectTrigger className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl px-3.5 font-semibold text-slate-700">
                <SelectValue placeholder="Select workspace" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>HR &amp; Payroll</SelectLabel>
                  {PILLARS.map((item) => (
                    <SelectItem key={item.id} value={item.href}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          {/* Desktop 6-Pillar Sidebar */}
          <div className="hidden md:flex sticky top-6 flex-col gap-1">
            <div className="mb-3 px-3 py-2">
              <h2 className="text-lg font-bold tracking-tight text-[#6545df]">
                HR &amp; Payroll
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">Zimbabwe Statutory Suite</p>
            </div>

            <nav className="flex flex-col gap-1 px-1">
              {PILLARS.slice(0, 5).map((item) => {
                const isActive = activePillar === item.id;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className={cn(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-all relative",
                        isActive
                          ? "bg-[#f3f0ff] text-[#6545df] dark:bg-[#6545df]/20 dark:text-[#b4a0ff] font-semibold"
                          : "text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-800",
                      )}
                    >
                      {isActive && (
                        <div className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-[#6545df] rounded-r-full" />
                      )}
                      <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-[#6545df]" : "text-muted-foreground")} />
                      {item.name}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 px-1">
              {(() => {
                const item = PILLARS[5];
                const isActive = activePillar === item.id;
                const Icon = item.icon;
                return (
                  <Link
                    href={item.href}
                    className={cn(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-all relative",
                        isActive
                          ? "bg-[#f3f0ff] text-[#6545df] dark:bg-[#6545df]/20 dark:text-[#b4a0ff] font-semibold"
                          : "text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-800",
                      )}
                    >
                      {isActive && (
                        <div className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-[#6545df] rounded-r-full" />
                      )}
                      <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-[#6545df]" : "text-muted-foreground")} />
                      {item.name}
                  </Link>
                );
              })()}
            </div>
          </div>
        </aside>

        {/* Main Workspace with Contextual Sub-Tabs */}
        <div className="flex-1 min-w-0 space-y-4">
          <SubTabBar pillar={activePillar} location={location} />
          <main className="bg-white/70 dark:bg-slate-950/70 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="p-5 md:p-7">{children}</div>
          </main>
        </div>
      </div>
    </Layout>
  );
}
