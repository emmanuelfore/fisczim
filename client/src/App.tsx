import HROperations from "@/pages/hr/operations";
import { Suspense, lazy, useEffect, useRef, useState, Component, type ReactNode } from "react";

const HRPayslips = lazy(() => import("@/pages/hr/payslips"));
const HRDashboard = lazy(() => import("@/pages/hr/index"));
import { Link, Switch, Route, Redirect, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout, WorkspaceLayoutProvider } from "@/components/layout";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import NotFound from "@/pages/not-found";
import AuthPage from "@/pages/auth";
import LandingPage from "@/pages/landing";
import ForgotPasswordPage from "@/pages/forgot-password";
import ResetPasswordPage from "@/pages/reset-password";
import OnboardingPage from "@/pages/onboarding";
const Business = lazy(() => import("@/pages/business"));
const Dashboard = lazy(() => import("@/pages/dashboard"));
const ProductCataloguePage = lazy(() => import("@/pages/landing/ProductPages").then(({ ProductsPage }) => ({ default: ProductsPage })));
const IntegrationsPage = lazy(() => import("@/pages/landing/ProductPages").then(({ IntegrationsPage }) => ({ default: IntegrationsPage })));
const PointOfSalePage = lazy(() => import("@/pages/landing/ProductPages").then(({ PointOfSalePage }) => ({ default: PointOfSalePage })));
const HardwarePage = lazy(() => import("@/pages/landing/ProductPages").then(({ HardwarePage }) => ({ default: HardwarePage })));
const BomList = lazy(() => import("@/pages/manufacturing/bom-list"));
const BomDetails = lazy(() => import("@/pages/manufacturing/bom-details"));
const BomForm = lazy(() => import("@/pages/manufacturing/bom-form"));
const ProductionRunList = lazy(() => import("@/pages/manufacturing/production-run-list"));
const ProductionRunForm = lazy(() => import("@/pages/manufacturing/production-run-form"));
const ProductionRunDetails = lazy(() => import("@/pages/manufacturing/production-run-details"));
const WorkCenters = lazy(() => import("@/pages/manufacturing/work-centers"));
const Routings = lazy(() => import("@/pages/manufacturing/routings"));
const ManufacturingDashboard = lazy(() => import("@/pages/manufacturing/index"));
const ManufacturingReports = lazy(() => import("@/pages/manufacturing/reports"));
const MrpDashboard = lazy(() => import("@/pages/manufacturing/mrp-dashboard"));
const StandardCostsPage = lazy(() => import("@/pages/manufacturing/standard-costs"));

