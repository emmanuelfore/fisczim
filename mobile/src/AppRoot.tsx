import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, AppStateStatus, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { getAccountSession, getAccountStorage } from "./lib/accountStorage";
import NetInfo from "@react-native-community/netinfo";
import { assertEnv, ENV } from "./lib/env";
import { supabase } from "./lib/supabase";
import { auth as offlineCapableAuth } from "./lib/auth";
import { apiJson } from "./lib/api";
import { PremiumColors } from "./ui/PremiumColors";
import { LoginScreen } from "./screens/LoginScreen";
import { ForgotPasswordScreen } from "./screens/ForgotPasswordScreen";
import { SignUpScreen } from "./screens/SignUpScreen";


import { CompanySelectScreen } from "./screens/CompanySelectScreen";
import { POSScreen } from "./screens/POSScreen";
import { DashboardScreen } from "./screens/DashboardScreen";
import { ReportsScreen } from "./screens/ReportsScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { InventoryScreen } from "./screens/InventoryScreen";
import { StockInScreen } from "./screens/StockInScreen";
import { StockOperationsScreen } from "./screens/StockOperationsScreen";
import { CustomersScreen } from "./screens/CustomersScreen";
import { SuppliersScreen } from "./screens/SuppliersScreen";
import { ExpensesScreen } from "./screens/ExpensesScreen";
import { CashiersScreen } from "./screens/CashiersScreen";
import { OnboardingScreen } from "./screens/OnboardingScreen";
import { StockTakeScreen } from "./screens/StockTakeScreen";
import { BusTicketingHubScreen } from "./screens/BusTicketing/BusTicketingHubScreen";
import { AppDrawer } from "./ui/AppDrawer";
import { BottomTabs } from "./ui/BottomTabs";
import { Button } from "./ui/Button";
import { getSelectedCompanyId, setSelectedCompanyId } from "./lib/storage";
import { PrinterProvider } from "./contexts/PrinterContext";
import { normalizeBusSettings } from "./lib/busSettings";
import { normalizeAppMode } from "./lib/appMode";
import { checkForUpdate, type UpdateInfo } from "./lib/updateChecker";
import { UpdateBanner } from "./components/UpdateBanner";

type Stage = "boot" | "login" | "signup" | "forgot-password" | "onboarding" | "company" | "main";

type ScreenName = "dashboard" | "pos" | "reports" | "profile" | "inventory" | "stockin" | "stockops" | "customers" | "suppliers" | "expenses" | "cashiers" | "stocktake" | "busTicketing";

function getCompanyBusSettings(company: any) {
  return company?.busSettings ?? company?.bus_settings;
}

function getCompanyAppMode(company: any) {
  return company?.appMode ?? company?.app_mode;
}

function getEffectiveCompanyMode(company: any) {
  const companyName = `${company?.name || ""} ${company?.tradingName || company?.trading_name || ""}`.toLowerCase();
  if (companyName.includes("rhymy digital") || companyName.includes("rymy digital")) {
    return "bus_ticketing";
  }
  const busSettings = normalizeBusSettings(getCompanyBusSettings(company));
  const appMode = normalizeAppMode(getCompanyAppMode(company));
  return busSettings.enabled ? "bus_ticketing" : appMode;
}

function upsertCompany(list: any[], company: any, fallbackRole = "member") {
  if (!company?.id) return list;
  const existing = list.find((item) => item?.id === company.id);
  const merged = {
    ...(existing || {}),
    ...company,
    role: company?.role || existing?.role || fallbackRole,
  };
  return list.some((item) => item?.id === company.id)
    ? list.map((item) => item?.id === company.id ? merged : item)
    : [...list, merged];
}

