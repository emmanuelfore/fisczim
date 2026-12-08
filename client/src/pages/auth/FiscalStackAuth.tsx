import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useCompanies } from "@/hooks/use-companies";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, isElectron } from "@/lib/utils";
import { motion } from "framer-motion";

import { ArrowRight, Check, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { useState, useEffect } from "react";
import { useLocation, Link } from "wouter";
import { useBranding } from "@/hooks/use-branding";
import { isStorageBroken } from "@/lib/offline-db";
import { useI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/language-switcher";

export default function AuthPage() {
  const { user, isLoading, loginWithPassword, registerWithPassword } =
    useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const { brand } = useBranding();
  // Gate on !!user so this never fires when unauthenticated
  const {
    data: companies,
    isLoading: isLoadingCompanies,
    isError: isCompaniesError,
  } = useCompanies(!!user, user?.id ?? null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [, setLocation] = useLocation();

  const getInitialMode = () => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("mode") === "signup" ? "signup" : "login";
    }
    return "login";
  };

  const [mode, setMode] = useState<"login" | "signup">(getInitialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loginData, setLoginData] = useState({ email: "", password: "" });
  const [signupData, setSignupData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isBrokenStorage, setIsBrokenStorage] = useState(false);
  const [bounceReason, setBounceReason] = useState<string | null>(null);

  const lightSurfaceLogo = brand.loadingLogo || brand.logo;
  const darkSurfaceLogo = brand.logo;

  useEffect(() => {
    // Surfaced when apiFetch kills a definitively-dead session and bounces here.
    try {
      const params = new URLSearchParams(window.location.search);
      const reason =
        sessionStorage.getItem("auth_bounce_reason") || params.get("reason");
      if (reason === "session-expired") {
        setBounceReason(t("Your session expired — please sign in again."));
      }
      sessionStorage.removeItem("auth_bounce_reason");
    } catch {}
  }, []);

  useEffect(() => {
    if (isStorageBroken()) {
      setIsBrokenStorage(true);
      setError(
        t(
          "Local storage is corrupted. Some offline features and login caching may not work.",
        ),
      );
    }
  }, []);

  const handleFixStorage = async () => {
    if (!window.electronAPI?.clearStorage) return;
    try {
      if (
        confirm(
          t(
            "This will clear your local terminal data to fix corruption. You will need to sign in again. Continue?",
          ),
        )
      ) {
        await window.electronAPI.clearStorage();
        window.location.reload();
      }
    } catch (err: any) {
      setError(t("Failed to reset storage: ") + err.message);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError(null);
      setIsLoggingIn(true);
      await loginWithPassword({
        email: loginData.email,
        password: loginData.password,
      });
      setIsLoggingIn(false);
    } catch (error: any) {
      console.error("Login failed:", error);
      setError(error.message || t("Invalid email or password"));
      setIsLoggingIn(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();

    if (signupData.password !== signupData.confirmPassword) {
      setError(t("Passwords do not match"));
      return;
    }

    try {
      setError(null);
      setIsLoggingIn(true);
      const data = await registerWithPassword({
        email: signupData.email,
        password: signupData.password,
        name: signupData.name,
      });
      if (data?.user) {
        setSuccessMsg(t("Account created! Logging you in..."));
      } else {
        setSuccessMsg(
          t(
            "Account created! Please check your email to verify your account before logging in.",
          ),
        );
      }
      setIsLoggingIn(false);
    } catch (error: any) {
      console.error("Signup failed:", error);
      setError(error.message || t("Registration failed"));
      setIsLoggingIn(false);
    }
  };

  useEffect(() => {
    if (!isLoading) setIsLoggingIn(false);
  }, [isLoading, user]);

  useEffect(() => {
    if (user && !isLoading && !isLoadingCompanies) {
      console.log("[Auth] Redirect check:", {
        hasUser: !!user,
        isError: isCompaniesError,
        companiesCount: companies?.length,
        isArray: Array.isArray(companies),
      });

      if (isCompaniesError) {
        toast({
          title: t("Connection Issue"),
          description: t(
            "Failed to load your organizations. Going to POS mode.",
          ),
          variant: "destructive",
        });
        setLocation("/pos");
        return;
      }

      if (Array.isArray(companies)) {
        if (companies.length > 0) {
          setLocation("/dashboard");
        } else {
          console.log("[Auth] No companies found, redirecting to onboarding");
          setLocation("/onboarding");
        }
      }
    }
  }, [
    user,
    companies,
    isLoading,
    isLoadingCompanies,
    isCompaniesError,
    setLocation,
    toast,
  ]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1340]">
        <Loader2 className="h-8 w-8 animate-spin text-white" />
      </div>
    );
  }

  if (user && (isLoadingCompanies || !Array.isArray(companies))) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#0B1340]">
        <Loader2 className="h-8 w-8 animate-spin text-white" />
        <p className="animate-pulse text-blue-200">
          {t("Syncing organization profile...")}
        </p>
      </div>
    );
  }

  if (user) {
    return null;
  }

  const passwordsMatch =
    signupData.confirmPassword.length > 0 &&
    signupData.password === signupData.confirmPassword;
  const passwordsMismatch =
    signupData.confirmPassword.length > 0 &&
    signupData.password !== signupData.confirmPassword;

  return (
    <div className="grid min-h-screen w-full bg-white text-[#0B1340] antialiased lg:grid-cols-12">
      {/* ── Left Full-Bleed Deep Navy Brand Panel ──────────────────────────── */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0B1340] p-12 text-white lg:col-span-5 lg:flex xl:col-span-6 xl:p-16">
        {/* Subtle Architectural Dot-Grid + Signature Cobalt Corner Wedge */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div
            className="absolute inset-0 opacity-[0.12]"
            style={{
              backgroundImage: "radial-gradient(#5C9BFF 1px, transparent 1px)",
              backgroundSize: "26px 26px",
            }}
          />
          <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#0047FF]/30 blur-[110px]" />
          <div className="absolute -bottom-24 -right-24 h-56 w-56 rotate-45 bg-[#0047FF]" />
        </div>

        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center">
            <img
              src={darkSurfaceLogo}
              alt={brand.name}
              className="h-9 w-auto object-contain"
            />
          </Link>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-blue-100">
            <ShieldCheck className="h-3.5 w-3.5 text-[#5C9BFF]" />
            FDMS Certified Platform
          </div>

          <h2 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-white xl:text-[2.75rem]">
            {brand.heroTitle}
          </h2>

          <p className="text-base leading-relaxed text-blue-100/80">
            {brand.heroSubtitle}
          </p>

          <ul className="space-y-3 pt-2 text-sm font-medium text-blue-50">
            <li className="flex items-center gap-3">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0047FF] text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
              Real-time FDMS signing &amp; QR verification
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0047FF] text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
              Offline-capable Smart POS &amp; multi-currency
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0047FF] text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
              Automated double-entry General Ledger
            </li>
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-blue-200/70">
          <span>© {new Date().getFullYear()} {brand.name}. All rights reserved.</span>
        </div>
      </div>

      {/* ── Right Full-Bleed Crisp White Form Panel (No Boxed Card) ────────── */}
      <div className="flex flex-col justify-between bg-white px-6 py-8 sm:px-12 lg:col-span-7 lg:px-16 xl:col-span-6 xl:px-24">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center lg:invisible">
            <img
              src={lightSurfaceLogo}
              alt={brand.name}
              className="h-8 w-auto object-contain"
            />
          </Link>
          <LanguageSwitcher />
        </div>

        <div className="mx-auto my-auto w-full max-w-[440px] py-10">
          {/* Tactile Segmented Mode Switcher */}
          <div className="mb-8 inline-flex rounded-full bg-[#EEF4FF] p-1">
            {(
              [
                ["login", t("Sign In")],
                ["signup", t("Sign Up")],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setMode(key);
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={cn(
                  "relative rounded-full px-5 py-2 text-xs font-extrabold transition-colors",
                  mode === key
                    ? "text-white"
                    : "text-[#0B1340]/70 hover:text-[#0B1340]",
                )}
              >
                {mode === key && (
                  <motion.span
                    layoutId="authModePill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[#0047FF] shadow-sm"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            ))}
          </div>

          <div className="mb-7">
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#0B1340]">
              {mode === "login" ? t("Access your workspace") : t("Sign Up")}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {mode === "login"
                ? t("Sign in to continue managing invoices and compliance.")
                : t("Create an account to get started.")}
            </p>
          </div>

          {bounceReason && (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800">
              {bounceReason}
            </div>
          )}
          {error && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-600">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="mb-5 rounded-xl border border-[#DCE8FF] bg-[#F4F8FF] p-3.5 text-sm font-medium text-[#0047FF]">
              {successMsg}
            </div>
          )}

          {isElectron() && isBrokenStorage && (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="mb-3 text-xs font-medium text-amber-800">
                {t(
                  "Local database access failed. This is often caused by unexpected app closure.",
                )}
              </p>
              <Button
                onClick={handleFixStorage}
                variant="outline"
                className="h-9 w-full border-amber-400 text-xs text-amber-700 hover:bg-amber-100"
              >
                {t("Fix Terminal Data (Storage Reset)")}
              </Button>
            </div>
          )}

          {mode === "login" ? (
            <form onSubmit={handleLogin} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-xs font-bold uppercase tracking-wider text-[#0B1340]">
                  {t("Work Email")}
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={loginData.email}
                  onChange={(e) =>
                    setLoginData({ ...loginData, email: e.target.value })
                  }
                  required
                  className="h-12 rounded-xl border-[#D6E4FF] bg-[#F8FAFF] px-4 text-[#0B1340] focus-visible:border-[#0047FF] focus-visible:bg-white focus-visible:ring-[#0047FF]/20"
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-xs font-bold uppercase tracking-wider text-[#0B1340]">
                    {t("Password")}
                  </Label>
                  <Link href="/forgot-password">
                    <Button
                      variant="link"
                      className="h-auto p-0 text-xs font-bold text-[#0047FF] hover:text-[#0039CC]"
                      type="button"
                    >
                      {t("Forgot password?")}
                    </Button>
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={loginData.password}
                    onChange={(e) =>
                      setLoginData({ ...loginData, password: e.target.value })
                    }
                    required
                    className="h-12 rounded-xl border-[#D6E4FF] bg-[#F8FAFF] pl-4 pr-11 text-[#0B1340] focus-visible:border-[#0047FF] focus-visible:bg-white focus-visible:ring-[#0047FF]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-[#0047FF]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <Button
                type="submit"
                className="mt-2 h-12 w-full rounded-full bg-[#0047FF] text-[15px] font-bold text-white shadow-lg shadow-[#0047FF]/25 hover:bg-[#0039CC]"
                disabled={isLoggingIn}
              >
                {isLoggingIn ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                {t("Sign In")}
                {!isLoggingIn && <ArrowRight className="ml-2 h-4 w-4" />}
              </Button>

              <div className="pt-4 text-center text-sm text-slate-600">
                {t("Don't have an account?")}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setError(null);
                  }}
                  className="font-bold text-[#0047FF] hover:underline"
                >
                  {t("Sign Up")}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSignup} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name" className="text-xs font-bold uppercase tracking-wider text-[#0B1340]">
                  {t("Full Name")}
                </Label>
                <Input
                  id="name"
                  autoComplete="name"
                  placeholder="John Doe"
                  value={signupData.name}
                  onChange={(e) =>
                    setSignupData({ ...signupData, name: e.target.value })
                  }
                  required
                  className="h-12 rounded-xl border-[#D6E4FF] bg-[#F8FAFF] px-4 text-[#0B1340] focus-visible:border-[#0047FF] focus-visible:bg-white focus-visible:ring-[#0047FF]/20"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="signup-email" className="text-xs font-bold uppercase tracking-wider text-[#0B1340]">
                  {t("Work Email")}
                </Label>
                <Input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={signupData.email}
                  onChange={(e) =>
                    setSignupData({ ...signupData, email: e.target.value })
                  }
                  required
                  className="h-12 rounded-xl border-[#D6E4FF] bg-[#F8FAFF] px-4 text-[#0B1340] focus-visible:border-[#0047FF] focus-visible:bg-white focus-visible:ring-[#0047FF]/20"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="signup-password" className="text-xs font-bold uppercase tracking-wider text-[#0B1340]">
                  {t("Password")}
                </Label>
                <div className="relative">
                  <Input
                    id="signup-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={signupData.password}
                    onChange={(e) =>
                      setSignupData({ ...signupData, password: e.target.value })
                    }
                    required
                    minLength={6}
                    className="h-12 rounded-xl border-[#D6E4FF] bg-[#F8FAFF] pl-4 pr-11 text-[#0B1340] focus-visible:border-[#0047FF] focus-visible:bg-white focus-visible:ring-[#0047FF]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-[#0047FF]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="confirm-password" className="text-xs font-bold uppercase tracking-wider text-[#0B1340]">
                    {t("Confirm Password")}
                  </Label>
                  {passwordsMatch && (
                    <span className="text-[11px] font-bold text-[#0047FF]">
                      Matches ✓
                    </span>
                  )}
                  {passwordsMismatch && (
                    <span className="text-[11px] font-bold text-red-600">
                      {t("Passwords do not match")}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Input
                    id="confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={signupData.confirmPassword}
                    onChange={(e) =>
                      setSignupData({
                        ...signupData,
                        confirmPassword: e.target.value,
                      })
                    }
                    required
                    minLength={6}
                    className="h-12 rounded-xl border-[#D6E4FF] bg-[#F8FAFF] pl-4 pr-11 text-[#0B1340] focus-visible:border-[#0047FF] focus-visible:bg-white focus-visible:ring-[#0047FF]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-[#0047FF]"
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <Button
                type="submit"
                className="mt-2 h-12 w-full rounded-full bg-[#0047FF] text-[15px] font-bold text-white shadow-lg shadow-[#0047FF]/25 hover:bg-[#0039CC]"
                disabled={isLoggingIn}
              >
                {isLoggingIn ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                {t("Create Account")}
                {!isLoggingIn && <ArrowRight className="ml-2 h-4 w-4" />}
              </Button>

              <div className="pt-4 text-center text-sm text-slate-600">
                {t("Already have access?")}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                  }}
                  className="font-bold text-[#0047FF] hover:underline"
                >
                  Sign In
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="text-center text-xs text-slate-400 lg:text-left">
          <Link href="/" className="font-semibold text-[#0B1340]/70 hover:text-[#0047FF]">
            ← Back to {brand.name}
          </Link>
        </div>
      </div>
    </div>
  );
}
