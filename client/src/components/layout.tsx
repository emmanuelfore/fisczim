import { Link, useLocation, useSearch } from "wouter";
import { financeHref, financeSections, getFinanceSection, isFinancePageActive } from "@/lib/finance-navigation";
import { getWorkspacePage, workspaceSections, type WorkspaceSection } from "@/lib/workspace-navigation";
import { useAuth } from "@/hooks/use-auth";
import { useCompanies } from "@/hooks/use-companies";
import {
  LayoutDashboard,
  LayoutGrid,
  FileText,
  ClipboardList,
  Users,
  Package,
  Settings,
  LogOut,
  Building2,
  Plus,
  Calculator,
  Briefcase,
  Coins,
  Server,
  UserCog,
  BarChart3,
  Activity,
  CreditCard,
  MonitorCheck,
  TrendingUp,
  TrendingDown,
  LineChart,
  Target,
  ShieldCheck,
  History,
  Receipt,
  Truck,
  Menu,
  Utensils,
  X,
  ArrowRightLeft,
  Factory,
  Bell,
  Search,
  Bus,
  Car,
  CalendarDays,
  Clock,
  CalendarClock,
  ClipboardCheck,
  UserRoundCheck,
  BarChart2,
  Ticket,
  Scale,
  FileSpreadsheet,
  PanelLeftClose,
  PanelLeftOpen,
  Eye,
  Construction,
  Wrench,
  Settings2,
  AlertTriangle,
  CheckSquare,
  Navigation,
  Wallet,
} from "lucide-react";
import { useBranding } from "@/hooks/use-branding";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { createContext, useCallback, useContext, useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { PageSearch } from "@/components/page-search";
import { FestiveLights } from "@/components/festive";
import { useFestiveSeason } from "@/lib/festive";
import { resolveMediaUrl } from "@/lib/media";
import { useI18n } from "@/lib/i18n";
import { BranchSwitcher } from "./branch-switcher";
import { LanguageSwitcher } from "./language-switcher";
import { DeviceStatusWidget } from "./device-status-widget";
import { usePendingGdns } from "@/hooks/use-grvs";
import { useToast } from "@/hooks/use-toast";
import {
  isBusFeatureEnabled,
  normalizeBusSettings,
} from "@shared/bus-settings";
import { isBusWorkspace, resolveWorkspaceMode } from "@shared/app-mode";
import { isFeatureModuleEnabled } from "@shared/feature-modules";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { buildUrl, api } from "@shared/routes";

type NavItem = {
  icon: any;
  label: string;
  href?: string;
  children?: {
    icon: any;
    label: string;
    href?: string;
    children?: {
      icon: any;
      label: string;
      href: string;
    }[];
  }[];
};

import { useActiveCompany } from "@/hooks/use-active-company";
import { usePermissions, usePendingApprovalsCount } from "@/hooks/use-permissions";
import { usePayrollNotifications, usePendingPayrollRuns } from "@/hooks/use-payroll-notifications";
import { isHrOnly } from "@/lib/product-scope";

function filterNavItems(items: NavItem[], canAccessPath: (href: string) => boolean): NavItem[] {
  return items
    .map((item) => {
      if (item.children) {
        const children = filterNavItems(item.children as NavItem[], canAccessPath) as NavItem["children"];
        if (!children?.length) return null;
        return { ...item, children };
      }
      if (item.href && !canAccessPath(item.href)) return null;
      return item;
    })
    .filter(Boolean) as NavItem[];
}

type LayoutHeader = {
  hideHeaderTitle?: boolean;
  headerTitle?: string;
  headerSubtitle?: string;
};

const WorkspaceLayoutContext = createContext<{
  outlet: HTMLDivElement | null;
  registerHeader: (header: LayoutHeader) => () => void;
} | null>(null);

export function WorkspaceLayoutProvider({ children }: { children: React.ReactNode }) {
  const [header, setHeader] = useState<LayoutHeader | null>(null);
  const [outlet, setOutlet] = useState<HTMLDivElement | null>(null);
  const registerHeader = useCallback((nextHeader: LayoutHeader) => {
    setHeader(nextHeader);
    return () => setHeader((current) => current === nextHeader ? null : current);
  }, []);
  const workspace = useMemo(() => ({ outlet, registerHeader }), [outlet, registerHeader]);

  return (
    <WorkspaceLayoutContext.Provider value={workspace}>
      {header && <WorkspaceShell {...header} outletRef={setOutlet} />}
      {children}
    </WorkspaceLayoutContext.Provider>
  );
}

function WorkspaceContent({ children, hideHeaderTitle, headerTitle, headerSubtitle }: LayoutHeader & {
  children: React.ReactNode;
}) {
  const { outlet, registerHeader } = useContext(WorkspaceLayoutContext)!;
  // Page content remains in its route's React tree while using the shared DOM outlet.
  useLayoutEffect(
    () => registerHeader({ hideHeaderTitle, headerTitle, headerSubtitle }),
    [registerHeader, hideHeaderTitle, headerTitle, headerSubtitle],
  );

  return outlet ? createPortal(children, outlet) : null;
}

export function Layout(props: LayoutHeader & { children: React.ReactNode }) {
  const workspace = useContext(WorkspaceLayoutContext);
  return workspace ? <WorkspaceContent {...props} /> : <WorkspaceShell {...props} />;
}

function WorkspaceShell({
  children,
  hideHeaderTitle = false,
  headerTitle,
  headerSubtitle,
  outletRef,
}: LayoutHeader & {
  children?: React.ReactNode;
  outletRef?: React.Ref<HTMLDivElement>;
}) {
  const [location, setLocation] = useLocation();
  const search = useSearch();
  const { canAccessPath, can } = usePermissions();
  const { user, logout } = useAuth();
  const { data: companies } = useCompanies(!!user, user?.id ?? null);
  const { activeCompany, activeCompanyId, setCompany } = useActiveCompany(
    !!user,
    user?.id ?? null,
  );
  const { brand, currentBrand } = useBranding();
  const fa = useFiscalAuthority();
  const { toast } = useToast();
  const { t } = useI18n();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [companySearchQuery, setCompanySearchQuery] = useState("");
  const [navOverride, setNavOverride] = useState<{ path: string; label: string | null }>();
  const [subNavOverrides, setSubNavOverrides] = useState<Record<string, boolean>>({});
  const seenPendingGdnCountRef = useRef<number | null>(null);
  const isFestive = useFestiveSeason();

  // Close mobile menu on location change
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location, search]);

  const closeMobileMenu = () => setIsMobileMenuOpen(false);


  const handleCompanyChange = (id: number) => {
    setCompany(id);
  };

  const filteredAndSortedCompanies = useMemo(() => {
    if (!companies) return [];
    let filtered = companies;
    if (companySearchQuery) {
      const q = companySearchQuery.toLowerCase();
      filtered = companies.filter((c: any) => c.name.toLowerCase().includes(q));
    }
    return [...filtered].sort((a: any, b: any) => {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateA - dateB;
    });
  }, [companies, companySearchQuery]);

  const selectedCompanyId = activeCompanyId;
  const selectedCompany = activeCompany;

  const activeRole = (activeCompany as any)?.role;
  const busSettings = normalizeBusSettings((activeCompany as any)?.busSettings);
  const appMode = resolveWorkspaceMode((activeCompany as any)?.appMode, busSettings.enabled);
  const featureSettings = (activeCompany as any)?.featureSettings || {};
  const featureContext = { appMode, busEnabled: busSettings.enabled };
  const restaurantModuleVisible = isFeatureModuleEnabled(featureSettings, "restaurant", featureContext);
  // Module visibility does not change the primary workspace. Only App Mode
  // (and the legacy bus flag) does that.
  const isBusOnlyMode = isBusWorkspace((activeCompany as any)?.appMode, busSettings.enabled);
  const busOperationsChildren = [
    ...(isBusFeatureEnabled(busSettings, "tripManagement")
      ? [{ icon: Clock, label: "Trip Scheduling", href: "/bus/trips" }]
      : []),
    ...(isBusFeatureEnabled(busSettings, "tripManagement")
      ? [{ icon: Navigation, label: "Live Tracking", href: "/bus/tracking" }]
      : []),
  ];
  const busSetupChildren = [
    ...(isBusFeatureEnabled(busSettings, "fleetManagement") ||
    isBusFeatureEnabled(busSettings, "fareMatrix")
      ? [{ icon: Bus, label: "Fleet & Routes", href: "/bus/fleet" }]
      : []),
    ...(isBusFeatureEnabled(busSettings, "conductorManagement")
      ? [{ icon: UserRoundCheck, label: "Conductors", href: "/bus/conductors" }]
      : []),
  ];
  const busReportChildren = [
    ...(isBusFeatureEnabled(busSettings, "reports")
      ? [
          {
            icon: BarChart2,
            label: "Daily Report",
            href: "/bus/reports/daily",
          },
          {
            icon: TrendingUp,
            label: "Range Report",
            href: "/bus/reports/range",
          },
          {
            icon: UserRoundCheck,
            label: "Conductor Report",
            href: "/bus/reports/conductor",
          },
          {
            icon: Wallet,
            label: "Cash-up & Reconciliation",
            href: "/bus/reports/cashup",
          },
          {
            icon: TrendingUp,
            label: "Trip Performance",
            href: "/bus/trip-performance",
          },
          {
            icon: Ticket,
            label: "Ticket Details",
            href: "/bus/tickets",
          },
        ]
      : []),
  ];
  const busSettingsChildren = [
    { icon: Settings, label: "App Mode", href: "/settings?tab=app-mode" },
    { icon: Bus, label: "Bus Module", href: "/settings?tab=bus-ticketing" },
  ];
  const roleLabel = user?.isSuperAdmin
    ? "Super Admin"
    : activeRole
      ? String(activeRole).charAt(0).toUpperCase() + String(activeRole).slice(1)
      : "User";
  const isSystemAdmin = Boolean((user as any)?.canAccessRestricted);
  const workspaceSidebar = (section: WorkspaceSection, icon: NavItem["icon"]) => {
    const { label, pages } = workspaceSections[section];
    const landing = pages.find(([, href]) => canAccessPath(href));
    return landing ? [{ icon, label, href: landing[1] }] : [];
  };
  const posNavItems: NavItem[] = [
    { icon: LayoutDashboard, label: "Dashboard", href: "/dashboard" },
    {
      icon: MonitorCheck,
      label: "Sales",
      children: [
        { icon: MonitorCheck, label: "POS Terminal", href: "/pos" },
        ...workspaceSidebar("orders", FileText),
        ...workspaceSidebar("invoices", Receipt),
        { icon: ClipboardList, label: "Quotations", href: "/quotations" },
        { icon: Users, label: "Customers", href: "/customers" },
        ...workspaceSidebar("salesReports", BarChart3),
      ],
    },
    ...(isFeatureModuleEnabled(featureSettings, "procurement") ? [{
      icon: ClipboardList,
      label: "Procurement",
      children: [
        { icon: ClipboardList, label: "Purchase Requisitions", href: "/inventory/procurement-requisitions" },
        { icon: ClipboardList, label: "Purchase Orders", href: "/inventory/purchase-orders" },
        ...workspaceSidebar("receiving", ClipboardCheck),
        { icon: Truck, label: "Suppliers", href: "/suppliers" },
      ],
    }] : []),
    ...(isFeatureModuleEnabled(featureSettings, "freight") ? [{
      icon: Truck,
      label: "Freight & Logistics",
      children: [
        { icon: LayoutDashboard, label: "Dashboard", href: "/freight" },
        { icon: Truck, label: "Freight Forwarders", href: "/freight/forwarders" },
        { icon: Package, label: "Consignments", href: "/freight/consignments" },
        { icon: CheckSquare, label: "Receiving", href: "/freight/receiving" },
        { icon: BarChart3, label: "Reports", href: "/freight/reports" },
      ],
    }] : []),
    ...(isFeatureModuleEnabled(featureSettings, "crm") ? [{
      icon: UserRoundCheck,
      label: "CRM",
      children: [
        { icon: CalendarClock, label: "Enquiries & Follow-ups", href: "/crm" },
        { icon: Users, label: "Customers", href: "/customers" },
        { icon: Wallet, label: "Commissions & Penalties", href: "/crm/commissions" },
      ],
    }] : []),
    ...(isFeatureModuleEnabled(featureSettings, "inventory") ? [{
      icon: Package,
      label: "Inventory",
      children: [
        ...workspaceSidebar("products", Package),
        ...workspaceSidebar("movements", ArrowRightLeft),
        ...workspaceSidebar("counts", ClipboardCheck),
        ...workspaceSidebar("inventoryReports", LineChart),
      ],
    }] : []),
    ...(isFeatureModuleEnabled(featureSettings, "manufacturing") ? [{
      icon: Factory,
      label: "Manufacturing",
      children: [
        { icon: LayoutDashboard, label: "Overview", href: "/manufacturing" },
        { icon: Wrench, label: "Production Runs", href: "/manufacturing/production-runs" },
        { icon: TrendingUp, label: "Materials Planning (MRP)", href: "/manufacturing/mrp" },
        ...workspaceSidebar("manufacturingSetup", Construction),
        ...workspaceSidebar("manufacturingReports", BarChart3),
        ...workspaceSidebar("quickProduction", Factory),
      ],
    }] : []),
    ...(isFeatureModuleEnabled(featureSettings, "finance") ? [{
      icon: Calculator,
      label: "Finance",
      children: financeSections.flatMap((section) => {
        if (section.id === "assets" && !isFeatureModuleEnabled(featureSettings, "fixedAssets")) return [];
        const landing = section.pages.find(([, href]) => canAccessPath(href) && (href !== "/settings?tab=accounting" || can("settings.accounting")));
        return landing ? [{ icon: section.icon, label: section.label, href: financeHref(section.id, landing[1]) }] : [];
      }),
    }] : []),
    ...(isFeatureModuleEnabled(featureSettings, "hr") ? [{
      icon: Briefcase,
      label: "HR & Payroll",
      href: "/hr",
    }] : []),
    ...(isFeatureModuleEnabled(featureSettings, "tax") ? [{
      icon: ShieldCheck,
      label: "Tax & Compliance",
      children: [
        { icon: Server, label: `${fa.deviceLabel} Settings`, href: "/settings?tab=zimra" },
        { icon: ShieldCheck, label: "Tax Configuration", href: "/tax-config" },
        { icon: ClipboardList, label: "Transaction Logs", href: "/zimra-logs" },
        { icon: Server, label: "FiscalBridge Online", href: "/fiscal-bridge" },
        { icon: FileText, label: `Tax & ${fa.authorityShortName} Report`, href: "/reports/tax" },
        { icon: Coins, label: "VAT Returns", href: "/accounting/reports/vat-return" },
        { icon: History, label: "Posting Audit Trail", href: "/accounting/audit-trail" },
      ],
    }] : []),
    ...((isFeatureModuleEnabled(featureSettings, "vehicles") || restaurantModuleVisible)
      ? [{
          icon: LayoutGrid,
          label: "Industry Apps",
          children: [
            ...(isFeatureModuleEnabled(featureSettings, "vehicles") ? [
              { icon: Car, label: "Vehicle Imports", href: "/vehicles" },
              { icon: FileText, label: "Vehicle Agreements", href: "/vehicles/agreements" },
              { icon: Calculator, label: "Vehicle Costing", href: "/vehicles/costing" },
              { icon: TrendingUp, label: "Vehicle Profitability", href: "/vehicles/profitability" },
              { icon: FileText, label: "Vehicle Statements", href: "/vehicles/statements" },
            ] : []),
            ...(restaurantModuleVisible ? [
              { icon: Utensils, label: "Restaurant Orders", href: "/restaurant/orders" },
              { icon: MonitorCheck, label: "Kitchen Display", href: "/restaurant/kds" },
              { icon: Building2, label: "Floor Plan", href: "/restaurant/layout" },
            ] : []),
          ],
        }]
      : []),
    {
      icon: Settings,
      label: "Administration",
      children: [
        { icon: BarChart3, label: "Reports Hub", href: "/reports" },
        {
          icon: ClipboardCheck,
          label: "Approvals",
          href: "/approvals",
        },
        {
          icon: UserCog,
          label: "User Management",
          href: "/team-settings",
        },
        ...(canAccessPath("/api-logs") || canAccessPath("/jobs") ? [{
          icon: Activity,
          label: "Technical Administration",
          href: canAccessPath("/api-logs") ? "/api-logs" : "/jobs",
        }] : []),
        {
          icon: Settings,
          label: "General Settings",
          href: "/settings",
        },
        {
          icon: History,
          label: "Audit Logs",
          href: "/audit-logs",
        },
        ...(isSystemAdmin
          ? [
              {
                icon: Eye,
                label: "Super Admin Visibility",
                href: "/system/mx-3f7a",
              },
            ]
          : []),
      ],
    },
  ];

  const restaurantNavItems: NavItem[] = [
    { icon: LayoutDashboard, label: "Dashboard", href: "/dashboard" },
    { icon: MonitorCheck, label: "Restaurant POS", href: "/pos" },
    ...(restaurantModuleVisible
      ? [{
          icon: Utensils,
          label: "Restaurant",
          children: [
            {
              icon: LayoutDashboard,
              label: "Live Orders",
              href: "/restaurant/orders",
            },
            {
              icon: MonitorCheck,
              label: "Kitchen Display",
              href: "/restaurant/kds",
            },
            { icon: Building2, label: "Floor Plan", href: "/restaurant/layout" },
          ],
        }]
      : []),
    ...(isFeatureModuleEnabled(featureSettings, "inventory")
      ? [{ icon: Package, label: "Menu Items", href: "/products" }]
      : []),
    ...(isFeatureModuleEnabled(featureSettings, "procurement")
      ? [{ icon: Truck, label: "Suppliers", href: "/suppliers" }]
      : []),
    ...(isFeatureModuleEnabled(featureSettings, "crm")
      ? [{ icon: Users, label: "Customers", href: "/customers" }]
      : []),
    ...(isFeatureModuleEnabled(featureSettings, "finance")
      ? [{
          icon: BarChart3,
          label: "Reports",
          children: [
            { icon: LayoutDashboard, label: "Sales Dashboard", href: "/sales-reports" },
            { icon: LayoutDashboard, label: "Reports Dashboard", href: "/reports" },
            { icon: Receipt, label: "Daily Sales", href: "/reports/daily" },
            { icon: ShieldCheck, label: `Tax & ${fa.authorityShortName} Report`, href: "/reports/tax" },
          ],
        }]
      : []),
    { icon: UserCog, label: "User Management", href: "/team-settings" },
    { icon: Settings, label: "Settings", href: "/settings?tab=app-mode" },
  ];

  const busNavItems: NavItem[] = [
    { icon: LayoutDashboard, label: "Bus Dashboard", href: "/bus/dashboard" },
    ...(busOperationsChildren.length > 0
      ? [
          {
            icon: CalendarDays,
            label: "Operations",
            children: busOperationsChildren,
          },
        ]
      : []),
    ...(busSetupChildren.length > 0
      ? [
          {
            icon: ClipboardCheck,
            label: "Setup",
            children: busSetupChildren,
          },
        ]
      : []),
    ...(busReportChildren.length > 0
      ? [
          {
            icon: BarChart3,
            label: "Reports",
            children: busReportChildren,
          },
        ]
      : []),
    { icon: UserCog, label: "User Management", href: "/team-settings" },
    { icon: Settings, label: "Bus Settings", children: busSettingsChildren },
  ];

  const hrOnlyNavItems: NavItem[] = [
    { icon: Briefcase, label: "Overview", href: "/hr" },
    {
      icon: FileSpreadsheet,
      label: "Payroll",
      children: [
        { icon: FileSpreadsheet, label: "Payroll Processing", href: "/hr/payroll" },

      ],
    },
    { icon: Users, label: "Staff", href: "/hr/employees" },
    ...(isHrOnly ? [{icon:Users,label:"Employee records",href:"/hr/people"}] : []),
    { icon: ClipboardCheck, label: "Staff registration", href: "/hr/employees/registration" },
    { icon: Settings, label: "Settings", href: "/hr/settings" },
    {
      icon: Users,
      label: "People",
      children: [
        { icon: Target, label: "Positions & Vacancies", href: "/hr/positions" },
        { icon: CalendarDays, label: "Leave", href: "/hr/leave" },
        { icon: CreditCard, label: "Loans & Advances", href: "/hr/loans" },
        { icon: ClipboardCheck, label: "Procedures & Sign-offs", href: "/hr/sop" },
      ],
    },
    { icon: BarChart3, label: "Reports", children: [
      { icon: FileSpreadsheet, label: "Salary register", href: "/hr/reports" },
      { icon: FileSpreadsheet, label: "Net pay schedule", href: "/hr/reports/net" },
      { icon: FileSpreadsheet, label: "Deductions register", href: "/hr/reports/deductions" },
      { icon: FileSpreadsheet, label: "Tax analysis", href: "/hr/reports/tax" },
      { icon: FileSpreadsheet, label: "Employer cost", href: "/hr/reports/cost" },
      { icon: FileSpreadsheet, label: "Year-to-date summary", href: "/hr/reports/ytd" },
      { icon: FileSpreadsheet, label: "NSSA contributions", href: "/hr/reports/nssa" },
      { icon: FileSpreadsheet, label: "Employee registration gaps", href: "/hr/reports/registrations" },
      { icon: FileText, label: "P2 monthly return", href: "/hr/reports/p2" },
      { icon: FileText, label: "ITF16 annual return", href: "/hr/reports/itf16" },
      { icon: FileText, label: "P6 certificates", href: "/hr/reports/p6" },
      { icon: FileText, label: "ZIMDEF and standards levy", href: "/hr/reports/zimdef" },
      { icon: FileSpreadsheet, label: "Remittances", href: "/hr/reports/remittances" },
      { icon: FileSpreadsheet, label: "Report builder", href: "/hr/reports/builder" },
    ] },
    { icon: Settings, label: "Payroll Setup", href: "/hr/setup" },
    { icon: UserCog, label: "User Management", href: "/team-settings" },
    ...(can("payroll.approve") ? [{ icon: ClipboardCheck, label: "Activity & Support", href: "/hr/operations" }] : []),
  ];

  const allNavItems: NavItem[] = isHrOnly
    ? hrOnlyNavItems
    : isBusOnlyMode
      ? busNavItems
      : appMode === "restaurant"
        ? restaurantNavItems
        : posNavItems;

  const { data: pendingApprovalCount = 0 } = usePendingApprovalsCount();
  const isCashier = !user?.isSuperAdmin && activeRole === "cashier";
  const { data: pendingGdns = [] } = usePendingGdns(
    isCashier ? 0 : selectedCompanyId || 0,
  );
  const pendingGdnCount = pendingGdns.length;

  const { data: stockAlerts = [] } = useQuery<any[]>({
    queryKey: [api.reports.stockAlerts.path, selectedCompanyId],
    queryFn: async () => {
      if (!selectedCompanyId) return [];
      const res = await apiFetch(
        buildUrl(api.reports.stockAlerts.path, { companyId: selectedCompanyId }),
      );
      if (!res.ok) return [];
      return await res.json();
    },
    enabled: !!selectedCompanyId,
  });

  const lowStockCount = stockAlerts.filter(
    (x: any) => Number(x?.stockLevel || 0) <= Number(x?.lowStockThreshold || 0),
  ).length;

  const { data: pendingPayrollRuns } = usePendingPayrollRuns();
  const { items: payrollNotifications, unreadCount: payrollUnreadCount, markAllRead: markAllPayrollRead } = usePayrollNotifications();
  const payrollCount = Number(pendingPayrollRuns?.count || 0);

  const totalNotifications = pendingGdnCount + lowStockCount + payrollCount;

  useEffect(() => {
    if (isCashier) return;
    if (seenPendingGdnCountRef.current === null) {
      seenPendingGdnCountRef.current = pendingGdnCount;
      return;
    }
    if (pendingGdnCount > seenPendingGdnCountRef.current) {
      toast({
        title: t("Pending GDN requires verification"),
        description: `${pendingGdnCount} ${t("GDN")} ${t("waiting for admin confirmation.")}`,
      });
    }
    seenPendingGdnCountRef.current = pendingGdnCount;
  }, [isCashier, pendingGdnCount, toast]);

  const navItems = isCashier
    ? [
        {
          icon: MonitorCheck,
          label: "POS Terminal",
          href: "/pos",
        },
        {
          icon: Receipt,
          label: "My Sales History",
          href: "/pos/my-sales",
        },
      ]
    : filterNavItems(allNavItems, canAccessPath);

  const immersiveRoutes = ["/pos", "/restaurant/kds", "/order-status"];
  const isImmersiveRoute = immersiveRoutes.some((route) =>
    location.startsWith(route),
  );
  const pageMeta = useMemo(() => {
    if (location.startsWith("/dashboard"))
      return {
        title: "Dashboard",
        subtitle: "Review business performance, alerts, and daily activity.",
      };
    if (location.startsWith("/invoices/new"))
      return {
        title: "Create Invoice",
        subtitle: "Prepare, validate, and fiscalise a customer invoice.",
      };
    if (location.startsWith("/invoice-templates"))
      return {
        title: "Invoice Templates",
        subtitle:
          "Design branded invoice layouts and set your default template.",
      };
    if (location.match(/^\/invoices\/\d+/))
      return {
        title: "Invoice Details",
        subtitle: "Review, print, fiscalise, and manage invoice payments.",
      };
    if (location.startsWith("/invoices"))
      return {
        title: "Invoices",
        subtitle: "Manage, track, and fiscalise customer invoices.",
      };
    if (location.startsWith("/quotations/new"))
      return {
        title: "Create Quotation",
        subtitle: "Prepare a customer quotation before invoicing.",
      };
    if (location.startsWith("/quotations"))
      return {
        title: "Quotations",
        subtitle: "Create, manage, and convert customer quotations.",
      };
    if (location.startsWith("/recurring"))
      return {
        title: "Recurring Invoices",
        subtitle: "Manage scheduled billing and repeat invoices.",
      };
    if (location.startsWith("/payments/") && location.includes("/preview"))
      return {
        title: "Payment Receipt Preview",
        subtitle: "Preview, print, and download a customer payment receipt.",
      };
    if (location.startsWith("/payments-received"))
      return {
        title: "Payments Received",
        subtitle: "Track customer payments and invoice balances.",
      };
    if (location.startsWith("/customers/"))
      return {
        title: "Customer Details",
        subtitle: "Review customer history, invoices, and statements.",
      };
    if (location.startsWith("/customers"))
      return {
        title: "Customers",
        subtitle: "Manage your client base and customer records.",
      };
    if (location.startsWith("/suppliers"))
      return {
        title: "Suppliers",
        subtitle: "Manage supplier records and procurement contacts.",
      };
    if (location.startsWith("/products/bulk-adjust"))
      return {
        title: "Bulk Price Adjustment",
        subtitle: "Review and apply price changes across product groups.",
      };
    if (location.startsWith("/products"))
      return {
        title: "Products & Services",
        subtitle: "Manage inventory items, services, pricing, tax, and stock controls.",
      };
    if (location.startsWith("/serial-tracking"))
      return {
        title: "Serial & Warranty Items",
        subtitle:
          "Manage serialized products, warranties, lay-bys, and compatibility notes.",
      };
    if (location.startsWith("/services"))
      return {
        title: "Products & Services",
        subtitle: "Manage service offerings for invoices and sales.",
      };
    if (location.startsWith("/inventory/adjustments/report"))
      return {
        title: "Past Stock Adjustments",
        subtitle: "Review committed stock adjustment history and reasons.",
      };
    if (location.startsWith("/inventory/adjustments"))
      return {
        title: "Stock Adjustments",
        subtitle: "Record corrections, shrinkage, damage, and stock movements.",
      };
    if (location.startsWith("/inventory/production"))
      return {
        title: "Production",
        subtitle: "Convert raw materials into finished stock.",
      };
    if (location.startsWith("/inventory/stock-counts"))
      return {
        title: "Stock Counts",
        subtitle: "Run and review physical inventory counts.",
      };
    if (location.startsWith("/inventory/bulk-adjust"))
      return {
        title: "Bulk Adjustment",
        subtitle: "Apply inventory changes across multiple products.",
      };
    if (location.startsWith("/inventory/stock-take"))
      return {
        title: "Stock Take",
        subtitle: "Count inventory and reconcile stock positions.",
      };
    if (location.startsWith("/inventory/procurement-requisitions"))
      return {
        title: "Purchase Requisitions",
        subtitle:
          "Raise requests, compare supplier quotes and convert the selected quote into a purchase order.",
      };
    if (location.startsWith("/inventory/purchase-orders"))
      return {
        title: "Purchase Orders",
        subtitle:
          "Create and track supplier purchase orders before goods are received.",
      };
    if (location.startsWith("/inventory/purchase-returns"))
      return {
        title: "Purchase Returns",
        subtitle: "Manage and track returns to suppliers.",
      };
    if (location.startsWith("/inventory/account"))
      return {
        title: "Goods Received",
        subtitle: "Track received goods and inventory account movements.",
      };
    if (location.startsWith("/inventory/grvs"))
      return {
        title: "Goods Received Voucher",
        subtitle: "Review received goods and supplier delivery details.",
      };
    if (location.startsWith("/inventory/locations"))
      return {
        title: "Inventory Locations",
        subtitle: "Manage warehouses, branch stores, shop floors, and delivery vans. Stock is tracked per location.",
      };
    if (location.startsWith("/inventory"))
      return {
        title: "Stock Ledger",
        subtitle: "Review inventory transactions and stock movement history.",
      };
    if (location.startsWith("/supplier-credit-notes"))
      return {
        title: "Supplier Credit Notes",
        subtitle: "Manage and track accounts payable credit notes from suppliers.",
      };
    if (location.startsWith("/expenses"))
      return {
        title: "Expenses",
        subtitle: "Track operating expenses and business costs.",
      };
    if (location.startsWith("/hr/payroll"))
      return {
        title: "Payroll Processing",
        subtitle: "Run payroll and manage payslips.",
      };
    if (location.startsWith("/hr/employees"))
      return {
        title: "Employees",
        subtitle: "Manage staff directory and contracts.",
      };
    if (location.startsWith("/hr/positions"))
      return {
        title: "Positions & Vacancies",
        subtitle: "Approved headcount, seats filled and the cost of what is still open.",
      };
    if (location.startsWith("/hr/sop"))
      return {
        title: "Procedures & Sign-offs",
        subtitle: "Standard operating procedures and who has read and signed each version.",
      };
    if (location.startsWith("/hr/leave"))
      return {
        title: "Leave Management",
        subtitle: "Track and approve employee leave requests.",
      };
    if (location.startsWith("/hr/loans"))
      return {
        title: "Loans & Advances",
        subtitle: "Manage employee loans and repayments.",
      };
    if (isHrOnly && location === "/hr/settings") return {title:"Settings",subtitle:"Employer details, employee numbers, approvals and delivery."};
    if (location.startsWith("/hr/setup"))
      return {
        title: isHrOnly ? "Payroll Setup" : "HR Setup",
        subtitle: isHrOnly ? "Configure pay, statutory rules and delivery." : "Configure statutory settings, taxes, and pay grades.",
      };
    if (location.startsWith("/hr/reports"))
      return {
        title: isHrOnly ? "Payroll Reports" : "HR Reports",
        subtitle: isHrOnly ? "Salary, deductions, employer costs and statutory returns." : `Generate ${fa.authorityShortName} and HR compliance reports.`,
      };
    if (location.startsWith("/hr"))
      return {
        title: isHrOnly ? "Payroll Overview" : "HR Dashboard",
        subtitle: isHrOnly ? "People, pay runs and reporting." : "Overview of your HR & Payroll metrics.",
      };
    if (location.startsWith("/tax-config"))
      return {
        title: "Tax Configuration",
        subtitle: `Manage ${fa.authorityShortName} fiscalisation and tax categories.`,
      };
    if (location.startsWith("/pos-settings"))
      return {
        title: "POS Configuration",
        subtitle: "Configure tills, printing, receipts, and sales controls.",
      };
    if (location.startsWith("/settings")) {
      if (search.includes("tab=zimra"))
        return {
          title: fa.deviceLabel,
          subtitle:
            "Configure fiscal device credentials and FDMS connectivity.",
        };
      if (search.includes("tab=team"))
        return {
          title: "Team Management",
          subtitle: "Manage users, roles, and business access.",
        };
      if (search.includes("tab=roles"))
        return {
          title: "Role Management",
          subtitle: "Define custom roles and permissions.",
        };
      if (search.includes("tab=approval-policies"))
        return {
          title: "Approval Policies",
          subtitle: "Configure which actions need approval.",
        };
      if (search.includes("tab=partnerships"))
        return {
          title: "Partnerships",
          subtitle: "Manage co-branded partners, logos, and revenue share rules.",
        };
      if (search.includes("tab=branches"))
        return {
          title: "Branch Setup",
          subtitle: "Manage physical locations and fiscal endpoints.",
        };
      if (search.includes("tab=cost-centers"))
        return {
          title: "Cost Center Setup",
          subtitle: "Manage cost centers used for budgeting and accounting dimensions.",
        };
      if (search.includes("tab=accounting"))
        return {
          title: "System Postings",
          subtitle:
            "Configure the default accounts used by automatic transactions.",
        };
      if (search.includes("tab=pos"))
        return {
          title: "POS Configuration",
          subtitle: "Configure tills, printing, and point-of-sale preferences.",
        };
      if (search.includes("tab=currencies"))
        return {
          title: "Currencies",
          subtitle: "Manage currency settings and exchange rates.",
        };
      return {
        title: "Settings",
        subtitle:
          "Manage company profile, security, compliance, and system preferences.",
      };
    }
    if (location.startsWith("/currencies"))
      return {
        title: "Currencies",
        subtitle: "Manage currency settings and exchange rates.",
      };
    if (location.startsWith("/team-settings"))
      return {
        title: "Team Management",
        subtitle: "Manage users, roles, and business access.",
      };
    if (location.startsWith("/approvals"))
      return {
        title: pendingApprovalCount > 0 ? `Approvals (${pendingApprovalCount})` : "Approvals",
        subtitle: "Review and approve sensitive business actions.",
      };
    if (location.startsWith("/reports/partnership-sales"))
      return {
        title: "Partnership Sales",
        subtitle: "Review co-branded sales and revenue splits.",
      };
    if (location.startsWith("/superadmin-visibility"))
      return {
        title: "Super Admin Visibility",
        subtitle: "Control which companies other superadmins can access.",
      };
    if (location.startsWith("/subscription"))
      return {
        title: "Subscription & Licensing",
        subtitle: `Manage hardware bindings for ${fa.authorityShortName} production access.`,
      };
    if (location.startsWith("/profile"))
      return {
        title: "User Profile",
        subtitle: "Manage your account, security, and preferences.",
      };
    if (location.startsWith("/zimra-logs"))
      return {
        title: "Transaction Logs",
        subtitle: "Review FDMS communication and fiscal submission history.",
      };
    if (location.startsWith("/jobs"))
      return {
        title: "Scheduled Jobs",
        subtitle: "Background schedules and their run outcomes.",
      };
    if (location.startsWith("/api-logs"))
      return {
        title: "API Logs",
        subtitle: "Incoming API requests and responses.",
      };
    if (location.startsWith("/zimra-settings"))
      return {
        title: fa.settingsLabel,
        subtitle: `Manage fiscal device and ${fa.authorityShortName} configuration.`,
      };
    if (location.startsWith("/fdms-test"))
      return {
        title: "FDMS Test",
        subtitle: "Test fiscal device connectivity and FDMS responses.",
      };
    if (location.startsWith("/accounting/coa"))
      return {
        title: "Chart of Accounts",
        subtitle: "Manage your business accounts and financial structure.",
      };
    if (location.startsWith("/accounting/dashboard"))
      return {
        title: "Accounting Dashboard",
        subtitle:
          "Review accounting position, period status, allocations, and alerts.",
      };
    if (location.startsWith("/accounting/opening-balances"))
      return {
        title: "Opening Balances",
        subtitle:
          "Post and lock migration balances from a previous accounting system.",
      };
    if (location.startsWith("/accounting/audit-trail"))
      return {
        title: "Posting Audit Trail",
        subtitle:
          "Review journal source documents, debit and credit lines, actors, and reversals.",
      };
    if (location.startsWith("/accounting/allocations"))
      return {
        title: "Payment Allocation",
        subtitle: "Allocate receipts and payments across invoices and bills.",
      };
    if (location.startsWith("/accounting/ledger/"))
      return {
        title: "Account Ledger",
        subtitle:
          "Drill into the transaction history for an individual account.",
      };
    if (location.startsWith("/manufacturing/production-runs"))
      return {
        title: "Production Runs",
        subtitle: "Plan, execute, and review manufacturing production orders.",
      };
    if (location.startsWith("/manufacturing/mrp"))
      return {
        title: "Materials Planning (MRP)",
        subtitle: "Forecast material requirements and manage shortages.",
      };
    if (location.startsWith("/manufacturing/bom"))
      return {
        title: "Bills of Materials",
        subtitle: "Manage product recipes and component structures.",
      };
    if (location.startsWith("/manufacturing/work-centers"))
      return {
        title: "Work Centers",
        subtitle: "Configure production lines, capacity, and hourly rates.",
      };
    if (location.startsWith("/manufacturing/routings"))
      return {
        title: "Routings",
        subtitle: "Define manufacturing operations and sequences.",
      };
    if (location.startsWith("/manufacturing/standard-costs"))
      return {
        title: "Standard Costs",
        subtitle: "Track baseline material, labor, and overhead costs.",
      };
    if (location.startsWith("/manufacturing/reports"))
      return {
        title: "Manufacturing Reports",
        subtitle: "Analyze production output, cost variances, and WIP.",
      };
    if (location.startsWith("/manufacturing"))
      return {
        title: "Manufacturing",
        subtitle: "Monitor production runs, BOMs, MRP, and manufacturing costs.",
      };
    if (location.startsWith("/accounting/cashbook"))
      return {
        title: "Cashbook",
        subtitle: "Record and review cash and bank movements.",
      };
    if (location.startsWith("/accounting/reconciliation"))
      return {
        title: "Bank Reconciliation",
        subtitle: "Match bank statement lines to ledger transactions.",
      };
    if (location.startsWith("/accounting/fixed-assets/depreciation"))
      return {
        title: "Depreciation Records",
        subtitle: "Review automatic and manual asset depreciation history.",
      };
    if (location.startsWith("/accounting/fixed-assets"))
      return {
        title: "Fixed Assets",
        subtitle: "Manage PPE, depreciation, and asset registers.",
      };
    if (location.startsWith("/accounting/periods"))
      return {
        title: "Open / Close Financial Periods",
        subtitle:
          "Create periods, close periods, reopen periods, and run year-end close.",
      };
    if (location.startsWith("/accounting/journal"))
      return {
        title: "General Journal",
        subtitle: "Review and record manual journal entries and transactions.",
      };
    if (location.startsWith("/accounting/reports/trial-balance"))
      return {
        title: "Trial Balance",
        subtitle: "Review unadjusted account balances as of a specific date.",
      };
    if (location.startsWith("/accounting/reports/ledger"))
      return {
        title: "General Ledger",
        subtitle: "Review detailed transaction history for specific accounts.",
      };
    if (location.startsWith("/accounting/reports/balance-sheet"))
      return {
        title: "Balance Sheet",
        subtitle: "Review assets, liabilities, and equity.",
      };
    if (location.startsWith("/accounting/reports/cash-flow"))
      return {
        title: "Cash Flow Statement",
        subtitle: "Review operating, investing, and financing cash movement.",
      };
    if (location.startsWith("/accounting/reports/financial"))
      return {
        title: "Financial Statements",
        subtitle: "Review profit or loss, financial position, and cash flows.",
      };
    if (location.startsWith("/accounting/reports/aging"))
      return {
        title: "Aging Reports",
        subtitle: "Review receivables and payables aging.",
      };
    if (location.startsWith("/accounting/debtors/"))
      return {
        title: "Debtor Analysis",
        subtitle: "Review customer liquidity, balances, and payment behavior.",
      };
    if (location.startsWith("/accounting/creditors/"))
      return {
        title: "Creditor Analysis",
        subtitle: "Review supplier liabilities, balances, and payment behavior.",
      };
    if (location.startsWith("/accounting/accounts-receivable"))
      return {
        title: "Accounts Receivable",
        subtitle:
          "Review debtors, outstanding balances, and receivables aging.",
      };
    if (location.startsWith("/accounting/accounts-payable"))
      return {
        title: "Accounts Payable",
        subtitle: "Review creditors, supplier balances, and payables aging.",
      };
    if (location.startsWith("/accounting/reports/vat-return"))
      return {
        title: "VAT Returns",
        subtitle: "Review output VAT, input VAT, and net VAT payable.",
      };
    if (location.startsWith("/accounting/reports/cost-centers"))
      return {
        title: "Cost Centers",
        subtitle: "Review income and expense performance by center.",
      };
    if (location.startsWith("/supplier-invoices"))
      return {
        title: "Supplier Bills",
        subtitle: "Manage supplier invoices, payables, and payments.",
      };
    if (location.startsWith("/reports/financial"))
      return {
        title: "Profit & Loss",
        subtitle: "Review revenue, expenses, and profitability.",
      };
    if (location.startsWith("/sales-reports"))
      return {
        title: "Sales Reports",
        subtitle: "Analyse sales performance, customers, items and order activity.",
      };
    if (location.startsWith("/reports/daily"))
      return {
        title: "Daily Sales",
        subtitle: "Review daily sales and fiscal activity.",
      };
    if (location.startsWith("/reports/inventory"))
      return {
        title: "Stock Reports",
        subtitle: "Analyse inventory movement, valuation, and stock health.",
      };
    if (location.startsWith("/reports/branches"))
      return {
        title: "Branch Performance",
        subtitle: "Compare branch sales, stock, transfers, and operations.",
      };
    if (location.startsWith("/reports/tax"))
      return {
        title: `Tax & ${fa.authorityShortName} Reports`,
        subtitle: "Review fiscal, tax, and compliance reporting.",
      };
    if (location.startsWith("/reports/customer-statements"))
      return {
        title: "Customer Statements",
        subtitle: "Generate and review customer account statements.",
      };
    if (location.startsWith("/reports/supplier-statements"))
      return {
        title: "Supplier Statements",
        subtitle: "Generate and review supplier account statements.",
      };
    if (location.startsWith("/reports/cash-collection"))
      return {
        title: "Cash Collection",
        subtitle: "Track cash collection and payment activity.",
      };
    if (location.startsWith("/reports/pos"))
      return {
        title: "POS Reports",
        subtitle: "Review point-of-sale performance and cashier activity.",
      };
    if (location.startsWith("/reports"))
      return {
        title: "Reports",
        subtitle:
          "Analyse sales, customers, taxes, inventory, and financial performance.",
      };
    if (location.startsWith("/bus/dashboard"))
      return {
        title: "Bus Dashboard",
        subtitle: "Review ticketing activity, dispatch, and cash position.",
      };
    if (location.startsWith("/bus/conductors"))
      return {
        title: "Bus Conductors",
        subtitle: "Manage conductor mobile access.",
      };
    if (location.startsWith("/bus/reports"))
      return {
        title: "Bus Reports",
        subtitle: "Review ticket revenue and conductor performance.",
      };
    if (location.startsWith("/bus/trip-performance"))
      return {
        title: "Trip Performance",
        subtitle: "Trip-level dispatch and revenue across the selected period.",
      };
    if (location.startsWith("/bus/tickets"))
      return {
        title: "Ticket Details",
        subtitle: "Every ticket issued across the selected period.",
      };
    if (location.startsWith("/bus/trips"))
      return { title: "Bus Trips", subtitle: "Dispatch and review bus trips." };
    if (location.startsWith("/bus/fleet"))
      return {
        title: "Bus Fleet",
        subtitle: "Manage buses, routes, and fares.",
      };
    if (location.startsWith("/restaurant/orders"))
      return {
        title: "Live Orders",
        subtitle: "Monitor restaurant orders and service flow.",
      };
    if (location.startsWith("/restaurant/kds"))
      return {
        title: "Kitchen Display",
        subtitle: "Manage kitchen order preparation and fulfilment.",
      };
    if (location.startsWith("/restaurant/layout"))
      return {
        title: "Floor Plan",
        subtitle: "Manage restaurant tables and layout.",
      };
    if (location.startsWith("/pos/my-sales"))
      return {
        title: "My Sales History",
        subtitle: "Review your recent POS sales and receipts.",
      };
    if (location.startsWith("/pos/all-sales"))
      return {
        title: "Recent Sales",
        subtitle: "Review recent POS transactions and receipt activity.",
      };
    if (location.startsWith("/pos"))
      return {
        title: "POS Terminal",
        subtitle: "Process sales, payments, and fiscal receipts.",
      };
    if (location.startsWith("/vehicles/costing"))
      return {
        title: "Vehicle Costing",
        subtitle: "Full landed cost per vehicle with category totals.",
      };
    if (location.startsWith("/vehicles/profitability"))
      return {
        title: "Vehicle Profitability",
        subtitle: "Compare purchase price, landed cost and selling price per vehicle.",
      };
    if (location.startsWith("/vehicles/statements"))
      return {
        title: "Customer Statements",
        subtitle: "Download account statements for vehicle customers.",
      };
    if (location.startsWith("/vehicles"))
      return {
        title: "Vehicles",
        subtitle: "Manage imported vehicles, sales, costs and customer balances.",
      };
    return {
      title: "Dashboard",
      subtitle: "Review business performance, alerts, and daily activity.",
    };
  }, [location, search, pendingApprovalCount]);
  const pageTitle = headerTitle ? t(headerTitle) : t(pageMeta.title);
  const pageSubtitle =
    headerSubtitle !== undefined ? t(headerSubtitle) : t(pageMeta.subtitle);

  const currentPathWithSearch = search ? `${location}?${search}` : location;
  const financeSection = !isCashier && !isHrOnly && !isBusOnlyMode && appMode !== "restaurant" && isFeatureModuleEnabled(featureSettings, "finance")
    ? getFinanceSection(location, search)
    : undefined;
  const standardWorkspace = !isCashier && allNavItems === posNavItems;
  const matchedWorkspacePage = getWorkspacePage(location);
  const workspacePage = !financeSection && (standardWorkspace || matchedWorkspacePage?.section === "inventoryReports") ? matchedWorkspacePage : undefined;
  const workspaceTabs = workspacePage && (workspacePage.section === "inventoryReports" || navItems.some((item) =>
    item.children?.some((child) => child.label === workspaceSections[workspacePage.section].label),
  )) ? workspaceSections[workspacePage.section] : undefined;
  const supplierPages = [
    ["Suppliers", "/suppliers"],
    ["Supplier Bills", financeHref("payable", "/supplier-invoices")],
    ["Supplier Statements", financeHref("payable", "/reports/supplier-statements")],
  ] as const;
  const showSupplierLinks = standardWorkspace && location === "/suppliers" &&
    isFeatureModuleEnabled(featureSettings, "procurement") && isFeatureModuleEnabled(featureSettings, "finance");
  const customerId = location.match(/^\/customers\/(\d+)$/)?.[1];
  const showCustomerLinks = standardWorkspace && (location === "/customers" || Boolean(customerId));
  const financeEnabled = isFeatureModuleEnabled(featureSettings, "finance");
  const customerStatementsPath = customerId ? `/reports/customer-statements?customerId=${customerId}` : "/reports/customer-statements";
  const customerPages: Array<readonly [string, string]> = [
    ["Customers", "/customers"],
    ["Customer Statements", financeEnabled ? financeHref("receivable", customerStatementsPath) : customerStatementsPath],
    ["Payments Received", financeEnabled ? financeHref("receivable", "/payments-received") : "/payments-received"],
    ...(financeEnabled ? [["Accounts Receivable", financeHref("receivable", "/accounting/accounts-receivable")] as const] : []),
  ];
  const technicalPages = [["API Logs", "/api-logs"], ["Scheduled Jobs", "/jobs"]] as const;
  const devicePages = [[`${fa.deviceLabel} Settings`, "/settings?tab=zimra"], ["FDMS Test", "/fdms-test"]] as const;
  const settingsTab = new URLSearchParams(search).get("tab");
  const localLinks = financeSection && financeSection.id !== "overview" ? financeSection.pages
    : workspaceTabs ? workspaceTabs.pages
    : showSupplierLinks ? supplierPages
    : showCustomerLinks ? customerPages
    : settingsTab === "zimra" || location === "/fdms-test" ? devicePages
    : location === "/api-logs" || location === "/jobs" ? technicalPages
    : [];
  const localHeading = financeSection?.label ?? workspaceTabs?.label ?? (showSupplierLinks ? "Supplier navigation" :
    showCustomerLinks ? "Customer navigation" :
    settingsTab === "zimra" || location === "/fdms-test" ? "Fiscal device diagnostics"
    : "Technical administration");
  const visibleLocalLinks = localLinks.filter(([, href]) =>
    canAccessPath(href) && (href !== "/settings?tab=accounting" || can("settings.accounting")),
  );
  const isHrefActive = (href?: string) => {
    if (!href) return false;
    const params = new URLSearchParams(href.split("?")[1]);
    if (params.has("finance")) return params.get("finance") === financeSection?.id;
    if (financeSection && !location.startsWith("/accounting/")) return false;
    if (href === "/quotations") return location === href || location.startsWith(`${href}/`);
    if (href === "/invoices" && workspacePage?.href === "/quotations") return false;
    if (workspaceTabs?.pages.some(([, path]) => path === href)) return true;
    if (href === "/manufacturing/production-runs" && location.startsWith(`${href}/`)) return true;
    if ((href === "/api-logs" || href === "/jobs") && (location === "/api-logs" || location === "/jobs")) return true;
    if (href === "/settings?tab=zimra" && location === "/fdms-test") return true;
    if (href === "/settings" && location === "/settings" && settingsTab === "zimra" && standardWorkspace) {
      return !navItems.some((item) => item.children?.some((child) => child.href === "/settings?tab=zimra"));
    }
    return currentPathWithSearch === href || (location === href && !href.includes("?"));
  };
  const isChildGroupActive = (child: NonNullable<NavItem["children"]>[number]) =>
    isHrefActive(child.href) || !!child.children?.some((grandchild) => isHrefActive(grandchild.href));
  const matchingModules = navItems.filter((item) => item.children?.some(isChildGroupActive));
  const activeModule = matchingModules.find((item) => item.label === navOverride?.label)?.label ?? matchingModules[0]?.label ?? null;
  const openModule = navOverride?.path === currentPathWithSearch ? navOverride.label : activeModule;

  if (!user) return null;

  return (
    <>
      <style>{`
        .fz-admin,
        .admin-blueprint {
          font-family: var(--font-sans) !important;
        }
        .fz-admin .font-display,
        .admin-blueprint .font-display {
          font-family: var(--font-display) !important;
        }
        .admin-shell {
          background: var(--workspace-surface, var(--platform-page, #F8FAFC));
          color: var(--platform-navy,#0F172A);
        }

        .admin-blueprint .admin-sidebar {
          background: var(--dashboard-sidebar-surface, #0f172a) !important;
          color: var(--dashboard-sidebar-text, #f8fafc) !important;
          border-right: 1px solid var(--dashboard-sidebar-border, #1e293b) !important;
          box-shadow: none !important;
        }
        .admin-blueprint .admin-sidebar .text-slate-800 { color: #f8fafc !important; }
        .admin-blueprint .admin-sidebar .text-slate-500 { color: #94a3b8 !important; }
        .admin-blueprint .admin-sidebar .bg-slate-100 { background: #1e293b !important; }
        .admin-blueprint .admin-sidebar .border-slate-50,
        .admin-blueprint .admin-sidebar .border-slate-100,
        .admin-blueprint .admin-sidebar .border-slate-200,
        .admin-blueprint .admin-sidebar .border-slate-200\/60 {
          border-color: var(--dashboard-sidebar-border, #1e293b) !important;
        }
        .admin-blueprint .admin-sidebar .bg-slate-900 {
          background: var(--platform-sidebar-selected, rgba(73, 37, 238, 0.15)) !important;
          color: #ffffff !important;
          box-shadow: none !important;
        }
        .admin-blueprint .admin-sidebar .hover\:bg-slate-50:hover {
          background: #1e293b !important;
        }
        .admin-blueprint .nav-item {
          transform: translateX(0);
          transition: transform 0.2s ease, background-color 0.2s ease, color 0.2s ease;
        }
        .admin-blueprint .nav-item:hover {
          transform: translateX(1px);
        }

        .sidebar-scroller {
          overflow-y: auto !important;
          scrollbar-width: thin;
          scrollbar-color: #E2E8F0 transparent;
        }
        .sidebar-scroller::-webkit-scrollbar {
          width: 4px;
          height: 4px;
        }
        .sidebar-scroller::-webkit-scrollbar-thumb {
          background-color: #E2E8F0;
          border-radius: 20px;
        }
        
        .nav-item-tooltip {
          position: absolute;
          left: 100%;
          margin-left: 1rem;
          padding: 0.5rem 0.75rem;
          background: #1e293b;
          color: white;
          border-radius: 0.5rem;
          font-size: 0.75rem;
          font-weight: 700;
          white-space: nowrap;
          pointer-events: none;
          opacity: 0;
          transform: translateX(-10px);
          transition: all 0.2s;
          box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
          z-index: 100;
        }
        .collapsed-item:hover .nav-item-tooltip {
          opacity: 1;
          transform: translateX(0);
        }
        .admin-blueprint .admin-header {
          background: var(--workspace-surface, var(--platform-page, #F8FAFC)) !important;
          border-bottom: none !important;
          backdrop-filter: blur(16px);
        }
        .admin-blueprint .page-shell {
          border-radius: 0 !important;
          border: none !important;
          background: transparent !important;
          box-shadow: none !important;
        }
        .admin-blueprint .shadcn-card {
          background: var(--workspace-panel, #fff);
          border-color: var(--platform-outline,#E5E7EB);
          box-shadow: var(--workspace-panel-shadow, 0 1px 2px rgba(15, 23, 42, 0.04));
        }
        .admin-blueprint label {
          color: #334155;
          font-weight: 650;
        }
        .admin-blueprint .text-xs {
          font-size: 13px !important;
          line-height: 1.125rem !important;
        }
        .page-shell > div > h1 {
          letter-spacing: -0.02em;
          font-weight: 750;
        }
      `}</style>

      <div
        className={cn(
          "min-h-screen bg-slate-50 flex transition-all duration-300 admin-shell admin-blueprint",
          currentBrand === "fiscalzone"
            ? "fz-admin"
            : "font-sans selection:bg-blue-500/20",
        )}
      >
        {/* Primary Navigation Sidebar */}
        <aside
          id="primary-sidebar"
          className={cn(
            "admin-sidebar bg-[var(--platform-navy,#0f172a)] border-r border-slate-800/60 shadow-[1px_0_10px_rgba(0,0,0,0.02)] flex shrink-0 flex-col overflow-hidden transition-all duration-500 ease-in-out",
            "fixed inset-y-0 left-0 z-50 lg:inset-y-0 lg:h-screen lg:max-h-screen",
            isSidebarCollapsed ? "w-20" : "w-[264px]",
            isMobileMenuOpen
              ? "translate-x-0"
              : "-translate-x-full lg:translate-x-0",
          )}
        >
          <div
            className={cn(
              "relative h-[68px] flex items-center overflow-hidden bg-[var(--dashboard-sidebar-surface,#0f172a)]",
              isFestive && "h-[88px] pt-5",
              isSidebarCollapsed ? "px-3 justify-center" : "px-4",
            )}
          >
            <FestiveLights size="sm" />
            <div
              className={cn(
                "flex items-center gap-2 transition-all w-full",
                isSidebarCollapsed ? "justify-center" : "px-1",
              )}
            >
              {currentBrand === "fiscalzone" ? (
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center text-white shadow-lg shadow-primary/20">
                    <MonitorCheck className="w-4 h-4" />
                  </div>
                  {!isSidebarCollapsed && (
                    <span className="text-xl font-black text-white tracking-tight font-display">
                      Fiscal<span className="text-primary">Zone</span>
                    </span>
                  )}
                </div>
              ) : isHrOnly ? (
                !isSidebarCollapsed && <div className="payroll-sidebar-brand" aria-label="FiscalStack Payroll">
                  <span className="payroll-sidebar-glyph" aria-hidden="true" />
                  <span className="payroll-sidebar-wordmark">PAYROLL</span>
                </div>
              ) : (
                !isSidebarCollapsed && (
                  <img
                    src={brand.logo}
                    alt={brand.name}
                    className="h-auto w-[180px] rounded-lg object-contain"
                  />
                )
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                "absolute right-2 top-1/2 hidden h-8 w-8 -translate-y-1/2 rounded-[10px] sidebar-control border border-slate-700 bg-slate-800 text-slate-400 shadow-[0_1px_2px_rgba(0,0,0,0.1)] hover:bg-slate-700 hover:text-white lg:inline-flex",
                isSidebarCollapsed && "right-1/2 translate-x-1/2",
              )}
              onClick={() => setIsSidebarCollapsed((value) => !value)}
              aria-label={t(
                isSidebarCollapsed
                  ? "Expand admin drawer"
                  : "Minimise admin drawer",
              )}
              title={t(
                isSidebarCollapsed ? "Expand drawer" : "Minimise drawer",
              )}
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 rounded-[10px] sidebar-control border border-slate-700 bg-slate-800 text-slate-400 shadow-[0_1px_2px_rgba(0,0,0,0.1)] hover:bg-slate-700 hover:text-white lg:hidden"
              onClick={() => setIsMobileMenuOpen(false)}
              aria-label={t("Close admin drawer")}
              title={t("Close drawer")}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <nav
            className={cn(
              "min-h-0 flex-1 pb-4 pt-1 sidebar-scroller",
              isSidebarCollapsed ? "px-2" : "px-3",
            )}
          >
            <div className="space-y-1.5">
              {navItems.map((item) => {
                if (item.children) {
                  const isActiveGroup = activeModule === item.label;
                  const isOpen = openModule === item.label;
                  const setIsOpen = (open: boolean) => {
                    setNavOverride({ path: currentPathWithSearch, label: open ? item.label : null });
                  };

                  if (isSidebarCollapsed) {
                    return (
                      <DropdownMenu key={item.label}>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={t(item.label)}
                            className={cn(
                              "w-11 h-11 rounded-[10px] flex items-center justify-center cursor-pointer transition-all duration-300 relative group collapsed-item mx-auto mb-1 nav-item",
                              isActiveGroup
                                ? "sidebar-menu-parent bg-slate-800/50 text-white"
                                : "sidebar-menu-default text-slate-400 hover:bg-slate-800/50 hover:text-white",
                            )}
                          >
                            <item.icon className="w-[18px] h-[18px]" />
                            <span className="nav-item-tooltip shadow-2xl">
                              {t(item.label)}
                            </span>
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          side="right"
                          align="start"
                          className="sidebar-menu-flyout w-56 bg-slate-900 border-slate-800 rounded-xl shadow-2xl p-1 ml-4 animate-in fade-in slide-in-from-left-2 duration-200"
                        >
                          <p className="text-[12px] font-black text-slate-400 uppercase tracking-widest px-3 py-2 border-b border-slate-50 mb-1">
                            {t(item.label)}
                          </p>
                          {item.children.map((child) => {
                            if (child.children?.length) {
                              return (
                                <div key={child.label} className="mb-2">
                                  <p className="flex items-center gap-2 px-3 py-1.5 text-[12px] font-black uppercase tracking-widest text-slate-400">
                                    <child.icon className="w-3.5 h-3.5" />
                                    <span>{t(child.label)}</span>
                                  </p>
                                  <div className="space-y-1">
                                    {child.children.map((grandchild) => {
                                      const isGrandchildActive = isHrefActive(
                                        grandchild.href,
                                      );
                                      return (
                                        <Link
                                          key={grandchild.label}
                                          href={grandchild.href}
                                          onClick={closeMobileMenu}
                                        >
                                          <div
                                            className={cn(
                                              "flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-all  font-medium nav-sub-item",
                                              isGrandchildActive
                                                ? "sidebar-menu-current bg-slate-800/80 text-white shadow-[inset_3px_0_0_var(--platform-cobalt,#4925ee)]"
                                                : "sidebar-menu-default text-slate-400 hover:bg-slate-800/50 hover:text-white",
                                            )}
                                          >
                                            <grandchild.icon
                                              className={cn(
                                                "w-[18px] h-[18px]",
                                                isGrandchildActive
                                                  ? "text-[var(--platform-cobalt,#2563EB)]"
                                                  : "text-[#94A3B8]",
                                              )}
                                            />
                                            <span>{t(grandchild.label)}</span>
                                          </div>
                                        </Link>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            }

                            const isChildActive = isHrefActive(child.href);
                            return child.href ? (
                              <Link key={child.label} href={child.href} onClick={closeMobileMenu}>
                                <div
                                  className={cn(
                                    "flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-all  font-medium mb-1 nav-sub-item",
                                    isChildActive
                                      ? "sidebar-menu-current bg-slate-800/80 text-white shadow-[inset_3px_0_0_var(--platform-cobalt,#4925ee)]"
                                      : "sidebar-menu-default text-slate-400 hover:bg-slate-800/50 hover:text-white",
                                  )}
                                >
                                  <child.icon
                                    className={cn(
                                      "w-[18px] h-[18px]",
                                      isChildActive
                                        ? "text-[var(--platform-cobalt,#2563EB)]"
                                        : "text-[#94A3B8]",
                                    )}
                                  />
                                  <span>{t(child.label)}</span>
                                </div>
                              </Link>
                            ) : null;
                          })}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    );
                  }

                  return (
                    <div key={item.label}>
                      <Collapsible
                        open={isOpen}
                        onOpenChange={setIsOpen}
                        className="space-y-1"
                      >
                        <CollapsibleTrigger asChild>
                          <button
                            type="button"
                            className={cn(
                              "flex items-center w-full px-3 py-2.5 rounded-[10px] text-[16px] font-semibold transition-all duration-200 cursor-pointer select-none group nav-item",
                              isActiveGroup
                                ? "sidebar-menu-parent bg-slate-800/50 text-white"
                                : "sidebar-menu-default text-slate-400 hover:bg-slate-800/50 hover:text-white",
                            )}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <item.icon className="h-[18px] w-[18px] shrink-0 text-current" />
                              <span className="font-display tracking-tight text-[16px]">
                                {t(item.label)}
                              </span>
                            </div>
                            <span className="ml-auto pl-3">
                              <svg
                                className={cn(
                                  "w-4 h-4 transition-transform",
                                  isOpen ? "rotate-180" : "rotate-0",
                                )}
                                viewBox="0 0 20 20"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
                                  clipRule="evenodd"
                                />
                              </svg>
                            </span>
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="pb-1 transition-all">
                          <div className="ml-4 pl-3 border-l-2 border-slate-100 space-y-1 mt-1 nav-dropdown">
                            {item.children.map((child) => {
                              if (child.children?.length) {
                                const isNestedActive = child.children.some(
                                  (grandchild) => isHrefActive(grandchild.href),
                                );
                                const subGroupKey = `${item.label}:${child.label}`;
                                const routeSubGroupKey = `${currentPathWithSearch}:${subGroupKey}`;
                                const isSubOpen = subNavOverrides[routeSubGroupKey] ?? isNestedActive;
                                const setSubOpen = (open: boolean) => {
                                  setSubNavOverrides((current) => ({
                                    ...current,
                                    [routeSubGroupKey]: open,
                                  }));
                                };

                                return (
                                  <div
                                    key={child.label}
                                    className="pt-1.5 first:pt-0"
                                  >
                                    <Collapsible
                                      open={isSubOpen}
                                      onOpenChange={setSubOpen}
                                      className="space-y-1"
                                    >
                                      <CollapsibleTrigger asChild>
                                        <button
                                          type="button"
                                          className={cn(
                                            "flex items-center w-full px-2.5 py-2.5 rounded-lg font-medium transition-all duration-150 cursor-pointer select-none group/sub nav-sub-item",
                                            isNestedActive
                                              ? "sidebar-menu-parent bg-slate-800/50 text-white"
                                              : "sidebar-menu-default text-slate-400 hover:bg-slate-800/50 hover:text-white",
                                          )}
                                        >
                                          <div className="flex items-center gap-3 min-w-0">
                                            <child.icon className="h-[18px] w-[18px] shrink-0 text-current" />
                                            <span className="truncate">
                                              {t(child.label)}
                                            </span>
                                          </div>
                                          <span className="ml-auto pl-3">
                                            <svg
                                              className={cn(
                                              "w-3.5 h-3.5 transition-transform duration-200 text-current",
                                                isSubOpen ? "rotate-180" : "rotate-0",
                                              )}
                                              viewBox="0 0 20 20"
                                              fill="currentColor"
                                              aria-hidden="true"
                                            >
                                              <path
                                                fillRule="evenodd"
                                                d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
                                                clipRule="evenodd"
                                              />
                                            </svg>
                                          </span>
                                        </button>
                                      </CollapsibleTrigger>
                                      <CollapsibleContent className="pb-1 transition-all duration-200">
                                        <div className="ml-4 pl-3.5 border-l border-[var(--dashboard-sidebar-border,#1e293b)] space-y-1 mt-1 nav-dropdown">
                                          {child.children.map((grandchild) => {
                                            const isGrandchildActive = isHrefActive(
                                              grandchild.href,
                                            );
                                            return (
                                              <Link
                                                key={grandchild.label}
                                                href={grandchild.href}
                                                onClick={closeMobileMenu}
                                              >
                                                <div
                                                  className={cn(
                                                    "flex items-center gap-3 px-2.5 py-2.5 rounded-lg font-medium transition-all duration-150 cursor-pointer nav-sub-item",
                                                    isGrandchildActive
                                                      ? "sidebar-menu-current bg-slate-800/80 text-white shadow-[inset_3px_0_0_var(--platform-cobalt,#4925ee)]"
                                                      : "sidebar-menu-default text-slate-400 hover:bg-slate-800/50 hover:text-white",
                                                  )}
                                                >
                                                  <grandchild.icon
                                                    className={cn(
                                                      "w-[18px] h-[18px] shrink-0",
                                                      isGrandchildActive
                                                        ? "text-[var(--platform-cobalt,#2563EB)]"
                                                        : "text-[#94A3B8]",
                                                    )}
                                                  />
                                                  <span className="truncate">
                                                    {t(grandchild.label)}
                                                  </span>
                                                </div>
                                              </Link>
                                            );
                                          })}
                                        </div>
                                      </CollapsibleContent>
                                    </Collapsible>
                                  </div>
                                );
                              }

                              const isChildActive = isHrefActive(child.href);
                              return child.href ? (
                                <Link key={child.label} href={child.href} onClick={closeMobileMenu}>
                                  <div
                                    className={cn(
                                      "flex items-center gap-3 px-2.5 py-2.5 rounded-lg  font-medium transition-all duration-150 cursor-pointer nav-sub-item",
                                      isChildActive
                                        ? "sidebar-menu-current bg-slate-800/80 text-white shadow-[inset_3px_0_0_var(--platform-cobalt,#4925ee)]"
                                        : "sidebar-menu-default text-slate-400 hover:bg-slate-800/50 hover:text-white",
                                    )}
                                  >
                                    <child.icon
                                      className={cn(
                                        "w-[18px] h-[18px] shrink-0",
                                        isChildActive
                                          ? "text-[var(--platform-cobalt,#2563EB)]"
                                          : "text-[#94A3B8]",
                                      )}
                                    />
                                    <span className="truncate">
                                      {t(child.label)}
                                    </span>
                                  </div>
                                </Link>
                              ) : null;
                            })}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    </div>
                  );
                }

                const isActive = isHrefActive(item.href);

                if (isSidebarCollapsed) {
                  return (
                    <Link key={item.label} href={item.href!} onClick={closeMobileMenu}>
                      <div
                        className={cn(
                          "w-11 h-11 rounded-[10px] flex items-center justify-center cursor-pointer transition-all duration-300 relative group collapsed-item mx-auto mb-1 nav-item",
                          isActive
                            ? "sidebar-menu-current bg-slate-800/80 text-white shadow-[inset_3px_0_0_var(--platform-cobalt,#4925ee)]"
                            : "sidebar-menu-default text-slate-400 hover:bg-slate-800/50 hover:text-white",
                        )}
                      >
                        <item.icon className="w-[18px] h-[18px]" />
                        <span className="nav-item-tooltip shadow-2xl">
                          {t(item.label)}
                        </span>
                      </div>
                    </Link>
                  );
                }

                return (
                  <div key={item.label}>
                    <Link href={item.href!} onClick={closeMobileMenu}>
                      <div
                        className={cn(
                          "flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-[16px] font-semibold transition-all duration-200 cursor-pointer select-none group nav-item",
                          isActive
                            ? "sidebar-menu-current bg-slate-800/80 text-white shadow-[inset_3px_0_0_var(--platform-cobalt,#4925ee)]"
                            : "sidebar-menu-default text-slate-400 hover:bg-slate-800/50 hover:text-white",
                        )}
                      >
                        <item.icon className="h-[18px] w-[18px] shrink-0 text-current" />
                        <span className="font-display tracking-tight">
                          {t(item.label)}
                        </span>
                      </div>
                    </Link>
                  </div>
                );
              })}
            </div>
          </nav>

          <div
            className={cn(
              "sticky bottom-0 z-20 mt-auto border-t border-[var(--dashboard-sidebar-border,#1e293b)] bg-[var(--dashboard-sidebar-surface,#0f172a)]",
              isSidebarCollapsed ? "p-2" : "p-3 space-y-3",
            )}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <div
                  className={cn(
                    "sidebar-company-switcher transition-all cursor-pointer group active:scale-95 duration-200 border border-slate-800/60 bg-slate-800/30 hover:bg-slate-800/60 hover:border-slate-700",
                    isSidebarCollapsed
                      ? "mx-auto flex h-11 w-11 items-center justify-center rounded-[10px]"
                      : "rounded-xl p-2.5",
                  )}
                >
                  <div
                    className={cn(
                      "flex items-center",
                      isSidebarCollapsed ? "justify-center" : "gap-3",
                    )}
                  >
                    <Avatar
                      className={cn(
                        "rounded-lg border border-slate-700 bg-white shadow-sm after:hidden",
                        isSidebarCollapsed ? "h-8 w-8" : "w-10 h-10",
                      )}
                    >
                      <AvatarImage
                        src={resolveMediaUrl(selectedCompany?.logoUrl) || undefined}
                        alt={selectedCompany ? `${selectedCompany.name} logo` : ""}
                        className="object-contain p-0.5"
                      />
                      <AvatarFallback className="sidebar-company-logo rounded-none bg-slate-800 text-slate-300">
                        <Building2
                          className={cn(
                            isSidebarCollapsed ? "w-4 h-4" : "w-5 h-5",
                          )}
                          aria-hidden="true"
                        />
                      </AvatarFallback>
                    </Avatar>
                    {!isSidebarCollapsed && (
                      <div className="overflow-hidden flex-1 text-left">
                        <p className="font-bold text-[var(--dashboard-sidebar-text,#fff)] truncate leading-none mb-1.5 font-display group-hover:text-white transition-colors">
                          {selectedCompany ? selectedCompany.name : "Setup"}
                        </p>
                        {selectedCompany && (
                          <div className="flex items-center gap-1.5">
                            <div
                              className={cn(
                                "w-1.5 h-1.5 rounded-full",
                                selectedCompany.zimraEnvironment ===
                                  "production"
                                  ? "bg-emerald-500"
                                  : "bg-amber-500",
                              )}
                            />
                            <span
                              className={cn(
                                "text-[10px] font-bold uppercase tracking-wider",
                                selectedCompany.zimraEnvironment ===
                                  "production"
                                  ? "text-emerald-600"
                                  : "text-amber-600",
                              )}
                            >
                              {selectedCompany.zimraEnvironment === "production"
                                ? t("Production")
                                : t("Test Environment")}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                side={isSidebarCollapsed ? "right" : "top"}
                className="w-60 max-h-[400px] overflow-y-auto bg-white border-slate-200 rounded-xl shadow-2xl p-1 z-[60]"
              >
                <div className="px-2 py-2 sticky top-0 bg-white z-10 border-b border-slate-50 mb-1">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder={t("Search companies...")}
                      value={companySearchQuery}
                      onChange={(e) => setCompanySearchQuery(e.target.value)}
                      className="w-full pl-7 pr-3 py-1.5 text-xs bg-slate-50 border-none rounded-lg focus:outline-none focus:ring-1 focus:ring-[var(--platform-cobalt,#2563EB)] text-slate-700 placeholder:text-slate-400"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    />
                  </div>
                </div>
                <div className="px-1 py-1">
                  {filteredAndSortedCompanies.map((company: any) => (
                    <DropdownMenuItem
                      key={company.id}
                      onClick={() => handleCompanyChange(company.id)}
                      className={cn(
                        "flex items-center gap-2.5 p-2 rounded-lg cursor-pointer transition-all duration-200 mb-0.5",
                        selectedCompanyId === company.id
                          ? "bg-[var(--platform-tint,#EEF4FF)] text-[var(--platform-cobalt,#2563EB)] shadow-none"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                      )}
                    >
                      <div
                        className={`w-6 h-6 rounded flex items-center justify-center text-[8px] font-bold relative ${selectedCompanyId === company.id ? "bg-[var(--platform-outline,#DBEAFE)] text-[var(--platform-hover,#1D4ED8)]" : "bg-slate-100 text-slate-400"}`}
                      >
                        <Avatar className="h-full w-full rounded after:hidden">
                          <AvatarImage
                            src={resolveMediaUrl(company.logoUrl) || undefined}
                            alt=""
                            className="bg-white object-contain"
                          />
                          <AvatarFallback className="rounded-none bg-transparent">
                            {company.name.substring(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        {company.zimraEnvironment === "production" && (
                          <div className="absolute -bottom-0.5 -right-0.5 w-2 h-2 bg-emerald-500 border border-white rounded-full" title="Production" />
                        )}
                      </div>
                      <span className="truncate flex-1 font-medium font-display text-[14px]">
                        {company.name}
                      </span>
                      {selectedCompanyId === company.id && (
                        <div className="w-1.5 h-1.5 rounded-full bg-[var(--platform-cobalt,#2563EB)]" />
                      )}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem
                    onClick={() => setLocation("/onboarding")}
                    className="flex items-center justify-center gap-2 p-2.5 text-white bg-[var(--platform-cobalt,#2563EB)] font-bold cursor-pointer hover:bg-[var(--platform-hover,#1D4ED8)] rounded-[10px] shadow-sm active:scale-95 transition-all text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t("Register Enterprise")}</span>
                  </DropdownMenuItem>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </aside>

        {/* Main Administrative Workspace */}
        <div
          className={cn(
            "flex-1 flex flex-col min-h-screen min-w-0 transition-all duration-500 ease-in-out",
            isSidebarCollapsed ? "lg:ml-20" : "lg:ml-[264px]",
          )}
        >
          {/* Top Header */}
          <header className={cn(
            "admin-header h-[80px] bg-[#F8FAFC]/90 backdrop-blur-md flex items-center justify-between gap-3 px-4 sm:px-6 z-40 sticky top-0 border-b border-slate-200 lg:border-b-0 lg:bg-[var(--platform-canvas,#F8FAFC)] lg:relative lg:backdrop-blur-none",
            isFestive && "h-[100px] pt-5",
          )}>
            <FestiveLights size="sm" />
            {/* Mobile Menu Toggle */}
            <Button
              variant="ghost"
              size="icon"
              className="mr-auto lg:hidden bg-slate-100 border border-slate-200 rounded-xl"
              aria-label={t(isMobileMenuOpen ? "Close navigation" : "Open navigation")}
              aria-controls="primary-sidebar"
              aria-expanded={isMobileMenuOpen}
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            >
              {isMobileMenuOpen ? (
                <X className="w-5 h-5 text-slate-600" />
              ) : (
                <Menu className="w-5 h-5 text-slate-600" />
              )}
            </Button>

            {!hideHeaderTitle && (
              <div className="hidden min-w-0 flex-1 items-center gap-4 lg:flex">
                <div className="min-w-0">
                  <h1 className="truncate text-[26px] font-extrabold leading-tight tracking-tight text-[var(--platform-navy,#0F172A)]">
                    {pageTitle}
                  </h1>
                  {pageSubtitle ? (
                    <p className="mt-1 truncate  text-muted-foreground">
                      {pageSubtitle}
                    </p>
                  ) : null}
                </div>
              </div>
            )}

            <div className="ml-auto flex items-center gap-2">
              <PageSearch items={navItems} />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="relative h-10 w-10 rounded-full border border-[var(--platform-outline,#E5E7EB)] bg-white text-[#64748B] shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                  >
                    <Bell className="w-4 h-4" />
                    {totalNotifications > 0 && !isCashier && (
                      <span className="absolute -right-1 -top-1 min-w-5 h-5 rounded-full bg-amber-500 px-1.5 text-[10px] font-black leading-5 text-white shadow-sm flex items-center justify-center">
                        {totalNotifications > 9 ? "9+" : totalNotifications}
                      </span>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-80 bg-white rounded-2xl shadow-2xl border-slate-200 p-2 mt-2"
                >
                  <div className="px-3 py-2 border-b border-slate-100 mb-1">
                    <p className=" font-black text-slate-900">
                      {t("System Alerts")}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500">
                      {t("Operational items that need attention.")}
                    </p>
                  </div>
                  {!isCashier && pendingGdnCount > 0 ? (
                    <DropdownMenuItem
                      onClick={() => setLocation("/inventory/account")}
                      className="p-3 rounded-xl cursor-pointer focus:bg-amber-50 mb-1"
                    >
                      <div className="flex items-start gap-3">
                        <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                          <ClipboardCheck className="h-4 w-4" />
                        </div>
                        <div>
                          <p className=" font-black text-slate-900">
                            {pendingGdnCount}{" "}
                            {t(
                              pendingGdnCount === 1
                                ? "pending GDN"
                                : "pending GDNs",
                            )}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500">
                            {t("Review cashier delivery notes and post stock.")}
                          </p>
                        </div>
                      </div>
                    </DropdownMenuItem>
                  ) : null}
                  {payrollCount > 0 ? (
                    <DropdownMenuItem
                      onClick={() => setLocation("/hr/payroll")}
                      className="p-3 rounded-xl cursor-pointer focus:bg-blue-50 mb-1"
                    >
                      <div className="flex items-start gap-3">
                        <div className="h-9 w-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                          <CalendarClock className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="font-black text-slate-900">
                            {payrollCount} {payrollCount === 1 ? "pending payroll run" : "pending payroll runs"}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500">
                            {t("Review and finish the open payroll runs.")}
                          </p>
                          {payrollNotifications.slice(0, 2).map((n) => (
                            <p key={n.id} className="mt-1 text-[11px] text-slate-500 truncate">
                              · {n.title} ({n.periodStart} – {n.periodEnd})
                            </p>
                          ))}
                        </div>
                      </div>
                    </DropdownMenuItem>
                  ) : null}
                  {!isCashier && lowStockCount > 0 ? (
                    <DropdownMenuItem
                      onClick={() => setLocation("/reports/stock-alerts")}
                      className="p-3 rounded-xl cursor-pointer focus:bg-amber-50"
                    >
                      <div className="flex items-start gap-3">
                        <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                          <AlertTriangle className="h-4 w-4" />
                        </div>
                        <div>
                          <p className=" font-black text-slate-900">
                            {lowStockCount}{" "}
                            {t(
                              lowStockCount === 1
                                ? "low stock item"
                                : "low stock items",
                            )}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500">
                            {t("Review items running low on stock.")}
                          </p>
                        </div>
                      </div>
                    </DropdownMenuItem>
                  ) : payrollCount > 0 ? null : (
                    <div className="p-5 text-center">
                      <p className=" font-black text-slate-700">
                        {t("No active alerts")}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-500 mt-1">
                        {t(
                          "Pending payroll runs, GDNs and other system alerts will appear here.",
                        )}
                      </p>
                    </div>
                  )}
                  {payrollUnreadCount > 0 && (
                    <div className="px-3 py-2 border-t border-slate-100 mt-1 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-500">
                        {payrollUnreadCount} unread payroll alert{payrollUnreadCount === 1 ? "" : "s"}
                      </span>
                      <button
                        type="button"
                        onClick={() => markAllPayrollRead.mutate()}
                        className="text-[11px] font-bold text-blue-600 hover:underline"
                      >
                        Mark all read
                      </button>
                    </div>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>

              <div className="hidden md:flex items-center gap-2">
                {!isHrOnly && selectedCompany?.id && (
                  <DeviceStatusWidget companyId={selectedCompany.id} />
                )}
              </div>
              <BranchSwitcher />
              <LanguageSwitcher compact />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="h-10 w-10 rounded-full p-0 border-2 border-white hover:border-violet-200 transition-all hover:scale-105 active:scale-95 shadow-sm"
                  >
                    <Avatar className="h-9 w-9">
                      <AvatarFallback className="bg-slate-900 text-white text-xs font-black">
                        {user.name?.substring(0, 2).toUpperCase() || "US"}
                      </AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-64 bg-white rounded-2xl shadow-2xl border-slate-200 p-2 mt-2"
                >
                  <div className="flex items-center justify-start gap-3 p-4 bg-slate-50 rounded-xl mb-2">
                    <div className="h-9 w-9 rounded-full bg-[var(--platform-cobalt,#2563EB)] flex items-center justify-center text-white font-semibold ">
                      {user.name?.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex flex-col space-y-0.5 leading-none">
                      <p className="font-bold text-slate-900 font-display">
                        {user.name || "User"}
                      </p>
                      <p className="w-[140px] truncate text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        {user.email || "No Email"}
                      </p>
                    </div>
                  </div>
                  <DropdownMenuItem
                    onClick={() => setLocation("/dashboard")}
                    className="p-3 rounded-xl font-bold text-slate-600 cursor-pointer hover:bg-slate-50 hover:text-slate-900 transition-all"
                  >
                    <LayoutDashboard className="mr-3 h-4 w-4" />
                    <span>{t("Dashboard Overview")}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setLocation("/profile")}
                    className="p-3 rounded-xl font-bold text-slate-600 cursor-pointer hover:bg-slate-50 hover:text-slate-900 transition-all"
                  >
                    <UserCog className="mr-3 h-4 w-4" />
                    <span>{t("My Profile")}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setLocation("/settings")}
                    className="p-3 rounded-xl font-bold text-slate-600 cursor-pointer hover:bg-slate-50 hover:text-slate-900 transition-all"
                  >
                    <Settings className="mr-3 h-4 w-4" />
                    <span>{t("Security & Config")}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="p-3 rounded-xl font-bold text-red-600 focus:text-red-700 focus:bg-red-50 hover:bg-red-50 cursor-pointer active:scale-95 transition-all"
                    onClick={() => logout()}
                  >
                    <LogOut className="mr-3 h-4 w-4" />
                    <span>{t("Sign Out Session")}</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          {/* Password Warning Banner */}
          {user && user.passwordChanged === false && (
            <div className="mx-4 sm:mx-6 mt-3 rounded-xl bg-amber-50 border border-amber-200/60 p-3.5 flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-3 text-amber-800  font-medium">
                <div className="p-2 bg-amber-100 rounded-lg text-amber-600">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <span>
                  <strong>{t("Security Alert:")}</strong>{" "}
                  {t(
                    "You are using a temporary password. Please update it immediately.",
                  )}
                </span>
              </div>
              <Button
                size="sm"
                className="h-9 px-4 text-xs font-bold bg-white text-amber-700 border border-amber-200 shadow-sm hover:bg-amber-100 hover:border-amber-300 rounded-lg"
                onClick={() => setLocation("/profile")}
              >
                {t("Update Password")}
              </Button>
            </div>
          )}

          {!isCashier &&
            pendingGdnCount > 0 &&
            !location.startsWith("/inventory/account") && (
              <div className="mx-4 sm:mx-6 mt-3 rounded-xl bg-amber-50 border border-amber-200/70 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-3 text-amber-900  font-medium">
                  <div className="p-2 bg-amber-100 rounded-lg text-amber-700">
                    <Clock className="w-5 h-5" />
                  </div>
                  <span>
                    <strong>{t("GDN Alert:")}</strong> {pendingGdnCount}{" "}
                    {t(
                      pendingGdnCount === 1
                        ? "delivery note"
                        : "delivery notes",
                    )}{" "}
                    {t("waiting for admin verification.")}
                  </span>
                </div>
                <Button
                  size="sm"
                  className="h-9 px-4 text-xs font-bold bg-white text-amber-700 border border-amber-200 shadow-sm hover:bg-amber-100 hover:border-amber-300 rounded-lg"
                  onClick={() => setLocation("/inventory/account")}
                >
                  {t("Review GDNs")}
                </Button>
              </div>
            )}

          {/* Page Content */}
          <main
            className={cn(
              "flex-1 max-w-[1600px] w-full mx-auto",
              "px-4 pb-4 pt-1 sm:px-7 sm:pb-8 sm:pt-1",
            )}
          >
            {visibleLocalLinks.length > 1 && (
              <nav aria-label={t(localHeading)} className="mb-5 flex flex-wrap gap-1.5 rounded-2xl border border-fs-outline bg-white p-2">
                {visibleLocalLinks.map(([label, href]) => {
                  const active = workspaceTabs ? href === workspacePage?.href : isFinancePageActive(href, location, search);
                  const destination = financeSection ? financeHref(financeSection.id, href) : href;
                  return (
                    <Link key={href} href={destination} aria-current={active ? "page" : undefined}
                      className={cn("rounded-xl px-3.5 py-2 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt", href === "/invoice-templates" && "sm:ml-auto", active ? "bg-fs-cobalt text-white" : "text-fs-navy hover:bg-fs-tint")}>
                      {t(label)}
                    </Link>
                  );
                })}
              </nav>
            )}
            {outletRef ? (
              <div ref={outletRef} className={isImmersiveRoute ? "contents" : "page-shell p-0"} />
            ) : isImmersiveRoute ? (
              children
            ) : (
              <section className="page-shell p-0">{children}</section>
            )}
          </main>
        </div>
      </div>
    </>
  );
}
