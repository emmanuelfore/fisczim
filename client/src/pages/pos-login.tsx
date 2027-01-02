import { FestiveLights, FestiveScene } from "@/components/festive";
import { useAuth } from "@/hooks/use-auth";
import { useBranding } from "@/hooks/use-branding";
import { useCompanies } from "@/hooks/use-companies";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Redirect, useLocation } from "wouter";
import { Loader2, Store, Lock, Mail, WifiOff } from "lucide-react";
import { useState, useEffect } from "react";
import { useIsOnline } from "@/hooks/use-is-online";
import { isStorageBroken } from "@/lib/offline-db";

export default function PosLoginPage() {
  const { user, isLoading, loginWithPassword, loginWithOfflinePin, getOfflineUsers } = useAuth();
  const { brand } = useBranding();
  const { data: companies, isLoading: isLoadingCompanies } = useCompanies(
    !!user,
    user?.id ?? null,
  );
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [, setLocation] = useLocation();
  const [loginData, setLoginData] = useState({ email: "", password: "", pin: "" });
  const [error, setError] = useState<string | null>(null);
  const isOnline = useIsOnline();
  const [loginMode, setLoginMode] = useState<"password" | "pin">("password");
  const [offlineUsers, setOfflineUsers] = useState<any[]>([]);
  const [updateInfo, setUpdateInfo] = useState<{
    version: string;
    releaseNotes?: string;
  } | null>(null);
  const [isBrokenStorage, setIsBrokenStorage] = useState(false);

  useEffect(() => {
    if (isStorageBroken()) {
      setIsBrokenStorage(true);
      setError(
        "Terminal storage is corrupted. Offline features and login caching may not work.",
      );
    } else {
      // Fetch offline users for the PIN login dropdown
      if (getOfflineUsers) {
        getOfflineUsers().then((users) => {
          if (users && users.length > 0) {
            setOfflineUsers(users);
            if (!isOnline) {
              setLoginMode("pin");
              setLoginData(prev => ({ ...prev, email: users[0].email }));
            }
          }
        }).catch(console.error);
      }
    }
  }, [getOfflineUsers, isOnline]);

  const handleFixStorage = async () => {
    if (!window.electronAPI?.clearStorage) return;
    try {
      if (
        confirm(
          "This will clear your local terminal data to fix corruption. You will need to sign in again. Continue?",
        )
      ) {
        await window.electronAPI.clearStorage();
        window.location.reload();
      }
    } catch (err: any) {
      setError("Failed to reset storage: " + err.message);
    }
  };

  // Safety valve: never show spinner for more than 2s on the login page
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  useEffect(() => {
    if (!isLoading) return;
    const t = setTimeout(() => setLoadingTimedOut(true), 2000);
    return () => clearTimeout(t);
  }, [isLoading]);

  useEffect(() => {
    if (window.electronAPI) {
      window.electronAPI.onUpdateAvailable((info) => setUpdateInfo(info));
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError(null);
      setIsLoggingIn(true);
      if (loginMode === "pin") {
        if (!loginWithOfflinePin) throw new Error("Offline PIN login not supported");
        await loginWithOfflinePin({
          email: loginData.email,
          pin: loginData.pin,
        });
      } else {
        await loginWithPassword({
          email: loginData.email,
          password: loginData.password,
        });
      }
      setIsLoggingIn(false);
    } catch (error: any) {
      console.error("Login failed:", error);
      setError(error.message || "Invalid email or password");
      setIsLoggingIn(false);
    }
  };

  useEffect(() => {
    if (!isLoading) setIsLoggingIn(false);
  }, [isLoading, user]);

  useEffect(() => {
    // In Electron, redirect as soon as user is authenticated — don't wait for companies
    // since they load from IndexedDB cache on the POS page itself.
    const isElectronApp = !!(window as any).electronAPI;
    if (user && !isLoading && (isElectronApp || !isLoadingCompanies)) {
      setLocation("/pos");
    }
  }, [user, companies, isLoading, isLoadingCompanies, setLocation]);

  if (isLoading && !loadingTimedOut) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 className="h-8 w-8 animate-spin text-fs-cobalt" />
      </div>
    );
  }

  if (user) {
    return <Redirect to="/pos" />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-fs-canvas via-white to-fs-tint/50 text-fs-navy antialiased">
      {updateInfo && (
        <div className="bg-fs-cobalt text-white px-4 py-2.5 flex items-center justify-between text-sm font-medium z-50">
          <span>Update available: v{updateInfo.version}</span>
          <button
            className="px-3.5 py-1 bg-white text-fs-cobalt rounded-full text-xs font-bold hover:bg-fs-canvas transition-colors"
            onClick={() => window.electronAPI?.installUpdate()}
          >
            Install &amp; Restart
          </button>
        </div>
      )}
      <div className="flex-1 flex items-center justify-center relative overflow-hidden p-6">
        <div className="pointer-events-none absolute top-0 right-0 w-[560px] h-[560px] bg-fs-cobalt/10 rounded-full blur-[120px] -translate-y-1/2 translate-x-1/3" />
        <div className="pointer-events-none absolute bottom-0 left-0 w-[480px] h-[480px] bg-fs-cobalt/10 rounded-full blur-[110px] translate-y-1/2 -translate-x-1/3" />
        <FestiveScene />
        <FestiveLights />

        <div className="w-full max-w-[440px] relative z-10">
          <div className="text-center mb-8">
            <div className="flex justify-center mb-4">
              <img
                src={brand.loadingLogo || brand.logo}
                alt={brand.name}
                className="h-10 w-auto max-w-[240px] object-contain"
              />
            </div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-fs-cobalt">
              Point of Sale Terminal
            </p>
            {!isOnline && (
              <div className="mt-3 inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                <WifiOff className="w-3.5 h-3.5" />
                Offline Mode
              </div>
            )}
          </div>

          <Card className="bg-white border border-slate-200/80 shadow-2xl shadow-fs-cobalt/10 rounded-3xl overflow-hidden">
            <CardHeader className="text-center pb-2 pt-8">
              <CardTitle className="font-display text-2xl font-extrabold tracking-tight text-fs-navy">
                Welcome Back
              </CardTitle>
              <CardDescription className="text-slate-600">
                Sign in to start your shift
              </CardDescription>
            </CardHeader>
            <CardContent className="p-8 pt-6">
              {error && (
                <div className="mb-5 p-3.5 rounded-xl bg-red-50 text-red-600 border border-red-200 text-sm flex items-center gap-2.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {isBrokenStorage && (
                <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200">
                  <p className="text-amber-800 text-xs font-medium mb-3">
                    Database access failed. This is often caused by an
                    unexpected application closure.
                  </p>
                  <Button
                    onClick={handleFixStorage}
                    variant="outline"
                    className="w-full bg-white border-amber-400 text-amber-800 hover:bg-amber-100 h-10 rounded-xl text-xs font-bold uppercase tracking-wider"
                  >
                    Fix Terminal Data
                  </Button>
                </div>
              )}

              {offlineUsers.length > 0 && !isOnline && (
                <div className="flex gap-1 mb-6 p-1 bg-fs-tint rounded-full">
                  <button
                    type="button"
                    className={`flex-1 py-2 text-xs font-extrabold rounded-full transition-colors ${loginMode === "password" ? "bg-fs-cobalt text-white shadow-sm" : "text-fs-navy/70 hover:text-fs-navy"}`}
                    onClick={() => setLoginMode("password")}
                  >
                    Password
                  </button>
                  <button
                    type="button"
                    className={`flex-1 py-2 text-xs font-extrabold rounded-full transition-colors ${loginMode === "pin" ? "bg-fs-cobalt text-white shadow-sm" : "text-fs-navy/70 hover:text-fs-navy"}`}
                    onClick={() => setLoginMode("pin")}
                  >
                    Offline PIN
                  </button>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                {loginMode === "password" ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="email" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
                        Work Email
                      </Label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <Input
                          id="email"
                          type="email"
                          placeholder="cashier@store.com"
                          className="h-12 pl-10 rounded-xl border-fs-field-border bg-fs-field text-fs-navy placeholder:text-slate-400 focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20 transition-all"
                          value={loginData.email}
                          onChange={(e) =>
                            setLoginData({ ...loginData, email: e.target.value })
                          }
                          required={loginMode === "password"}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="password" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
                        Password
                      </Label>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <Input
                          id="password"
                          type="password"
                          className="h-12 pl-10 rounded-xl border-fs-field-border bg-fs-field text-fs-navy placeholder:text-slate-400 focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20 transition-all"
                          value={loginData.password}
                          onChange={(e) =>
                            setLoginData({ ...loginData, password: e.target.value })
                          }
                          required={loginMode === "password"}
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="userSelect" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
                        Select Cashier
                      </Label>
                      <select
                        id="userSelect"
                        className="w-full h-12 px-3.5 rounded-xl border border-fs-field-border bg-fs-field text-fs-navy focus:outline-none focus:border-fs-cobalt focus:bg-white focus:ring-2 focus:ring-fs-cobalt/20 transition-all"
                        value={loginData.email}
                        onChange={(e) => setLoginData({ ...loginData, email: e.target.value })}
                        required={loginMode === "pin"}
                      >
                        <option value="" disabled>Select Cashier...</option>
                        {offlineUsers.map((u) => (
                          <option key={u.id} value={u.email}>
                            {u.name || u.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pin" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
                        4-Digit PIN
                      </Label>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <Input
                          id="pin"
                          type="password"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={4}
                          placeholder="••••"
                          className="h-12 pl-10 rounded-xl border-fs-field-border bg-fs-field text-fs-navy placeholder:text-slate-400 focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20 transition-all tracking-[0.5em] font-bold text-xl"
                          value={loginData.pin}
                          onChange={(e) =>
                            setLoginData({ ...loginData, pin: e.target.value.replace(/\D/g, "").slice(0, 4) })
                          }
                          required={loginMode === "pin"}
                        />
                      </div>
                    </div>
                  </>
                )}

                <Button
                  type="submit"
                  className="mt-2 w-full h-12 rounded-full bg-gradient-to-b from-fs-cobalt to-fs-hover text-[15px] font-bold text-white shadow-md shadow-fs-cobalt/20 hover:shadow-lg hover:shadow-fs-cobalt/30 transition-all"
                  disabled={isLoggingIn || (loginMode === "pin" && loginData.pin.length < 4)}
                >
                  {isLoggingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  ) : null}
                  Sign In to POS
                </Button>
              </form>
            </CardContent>
          </Card>

          <p className="text-center text-slate-500 text-xs mt-7 font-medium">
            &copy; 2026 {brand.name} POS
          </p>
        </div>
      </div>
    </div>
  );
}