const InvoicesPage = lazy(() => import("@/pages/invoices"));
const FiscalBridgeOnlinePage = lazy(() => import("@/pages/fiscal-bridge"));
const CreateInvoicePage = lazy(() => import("@/pages/create-invoice"));
const InvoiceDetailsPage = lazy(() => import("@/pages/invoice-details"));
const InvoiceTemplateDesignerPage = lazy(() => import("@/pages/invoice-template-designer"));
const CustomersPage = lazy(() => import("@/pages/customers"));
const CustomerDetailsPage = lazy(() => import("@/pages/customer-details"));
const SuppliersPage = lazy(() => import("@/pages/suppliers"));
const FreightForwardersPage = lazy(() => import("@/pages/freight/forwarders"));
const ConsignmentsPage = lazy(() => import("@/pages/freight/consignments"));
const FreightDashboardPage = lazy(() => import("@/pages/freight/dashboard"));
const FreightReceivingPage = lazy(() => import("@/pages/freight/receiving"));
const FreightReportsPage = lazy(() => import("@/pages/freight/reports"));
const CrmEnquiriesPage = lazy(() => import("@/pages/crm"));
const CrmCommissionsPage = lazy(() => import("@/pages/crm/commissions"));
const VehiclesPage = lazy(() => import("@/pages/vehicles"));
const VehicleDetailPage = lazy(() => import("@/pages/vehicles/detail"));
const VehicleProfitabilityPage = lazy(() => import("@/pages/vehicles/profitability"));
const VehicleCostingPage = lazy(() => import("@/pages/vehicles/costing"));
const VehicleStatementsPage = lazy(() => import("@/pages/vehicles/statements"));
const VehicleAgreementsPage = lazy(() => import("@/pages/vehicles/agreements-list"));
const ExpensesPage = lazy(() => import("@/pages/expenses"));
const InventoryTransactionsPage = lazy(() => import("@/pages/inventory-transactions"));
const InventoryAdjustmentsPage = lazy(() => import("@/pages/inventory-adjustments"));
const StockAdjustmentsReportPage = lazy(() => import("@/pages/stock-adjustments-report"));
const InventoryStockCountsPage = lazy(() => import("@/pages/inventory-stock-counts"));
const ProductionPage = lazy(() => import("@/pages/production"));
const InventoryAccountPage = lazy(() => import("@/pages/inventory-account"));
const StockTransfersPage = lazy(() => import("@/pages/stock-transfers"));
const StockTransferFormPage = lazy(() => import("@/pages/stock-transfer-form"));
const StockTransferDetailsPage = lazy(() => import("@/pages/stock-transfer-details"));
const InventoryLocationsPage = lazy(() => import("@/pages/inventory-locations"));
const PurchaseOrdersPage = lazy(() => import("@/pages/purchase-orders"));
const ProcurementRequisitionsPage = lazy(() => import("@/pages/procurement-requisitions"));
const PurchaseOrderFormPage = lazy(() => import("@/pages/purchase-order-form"));
const PurchaseOrderDetailsPage = lazy(() => import("@/pages/purchase-order-details"));
const PurchaseReturnsPage = lazy(() => import("@/pages/purchase-returns"));
const PurchaseReturnFormPage = lazy(() => import("@/pages/purchase-return-form"));
const PurchaseReturnDetailsPage = lazy(() => import("@/pages/purchase-return-details"));
const GrvDetailsPage = lazy(() => import("@/pages/grv-details"));
const CreateGrv = lazy(() => import("@/pages/create-grv"));
const ProductsPage = lazy(() => import("@/pages/products"));
const BulkPriceAdjustmentPage = lazy(() => import("@/pages/bulk-price-adjustment"));
const SerialTrackingPage = lazy(() => import("@/pages/serial-tracking"));
const ServicesPage = lazy(() => import("@/pages/services"));
const TaxConfigPage = lazy(() => import("@/pages/tax-config"));
const SettingsPage = lazy(() => import("@/pages/settings"));
const ZimraSettingsPage = lazy(() => import("@/pages/zimra-settings"));
const FdmsTestPage = lazy(() => import("@/pages/fdms-test"));
const TeamSettingsPage = lazy(() => import("@/pages/team-settings"));
const UserProfilePage = lazy(() => import("@/pages/user-profile"));
const AuditLogsPage = lazy(() => import("@/pages/audit-logs"));
const RestaurantLayoutPage = lazy(() => import("@/pages/restaurant-layout"));
const QuotationsPage = lazy(() => import("@/pages/quotations"));
const CreateQuotationPage = lazy(() => import("@/pages/create-quotation"));
const FinancialReportsPage = lazy(() => import("@/pages/financial-reports"));
const DailySalesLedgerPage = lazy(() => import("@/pages/daily-sales-ledger"));
const InventoryAnalysisPage = lazy(() => import("@/pages/inventory/reports/analysis"));
const InventoryReportsPage = lazy(() => import("@/pages/inventory-reports"));
const RecurringInvoicesPage = lazy(() => import("@/pages/recurring-invoices"));
const ZimraLogsPage = lazy(() => import("@/pages/zimra-logs"));
const JobsPage = lazy(() => import("@/pages/jobs"));const ApiLogsPage = lazy(() => import("@/pages/api-logs"));
const POSPage = lazy(() => import("@/pages/pos"));
const MySalesPage = lazy(() => import("@/pages/my-sales"));
const PosReportsPage = lazy(() => import("@/pages/pos-reports"));
const RecentSalesPage = lazy(() => import("@/pages/recent-sales"));
const TaxReportsPage = lazy(() => import("@/pages/tax-reports"));
const BranchReportsPage = lazy(() => import("@/pages/branch-reports"));
const KDSPage = lazy(() => import("@/pages/kds"));
const LiveOrdersPage = lazy(() => import("@/pages/live-orders"));
const OrderStatusPage = lazy(() => import("@/pages/order-status"));
const SubscriptionPage = lazy(() => import("@/pages/subscription"));
import PosLoginPage from "@/pages/pos-login";
const ReportsPage = lazy(() => import("@/pages/reports"));
const SalesReportsDashboardPage = lazy(
  () => import("@/pages/sales-reports-dashboard"),
);
const StockTakePage = lazy(() => import("@/pages/stock-take"));
const PaymentsReceivedPage = lazy(() => import("@/pages/payments-received"));
const PaymentPreviewPage = lazy(() => import("@/pages/payment-preview"));
const CustomerStatementsPage = lazy(() => import("@/pages/customer-statements"));
const SupplierStatementsPage = lazy(() => import("@/pages/supplier-statements"));
const CashCollectionReportPage = lazy(() => import("@/pages/cash-collection-report-page"));
const BusFleetPage = lazy(() => import("@/pages/bus-fleet"));
const BusTripsPage = lazy(() => import("@/pages/bus-trips"));
const BusTrackingPage = lazy(() => import("@/pages/bus-tracking"));
const BusConductorsPage = lazy(() => import("@/pages/bus-conductors"));
const DailyReportPage = lazy(() => import("@/pages/bus-reports/daily"));
const RangeReportPage = lazy(() => import("@/pages/bus-reports/range"));
const ConductorReportPage = lazy(() => import("@/pages/bus-reports/conductor"));
const CashupReportPage = lazy(() => import("@/pages/bus-reports/cashup"));
const BusTripPerformancePage = lazy(() => import("@/pages/bus-trip-performance"));
const BusManifestPage = lazy(() => import("@/pages/bus-manifest"));
const BusTicketDetailsPage = lazy(() => import("@/pages/bus-ticket-details"));
const BusDashboardPage = lazy(() => import("@/pages/bus-dashboard"));
const AccountingCOAPage = lazy(() => import("@/pages/accounting-coa"));
const AccountingJournalPage = lazy(() => import("@/pages/accounting-journal"));
const TrialBalancePage = lazy(() => import("@/pages/accounting-trial-balance"));
const GeneralLedgerPage = lazy(() => import("@/pages/accounting-ledger"));
const SupplierInvoicesPage = lazy(() => import("@/pages/supplier-invoices"));
const SupplierCreditNotesPage = lazy(() => import("@/pages/supplier-credit-notes"));
const SupplierInvoiceDetailsPage = lazy(() => import("@/pages/supplier-invoice-details"));
const SupplierInvoiceFormPage = lazy(() => import("@/pages/supplier-invoice-form"));
const SalesOrdersPage = lazy(() => import("@/pages/sales-orders"));
const PickListsPage = lazy(() => import("@/pages/pick-lists"));
const CreateSalesOrderPage = lazy(() => import("@/pages/create-sales-order"));
const SalesOrderDetailsPage = lazy(() => import("@/pages/sales-order-details"));
const CompoundProductsPage = lazy(() => import("@/pages/compound-products"));
const CreateCompoundProductPage = lazy(() => import("@/pages/create-compound-product"));
const SalesOrderReportsPage = lazy(() => import("@/pages/sales-order-reports"));
const StockReceiptPage = lazy(() => import("@/pages/stock-receipt"));
const CashbookPage = lazy(() => import("@/pages/cashbook"));
const AgingReportsPage = lazy(() => import("@/pages/aging-reports"));
const CostCentersPage = lazy(() => import("@/pages/cost-centers"));
const FixedAssetsPage = lazy(() => import("@/pages/fixed-assets"));
const DepreciationRecordsPage = lazy(() => import("@/pages/depreciation-records"));
const FinancialPeriodsPage = lazy(() => import("@/pages/financial-periods"));
const VatReturnPage = lazy(() => import("@/pages/vat-return"));
const BankReconciliationPage = lazy(() => import("@/pages/bank-reconciliation"));
const AccountLedgerPage = lazy(() => import("@/pages/account-drilled-ledger"));
const DebtorAnalysisPage = lazy(() => import("@/pages/debtor-analysis"));
const CreditorAnalysisPage = lazy(() => import("@/pages/creditor-analysis"));
const OpeningBalancesPage = lazy(() => import("@/pages/opening-balances"));
const AccountingAuditTrailPage = lazy(() => import("@/pages/accounting-audit-trail"));
const AllocationWorkbenchPage = lazy(() => import("@/pages/allocation-workbench"));
const AccountingDashboardPage = lazy(() => import("@/pages/accounting-dashboard"));
const AccountingSegmentsPage = lazy(() => import("@/pages/accounting-segments"));
const ApprovalsPage = lazy(() => import("@/pages/approvals"));
const PartnershipSalesReportPage = lazy(() => import("@/pages/partnership-sales-report"));
const HRPayrollRuns = lazy(() => import("@/pages/hr/payroll"));
const HRRegistration = lazy(() => import("@/pages/hr/registration-report"));
const HREmployees = lazy(() => import("@/pages/hr/employees"));
const HRPositions = lazy(() => import("@/pages/hr/positions"));
const HRLoans = lazy(() => import("@/pages/hr/loans"));
const HRLeave = lazy(() => import("@/pages/hr/leave"));
const HRPeople = lazy(() => import("@/pages/hr/people"));
const HREmployerSettings = lazy(() => import("@/pages/hr/settings"));
const HRSetup = lazy(() => import("@/pages/hr/setup"));
const HrRunReport = lazy(() => import("@/pages/hr/run-report"));
const HRPayrollReportsHub = lazy(() => import("@/pages/hr/direct-reports"));
const HRPayrollReportBuilder = lazy(() => import("@/pages/hr/report-builder"));
import { isHrOnly, isFocusedProduct } from "@/lib/product-scope";
const HRZimraReports = lazy(() => import("@/pages/hr/zimra-reports"));
const HRStatutoryRemittances = lazy(() => import("@/pages/hr/remittances"));
const HRSop = lazy(() => import("@/pages/hr/sop"));
const SystemConfigPage = lazy(() => import("@/pages/mx-3f7a"));
const MaterialDocumentLedger = lazy(() => import("@/pages/inventory/reports/ledger"));
const StockOverview = lazy(() => import("@/pages/inventory/reports/overview"));
const HistoricalStock = lazy(() => import("@/pages/inventory/reports/historical"));
const DeadStockReportPage = lazy(() => import("@/pages/inventory/reports/dead-stock"));
const ProductionReportPage = lazy(() => import("@/pages/inventory/reports/production"));
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { NAV_PERMISSION_MAP } from "@shared/permissions";
import { useCompanies } from "@/hooks/use-companies";
import { useActiveCompany } from "@/hooks/use-active-company";
import { insertBusRouteSchema, type BusRouteCloud } from "@shared/schema";
import { useIsOnline } from "@/hooks/use-is-online";
import { useBranding } from "@/hooks/use-branding";
import { brand } from "@/lib/branding";
import { ThemeManager } from "@/components/theme-manager";
import { getCompanyHomeRoute } from "@/lib/company-home-route";
import { isPathInScope, HR_HOME_PATH } from "@/lib/product-scope";
function useBoundedLoading(loading: boolean, maxMs = 5000): boolean {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!loading) {
      setTimedOut(false);
      return;
    }
    setTimedOut(false);
    const timer = setTimeout(() => setTimedOut(true), maxMs);
    return () => clearTimeout(timer);
  }, [loading, maxMs]);

  return loading && !timedOut;
}