export function AppRoot() {
  const [stage, setStage] = useState<Stage>("boot");
  const [bootError, setBootError] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [currentScreen, setCurrentScreen] = useState<ScreenName>("dashboard");
  const [openCashCollectionSignal, setOpenCashCollectionSignal] = useState(0);
  const [showDrawer, setShowDrawer] = useState(false);
  const [userName, setUserName] = useState("Cashier");
  const [userRole, setUserRole] = useState("member");
  const [userId, setUserId] = useState<string | null>(null);
  const [companies, setCompanies] = useState<any[]>([]);

  const [retryCount, setRetryCount] = useState(0);
  const [bootStartTime] = useState(Date.now());
  const [showSlowMessage, setShowSlowMessage] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean | null>(true);
  const [diagResults, setDiagResults] = useState<string[] | null>(null);
  const [diagRunning, setDiagRunning] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const loggingOut = useRef(false);

  const runDiagnostics = async () => {
    setDiagRunning(true);
    const results: string[] = [];
    results.push(`📱 Platform: Android ${Platform.Version}`);
    results.push(`🌐 NetInfo online: ${isOnline}`);
    results.push(`🔗 API URL: ${ENV.apiBaseUrl}`);
    results.push(`🔗 Supabase URL: ${ENV.supabaseUrl}`);

    // Test 1: Can we reach Google (basic internet)?
    try {
      const r = await fetch('https://www.google.com', { method: 'HEAD' });
      results.push(`✅ Google: reachable (${r.status})`);
    } catch (e: any) {
      results.push(`❌ Google: ${e.message}`);
    }

    // Test 2: Can we reach Supabase?
    try {
      const r = await fetch(`${ENV.supabaseUrl}/rest/v1/`, { method: 'HEAD', headers: { apikey: ENV.supabaseAnonKey } });
      results.push(`✅ Supabase: reachable (${r.status})`);
    } catch (e: any) {
      results.push(`❌ Supabase: ${e.message}`);
    }

    // Test 3: Can we reach the API server health endpoint?
    try {
      const r = await fetch(`${ENV.apiBaseUrl}/api/health`, { method: 'GET' });
      const body = await r.text().catch(() => '');
      results.push(`✅ API Health: ${r.status} ${body.slice(0, 50)}`);
    } catch (e: any) {
      results.push(`❌ API Health: ${e.message}`);
    }

    // Test 4: Can we reach the API companies endpoint (authenticated)?
    try {
      const session = await supabase.auth.getSession();
      const token = session?.data?.session?.access_token;
      results.push(`🔑 Auth token: ${token ? 'present' : 'MISSING'}`);
      if (token) {
        const r = await fetch(`${ENV.apiBaseUrl}/api/companies`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const body = await r.text().catch(() => '');
        results.push(`✅ API Companies: ${r.status} (${body.length} bytes)`);
      }
    } catch (e: any) {
      results.push(`❌ API Companies: ${e.message}`);
    }

    // Test 5: TLS version check via httpbin
    try {
      const r = await fetch('https://httpbin.org/get');
      results.push(`✅ httpbin (TLS test): ${r.status}`);
    } catch (e: any) {
      results.push(`❌ httpbin (TLS test): ${e.message}`);
    }

    setDiagResults(results);
    setDiagRunning(false);
  };
  
  const lastOnlineState = useRef<boolean | null | undefined>(undefined);
  const isCashierRole = ["cashier", "member"].includes(userRole.toLowerCase());
  const selectedCompany = useMemo(
    () => companies.find((company) => company?.id === companyId) ?? null,
    [companies, companyId]
  );
  const selectedCompanyBusSettings = getCompanyBusSettings(selectedCompany);
  const selectedCompanyAppMode = getCompanyAppMode(selectedCompany);
  const busSettings = useMemo(
    () => normalizeBusSettings(selectedCompanyBusSettings),
    [selectedCompanyBusSettings]
  );
  const appMode = useMemo(
    () => normalizeAppMode(selectedCompanyAppMode),
    [selectedCompanyAppMode]
  );
  const forceRhymyBusMode = companyId === 2;
  const effectiveAppMode = forceRhymyBusMode || busSettings.enabled ? "bus_ticketing" : appMode;
  const effectiveBusSettings = useMemo(
    () => effectiveAppMode === "bus_ticketing" ? { ...busSettings, enabled: true } : busSettings,
    [busSettings, effectiveAppMode]
  );

  useEffect(() => {
    if (stage !== "main") return;
    const allowedScreens: Record<typeof effectiveAppMode, ScreenName[]> = {
      pos: isCashierRole
        ? ["pos", "stockin", "customers", "reports", "profile"]
        : ["dashboard", "pos", "reports", "profile", "inventory", "stockin", "stockops", "customers", "suppliers", "expenses", "cashiers", "stocktake"],
      restaurant: isCashierRole
        ? ["pos", "reports", "profile"]
        : ["dashboard", "pos", "reports", "profile", "inventory", "customers", "expenses", "cashiers"],
      bus_ticketing: ["busTicketing", "reports", "profile"],
    };
    if (!allowedScreens[effectiveAppMode].includes(currentScreen)) {
      setCurrentScreen(effectiveAppMode === "bus_ticketing" ? "busTicketing" : "pos");
    }
  }, [effectiveAppMode, currentScreen, isCashierRole, stage]);

  useEffect(() => {
    if (stage === "main" && currentScreen === "busTicketing" && effectiveAppMode !== "bus_ticketing") {
      setCurrentScreen("pos");
    }
  }, [effectiveAppMode, currentScreen, stage]);

  // Monitor connectivity status
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      if (state.isConnected !== lastOnlineState.current) {
         console.log("[Network] Connection type:", state.type, "Connected:", state.isConnected);
         lastOnlineState.current = state.isConnected;
         setIsOnline(state.isConnected);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (stage === "boot") {
      const timer = setTimeout(() => setShowSlowMessage(true), 7000);
      return () => clearTimeout(timer);
    } else {
      setShowSlowMessage(false);
    }
  }, [stage, retryCount]);

  const refreshSelectedCompany = useCallback(async (id: number) => {
    const session = getAccountSession();
    const fresh = await apiJson<any>(`/api/companies/${id}`, { timeout: 12000 });
    if (session !== getAccountSession()) throw new Error("Account changed.");
    setCompanies(previous => {
      const existing = previous.find(company => company?.id === id);
      return upsertCompany(previous, { ...existing, ...fresh, role: fresh?.role || existing?.role || "member" });
    });
    return fresh;
  }, []);

  useEffect(() => {
    if (stage !== "main" || !companyId) return;
    const subscription = AppState.addEventListener("change", (nextAppState: AppStateStatus) => {
      if (nextAppState === "active") refreshSelectedCompany(companyId).catch(() => {});
    });
    return () => subscription.remove();
  }, [stage, companyId, refreshSelectedCompany]);

  const enterAccount = async (cancelled: () => boolean = () => false) => {
    const session = getAccountSession();
    const user = offlineCapableAuth.getUser();
    if (!user || user.id !== session.userId) throw new Error("Please sign in again.");
    const storage = getAccountStorage();
    const network = await NetInfo.fetch().catch(() => null);
    const offline = network?.isConnected === false || network?.isInternetReachable === false;
    const [fresh, raw, selectedId] = await Promise.all([
      offline ? Promise.resolve(null) : apiJson<any[]>("/api/companies", { timeout: 8000 }).catch(() => null),
      storage.getItem("cached_companies").catch(() => null),
      getSelectedCompanyId().catch(() => null),
    ]);
    if (cancelled() || session !== getAccountSession()) return;

    let companies = fresh;
    if (Array.isArray(fresh)) {
      await storage.setItem("cached_companies", JSON.stringify(fresh)).catch(() => {});
    } else if (raw) {
      try { companies = JSON.parse(raw); } catch { /* Ignore invalid cache entries. */ }
    }
    if (cancelled() || session !== getAccountSession()) return;
    if (!Array.isArray(companies)) throw new Error("Unable to load your organizations. Check your connection and retry.");

    const selected = companies.find(company => company?.id === selectedId);
    if (!selected) await setSelectedCompanyId(null);
    if (cancelled() || session !== getAccountSession()) return;

    setIsOnline(network?.isConnected ?? null);
    setUserId(user.id);
    setUserName(user.name || user.email?.split("@")[0] || "Cashier");
    setCompanies(companies);
    setUserRole(selected?.role || "member");
    setCompanyId(selected ? selectedId : null);
    setCurrentScreen(getEffectiveCompanyMode(selected) === "bus_ticketing" ? "busTicketing" : "dashboard");
    setStage(selected ? "main" : companies.length ? "company" : "onboarding");
  };

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        assertEnv();
        const restored = await offlineCapableAuth.restoreSession();
        if (cancelled) return;
        if (restored) await enterAccount(() => cancelled);
        else setStage("login");
      } catch (error: any) {
        if (!cancelled) {
          setBootError(error?.message || "Unable to restore your session.");
          setStage("boot");
        }
      }
    };
    void initialize();
    return () => { cancelled = true; };
  }, [retryCount]);

  useEffect(() => {
    if (stage !== "main" || !companyId || isOnline === false) return;
    refreshSelectedCompany(companyId).catch((error) => {
      console.warn("[Company] Background company refresh failed:", error?.message || error);
    });
  }, [stage, companyId, isOnline, refreshSelectedCompany]);

  // Check for mobile app updates once when main stage is reached and online
  useEffect(() => {
    if (stage !== "main" || isOnline === false) return;
    checkForUpdate().then((info) => {
      if (info) setUpdateInfo(info);
    }).catch(() => {});
  }, [stage, isOnline]);

  const handleLogout = async () => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    setStage("boot");
    setShowDrawer(false);
    setCompanyId(null);
    setCompanies([]);
    setUserId(null);
    setUserName("Cashier");
    setUserRole("member");
    setCurrentScreen("dashboard");
    setOpenCashCollectionSignal(0);
    setDiagResults(null);
    setUpdateInfo(null);
    setBootError(null);
    await Promise.all([
      offlineCapableAuth.logout(),
      Platform.OS === "android"
        ? import("../modules/z100-printer").then(printer => printer.clearLogs()).catch(() => {})
        : Promise.resolve(),
    ]);
    setStage("login");
    loggingOut.current = false;
  };

  const content = useMemo(() => {
    if (bootError) {
      return (
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, backgroundColor: PremiumColors.bg.primary }}>
          <Text style={{ color: "#ff4757", fontWeight: "900", fontSize: 20, marginBottom: 12, textAlign: "center" }}>
            Connection Error
          </Text>
          <Text style={{ color: PremiumColors.text.primary, textAlign: "center", marginBottom: 24, fontSize: 14, lineHeight: 20 }}>
            {bootError}
          </Text>
          
          <Button 
            title="Try Again" 
            onPress={() => {
              setDiagResults(null);
              setRetryCount(prev => prev + 1);
            }} 
            style={{ width: "100%", marginBottom: 12 }}
          />

          <Button 
            title={diagRunning ? "Running Diagnostics..." : "Run Diagnostics"} 
            variant="ghost" 
            onPress={runDiagnostics} 
            style={{ width: "100%", marginBottom: 12 }}
          />

          {diagResults && (
            <View style={{ backgroundColor: "rgba(0,0,0,0.5)", borderRadius: 12, padding: 12, marginBottom: 16 }}>
              <Text style={{ color: PremiumColors.amber.primary, fontWeight: "800", fontSize: 12, marginBottom: 8 }}>DIAGNOSTICS</Text>
              {diagResults.map((line, i) => (
                <Text key={i} style={{ color: PremiumColors.text.primary, fontSize: 11, lineHeight: 18, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>
                  {line}
                </Text>
              ))}
            </View>
          )}

          <Button 
            title="Sign Out" 
            variant="ghost" 
            onPress={handleLogout} 
            style={{ width: "100%" }}
          />
        </ScrollView>
      );
    }

    if (stage === "boot") {
      return (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <ActivityIndicator color={PremiumColors.amber.primary} size="large" />
          
          {showSlowMessage && (
            <View style={{ marginTop: 32, alignItems: "center" }}>
              <Text style={{ color: PremiumColors.text.secondary, textAlign: "center", marginBottom: 20, fontSize: 14, fontWeight: "600" }}>
                This is taking longer than usual{"\n"}Check your connection?
              </Text>
              <Button 
                title="Retry Connection" 
                variant="ghost"
                onPress={() => setRetryCount(prev => prev + 1)} 
                style={{ height: 44, paddingHorizontal: 24 }}
              />
            </View>
          )}
        </View>
      );
    }

    if (stage === "login") {
      return (
        <LoginScreen
          onSignUp={() => setStage("signup")}
          onForgotPassword={() => setStage("forgot-password")}
          onLoggedIn={async () => {
            setStage("boot");
            try {
              await enterAccount();
            } catch (error: any) {
              setBootError(error?.message || "Failed to initialize after login.");
            }
          }}
        />
      );
    }

    if (stage === "signup") {
      return (
        <SignUpScreen
          onBack={() => setStage("login")}
          onSignedUp={async () => {
            setStage("boot");
            try {
              await enterAccount();
            } catch (error: any) {
              setBootError(error?.message || "Failed to initialize after sign-up.");
            }
          }}
        />
      );
    }

    if (stage === "forgot-password") {
      return <ForgotPasswordScreen onBack={() => setStage("login")} />;
    }

    if (stage === "onboarding") {

      return (
        <OnboardingScreen
          onComplete={async (id) => {
            const session = getAccountSession();
            await setSelectedCompanyId(id);
            if (session !== getAccountSession()) return;
            setCompanyId(id);
            setStage("main");
          }}
          onSignOut={handleLogout}
        />
      );
    }

    if (stage === "company") {
      return (
        <CompanySelectScreen
          onSelected={async (id, pickedCompany) => {
            const session = getAccountSession();
            if (id === -1) {
              setStage("onboarding");
              return;
            }
            
            // Re-sync role for the newly selected company
            const selected = pickedCompany || companies.find(c => c.id === id);
            setUserRole(selected?.role || "member");
            if (pickedCompany) {
              setCompanies((previous) => upsertCompany(previous, pickedCompany));
            }
            
            await setSelectedCompanyId(id);
            const freshCompany = await refreshSelectedCompany(id).catch((error) => {
              console.warn("[Company] Selected company refresh failed:", error?.message || error);
              return selected;
            });
            if (session !== getAccountSession()) return;
            setCurrentScreen(getEffectiveCompanyMode(freshCompany || selected) === "bus_ticketing" ? "busTicketing" : "dashboard");
            setCompanyId(id);
            setStage("main");
          }}
          onSignOut={handleLogout}
        />
      );
    }

    if (!companyId) {
      setStage("company");
      return null;
    }

    return (
      <View style={{ flex: 1 }}>
        {updateInfo && (
          <UpdateBanner info={updateInfo} onDismiss={() => setUpdateInfo(null)} />
        )}
        {currentScreen === "dashboard" && (
          <DashboardScreen
            companyId={companyId}
            userName={userName}
            userRole={userRole}
            appMode={effectiveAppMode}
            onOpenDrawer={() => setShowDrawer(true)}
            onNavigate={(screen, options) => {
              if (screen === "pos" && options?.openCashCollection) {
                setOpenCashCollectionSignal((value) => value + 1);
              }
              setCurrentScreen(screen);
            }}
          />
        )}
        {currentScreen === "pos" && (
          <POSScreen 
            companyId={companyId} 
            userName={userName}
            onOpenDrawer={() => setShowDrawer(true)} 
            openCashCollectionSignal={openCashCollectionSignal}
          />
        )}
        {currentScreen === "reports" && (
          effectiveAppMode === "bus_ticketing" ? (
            <BusTicketingHubScreen
              companyId={companyId}
              busSettings={effectiveBusSettings}
              userRole={userRole}
              userName={userName}
              userId={userId}
              view="reports"
              onClose={() => setCurrentScreen("busTicketing")}
            />
          ) : (
            <ReportsScreen 
              onOpenDrawer={() => setShowDrawer(true)} 
              companyId={companyId}
              userRole={userRole}
              userId={userId || undefined}
              userName={userName}
              onNavigate={(screen) => setCurrentScreen(screen)}
            />
          )
        )}
        {currentScreen === "profile" && (
          <ProfileScreen 
            onOpenDrawer={() => setShowDrawer(true)} 
            userName={userName}
            companyId={companyId}
            onLogout={handleLogout}
          />
        )}
        {currentScreen === "inventory" && (
          <InventoryScreen 
            onOpenDrawer={() => setShowDrawer(true)} 
            companyId={companyId}
          />
        )}
        {currentScreen === "stockin" && (
          <StockInScreen 
            onOpenDrawer={() => setShowDrawer(true)} 
            onClose={() => setCurrentScreen(isCashierRole ? "pos" : "inventory")}
            companyId={companyId}
            userRole={userRole}
            userName={userName}
          />
        )}
        {currentScreen === "stockops" && (
          <StockOperationsScreen
            onOpenDrawer={() => setShowDrawer(true)}
            companyId={companyId}
          />
        )}
        {currentScreen === "customers" && (
          <CustomersScreen 
            onOpenDrawer={() => setShowDrawer(true)} 
            companyId={companyId}
          />
        )}
        {currentScreen === "suppliers" && (
          <SuppliersScreen 
            onOpenDrawer={() => setShowDrawer(true)} 
            companyId={companyId}
          />
        )}
        {currentScreen === "expenses" && (
          <ExpensesScreen 
            onOpenDrawer={() => setShowDrawer(true)} 
            companyId={companyId}
          />
        )}
        {currentScreen === "cashiers" && (
          <CashiersScreen
            onOpenDrawer={() => setShowDrawer(true)}
            companyId={companyId}
          />
        )}
        {currentScreen === "stocktake" && (
          <StockTakeScreen 
            companyId={companyId}
            onClose={() => setCurrentScreen("reports")}
          />
        )}
        {currentScreen === "busTicketing" && (
          <BusTicketingHubScreen
            companyId={companyId}
            company={selectedCompany}
            busSettings={effectiveBusSettings}
            userRole={userRole}
            userName={userName}
            userId={userId}
            onClose={() => setCurrentScreen("pos")}
          />
        )}

        <AppDrawer
          visible={showDrawer}
          onClose={() => setShowDrawer(false)}
          currentScreen={currentScreen}
          onNavigate={(screen) => setCurrentScreen(screen)}
          onLogout={handleLogout}
          userName={userName}
          userRole={userRole}
          busSettings={effectiveBusSettings}
          appMode={effectiveAppMode}
        />
        
        <BottomTabs
          currentScreen={currentScreen}
          onNavigate={(screen) => setCurrentScreen(screen)}
          onOpenDrawer={() => setShowDrawer(true)}
          userRole={userRole}
          userName={userName}
          busSettings={effectiveBusSettings}
          appMode={effectiveAppMode}
        />
      </View>
    );
  }, [bootError, stage, companyId, userId, currentScreen, openCashCollectionSignal, showDrawer, userName, userRole, isCashierRole, busSettings, effectiveBusSettings, appMode, effectiveAppMode, companies, diagResults, diagRunning, updateInfo]);

  return (
    <PrinterProvider key={userId ?? "signed-out"}>
      <View style={{ flex: 1, backgroundColor: PremiumColors.bg.base }}>
        {content}
      </View>
    </PrinterProvider>
  );
}

