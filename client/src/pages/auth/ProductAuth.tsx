import { useEffect, useState, type FormEvent } from "react";
import { Bus, Check, Eye, EyeOff, FileText, Layers3, LockKeyhole, ShieldCheck, Ticket, Users, Wallet } from "lucide-react";
import { auth } from "@/lib/auth";
import type { LandingProduct } from "@/lib/product-landing";
import "../landing/product-landing.css";
import "./product-auth.css";

type AuthMode = "login" | "signup" | "forgot" | "reset";
const content = {
  payroll: { name: "Payroll", theme: "payroll", label: "YOUR PEOPLE. YOUR PAYDAY.", title: "Good days start\nwith a clearer payday.", intro: "Your people, pay runs and payslips. Together in one focused workspace.", home: "/hr", icon: Layers3, features: [[Users, "Keep your people organised", "Employee details, all in one place."], [Wallet, "Bring clarity to every pay run", "Prepare, review and approve payroll."], [FileText, "Keep the details connected", "Payslips and reports, ready when you are."]] },
  "bus-ticketing": { name: "Bus Ticketing", theme: "bus", label: "YOUR NEXT DEPARTURE STARTS HERE.", title: "A clearer view.\nA smoother journey.", intro: "Your routes, tickets and team. Connected from the first departure to the final cash-up.", home: "/bus/dashboard", icon: Bus, features: [[Bus, "Keep the operation moving", "Routes, vehicles and trips in one view."], [Ticket, "Stay connected to every ticket", "Sales and passenger manifests together."], [Wallet, "Close the day with confidence", "Cash-up records and conductor reports."]] },
} as const;

function initialMode(): AuthMode {
  if (window.location.pathname === "/forgot-password") return "forgot";
  if (window.location.pathname === "/reset-password") return "reset";
  return new URLSearchParams(window.location.search).get("mode") === "signup" ? "signup" : "login";
}