function LoadingScreen({ message = "Opening your workspace…" }: { message?: string }) {
  return (
    <div className="min-h-screen grid place-items-center bg-background px-6" role="status" aria-live="polite">
      <div className="loading-fade flex flex-col items-center gap-4">
        <img src={brand.loadingLogo ?? brand.logo} alt="" className="h-8 w-auto opacity-80" />
        <div className="relative h-1 w-44 overflow-hidden rounded-full bg-slate-200/80">
          <div className="loading-bar-fill absolute inset-y-0 left-0 w-1/3 rounded-full bg-primary" />
        </div>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}

function RouteFallback() {
  return <LoadingScreen message="Loading this page…" />;
}

function WorkspaceFallback({
  isFetching,
  isOnline,
  onRetry,
}: {
  isFetching: boolean;
  isOnline: boolean;
  onRetry: () => unknown;
}) {
  const justStarted = useBoundedLoading(isFetching, 6_000);
  if (isOnline && justStarted) return <LoadingScreen message="Loading your companies…" />;

  return (
    <div className="min-h-screen grid place-items-center bg-background px-6" role="status" aria-live="polite">
      <div className="loading-fade flex w-full max-w-sm flex-col items-center gap-4 text-center">
        <img src={brand.loadingLogo ?? brand.logo} alt="" className="h-8 w-auto opacity-80" />
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">
            {!isOnline ? "Waiting for a connection" : isFetching ? "Your companies are taking longer to load" : "Couldn’t load your companies"}
          </p>
          <p className="text-xs text-muted-foreground">
            {isFetching && isOnline ? "We’re still trying to reach the server." : "Check your connection and try again."}
          </p>
        </div>
        <button
          onClick={() => void onRetry()}
          disabled={isFetching}
          className="rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-60"
        >
          Retry now
        </button>
      </div>
    </div>
  );
}

function ProtectedRoute({
  component: Component,
}: {
  component: React.ComponentType;
}) {
  const { user, isLoading: isLoadingAuth } = useAuth();
  const {
    data: companies,
    isFetching: isFetchingCompanies,
    isError: isCompaniesError,
    refetch: refetchCompanies,
  } = useCompanies(!!user, user?.id ?? null);
  const { activeCompany } = useActiveCompany(
    !!user,
    user?.id ?? null,
  );
  const { canAccessPath, can, isLoading: isLoadingPermissions } = usePermissions();
  const [location, setLocation] = useLocation();
  const isOnline = useIsOnline();
  const hasRedirectedToPosRef = useRef(false);

  const isPosPath = location.startsWith("/pos");
  const isOffline = !isOnline || isCompaniesError;
  const pathPermission = NAV_PERMISSION_MAP[location.split("?")[0]];
  const activeRole = (activeCompany as any)?.role;
  const isCashier = activeRole === "cashier" && !user?.isSuperAdmin;

  const isLoading = useBoundedLoading(isLoadingAuth);
  const isCheckingPermissions = useBoundedLoading(
    !!user && !user.isSuperAdmin && isLoadingPermissions,
  );

  useEffect(() => {
    if (
      isOffline &&
      isCashier &&
      !isPosPath &&
      !hasRedirectedToPosRef.current
    ) {
      hasRedirectedToPosRef.current = true;
      setLocation("/pos");
    }
  }, [isOffline, isCashier, isPosPath, setLocation]);

  if (isLoading) return <LoadingScreen />;

  // No user at all — if offline send to /pos (they may have cached data),
  // if online send to /auth
  if (!user) return <Redirect to="/auth" />;

  // An HR-only build doesn't ship the rest of the platform. Checked here, at the
  // single chokepoint every protected screen passes through, rather than route by
  // route — and before the role fallbacks below, so a super admin can't reach an
  // out-of-scope screen either.
  if (!isPathInScope(location)) return <Redirect to={HR_HOME_PATH} />;
  // Memberships are still resolving: login warm-up, a slow link, or the query's
  // retry backoff. Show one honest, self-healing state instead of a shell with
  // no company context (empty dashboards, dead navigation).
  if (!Array.isArray(companies)) {
    return (
      <WorkspaceFallback
        isFetching={isFetchingCompanies}
        isOnline={isOnline}
        onRetry={() => refetchCompanies({ cancelRefetch: false })}
      />
    );
  }
  if (isCheckingPermissions) return <LoadingScreen message="Checking your workspace access…" />;

  // Redirect to onboarding if online and company list is definitively empty
  if (!isOffline && companies && companies.length === 0) {
    if (location !== "/onboarding") return <Redirect to="/onboarding" />;
  }

  if (!isOffline && activeCompany && !user?.isSuperAdmin) {
    // Paths that are always accessible to any authenticated company member
    const isAllowedPath =
      isPosPath ||
      location.startsWith("/profile") ||
      location.startsWith("/subscription") ||
      location.startsWith("/approvals");
    if (isCashier && !isAllowedPath) return <Redirect to="/pos" />;
    // canAccessPath now returns false for any path not in NAV_PERMISSION_MAP (deny-by-default).
    // We skip the check for explicitly allowed paths above.
    if (!isAllowedPath && !canAccessPath(location.split("?")[0])) {
      if (can("nav.pos")) return <Redirect to="/pos" />;
      if (can("nav.dashboard")) return <Redirect to="/dashboard" />;
    }

    if (location === "/dashboard") {
      const homeRoute = getCompanyHomeRoute(companies, user);
      if (homeRoute !== "/dashboard") return <Redirect to={homeRoute} />;
    }
  }

  return (
    <RouteContent standalone={location === "/pos" || location === "/pos/my-sales"}>
      <Component />
    </RouteContent>
  );
}

function RouteContent({ children, standalone = false }: { children: ReactNode; standalone?: boolean }) {
  const [location] = useLocation();
  const loading = standalone ? (
    <RouteFallback />
  ) : (
    <Layout>
      <div className="px-4 py-8 text-sm text-muted-foreground" role="status">Loading this page…</div>
    </Layout>
  );

  return (
    <ErrorBoundary key={location} route inWorkspace={!standalone}>
      <Suspense fallback={loading}>{children}</Suspense>
    </ErrorBoundary>
  );
}

function OnboardingRoute() {
  const { user, isLoading: isLoadingAuth } = useAuth();
  const {
    data: companies,
    isFetching: isFetchingCompanies,
    isError,
    refetch: refetchCompanies,
  } = useCompanies(!!user, user?.id ?? null);
  const isOnline = useIsOnline();

  const isLoading = useBoundedLoading(isLoadingAuth);

  if (isLoading) return <LoadingScreen />;
  if (!user) return <Redirect to="/auth" />;

  if (!Array.isArray(companies)) {
    return (
      <WorkspaceFallback
        isFetching={isFetchingCompanies}
        isOnline={isOnline}
        onRetry={() => refetchCompanies({ cancelRefetch: false })}
      />
    );
  }

  // If offline, onboarding cannot create a company. Only cashiers should be sent to POS.
  if (!isOnline || isError) {
    const role = Array.isArray(companies)
      ? (companies[0] as any)?.role
      : undefined;
    const isCashier = role === "cashier" && !user?.isSuperAdmin;
    return (
      <Redirect
        to={isCashier ? "/pos" : getCompanyHomeRoute(companies, user)}
      />
    );
  }

  // If we have companies, we shouldn't be here
  if (companies && companies.length > 0) {
    return <Redirect to={getCompanyHomeRoute(companies, user)} />;
  }

  return <OnboardingPage />;
}

function AuthRedirect() {
  const { user, isLoading: isLoadingAuth } = useAuth();
  const {
    data: companies,
    isFetching: isFetchingCompanies,
    refetch: refetchCompanies,
  } = useCompanies(!!user, user?.id ?? null);
  const isOnline = useIsOnline();

  const isLoading = useBoundedLoading(isLoadingAuth);

  if (isLoading) return <LoadingScreen />;
  if (!user) return <Redirect to="/auth" />;
  if (!Array.isArray(companies)) {
    return (
      <WorkspaceFallback
        isFetching={isFetchingCompanies}
        isOnline={isOnline}
        onRetry={() => refetchCompanies({ cancelRefetch: false })}
      />
    );
  }

  return <Redirect to={getCompanyHomeRoute(companies, user)} />;
}

function DashboardHome() {
  const { activeCompany } = useActiveCompany();
  return !isFocusedProduct && activeCompany?.id === 18 ? <Business /> : <Dashboard />;
}

function Router() {
  const { user, isLoading: rawAuthLoading } = useAuth();
  const [location] = useLocation();
  const isOnline = useIsOnline();
  const isLoading = useBoundedLoading(rawAuthLoading);

  if (isLoading) return <LoadingScreen />;

  return (
    <ErrorBoundary key={location} route>
    <Suspense fallback={<RouteFallback />}>
    <Switch>
      <Route path="/auth">{user ? <AuthRedirect /> : <AuthPage />}</Route>
      <Route path="/forgot-password" component={ForgotPasswordPage} />
      <Route path="/reset-password" component={ResetPasswordPage} />
      <Route path="/pos-login">
        {() => (isPathInScope("/pos-login") ? <PosLoginPage /> : <Redirect to={HR_HOME_PATH} />)}
      </Route>

      <Route path="/onboarding" component={OnboardingRoute} />

      <Route path="/business">{() => <Redirect to="/dashboard" replace />}</Route>
      <Route path="/standard-dashboard">{() => <ProtectedRoute component={Dashboard} />}</Route>
      <Route path="/dashboard">
        {() => <ProtectedRoute component={DashboardHome} />}
      </Route>
      <Route path="/invoices">
        {() => <ProtectedRoute component={InvoicesPage} />}
      </Route>
      <Route path="/fiscal-bridge">
        {() => <ProtectedRoute component={FiscalBridgeOnlinePage} />}
      </Route>
      <Route path="/invoices/new">
        {() => <ProtectedRoute component={CreateInvoicePage} />}
      </Route>
      <Route path="/invoice-templates">
        {() => <ProtectedRoute component={InvoiceTemplateDesignerPage} />}
      </Route>
      <Route path="/invoices/:id">
        {() => <ProtectedRoute component={InvoiceDetailsPage} />}
      </Route>
      <Route path="/customers">
        {() => <ProtectedRoute component={CustomersPage} />}
      </Route>
      <Route path="/customers/:id">
        {() => <ProtectedRoute component={CustomerDetailsPage} />}
      </Route>
      <Route path="/suppliers">
        {() => <ProtectedRoute component={SuppliersPage} />}
      </Route>
      <Route path="/expenses">
        {() => <ProtectedRoute component={ExpensesPage} />}
      </Route>
      <Route path="/inventory/reports/projected-sales">
        {() => <ProtectedRoute component={InventoryAnalysisPage} />}
      </Route>
      <Route path="/inventory/reports/replenishment">
        {() => <ProtectedRoute component={InventoryAnalysisPage} />}
      </Route>
      <Route path="/inventory/reports/stock-takes">
        {() => <ProtectedRoute component={InventoryAnalysisPage} />}
      </Route>
      <Route path="/inventory/reports/transfers">
        {() => <ProtectedRoute component={InventoryAnalysisPage} />}
      </Route>
      <Route path="/inventory/reports/ledger">
        {() => <ProtectedRoute component={MaterialDocumentLedger} />}
      </Route>
      <Route path="/inventory/reports/overview">
        {() => <ProtectedRoute component={StockOverview} />}
      </Route>
      <Route path="/inventory/reports/historical">
        {() => <ProtectedRoute component={HistoricalStock} />}
      </Route>
      <Route path="/inventory/reports/dead-stock">
        {() => <ProtectedRoute component={DeadStockReportPage} />}
      </Route>
      <Route path="/inventory/reports/production">
        {() => <ProtectedRoute component={ProductionReportPage} />}
      </Route>
      <Route path="/inventory/production">
        {() => <ProtectedRoute component={ProductionPage} />}
      </Route>
      <Route path="/manufacturing/bom">
        {() => <ProtectedRoute component={BomList} />}
      </Route>
      <Route path="/manufacturing/bom/new">
        {() => <ProtectedRoute component={BomForm} />}
      </Route>
      <Route path="/manufacturing/bom/:id">
        {() => <ProtectedRoute component={BomDetails} />}
      </Route>
      <Route path="/manufacturing/production-runs">
        {() => <ProtectedRoute component={ProductionRunList} />}
      </Route>
      <Route path="/manufacturing/work-orders">
        {() => <Redirect to="/manufacturing/production-runs" />}
      </Route>
      <Route path="/manufacturing/production-runs/new">
        {() => <ProtectedRoute component={ProductionRunForm} />}
      </Route>
      <Route path="/manufacturing/production-runs/:id">
        {() => <ProtectedRoute component={ProductionRunDetails} />}
      </Route>
      <Route path="/manufacturing/work-centers">
        {() => <ProtectedRoute component={WorkCenters} />}
      </Route>
      <Route path="/manufacturing/standard-costs">
        {() => <ProtectedRoute component={StandardCostsPage} />}
      </Route>
      <Route path="/manufacturing/routings">
        {() => <ProtectedRoute component={Routings} />}
      </Route>
      <Route path="/manufacturing/mrp">
        {() => <ProtectedRoute component={MrpDashboard} />}
      </Route>
      <Route path="/manufacturing/reports">
        {() => <ProtectedRoute component={ManufacturingReports} />}
      </Route>
      <Route path="/manufacturing">
        {() => <ProtectedRoute component={ManufacturingDashboard} />}
      </Route>
      <Route path="/inventory/procurement-requisitions">
        {() => <ProtectedRoute component={ProcurementRequisitionsPage} />}
      </Route>
      <Route path="/inventory/purchase-orders">
        {() => <ProtectedRoute component={PurchaseOrdersPage} />}
      </Route>
      <Route path="/inventory/purchase-orders/new">
        {() => <ProtectedRoute component={PurchaseOrderFormPage} />}
      </Route>
      <Route path="/inventory/purchase-orders/:id">
        {() => <ProtectedRoute component={PurchaseOrderDetailsPage} />}
      </Route>
      <Route path="/inventory/purchase-returns">
        {() => <ProtectedRoute component={PurchaseReturnsPage} />}
      </Route>
      <Route path="/inventory/purchase-returns/new">
        {() => <ProtectedRoute component={PurchaseReturnFormPage} />}
      </Route>
      <Route path="/inventory/purchase-returns/:id">
        {() => <ProtectedRoute component={PurchaseReturnDetailsPage} />}
      </Route>
      <Route path="/inventory">
        {() => <ProtectedRoute component={InventoryTransactionsPage} />}
      </Route>
      <Route path="/inventory/adjustments">
        {() => <ProtectedRoute component={InventoryAdjustmentsPage} />}
      </Route>
      <Route path="/inventory/adjustments/report">
        {() => <ProtectedRoute component={StockAdjustmentsReportPage} />}
      </Route>
      <Route path="/inventory/stock-counts">
        {() => <ProtectedRoute component={InventoryStockCountsPage} />}
      </Route>
      <Route path="/inventory/bulk-adjust">
        {() => <Redirect to="/inventory/adjustments" />}
      </Route>
      <Route path="/inventory/stock-take">
        {() => <ProtectedRoute component={StockTakePage} />}
      </Route>
      <Route path="/inventory/account">
        {() => <ProtectedRoute component={InventoryAccountPage} />}
      </Route>
      <Route path="/inventory/transfers">
        {() => <ProtectedRoute component={StockTransfersPage} />}
      </Route>
      <Route path="/inventory/transfers/new">
        {() => <ProtectedRoute component={StockTransferFormPage} />}
      </Route>
      <Route path="/inventory/transfers/:id">
        {() => <ProtectedRoute component={StockTransferDetailsPage} />}
      </Route>
      <Route path="/inventory/locations">
        {() => <ProtectedRoute component={InventoryLocationsPage} />}
      </Route>
      <Route path="/inventory/grvs/new">
        {() => <ProtectedRoute component={CreateGrv} />}
      </Route>
      <Route path="/inventory/grvs/:id">
        {() => <ProtectedRoute component={GrvDetailsPage} />}
      </Route>
      <Route path="/sales-reports/:reportKey?">
        {() => <ProtectedRoute component={SalesReportsDashboardPage} />}
      </Route>
      <Route path="/reports/inventory">
        {() => <ProtectedRoute component={InventoryReportsPage} />}
      </Route>
      <Route path="/reports/financial">
        {() => <Redirect to="/accounting/reports/financial" />}
      </Route>
      <Route path="/reports/daily">
        {() => <ProtectedRoute component={DailySalesLedgerPage} />}
      </Route>
      <Route path="/products/bulk-adjust">
        {() => <ProtectedRoute component={BulkPriceAdjustmentPage} />}
      </Route>
      <Route path="/products">
        {() => <ProtectedRoute component={ProductsPage} />}
      </Route>
      <Route path="/serial-tracking">
        {() => <ProtectedRoute component={SerialTrackingPage} />}
      </Route>
      <Route path="/suppliers">
        {user ? <SuppliersPage /> : <Redirect to="/auth" />}
      </Route>
      <Route path="/freight">
        {user ? <RouteContent><FreightDashboardPage /></RouteContent> : <Redirect to="/auth" />}
      </Route>
      <Route path="/freight/forwarders">
        {user ? <RouteContent><FreightForwardersPage /></RouteContent> : <Redirect to="/auth" />}
      </Route>
      <Route path="/freight/consignments">
        {user ? <RouteContent><ConsignmentsPage /></RouteContent> : <Redirect to="/auth" />}
      </Route>
      <Route path="/freight/receiving">
        {user ? <RouteContent><FreightReceivingPage /></RouteContent> : <Redirect to="/auth" />}
      </Route>
      <Route path="/freight/reports">
        {user ? <RouteContent><FreightReportsPage /></RouteContent> : <Redirect to="/auth" />}
      </Route>
      {/* ProtectedRoute, not a bare `user ?` check: the CRM has its own nav.crm
          permission, and this is the only place that permission is enforced. A raw
          redirect here also bounced a refresh to /auth while the session hydrated. */}
      <Route path="/crm">
        {() => <ProtectedRoute component={CrmEnquiriesPage} />}
      </Route>
      <Route path="/crm/enquiries">
        {() => <ProtectedRoute component={CrmEnquiriesPage} />}
      </Route>
      <Route path="/crm/commissions">
        {() => <ProtectedRoute component={CrmCommissionsPage} />}
      </Route>
      <Route path="/vehicles">
        {() => <ProtectedRoute component={VehiclesPage} />}
      </Route>
      <Route path="/vehicles/profitability">
        {() => <ProtectedRoute component={VehicleProfitabilityPage} />}
      </Route>
      <Route path="/vehicles/costing">
        {() => <ProtectedRoute component={VehicleCostingPage} />}
      </Route>
      <Route path="/vehicles/statements">
        {() => <ProtectedRoute component={VehicleStatementsPage} />}
      </Route>
      <Route path="/vehicles/agreements">
        {() => <ProtectedRoute component={VehicleAgreementsPage} />}
      </Route>
      <Route path="/vehicles/:id">
        {() => <ProtectedRoute component={VehicleDetailPage} />}
      </Route>
      <Route path="/services">
        {() => <Redirect to="/products" />}
      </Route>
      <Route path="/tax-config">
        {() => <ProtectedRoute component={TaxConfigPage} />}
      </Route>
      <Route path="/settings">
        {() => <ProtectedRoute component={SettingsPage} />}
      </Route>
      <Route path="/approvals">
        {() => <ProtectedRoute component={ApprovalsPage} />}
      </Route>
      <Route path="/currencies">
        {() => <Redirect to="/settings?tab=currencies" />}
      </Route>
      <Route path="/audit-logs">
        {() => <ProtectedRoute component={AuditLogsPage} />}
      </Route>
      <Route path="/team-settings">
        {() => <ProtectedRoute component={TeamSettingsPage} />}
      </Route>
      <Route path="/system/mx-3f7a">
        {() => <ProtectedRoute component={SystemConfigPage} />}
      </Route>
      <Route path="/reports/pos">
        {() => <ProtectedRoute component={PosReportsPage} />}
      </Route>
      <Route path="/reports/tax">
        {() => <ProtectedRoute component={TaxReportsPage} />}
      </Route>
      <Route path="/reports/branches">
        {() => <ProtectedRoute component={BranchReportsPage} />}
      </Route>
      <Route path="/reports/customer-statements">
        {() => <ProtectedRoute component={CustomerStatementsPage} />}
      </Route>
      <Route path="/reports/supplier-statements">
        {() => <ProtectedRoute component={SupplierStatementsPage} />}
      </Route>
      <Route path="/reports/cash-collection">
        {() => <ProtectedRoute component={CashCollectionReportPage} />}
      </Route>
      <Route path="/reports/partnership-sales">
        {() => <ProtectedRoute component={PartnershipSalesReportPage} />}
      </Route>
      <Route path="/reports-module">{() => <Redirect to="/reports" />}</Route>
      <Route path="/reports/sales">
        {() => <Redirect to="/sales-reports" />}
      </Route>
      <Route path="/reports/sales-by-customer">
        {() => <Redirect to="/sales-reports/customers" />}
      </Route>
      <Route path="/reports/sales-by-item">
        {() => <Redirect to="/sales-reports/items" />}
      </Route>
      <Route path="/reports/:reportKey?">
        {() => <ProtectedRoute component={ReportsPage} />}
      </Route>
      <Route path="/payments-received/:id?">
        {() => <ProtectedRoute component={PaymentsReceivedPage} />}
      </Route>
      <Route path="/payments/:id/preview">
        {() => <ProtectedRoute component={PaymentPreviewPage} />}
      </Route>
      <Route path="/profile">
        {() => <ProtectedRoute component={UserProfilePage} />}
      </Route>
      <Route path="/restaurant/layout">
        {() => <ProtectedRoute component={RestaurantLayoutPage} />}
      </Route>
      <Route path="/zimra-settings">
        {() => <ProtectedRoute component={ZimraSettingsPage} />}
      </Route>
      <Route path="/zimra-logs">
        {() => <ProtectedRoute component={ZimraLogsPage} />}
      </Route>
      <Route path="/jobs">
        {() => <ProtectedRoute component={JobsPage} />}
      </Route>
      <Route path="/api-logs">
        {() => <ProtectedRoute component={ApiLogsPage} />}
      </Route>
      <Route path="/fdms-test">
        {() => <ProtectedRoute component={FdmsTestPage} />}
      </Route>
      <Route path="/restaurant/layout">
        {() => <ProtectedRoute component={RestaurantLayoutPage} />}
      </Route>
      <Route path="/quotations">
        {() => <ProtectedRoute component={QuotationsPage} />}
      </Route>
      <Route path="/sales-orders">
        {() => <ProtectedRoute component={SalesOrdersPage} />}
      </Route>
      <Route path="/pick-lists">
        {() => <ProtectedRoute component={PickListsPage} />}
      </Route>
      <Route path="/sales-orders/new">
        <ProtectedRoute component={CreateSalesOrderPage} />
      </Route>
      <Route path="/sales-orders/:id/edit">
        <ProtectedRoute component={CreateSalesOrderPage} />
      </Route>
      <Route path="/sales-orders/:id">
        {() => <ProtectedRoute component={SalesOrderDetailsPage} />}
      </Route>
      <Route path="/compound-products/new">
        {() => <ProtectedRoute component={CreateCompoundProductPage} />}
      </Route>
      <Route path="/compound-products/:id/edit">
        {() => <ProtectedRoute component={CreateCompoundProductPage} />}
      </Route>
      <Route path="/compound-products">
        {() => <ProtectedRoute component={CompoundProductsPage} />}
      </Route>
      <Route path="/sales-order-reports">
        {() => <ProtectedRoute component={SalesOrderReportsPage} />}
      </Route>
      <Route path="/stock-receipt">
        {() => <ProtectedRoute component={StockReceiptPage} />}
      </Route>
      <Route path="/quotations/new">
        {() => <ProtectedRoute component={CreateQuotationPage} />}
      </Route>
      <Route path="/quotations/:id">
        {() => <ProtectedRoute component={CreateQuotationPage} />}
      </Route>
      <Route path="/recurring">
        {() => <ProtectedRoute component={RecurringInvoicesPage} />}
      </Route>
      <Route path="/subscription">
        {() => <ProtectedRoute component={SubscriptionPage} />}
      </Route>
      <Route path="/pos/my-sales">
        {() => <ProtectedRoute component={MySalesPage} />}
      </Route>
      <Route path="/pos/reports">{() => <Redirect to="/reports/pos" />}</Route>
      <Route path="/pos/all-sales">
        {() => <ProtectedRoute component={RecentSalesPage} />}
      </Route>
      <Route path="/pos">{() => <ProtectedRoute component={POSPage} />}</Route>
      <Route path="/pos-settings">
        {() => <Redirect to="/settings?tab=pos" />}
      </Route>
      <Route path="/bus/fleet">
        {() => <ProtectedRoute component={BusFleetPage} />}
      </Route>
      <Route path="/bus/dashboard">
        {() => <ProtectedRoute component={BusDashboardPage} />}
      </Route>
      <Route path="/bus/trips">
        {() => <ProtectedRoute component={BusTripsPage} />}
      </Route>
      <Route path="/bus/tracking">
        {() => <ProtectedRoute component={BusTrackingPage} />}
      </Route>
      <Route path="/bus/conductors">
        {() => <ProtectedRoute component={BusConductorsPage} />}
      </Route>
      <Route path="/bus/reports/daily">
        {() => <ProtectedRoute component={DailyReportPage} />}
      </Route>
      <Route path="/bus/reports/range">
        {() => <ProtectedRoute component={RangeReportPage} />}
      </Route>
      <Route path="/bus/reports/conductor">
        {() => <ProtectedRoute component={ConductorReportPage} />}
      </Route>
      <Route path="/bus/reports/cashup">
        {() => <ProtectedRoute component={CashupReportPage} />}
      </Route>
      <Route path="/bus/reports">
        {() => <Redirect to="/bus/reports/daily" />}
      </Route>
      <Route path="/bus/trip-performance">
        {() => <ProtectedRoute component={BusTripPerformancePage} />}
      </Route>
      <Route path="/bus/manifest">
        {() => <ProtectedRoute component={BusManifestPage} />}
      </Route>
      <Route path="/bus/tickets">
        {() => <ProtectedRoute component={BusTicketDetailsPage} />}
      </Route>
      <Route path="/restaurant/kds">
        {() => <ProtectedRoute component={KDSPage} />}
      </Route>
      <Route path="/restaurant/orders">
        {() => <ProtectedRoute component={LiveOrdersPage} />}
      </Route>
      <Route path="/order-status" component={OrderStatusPage} />
      <Route path="/accounting/coa">
        {() => <ProtectedRoute component={AccountingCOAPage} />}
      </Route>
      <Route path="/accounting/segments">
        {() => <ProtectedRoute component={AccountingSegmentsPage} />}
      </Route>
      <Route path="/accounting/dashboard">
        {() => <ProtectedRoute component={AccountingDashboardPage} />}
      </Route>
      <Route path="/accounting/opening-balances">
        {() => <ProtectedRoute component={OpeningBalancesPage} />}
      </Route>
      <Route path="/accounting/journal">
        {() => <ProtectedRoute component={AccountingJournalPage} />}
      </Route>
      <Route path="/accounting/audit-trail">
        {() => <ProtectedRoute component={AccountingAuditTrailPage} />}
      </Route>
      <Route path="/accounting/allocations">
        {() => <ProtectedRoute component={AllocationWorkbenchPage} />}
      </Route>
      <Route path="/accounting/reports/trial-balance">
        {() => <ProtectedRoute component={TrialBalancePage} />}
      </Route>
      <Route path="/accounting/reports/ledger">
        {() => <ProtectedRoute component={GeneralLedgerPage} />}
      </Route>
      <Route path="/accounting/reports/financial">
        {() => <ProtectedRoute component={FinancialReportsPage} />}
      </Route>
      <Route path="/accounting/reports/balance-sheet">
        {() => <ProtectedRoute component={FinancialReportsPage} />}
      </Route>
      <Route path="/accounting/reports/cash-flow">
        {() => <ProtectedRoute component={FinancialReportsPage} />}
      </Route>
      <Route path="/accounting/accounts-receivable">
        {() => <ProtectedRoute component={AgingReportsPage} />}
      </Route>
      <Route path="/accounting/accounts-payable">
        {() => <ProtectedRoute component={AgingReportsPage} />}
      </Route>
      <Route path="/accounting/reports/aging">
        {() => <ProtectedRoute component={AgingReportsPage} />}
      </Route>
      <Route path="/accounting/reports/cost-centers">
        {() => <ProtectedRoute component={CostCentersPage} />}
      </Route>
      <Route path="/accounting/reports/vat-return">
        {() => <ProtectedRoute component={VatReturnPage} />}
      </Route>
      <Route path="/accounting/fixed-assets">
        {() => <ProtectedRoute component={FixedAssetsPage} />}
      </Route>
      <Route path="/accounting/fixed-assets/depreciation">
        {() => <ProtectedRoute component={DepreciationRecordsPage} />}
      </Route>
      <Route path="/accounting/reconciliation">
        {() => <ProtectedRoute component={BankReconciliationPage} />}
      </Route>
      <Route path="/accounting/periods">
        {() => <ProtectedRoute component={FinancialPeriodsPage} />}
      </Route>
      <Route path="/accounting/ledger/:id">
        {() => <ProtectedRoute component={AccountLedgerPage} />}
      </Route>
      <Route path="/accounting/debtors/:id">
        {() => <ProtectedRoute component={DebtorAnalysisPage} />}
      </Route>
      <Route path="/accounting/creditors/:id">
        {() => <ProtectedRoute component={CreditorAnalysisPage} />}
      </Route>
      <Route path="/accounting/cashbook">
        {() => <ProtectedRoute component={CashbookPage} />}
      </Route>
      <Route path="/supplier-invoices">
        {() => <ProtectedRoute component={SupplierInvoicesPage} />}
      </Route>
      <Route path="/supplier-invoices/new">
        {() => <ProtectedRoute component={SupplierInvoiceFormPage} />}
      </Route>
      <Route path="/supplier-invoices/:id">
        {() => <ProtectedRoute component={SupplierInvoiceDetailsPage} />}
      </Route>
      <Route path="/supplier-credit-notes">
        {() => <ProtectedRoute component={SupplierCreditNotesPage} />}
      </Route>
      <Route path="/supplier-credit-notes/new">
        {() => <ProtectedRoute component={SupplierInvoiceFormPage} />}
      </Route>
      <Route path="/payroll">
        {() => <Redirect to="/hr/payroll" />}
      </Route>
      <Route path="/hr">
        {() => <ProtectedRoute component={HRDashboard} />}
      </Route>
      <Route path="/hr/operations">{() => <ProtectedRoute component={HROperations} />}</Route>
      <Route path="/hr/payroll">
        {() => <ProtectedRoute component={HRPayrollRuns} />}
      </Route>
      <Route path="/hr/payroll/:runId/payslips">
        {() => <ProtectedRoute component={HRPayslips} />}
      </Route>
      <Route path="/hr/payroll/:runId/report">
        {() => <ProtectedRoute component={HrRunReport} />}
      </Route>
      {isHrOnly && <Route path="/hr/employees/registration">{() => <ProtectedRoute component={HRRegistration} />}</Route>}
      <Route path="/hr/employees">
        {() => <ProtectedRoute component={HREmployees} />}
      </Route>
      <Route path="/hr/positions">
        {() => <ProtectedRoute component={HRPositions} />}
      </Route>
      <Route path="/hr/sop">
        {() => <ProtectedRoute component={HRSop} />}
      </Route>
      <Route path="/hr/loans">
        {() => <ProtectedRoute component={HRLoans} />}
      </Route>
      <Route path="/hr/leave">
        {() => <ProtectedRoute component={HRLeave} />}
      </Route>
      {isHrOnly && <Route path="/hr/people">{() => <ProtectedRoute component={HRPeople} />}</Route>}
      {isHrOnly && <Route path="/hr/settings">{() => <ProtectedRoute component={HREmployerSettings} />}</Route>}
      <Route path="/hr/setup">
        {() => <ProtectedRoute component={HRSetup} />}
      </Route>
      <Route path="/hr/setup/:legacy">
        {() => <Redirect to="/hr/setup" />}
      </Route>
      <Route path="/hr/reports">
        {() => <ProtectedRoute component={HRPayrollReportsHub} />}
      </Route>
      <Route path="/hr/reports/net">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/deductions">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/tax">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/cost">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/ytd">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/nssa">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/registrations">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/p2">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/itf16">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/p6">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/zimdef">{() => <ProtectedRoute component={HRPayrollReportsHub} />}</Route>
      <Route path="/hr/reports/builder">
        {() => <ProtectedRoute component={HRPayrollReportBuilder} />}
      </Route>
      <Route path="/hr/reports/zimra">
        {() => <ProtectedRoute component={isHrOnly ? HRPayrollReportsHub : HRZimraReports} />}
      </Route>
      <Route path="/hr/reports/remittances">
        {() => <ProtectedRoute component={HRStatutoryRemittances} />}
      </Route>
      <Route path="/solutions/pos" component={PointOfSalePage} />
      <Route path="/solutions/hardware" component={HardwarePage} />
      <Route path="/integrations" component={IntegrationsPage} />
      <Route path="/solutions" component={ProductCataloguePage} />
      <Route path="/" component={LandingPage} />
      <Route component={NotFound} />
    </Switch>
    </Suspense>
    </ErrorBoundary>
  );
}

function BrandingMeta() {
  const { brand } = useBranding();
  const { authorityName } = useFiscalAuthority();

  useEffect(() => {
    document.title = brand.name + " | " + authorityName + " Compliant Fiscalization";

    // Update favicon dynamically
    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.getElementsByTagName("head")[0].appendChild(link);
    }
    // Note: We use the same favicon path for simplicity in development,
    // but in production these would be different assets in the build folder.
    // However, the logo is definitely different.
  }, [brand, authorityName]);

  return null;
}

