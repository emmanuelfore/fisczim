import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useCompanies } from "@/hooks/use-companies";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, isElectron } from "@/lib/utils";
import { motion } from "framer-motion";

import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { useState, useEffect } from "react";
import { useLocation, Link } from "wouter";
import { AuthPageLayout } from "@/pages/auth/AuthPageLayout";
import { isStorageBroken } from "@/lib/offline-db";
import { useI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/language-switcher";

export default function AuthPage() {
  const { user, isLoading, loginWithPassword, registerWithPassword } =
    useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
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
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 className="h-8 w-8 animate-spin text-fs-cobalt" />
      </div>
    );
  }

  if (user && (isLoadingCompanies || !Array.isArray(companies))) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white">
        <Loader2 className="h-8 w-8 animate-spin text-fs-cobalt" />
        <p className="animate-pulse text-fs-navy">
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
    <AuthPageLayout headerAction={<LanguageSwitcher />}>
      {/* Tactile Segmented Mode Switcher */}
      <div className="mb-8 inline-flex rounded-full bg-fs-tint p-1">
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
                : "text-fs-navy/70 hover:text-fs-navy",
            )}
          >
            {mode === key && (
              <motion.span
                layoutId="authModePill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full bg-fs-cobalt shadow-sm"
              />
            )}
            <span className="relative z-10">{label}</span>
          </button>
        ))}
      </div>

      <div className="mb-7">
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-fs-navy">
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
        <div className="mb-5 rounded-xl border border-fs-outline bg-fs-canvas p-3.5 text-sm font-medium text-fs-cobalt">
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
            <Label htmlFor="email" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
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
              className="h-12 rounded-xl border-fs-field-border bg-fs-field px-4 text-fs-navy focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20"
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
                {t("Password")}
              </Label>
              <Link href="/forgot-password">
                <Button
                  variant="link"
                  className="h-auto p-0 text-xs font-bold text-fs-cobalt hover:text-fs-hover"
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
                className="h-12 rounded-xl border-fs-field-border bg-fs-field pl-4 pr-11 text-fs-navy focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-fs-cobalt"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <Button
            type="submit"
            className="mt-2 h-12 w-full rounded-full bg-gradient-to-b from-fs-cobalt to-fs-hover text-[15px] font-bold text-white hover:shadow-lg hover:shadow-fs-cobalt/25"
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
              className="font-bold text-fs-cobalt hover:underline"
            >
              {t("Sign Up")}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSignup} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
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
              className="h-12 rounded-xl border-fs-field-border bg-fs-field px-4 text-fs-navy focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="signup-email" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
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
              className="h-12 rounded-xl border-fs-field-border bg-fs-field px-4 text-fs-navy focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="signup-password" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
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
                className="h-12 rounded-xl border-fs-field-border bg-fs-field pl-4 pr-11 text-fs-navy focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-fs-cobalt"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="confirm-password" className="text-xs font-bold uppercase tracking-wider text-fs-navy">
                {t("Confirm Password")}
              </Label>
              <span
                id="confirm-password-status"
                role="status"
                className={`text-[11px] font-bold ${passwordsMismatch ? "text-red-600" : "text-fs-cobalt"}`}
              >
                {passwordsMatch && t("Passwords match")}
                {passwordsMismatch && t("Passwords do not match")}
              </span>
            </div>
            <div className="relative">
              <Input
                id="confirm-password"
                aria-describedby="confirm-password-status"
                aria-invalid={passwordsMismatch}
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
                className="h-12 rounded-xl border-fs-field-border bg-fs-field pl-4 pr-11 text-fs-navy focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((v) => !v)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-fs-cobalt"
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <Button
            type="submit"
            className="mt-2 h-12 w-full rounded-full bg-gradient-to-b from-fs-cobalt to-fs-hover text-[15px] font-bold text-white hover:shadow-lg hover:shadow-fs-cobalt/25"
            disabled={isLoggingIn || !passwordsMatch}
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
              className="font-bold text-fs-cobalt hover:underline"
            >
              Sign In
            </button>
          </div>
        </form>
      )}
    </AuthPageLayout>
  );
}
