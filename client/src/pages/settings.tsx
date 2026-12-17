import { Layout } from "@/components/layout";
import { useLocation, useSearch } from "wouter";
import { useActiveCompanyDetails } from "@/hooks/use-active-company";
import { usePermissions } from "@/hooks/use-permissions";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import { getDefaultCountry, isLesothoInstance } from "@/lib/country-detect";
import { useUpdateCompany } from "@/hooks/use-companies";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { 
  Save, 
  RefreshCw,
  Building2,
  GitBranch,
  ClipboardCheck,
  Users,
  Lock,
  Landmark,
  Calculator,
  Package,
  Coins,
  Cpu,
  Percent,
  Smartphone,
  CreditCard,
  Utensils,
  Bus,
  Mail,
  Wrench,
  Languages,
  Settings2
} from "lucide-react";
import { lazy, Suspense, useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/language-switcher";

// Import Sub-components
import { OrganizationProfile } from "@/components/settings/organization-profile";
import { ApprovalPoliciesSettings } from "@/components/settings/approval-policies-settings";
import { PartnershipManagement } from "@/components/settings/partnership-management";
import { SecuritySettings } from "@/components/settings/security-settings";
import { BankingSettings } from "@/components/settings/banking-settings";
import { CurrencySettings } from "@/components/settings/currency-settings";
import { TaxComplianceSettings } from "@/components/settings/tax-compliance-settings";
import { ZimraDeviceSettings } from "@/components/settings/zimra-device-settings";
import { PosTerminalSettings } from "@/components/settings/pos-terminal-settings";
import { CommunicationSettings } from "@/components/settings/communication-settings";
import { CostCenterManagement } from "@/components/settings/cost-center-management";
import { InventorySettings } from "@/components/settings/inventory-settings";
import { BusTicketingSettings } from "@/components/settings/bus-ticketing-settings";
import { DEFAULT_BUS_SETTINGS, normalizeBusSettings } from "@shared/bus-settings";
import { AppModeSettings } from "@/components/settings/app-mode-settings";
import { isBusWorkspace, normalizeAppMode } from "@shared/app-mode";
import { SalesOrdersSettings } from "@/components/settings/sales-orders-settings";
import { FeatureSettings } from "@/components/settings/feature-settings";
import { PageSkeleton } from "@/components/ui/page-skeleton";

const MaintenanceSettings = lazy(() => import("@/components/settings/maintenance-settings").then(({ MaintenanceSettings }) => ({ default: MaintenanceSettings })));
const RestaurantSettings = lazy(() => import("@/components/settings/restaurant-settings").then(({ RestaurantSettings }) => ({ default: RestaurantSettings })));
const BranchManagement = lazy(() => import("@/components/settings/branch-management").then(({ BranchManagement }) => ({ default: BranchManagement })));
const AccountingSystemSettings = lazy(() => import("@/components/settings/accounting-system-settings").then(({ AccountingSystemSettings }) => ({ default: AccountingSystemSettings })));

export default function SettingsPage() {
  const { toast } = useToast();
  const { t } = useI18n();
  const { can } = usePermissions();
  const canManageAccounting = can("settings.accounting");
  const { activeCompany, isLoading: isLoadingActive } = useActiveCompanyDetails();
  const fa = useFiscalAuthority();
  const updateCompany = useUpdateCompany(activeCompany?.id || 0);

  // Deep-linking support via URL query params
  const [location, navigate] = useLocation();
  const search = useSearch();
  const activeTab = new URLSearchParams(search).get("tab") || "profile";
  const setActiveTab = (tab: string) => {
    const params = new URLSearchParams(search);
    params.set("tab", tab);
    if (tab !== "accounting") params.delete("finance");
    navigate(`${location}?${params}`, { replace: true });
  };

  // Form State for global fields
  const [formData, setFormData] = useState<any>({});

  useEffect(() => {
    if (activeCompany) {
      setFormData({
        name: activeCompany.name || "",
        tradingName: activeCompany.tradingName || "",
        email: activeCompany.email || "",
        phone: activeCompany.phone || "",
        address: activeCompany.address || "",
        city: activeCompany.city || "",
        website: activeCompany.website || "",
        vendorNumber: activeCompany.vendorNumber || "",
        tin: activeCompany.tin || "",
        vatNumber: activeCompany.vatNumber || "",
        bpNumber: activeCompany.bpNumber || "",
        vatEnabled: activeCompany.vatEnabled ?? true,
        vatRegistered: activeCompany.vatRegistered ?? true,
        bankName: activeCompany.bankName || "",
        accountName: activeCompany.accountName || "",
        accountNumber: activeCompany.accountNumber || "",
        branchCode: activeCompany.branchCode || "",
        invoiceTerms: (activeCompany as any).invoiceTerms || "",
        currency: activeCompany.currency || "USD",
        country: activeCompany.country || getDefaultCountry(),
        fiscalProvider: (activeCompany as any).fiscalProvider || (isLesothoInstance() ? "LEKUKA" : "ZIMRA"),
        lekukaGatewayUrl: (activeCompany as any).lekukaGatewayUrl || "",
        fdmsDeviceId: activeCompany.fdmsDeviceId || "",
        zimraPrivateKey: activeCompany.zimraPrivateKey || "",
        zimraCertificate: activeCompany.zimraCertificate || "",
        branchName: activeCompany.branchName || "",
        emailSettings: activeCompany.emailSettings || {
          provider: 'resend',
          apiKey: '',
          fromEmail: '',
          fromName: activeCompany.name || ''
        },
        posSettings: activeCompany.posSettings || {
          terminalId: "",
          receiptHeader: "",
          receiptFooter: "",
          receiptPaperSize: "80mm",
          receiptShowLogo: true,
          requireOverrideForDiscount: false,
          requireOverrideForPriceChange: false,
          requireOverrideForDelete: false,
          requireOverrideForOpenDrawer: false,
          requireOverrideForReports: false,
          requireOverrideForEndShift: false,
          autoPrint: true,
          usePrinterClient: false,
          printingEnabled: true,
          allowSellOutOfStock: false,
          allowedPaymentMethods: ["CASH", "CARD", "ECOCASH", "usd", "zig"],
          defaultCustomerId: "",
          silentPrinting: true,
          printServerUrl: "http://localhost:12312",
          printerName: "",
          secondaryPrinterName: ""
        },
        accountingSettings: activeCompany.accountingSettings || {},
        inventoryValuationMethod: (activeCompany as any).inventoryValuationMethod || "WAC",
        allowNegativeStock: (activeCompany as any).allowNegativeStock ?? false,
        restaurantSettings: activeCompany.restaurantSettings || { enabled: false },
        pharmacySettings: activeCompany.pharmacySettings || { enabled: false },
        busSettings: activeCompany.busSettings || DEFAULT_BUS_SETTINGS,
        appMode: normalizeAppMode((activeCompany as any).appMode),
        primaryColor: activeCompany.primaryColor || "#4f46e5",
        featureSettings: activeCompany.featureSettings || {},
      });
    }
  }, [activeCompany]);

  const handleGlobalSave = async () => {
    if (activeTab === "accounting" && !canManageAccounting) return;
    try {
      await updateCompany.mutateAsync(formData);
      toast({
        title: t("Configuration Saved"),
        description: t("Your organization settings have been updated successfully."),
        className: "bg-slate-900 text-white border-none rounded-2xl"
      });
    } catch (err: any) {
      toast({
        title: t("Save Failed"),
        description: err.message || t("An unexpected error occurred"),
        variant: "destructive"
      });
    }
  };

  if (isLoadingActive) return <Layout><PageSkeleton stats={0} /></Layout>;
  if (!activeCompany) return <Layout><div className="p-8">No company details available. Please select a company from the sidebar.</div></Layout>;

  const busSettings = normalizeBusSettings((activeCompany as any).busSettings);
  const isBusOnlyMode = isBusWorkspace((activeCompany as any).appMode, busSettings.enabled);

  const standardMenuGroups = [
    {
      title: t("Organization"),
      items: [
        { id: "profile", label: t("Profile") },
        { id: "branches", label: t("Branches") },
        { id: "approval-policies", label: t("Approval Settings") },
        { id: "partnerships", label: t("Partnerships") },
        { id: "security", label: t("Security") },
      ]
    },
    {
      title: t("Finance"),
      items: [
        { id: "banking", label: t("Banking") },
        ...(canManageAccounting ? [{ id: "accounting", label: t("Accounting") }] : []),
        { id: "cost-centers", label: t("Cost Centers") },
        { id: "currencies", label: t("Currencies") },
      ]
    },
    {
      title: t("Tax & Compliance"),
      items: [
        { id: "zimra", label: t(`${fa.deviceLabel}`) },
        { id: "tax", label: t("Tax Config") },
      ]
    },
    {
      title: t("Operations"),
      items: [
        { id: "sales-orders", label: t("Sales Orders") },
        { id: "inventory", label: t("Inventory") },
        { id: "app-mode", label: t("App Mode") },
        { id: "pos", label: t("POS Terminal") },
        { id: "restaurant", label: t("Restaurant") },
        { id: "bus-ticketing", label: t("Bus Ticketing") },
      ]
    },
    {
      title: t("System"),
      items: [
        { id: "language", label: t("Language") },
        { id: "features", label: t("Modules & Features") },
        { id: "communication", label: t("Communication") },
        ...(activeCompany?.role === 'owner' ? [{ id: "maintenance", label: t("Maintenance") }] : [])
      ]
    }
  ];

  const busOnlyMenuGroups = [
    {
      title: t("Bus Ticketing"),
      items: [
        { id: "app-mode", label: t("App Mode") },
        { id: "bus-ticketing", label: t("Bus Ticketing") },
      ]
    }
  ];

  const menuGroups = isBusOnlyMode ? busOnlyMenuGroups : standardMenuGroups;
  const activeGroup = menuGroups.find((group) => group.items.some((item) => item.id === activeTab));
  const visibleActiveTab = activeGroup ? activeTab : isBusOnlyMode ? "bus-ticketing" : "profile";
  const visibleGroup = activeGroup ?? menuGroups[0];

  const renderContent = () => {
    switch (visibleActiveTab) {
      case 'profile': return <OrganizationProfile company={activeCompany} formData={formData} setFormData={setFormData} />;
      case 'branches': return <BranchManagement companyId={activeCompany.id} />;
      case 'approval-policies': return <ApprovalPoliciesSettings companyId={activeCompany.id} />;
      case 'partnerships': return <PartnershipManagement companyId={activeCompany.id} />;
      case 'security': return <SecuritySettings company={activeCompany} />;
      case 'banking': return <BankingSettings formData={formData} setFormData={setFormData} />;
      case 'accounting': return canManageAccounting ? <AccountingSystemSettings companyId={activeCompany.id} formData={formData} setFormData={setFormData} /> : <OrganizationProfile company={activeCompany} formData={formData} setFormData={setFormData} />;
      case 'sales-orders': return <SalesOrdersSettings companyId={activeCompany.id} />;
      case 'cost-centers': return <CostCenterManagement companyId={activeCompany.id} />;
      case 'inventory': return <InventorySettings formData={formData} setFormData={setFormData} />;
      case 'currencies': return <CurrencySettings companyId={activeCompany.id} />;
      case 'tax': return <TaxComplianceSettings companyId={activeCompany.id} formData={formData} setFormData={setFormData} />;
      case 'zimra': return <ZimraDeviceSettings key={activeCompany.id} company={activeCompany} />;
      case 'app-mode': return <AppModeSettings formData={formData} setFormData={setFormData} onSave={async (data: any) => {
        await updateCompany.mutateAsync(data);
        toast({
          title: t("App mode saved"),
          description: t("Mobile and admin menus will update after refresh."),
          className: "bg-slate-900 text-white border-none rounded-2xl"
        });
      }} />;
      case 'pos': return <PosTerminalSettings companyId={activeCompany.id} formData={formData} setFormData={setFormData} />;
      case 'restaurant': return <RestaurantSettings company={activeCompany} onUpdate={async (data) => { await updateCompany.mutateAsync(data); }} />;
      case 'bus-ticketing': return <BusTicketingSettings formData={formData} setFormData={setFormData} />;
      case 'communication': return <CommunicationSettings formData={formData} setFormData={setFormData} />;
      case 'language': return (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-5">
            <h3 className="text-base font-bold text-slate-900">{t("Interface Language")}</h3>
            <p className="text-sm text-slate-500 mt-1">{t("Choose the language used across the system.")}</p>
            <div className="mt-4">
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      );
      case 'features': return <FeatureSettings formData={formData} setFormData={setFormData} />;
      case 'maintenance': return <MaintenanceSettings company={activeCompany} />;
      default: return <OrganizationProfile company={activeCompany} formData={formData} setFormData={setFormData} />;
    }
  };

  const showGlobalSave = ['profile', 'banking', 'accounting', 'inventory', 'tax', 'app-mode', 'pos', 'communication', 'restaurant', 'bus-ticketing', 'maintenance', 'features'].includes(visibleActiveTab);
  const canSaveActiveTab = visibleActiveTab !== "accounting" || canManageAccounting;

  const getItemIcon = (id: string) => {
    switch (id) {
      case "profile": return Building2;
      case "branches": return GitBranch;
      case "approval-policies": return ClipboardCheck;
      case "partnerships": return Users;
      case "security": return Lock;
      case "banking": return Landmark;
      case "accounting": return Calculator;
      case "inventory": return Package;
      case "currencies": return Coins;
      case "zimra": return Cpu;
      case "tax": return Percent;
      case "app-mode": return Smartphone;
      case "pos": return CreditCard;
      case "restaurant": return Utensils;
      case "bus-ticketing": return Bus;
      case "communication": return Mail;
      case "language": return Languages;
      case "features": return Settings2;
      case "maintenance": return Wrench;
      default: return Building2;
    }
  };

const getTabMeta = (id: string) => {
    switch (id) {
      case "profile": return { title: t("Organization Profile"), subtitle: t("Manage your organization details, contact information, and branding.") };
      case "branches": return { title: t("Branches & Cost Centers"), subtitle: t("Set up and manage branches used for cost center reporting.") };
      case "approval-policies": return { title: t("Approval Policies"), subtitle: t("Configure approval request policies and required roles.") };
      case "partnerships": return { title: t("Partnership Settings"), subtitle: t("Manage co-branded partners, logos, and revenue split settings.") };
      case "security": return { title: t("Security & Access Control"), subtitle: t("Configure access rules, password policies, and security settings.") };
      case "banking": return { title: t("Banking Details"), subtitle: t("Manage company banking details and default deposit accounts.") };
      case "accounting": return { title: t("Posting Setup"), subtitle: t("Configure automated transaction postings and defaults.") };
      case "sales-orders": return { title: t("Sales Orders Configuration"), subtitle: t("Configure deposit percentages, preorder rules, and lay-by default durations.") };
      case "inventory": return { title: t("Inventory Controls"), subtitle: t("Configure inventory valuation methods and default controls.") };
      case "currencies": return { title: t("Currencies"), subtitle: t("Set default currencies and manage exchange rates.") };
      case "zimra": return { title: t(`${fa.deviceLabel} Settings`), subtitle: t(`Configure fiscal device connectivity and ${fa.authorityShortName} settings.`) };
      case "tax": return { title: t("Tax Configuration"), subtitle: t("Manage tax categories and VAT configuration.") };
      case "app-mode": return { title: t("App Mode Configuration"), subtitle: t("Switch between standard retail, restaurant, or bus modes.") };
      case "pos": return { title: t("POS Terminal Settings"), subtitle: t("Configure registers, printing, receipts, and tills.") };
      case "restaurant": return { title: t("Restaurant Settings"), subtitle: t("Set up restaurant layout, tables, and KDS settings.") };
      case "bus-ticketing": return { title: t("Bus Ticketing Settings"), subtitle: t("Manage ticketing routes, fleet settings, and conductor configs.") };
      case "communication": return { title: t("Communication Settings"), subtitle: t("Configure email notifications and templates.") };
      case "language": return { title: t("Interface Language"), subtitle: t("Choose the language used across the system.") };
      case "features": return { title: t("Modules & Features"), subtitle: t("Enable or disable specific system modules for your organization.") };
      case "maintenance": return { title: t("System Maintenance"), subtitle: t("Perform system diagnostic tasks and database resets.") };
      default: return { title: t("Settings"), subtitle: t("Manage your system settings and preferences.") };
    }
  };

  const activeTabMeta = getTabMeta(visibleActiveTab);
  const isFinancePostingSetup = visibleActiveTab === "accounting" && new URLSearchParams(search).get("finance") === "setup";

  return (
    <Layout headerTitle={isFinancePostingSetup ? "Accounting Setup" : undefined}>
      <div className="mt-4 min-w-0 space-y-5">
        {!isFinancePostingSetup && (
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            {menuGroups.length > 1 && (
              <nav aria-label={t("Settings categories")} className="flex gap-2 overflow-x-auto border-b border-slate-100 px-3 py-2 sm:px-5">
                {menuGroups.map((group) => (
                  <button
                    key={group.title}
                    type="button"
                    aria-current={group === visibleGroup ? "true" : undefined}
                    onClick={() => {
                      if (group !== visibleGroup) setActiveTab(group.items[0].id);
                    }}
                    className="min-h-11 shrink-0 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 aria-[current=true]:bg-blue-600 aria-[current=true]:text-white"
                  >
                    {group.title}
                  </button>
                ))}
              </nav>
            )}
            <nav aria-label={visibleGroup.title} className="flex flex-wrap gap-2 px-3 py-3 sm:px-5">
              {visibleGroup.items.map((item) => {
                const Icon = getItemIcon(item.id);
                const isActive = visibleActiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setActiveTab(item.id)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 aria-[current=page]:bg-blue-50 aria-[current=page]:text-blue-700"
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>
        )}
        <div className="flex-1 w-full bg-white border border-slate-200/80 rounded-2xl p-3 sm:p-6 md:p-8 shadow-sm sm:min-h-[600px] flex flex-col justify-between">
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
              <div>
                <h2 className="text-xl font-bold text-slate-900">{activeTabMeta.title}</h2>
                <p className="text-sm text-slate-500 mt-0.5">{activeTabMeta.subtitle}</p>
              </div>
              {showGlobalSave && (
                <Button
                  onClick={handleGlobalSave}
                  disabled={updateCompany.isPending || !canSaveActiveTab}
                  className="h-11 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 text-sm font-semibold text-white transition-colors self-start sm:self-auto"
                >
                  {updateCompany.isPending ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  {t("Save Changes")}
                </Button>
              )}
            </div>

            <div className="pt-2">
              <AnimatePresence mode="wait">
                <motion.div
                  key={visibleActiveTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18, ease: "easeInOut" }}
                  className="w-full"
                >
                  <Suspense fallback={<PageSkeleton stats={0} />}>
                    {renderContent()}
                  </Suspense>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