class ErrorBoundary extends Component<
  { children: ReactNode; route?: boolean; inWorkspace?: boolean },
  { hasError: boolean; error: Error | null }
> {
  state = { hasError: false, error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[ErrorBoundary]", error, errorInfo.componentStack);
  }

  render() {
    if (this.state.hasError) {
      const pageLoadFailed = /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css|loading chunk .+ failed/i.test(
        this.state.error?.message ?? "",
      );
      const recovery = (
        <div className={this.props.inWorkspace
          ? "flex justify-center p-8"
          : "min-h-screen flex flex-col items-center justify-center bg-slate-50 p-8"}>
          <div className="max-w-md w-full bg-white rounded-lg shadow-lg p-6 text-center">
            <h2 className="text-xl font-semibold text-slate-900 mb-2" role="alert">
              {pageLoadFailed ? "This page couldn’t load" : "Something went wrong"}
            </h2>
            <p className="text-slate-600 mb-4">
              {pageLoadFailed
                ? "Check your connection and reload to try again."
                : "Reload the page to try again."}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-primary text-white rounded hover:bg-primary/90"
            >
              Reload page
            </button>
            {this.props.route && (
              <div className="mt-4 flex justify-center gap-4 text-sm text-slate-700">
                <button type="button" className="underline" onClick={() => window.history.back()}>
                  Go back
                </button>
                <Link href="/" className="underline">Home</Link>
              </div>
            )}
          </div>
        </div>
      );
      return this.props.inWorkspace ? <Layout>{recovery}</Layout> : recovery;
    }
    return this.props.children;
  }
}

import { BranchProvider } from "./lib/branch-context";
import { LanguageProvider } from "@/lib/i18n";
function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <ThemeManager />
        <TooltipProvider>
          <BranchProvider>
            <BrandingMeta />
            <Toaster />
            <ErrorBoundary>
              <WorkspaceLayoutProvider>
                <Router />
              </WorkspaceLayoutProvider>
            </ErrorBoundary>
          </BranchProvider>
        </TooltipProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

export default App;