export default function ProductAuth({ product }: { product: LandingProduct }) {
  const copy = content[product];
  const Icon = copy.icon;
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [expired, setExpired] = useState(false);
  const token = new URLSearchParams(window.location.search).get("token");
  const missingToken = mode === "reset" && !token;
  const heading = mode === "signup" ? `Get started with ${copy.name}` : mode === "forgot" ? "Forgot your password?" : mode === "reset" ? "Choose a new password" : `Welcome to ${copy.name}`;

  useEffect(() => {
    document.title = `${heading} | FiscalStack`;
  }, [heading]);
  useEffect(() => {
    try {
      setExpired(sessionStorage.getItem("auth_bounce_reason") === "session-expired" || new URLSearchParams(window.location.search).get("reason") === "session-expired");
      sessionStorage.removeItem("auth_bounce_reason");
    } catch { /* Storage may be disabled; the form remains available. */ }
  }, []);

  function changeMode(next: AuthMode) {
    setMode(next); setError(""); setSuccess(""); setPassword(""); setConfirmation(""); setShowPassword(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(""); setSuccess("");
    if ((mode === "signup" || mode === "reset") && password !== confirmation) { setError("Passwords do not match."); return; }
    if (missingToken) { setError("This reset link is missing its token. Request a new link below."); return; }
    setPending(true);
    try {
      if (mode === "login" || mode === "signup") {
        const result = mode === "login" ? await auth.login(email.trim(), password) : await auth.register(email.trim(), password, name.trim());
        if (result.user && result.accessToken) {
          // Full navigation lets the existing app restore its session and enforce
          // company membership, onboarding and module permissions normally.
          window.location.assign(mode === "signup" ? "/onboarding" : copy.home);
          return;
        }
        setSuccess("Check your email to verify your account, then sign in.");
      } else {
        const response = await fetch(`/api/auth/${mode === "forgot" ? "forgot-password" : "reset-password"}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mode === "forgot" ? { email: email.trim() } : { token, newPassword: password }),
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.message || "We couldn’t complete that request. Please try again.");
        }
        setSuccess(mode === "forgot" ? "If an account exists with this email, you’ll receive a password reset link." : "Your password has been updated. You can now sign in.");
        setPassword(""); setConfirmation("");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn’t connect. Please try again.");
    } finally { setPending(false); }
  }

  return <main className={`pl-page pl-${copy.theme} pa-page`}>
    <section className="pa-story" aria-label={`About FiscalStack ${copy.name}`}>
      <a className="pl-brand" href="/"><span className="pl-brand-icon"><Icon size={25}/></span><span><b>FiscalStack<span className="pl-brand-dot">.</span></b><small>{copy.name}</small></span></a>
      <div className="pa-story-body"><p className="pl-eyebrow">{copy.label}</p><h1>{copy.title}</h1><p className="pa-intro">{copy.intro}</p><div className="pa-benefits">{copy.features.map(([FeatureIcon, title, text]) => <div key={title}><span><FeatureIcon size={22}/></span><div><h2>{title}</h2><p>{text}</p></div></div>)}</div></div>
      <p className="pa-story-footer">A focused workspace. Powered by FiscalStack.</p>
    </section>
    <section className="pa-form-side" aria-labelledby="auth-heading">
      <nav className="pa-top-nav" aria-label="Account navigation"><a href="/">Back to {copy.name}</a><a href={`mailto:info@fiscalstack.co.zw?subject=${encodeURIComponent(copy.name + " account support")}`}>Need help?</a></nav>
      <div className="pa-form-wrap"><span className="pa-form-icon"><Icon size={28}/></span><p className="pl-eyebrow">FISCALSTACK {copy.name.toUpperCase()}</p><h2 id="auth-heading">{heading}</h2><p className="pa-form-intro">{mode === "login" ? `Sign in to your ${copy.name.toLowerCase()} workspace with your FiscalStack account.` : mode === "signup" ? (product === "payroll" ? "Create your payroll administrator account, then set up your employer and payroll currency." : "Create your operator account, then set up your bus company, fleet and routes.") : mode === "forgot" ? "Enter your account email and we’ll send you reset instructions." : "Use a new password of at least 6 characters."}</p>
        {expired && mode === "login" && <p className="pa-notice" role="status">Your session expired. Please sign in again.</p>}
        {error && <p className="pa-error" role="alert">{error}</p>}
        {missingToken && <p className="pa-error" role="alert">This reset link is invalid or incomplete. <a href="/forgot-password">Request a new link.</a></p>}
        {success ? <div className="pa-success" role="status"><Check size={24}/><p>{success}</p><a href="/auth">Back to sign in</a></div> : <form onSubmit={submit} aria-busy={pending}>
          <fieldset disabled={pending || missingToken}>
            {mode === "signup" && <label htmlFor="product-name">Full name<input id="product-name" autoComplete="name" value={name} onChange={event => setName(event.target.value)} required maxLength={120}/></label>}
            {mode !== "reset" && <label htmlFor="product-email">Email address<input id="product-email" type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={event => setEmail(event.target.value)} required/></label>}
            {mode !== "forgot" && <label htmlFor="product-password"><span className="pa-label-row">{mode === "reset" ? "New password" : "Password"}{mode === "login" && <a href="/forgot-password">Forgot password?</a>}</span><span className="pa-password"><input id="product-password" type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={event => setPassword(event.target.value)} minLength={mode === "login" ? undefined : 6} required/><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></span></label>}
            {(mode === "signup" || mode === "reset") && <label htmlFor="product-confirm">Confirm password<input id="product-confirm" type="password" autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} minLength={6} required/></label>}
            <button className="pl-button pl-button-primary pa-submit" type="submit">{pending ? "Please wait…" : mode === "signup" ? `Create ${copy.name} account` : mode === "forgot" ? "Send reset link" : mode === "reset" ? "Update password" : `Sign in to ${copy.name}`}</button>
          </fieldset>
        </form>}
        {!success && (mode === "login" || mode === "signup") && <p className="pa-switch">{mode === "login" ? "New to FiscalStack?" : "Already have an account?"} <button type="button" disabled={pending} onClick={() => changeMode(mode === "login" ? "signup" : "login")}>{mode === "login" ? "Create an account" : "Sign in"}</button></p>}
        {(mode === "forgot" || mode === "reset") && !success && <p className="pa-switch"><a href="/auth">Back to sign in</a></p>}
        <div className="pa-security"><LockKeyhole size={15}/><span>Your existing FiscalStack account. Your organisation’s permissions.</span></div>
      </div><p className="pa-bottom"><ShieldCheck size={15}/> FiscalStack {copy.name} <span>© {new Date().getFullYear()} FiscalStack</span></p>
    </section>
  </main>;
}
