import { useState, useEffect, useRef, useId, useCallback } from "react";
import type { KeyboardEvent } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { useBranding } from "@/hooks/use-branding";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  Coins,
  FileCheck2,
  Menu,
  MessageCircle,
  MonitorSmartphone,
  Package,
  ShieldCheck,
  TrendingDown,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

// ─── Country Detection ────────────────────────────────────────────────────────
function _isLesotho(): boolean {
  if (typeof window === "undefined") return false;
  const brandEnv = (import.meta.env.VITE_APP_BRAND as string)?.toLowerCase();
  if (brandEnv === "lesotho" || brandEnv === "fiscalstack_lesotho") return true;
  return window.location.hostname.includes(".co.ls");
}
const AUTH_NAME = _isLesotho() ? "RSL" : "ZIMRA";
const AUTH_FULL = _isLesotho()
  ? "Revenue Services Lesotho"
  : "Zimbabwe Revenue Authority";
const GATEWAY = _isLesotho() ? "LEKUKA" : "";
const COUNTRY = _isLesotho() ? "Lesotho" : "Zimbabwe";
const CURRENCY = _isLesotho() ? "LSL" : "ZWG";

const WHATSAPP_NUMBER = "263771234567";
const getWhatsAppUrl = (brandName: string) =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
    `Hi ${brandName}! I'd like to learn more about your fiscalization platform.`,
  )}`;

interface FeatureItem {
  icon: LucideIcon;
  tag: string;
  title: string;
  desc: string;
}

const FEATURES: FeatureItem[] = [
  {
    icon: ShieldCheck,
    tag: "Compliance",
    title: `${AUTH_NAME} Fiscalization`,
    desc: `Direct FDMS integration with cryptographic receipt signing, automatic VAT returns, and ${AUTH_NAME}-verified QR codes on every invoice.`,
  },
  {
    icon: BookOpen,
    tag: "Accounting",
    title: "Double-Entry General Ledger",
    desc: "Automated journal postings from invoices, bills, and payments — complete with Trial Balance, P&L, Balance Sheet, and Cash Flow.",
  },
  {
    icon: MonitorSmartphone,
    tag: "Point of Sale",
    title: "Offline-Capable Smart POS",
    desc: "Keep selling when connectivity drops. Receipts queue locally and reconcile automatically with FDMS the moment you're back online.",
  },
  {
    icon: Coins,
    tag: "Multi-Currency",
    title: `${CURRENCY} & USD Ready`,
    desc: `Invoice, collect payments, and report across ${CURRENCY}, USD, and multi-currency accounts with exchange-rate tracking built in.`,
  },
  {
    icon: Package,
    tag: "Inventory",
    title: "Multi-Branch Stock Control",
    desc: "Track stock levels, branch transfers, low-stock alerts, serial/warranty items, and FIFO/weighted-average valuation in real time.",
  },
  {
    icon: Calculator,
    tag: "Tax Engine",
    title: "Automated Tax & Withholding",
    desc: "Standard VAT, zero-rated, exempt, and withholding tax rules applied automatically per item and HS code.",
  },
  {
    icon: TrendingDown,
    tag: "Fixed Assets",
    title: "Asset Register & Depreciation",
    desc: "Maintain fixed asset schedules and post monthly depreciation runs directly to your ledger without manual spreadsheets.",
  },
  {
    icon: BarChart3,
    tag: "Analytics",
    title: "Sales & ABC Reports",
    desc: "Actionable sales summaries, customer statements, AR/AP aging, product profitability, and Pareto ABC rankings.",
  },
];

const PLANS = [
  {
    name: "Test Mode",
    badge: null,
    price: "Free",
    unit: "/yr",
    tagline: "For sandbox testing & integration",
    features: [
      "Unlimited test invoices",
      "Sandboxed FDMS environment",
      "Full API access",
      "Developer support",
    ],
    cta: "Start Free",
    highlight: false,
  },
  {
    name: "Production",
    badge: "Most Popular",
    price: "$150",
    unit: "/yr",
    tagline: "Per fiscal device / year",
    features: [
      "Unlimited live invoices",
      "Real-time FDMS sync & QR codes",
      "Offline-capable Smart POS",
      `${AUTH_NAME} compliant receipts`,
      "Full accounting, inventory & reports",
      "Priority email & WhatsApp support",
    ],
    cta: "Get Started",
    highlight: true,
  },
  {
    name: "Enterprise",
    badge: null,
    price: "Custom",
    unit: "",
    tagline: "For multi-branch & high-volume teams",
    features: [
      "Unlimited users & branches",
      "Dedicated account manager",
      "Uptime & response SLA",
      "Custom ERP / Zoho integrations",
      "Multi-currency consolidation",
      "On-premise or private cloud option",
    ],
    cta: "Contact Sales",
    highlight: false,
  },
];

/** Crisp decorative QR matrix SVG for the fiscal invoice preview */
function MiniQrGraphic() {
  return (
    <svg
      viewBox="0 0 29 29"
      className="h-9 w-9 text-[#0B1340]"
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Top-left finder */}
      <path d="M1 1h7v7H1V1zm1.5 1.5v4h4v-4h-4zM3.5 3.5h2v2h-2v-2z" />
      {/* Top-right finder */}
      <path d="M21 1h7v7h-7V1zm1.5 1.5v4h4v-4h-4zM23.5 3.5h2v2h-2v-2z" />
      {/* Bottom-left finder */}
      <path d="M1 21h7v7H1v-7zm1.5 1.5v4h4v-4h-4zM3.5 23.5h2v2h-2v-2z" />
      {/* Data modules */}
      <rect x="10" y="1" width="2" height="2" />
      <rect x="14" y="1" width="2" height="2" />
      <rect x="17" y="3" width="2" height="2" />
      <rect x="10" y="5" width="4" height="2" />
      <rect x="16" y="7" width="3" height="2" />
      <rect x="1" y="10" width="2" height="4" />
      <rect x="5" y="10" width="3" height="2" />
      <rect x="10" y="10" width="4" height="4" className="text-[#0047FF]" />
      <rect x="16" y="11" width="2" height="4" />
      <rect x="20" y="10" width="3" height="2" />
      <rect x="25" y="10" width="3" height="3" />
      <rect x="3" y="15" width="4" height="2" />
      <rect x="9" y="16" width="2" height="3" />
      <rect x="13" y="16" width="3" height="2" />
      <rect x="19" y="15" width="4" height="3" />
      <rect x="25" y="16" width="3" height="2" />
      <rect x="10" y="21" width="3" height="2" />
      <rect x="15" y="20" width="2" height="4" />
      <rect x="19" y="21" width="4" height="2" />
      <rect x="25" y="20" width="3" height="4" />
      <rect x="10" y="25" width="5" height="3" />
      <rect x="17" y="25" width="3" height="3" />
      <rect x="22" y="25" width="6" height="3" />
    </svg>
  );
}

const PREVIEW_TABS = [
  ["invoice", "Fiscal Invoice"],
  ["pos", "POS Queue"],
  ["ledger", "Ledger"],
] as const;
type PreviewTabKey = (typeof PREVIEW_TABS)[number][0];

export default function LandingPage() {
  const { brand } = useBranding();
  const [, setLocation] = useLocation();
  const idPrefix = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<PreviewTabKey>("invoice");
  const [posOfflineSim, setPosOfflineSim] = useState(false);

  const progressBarRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const panelRefs = useRef<Record<PreviewTabKey, HTMLDivElement | null>>({
    invoice: null,
    pos: null,
    ledger: null,
  });

  // Fallback for browsers without native CSS scroll-driven animations
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof CSS !== "undefined" && CSS.supports("animation-timeline", "scroll()")) {
      return;
    }

    const updateProgress = () => {
      const el = progressBarRef.current;
      if (!el) return;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      el.style.transform = `scaleX(${ratio})`;
    };

    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    return () => window.removeEventListener("scroll", updateProgress);
  }, []);

  // Close mobile menu on Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  // Sync hidden="until-found" tab panels when browser Find-in-Page reveals a match
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    for (const [key] of PREVIEW_TABS) {
      const node = panelRefs.current[key];
      if (!node) continue;
      const onBeforeMatch = () => setPreviewTab(key);
      node.addEventListener("beforematch", onBeforeMatch);
      cleanups.push(() => node.removeEventListener("beforematch", onBeforeMatch));
    }
    return () => cleanups.forEach((fn) => fn());
  }, []);

  // Keyboard navigation for product preview tabs (selection follows focus)
  const handleTabKeyDown = useCallback((e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") nextIndex = (index + 1) % PREVIEW_TABS.length;
    else if (e.key === "ArrowLeft") nextIndex = (index - 1 + PREVIEW_TABS.length) % PREVIEW_TABS.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = PREVIEW_TABS.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      const [nextKey] = PREVIEW_TABS[nextIndex];
      setPreviewTab(nextKey);
      tabRefs.current[nextIndex]?.focus();
    }
  }, []);

  // Blue-wordmark logo on white surfaces; white-wordmark logo on deep navy surfaces
  const lightSurfaceLogo = brand.loadingLogo || brand.logo;
  const darkSurfaceLogo = brand.logo;

  const faqs = [
    {
      q: `What is ${AUTH_NAME} compliance and why do I need it?`,
      a: `${AUTH_NAME} (${AUTH_FULL}) requires VAT-registered businesses to use a certified Fiscal Device Management System (FDMS) to issue tamper-proof tax receipts. ${brand.name} handles device registration, fiscal day management, and real-time receipt signing automatically.`,
    },
    {
      q: "How does the FDMS integration work?",
      a: `${brand.name} connects directly to ${COUNTRY}'s FDMS infrastructure over TLS. Each invoice is signed, assigned a sequential receipt counter, and embedded with a verifiable ${AUTH_NAME} QR code.`,
    },
    {
      q: "What happens if the internet goes down at the till?",
      a: "Our POS continues issuing receipts offline using a local queue. As soon as your connection returns, queued transactions are automatically submitted to FDMS in order.",
    },
    {
      q: `Can I try ${brand.name} before committing to a paid plan?`,
      a: "Yes — Test Mode is free with unlimited sandboxed invoices and full API access, with no credit card required. Upgrade to Production whenever you are ready.",
    },
    {
      q: "Can I manage multiple companies or branches?",
      a: "Yes. You can run multiple companies and branches under one account, each with its own FDMS devices, tax registration, invoice numbering, and consolidated reporting.",
    },
    {
      q: "Is my financial data secure and exportable?",
      a: "Data is encrypted in transit (TLS 1.3) and at rest (AES-256) with daily encrypted backups. You can export invoices, ledgers, and reports to PDF or CSV at any time.",
    },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen overflow-x-clip bg-white text-[#0B1340] antialiased selection:bg-[#0047FF] selection:text-white">
        {/* ── Top Navigation (State-Aware Sticky Header + CSS Scroll Progress) ── */}
        <header className="landing-sticky-header">
          <a
            href="#main-content"
            className="visually-hidden fixed left-4 top-3 z-[60] rounded-full bg-[#0047FF] px-4 py-2 text-sm font-bold text-white shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1340]"
          >
            Skip to main content
          </a>
          <div className="landing-sticky-surface bg-white/95 backdrop-blur-md">
            <div className="mx-auto flex h-16 w-full max-w-[1600px] items-center justify-between px-5 sm:px-8 lg:px-14 xl:px-20">
              <a href="#" className="group flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0047FF]">
                <img
                  src={lightSurfaceLogo}
                  alt={brand.name}
                  fetchPriority="high"
                  decoding="async"
                  className="h-8 w-auto object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                />
              </a>

              <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
                {[
                  ["Features", "#features"],
                  ["POS & Offline", "#pos"],
                  ["Pricing", "#pricing"],
                  ["FAQ", "#faq"],
                ].map(([label, href]) => (
                  <a
                    key={label}
                    href={href}
                    className="rounded-full px-4 py-2 text-sm font-semibold text-[#0B1340]/75 transition-colors hover:bg-[#EEF4FF] hover:text-[#0047FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0047FF]"
                  >
                    {label}
                  </a>
                ))}
              </nav>

              <div className="hidden items-center gap-3 md:flex">
                <button
                  type="button"
                  onClick={() => setLocation("/auth")}
                  className="rounded-full px-4 py-2 text-sm font-bold text-[#0B1340] transition-colors hover:bg-[#EEF4FF] hover:text-[#0047FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0047FF]"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setLocation("/auth?mode=signup")}
                  className="group inline-flex items-center gap-1.5 rounded-full bg-[#0047FF] px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0047FF]/25 transition-all hover:bg-[#0039CC] hover:shadow-lg hover:shadow-[#0047FF]/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0047FF]"
                >
                  Get Started
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg p-2 text-[#0B1340] hover:bg-[#EEF4FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0047FF] md:hidden"
                aria-label={menuOpen ? "Close menu" : "Open menu"}
                aria-expanded={menuOpen}
                aria-controls="mobile-nav"
              >
                {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
              </button>
            </div>

            {/* Hairline Cobalt Reading Progress Bar (CSS Scroll-Driven Animation + Fallback) */}
            <div
              ref={progressBarRef}
              className="landing-scroll-progress h-[2px] w-full bg-[#0047FF]"
              aria-hidden="true"
            />

            <AnimatePresence>
              {menuOpen && (
                <motion.nav
                  id="mobile-nav"
                  aria-label="Mobile"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden border-t border-[#E4ECFF] bg-white px-5 py-4 md:hidden"
                >
                  <div className="flex flex-col gap-2">
                    {[
                      ["Features", "#features"],
                      ["POS & Offline", "#pos"],
                      ["Pricing", "#pricing"],
                      ["FAQ", "#faq"],
                    ].map(([label, href]) => (
                      <a
                        key={label}
                        href={href}
                        onClick={() => setMenuOpen(false)}
                        className="rounded-xl px-3 py-2 text-sm font-semibold text-[#0B1340] hover:bg-[#EEF4FF] hover:text-[#0047FF]"
                      >
                        {label}
                      </a>
                    ))}
                    <div className="mt-2 flex gap-2 border-t border-[#E4ECFF] pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setLocation("/auth");
                        }}
                        className="flex-1 rounded-full border-2 border-[#0B1340] py-2.5 text-sm font-bold text-[#0B1340]"
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setLocation("/auth?mode=signup");
                        }}
                        className="flex-1 rounded-full bg-[#0047FF] py-2.5 text-sm font-bold text-white"
                      >
                        Get Started
                      </button>
                    </div>
                  </div>
                </motion.nav>
              )}
            </AnimatePresence>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="focus:outline-none">
          {/* ── Hero (Open Full-Bleed Layout — White + Electric Cobalt + Navy) ─── */}
          <section className="relative overflow-hidden border-b border-[#E4ECFF] bg-white">
            {/* Subtle Architectural Dot-Grid + Brand Cobalt Corner Accent */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              <div
                className="absolute inset-0 opacity-[0.38]"
                style={{
                  backgroundImage: "radial-gradient(#C8DAFF 1px, transparent 1px)",
                  backgroundSize: "28px 28px",
                  maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.8), transparent 85%)",
                  WebkitMaskImage: "linear-gradient(to bottom, rgba(0,0,0,0.8), transparent 85%)",
                }}
              />
              <div className="absolute -right-24 -top-24 h-[520px] w-[520px] rounded-full bg-[#EBF2FF] blur-[100px]" />
              <div className="absolute -bottom-20 -right-20 hidden h-44 w-44 rotate-45 bg-[#0047FF] lg:block" />
            </div>

            <div className="relative mx-auto grid w-full max-w-[1600px] items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-12 lg:gap-16 lg:px-14 lg:py-24 xl:px-20">
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
                className="lg:col-span-6"
              >
                <div className="mb-6 inline-flex items-center gap-2 rounded-full border-2 border-[#0B1340] bg-white px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-[#0B1340]">
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full motion-safe:animate-ping rounded-full bg-[#0047FF] opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-[#0047FF]" />
                  </span>
                  {GATEWAY ? `${AUTH_NAME} / ${GATEWAY} Certified` : `${AUTH_NAME} FDMS Certified`} · {COUNTRY}
                </div>

                <h1 className="text-balance text-4xl font-extrabold tracking-tight text-[#0B1340] sm:text-5xl xl:text-[3.5rem] xl:leading-[1.1]">
                  Fiscal invoicing, POS, and accounting{" "}
                  <span className="relative mt-1 inline-block">
                    <span className="relative z-10 inline-block rounded-2xl bg-[#0047FF] px-3.5 py-1 text-white shadow-lg shadow-[#0047FF]/20">
                      built for {COUNTRY}.
                    </span>
                    <svg
                      className="mt-1 h-2 w-full text-[#0047FF]"
                      viewBox="0 0 260 10"
                      fill="none"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M3 8C80 2 180 2 257 7"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </h1>

                <p className="mt-6 max-w-2xl text-pretty text-base leading-relaxed text-slate-600 sm:text-lg">
                  Issue {AUTH_NAME}-compliant invoices in seconds, sell offline at the till, and keep your general ledger, inventory, and VAT returns reconciled automatically.
                </p>

            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => setLocation("/auth?mode=signup")}
                className="group inline-flex items-center gap-2 rounded-full bg-[#0047FF] px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-[#0047FF]/25 transition-all hover:bg-[#0039CC] hover:shadow-xl hover:shadow-[#0047FF]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0047FF] focus-visible:ring-offset-2"
              >
                Start Free in Test Mode
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={() => setLocation("/auth")}
                className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B1340]/15 bg-white px-6 py-3.5 text-sm font-bold text-[#0B1340] transition-colors hover:border-[#0047FF] hover:text-[#0047FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0047FF]"
              >
                Sign In to Workspace
              </button>
            </div>

            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-2.5 text-xs font-semibold text-[#0B1340]/80">
              <span className="inline-flex items-center gap-2">
                <Check className="h-4 w-4 text-[#0047FF]" /> Real-time FDMS signing
              </span>
              <span className="inline-flex items-center gap-2">
                <Check className="h-4 w-4 text-[#0047FF]" /> {CURRENCY} &amp; USD multi-currency
              </span>
              <span className="inline-flex items-center gap-2">
                <Check className="h-4 w-4 text-[#0047FF]" /> No credit card for Test Mode
              </span>
            </div>
          </motion.div>

          {/* Interactive Product Preview (Clean Elevated Surface, No Double Boxes) */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            className="lg:col-span-6"
          >
            <div className="overflow-hidden rounded-2xl bg-white shadow-2xl shadow-[#0B1340]/12 ring-1 ring-[#DCE8FF]">
              {/* Deep Navy Header Bar + Pill Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0B1340] px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-white/25" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/25" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#0047FF]" />
                  <span className="ml-2 hidden font-mono text-[11px] font-medium text-blue-200/70 sm:inline">
                    fdms-live.fiscalstack
                  </span>
                </div>
                <div
                  role="tablist"
                  aria-label="Product preview"
                  className="flex items-center gap-1 overflow-x-auto rounded-full bg-white/10 p-1"
                >
                  {PREVIEW_TABS.map(([key, label], index) => {
                    const isSelected = previewTab === key;
                    return (
                      <button
                        key={key}
                        ref={(el) => {
                          tabRefs.current[index] = el;
                        }}
                        id={`${idPrefix}-tab-${key}`}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        tabIndex={isSelected ? 0 : -1}
                        onClick={() => setPreviewTab(key)}
                        onKeyDown={(e) => handleTabKeyDown(e, index)}
                        className={cn(
                          "landing-preview-tab relative shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                          isSelected
                            ? "text-white"
                            : "text-blue-100/70 hover:text-white",
                        )}
                      >
                        {isSelected && (
                          <motion.span
                            layoutId="heroPreviewTab"
                            transition={{ type: "spring", stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-full bg-[#0047FF]"
                            aria-hidden="true"
                          />
                        )}
                        <span className="relative z-10">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tab Content (all panels stay in DOM with hidden="until-found" for Find-in-Page) */}
              <div className="min-h-[340px]">
                <div
                  ref={(el) => {
                    panelRefs.current.invoice = el;
                  }}
                  role="tabpanel"
                  aria-labelledby={`${idPrefix}-tab-invoice`}
                  tabIndex={previewTab === "invoice" ? 0 : undefined}
                  {...({ hidden: previewTab === "invoice" ? undefined : "until-found" } as Record<string, unknown>)}
                  className="focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0047FF]"
                >
                  <div className="space-y-5 p-6">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-mono text-xs font-bold text-[#0047FF]">
                          INV-2026-01482
                        </p>
                        <h2 className="text-lg font-extrabold text-[#0B1340]">
                          Savanna Logistics (Pvt) Ltd
                        </h2>
                        <p className="text-xs text-slate-500">
                          Issued 06 Dec 2026 · 14:22
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-bold text-[#0047FF]">
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Fiscalised
                      </span>
                    </div>

                    <div className="divide-y divide-[#EBF2FF] border-y border-[#E4ECFF] text-xs">
                      <div className="flex justify-between py-3">
                        <span className="font-medium text-[#0B1340]">
                          Commercial Freight Service × 2
                        </span>
                        <span className="font-mono font-bold tabular-nums text-[#0B1340]">
                          $1,200.00
                        </span>
                      </div>
                      <div className="flex justify-between py-3">
                        <span className="font-medium text-[#0B1340]">
                          Handling &amp; Clearing Fee
                        </span>
                        <span className="font-mono font-bold tabular-nums text-[#0B1340]">
                          $180.00
                        </span>
                      </div>
                      <div className="flex justify-between py-3 text-slate-500">
                        <span>VAT (15%)</span>
                        <span className="font-mono font-semibold tabular-nums text-[#0B1340]">$207.00</span>
                      </div>
                      <div className="flex justify-between py-3.5 text-sm font-extrabold text-[#0B1340]">
                        <span>Total</span>
                        <span className="font-mono tabular-nums text-[#0047FF]">$1,587.00 USD</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-[#F4F8FF] px-4 py-3">
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#0047FF]">
                          {AUTH_NAME} Verification Code
                        </p>
                        <p className="font-mono text-xs font-bold text-[#0B1340]">
                          FDMS-8941-2026-993A
                        </p>
                      </div>
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-white p-1.5 shadow-sm ring-1 ring-[#DCE8FF]">
                        <MiniQrGraphic />
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  ref={(el) => {
                    panelRefs.current.pos = el;
                  }}
                  role="tabpanel"
                  aria-labelledby={`${idPrefix}-tab-pos`}
                  tabIndex={previewTab === "pos" ? 0 : undefined}
                  {...({ hidden: previewTab === "pos" ? undefined : "until-found" } as Record<string, unknown>)}
                  className="focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0047FF]"
                >
                  <div className="space-y-5 p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-mono text-xs font-bold text-[#0047FF]">
                          TILL #02 · MAIN BRANCH
                        </p>
                        <h2 className="text-lg font-extrabold text-[#0B1340]">
                          Offline-Resilient Fiscal Queue
                        </h2>
                      </div>
                      <span className="rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-bold text-[#0047FF]">
                        Auto-Sync Ready
                      </span>
                    </div>

                    <div className="divide-y divide-[#EBF2FF] border-y border-[#E4ECFF]">
                      {[
                        { no: "POS-00941", amt: `${CURRENCY} 4,250.00`, state: "Synced to FDMS", ok: true },
                        { no: "POS-00942", amt: "$68.50 USD", state: "Synced to FDMS", ok: true },
                        { no: "POS-00943", amt: `${CURRENCY} 1,890.00`, state: "Queued (Offline)", ok: false },
                      ].map((row) => (
                        <div
                          key={row.no}
                          className="flex items-center justify-between py-3.5 text-xs"
                        >
                          <div>
                            <p className="font-mono font-bold text-[#0B1340]">{row.no}</p>
                            <p className="tabular-nums text-slate-500">{row.amt}</p>
                          </div>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold",
                              row.ok
                                ? "bg-[#E8F0FE] text-[#0047FF]"
                                : "bg-[#0B1340] text-white",
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                row.ok ? "bg-[#0047FF]" : "motion-safe:animate-pulse bg-white",
                              )}
                              aria-hidden="true"
                            />
                            {row.state}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div
                  ref={(el) => {
                    panelRefs.current.ledger = el;
                  }}
                  role="tabpanel"
                  aria-labelledby={`${idPrefix}-tab-ledger`}
                  tabIndex={previewTab === "ledger" ? 0 : undefined}
                  {...({ hidden: previewTab === "ledger" ? undefined : "until-found" } as Record<string, unknown>)}
                  className="focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0047FF]"
                >
                  <div className="space-y-5 p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-mono text-xs font-bold text-[#0047FF]">
                          GENERAL LEDGER
                        </p>
                        <h2 className="text-lg font-extrabold text-[#0B1340]">
                          Automated Double-Entry Postings
                        </h2>
                      </div>
                      <span className="rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-bold text-[#0047FF]">
                        Balanced
                      </span>
                    </div>

                    <div className="divide-y divide-[#EBF2FF] border-y border-[#E4ECFF] text-xs">
                      {[
                        ["1200 · Accounts Receivable", "Debit", "$1,587.00"],
                        ["4000 · Sales Revenue", "Credit", "$1,380.00"],
                        ["2200 · VAT Output Payable", "Credit", "$207.00"],
                        ["5000 · Cost of Goods Sold", "Debit", "$640.00"],
                      ].map(([acct, side, amt]) => (
                        <div key={acct} className="flex items-center justify-between py-3">
                          <span className="font-semibold text-[#0B1340]">{acct}</span>
                          <div className="flex items-center gap-3">
                            <span
                              className={cn(
                                "rounded px-2 py-0.5 text-[10px] font-extrabold uppercase",
                                side === "Debit"
                                  ? "bg-[#E8F0FE] text-[#0047FF]"
                                  : "bg-[#0B1340] text-white",
                              )}
                            >
                              {side}
                            </span>
                            <span className="w-20 text-right font-mono font-bold tabular-nums text-[#0B1340]">
                              {amt}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── Features (Open Editorial Grid — No Heavy Boxed Cards) ──────────── */}
      <section id="features" className="landing-deferred-section bg-[#F4F8FF] py-20 lg:py-24">
        <div className="mx-auto w-full max-w-[1600px] px-5 sm:px-8 lg:px-14 xl:px-20">
          <div className="max-w-2xl">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0047FF]">
              Platform
            </p>
            <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-[#0B1340] sm:text-4xl">
              Everything your finance and retail teams run on.
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Built from the ground up for {COUNTRY} tax compliance, multi-currency operations, and real-time reporting — without stitching together five separate tools.
            </p>
          </div>

          <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f, idx) => {
              const Icon = f.icon;
              return (
                <motion.div
                  key={f.title}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.32, delay: idx * 0.03 }}
                  className="group relative flex flex-col border-t-2 border-[#D4E2FF] pt-6 transition-colors hover:border-[#0047FF]"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E4EEFF] text-[#0047FF] transition-all duration-200 group-hover:scale-105 group-hover:bg-[#0047FF] group-hover:text-white group-hover:shadow-md group-hover:shadow-[#0047FF]/25">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#0B1340]/30">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0047FF]/85">
                        {f.tag}
                      </span>
                    </div>
                  </div>
                  <h3 className="mt-5 text-base font-extrabold text-[#0B1340] transition-colors group-hover:text-[#0047FF]">
                    {f.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {f.desc}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── POS & Offline Highlight (Full-Bleed Deep Navy Band) ────────────── */}
      <section id="pos" className="landing-deferred-section relative overflow-hidden bg-[#0B1340] py-20 text-white lg:py-24">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#0047FF]/25 blur-[120px]" />
          <div className="absolute -bottom-24 left-1/4 h-72 w-72 rounded-full bg-[#0047FF]/15 blur-[100px]" />
        </div>

        <div className="relative mx-auto grid w-full max-w-[1600px] items-center gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:gap-16 lg:px-14 xl:px-20">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1 text-xs font-bold text-blue-100">
              <WifiOff className="h-3.5 w-3.5 text-[#5C9BFF]" />
              Built for unreliable connectivity
            </div>
            <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Never turn a customer away when the internet drops.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-blue-100/80">
              {brand.name} POS keeps ringing up sales, printing receipts, and updating local till totals offline. Once connectivity is restored, every queued receipt is signed and synced to {AUTH_NAME} FDMS automatically.
            </p>
            <ul className="mt-7 space-y-3.5 text-sm font-medium text-blue-50">
              <li className="flex items-center gap-3">
                <Check className="h-4 w-4 shrink-0 text-[#5C9BFF]" />
                Barcode scanning, cash/card/mobile split payments, and shift Z-reports
              </li>
              <li className="flex items-center gap-3">
                <Check className="h-4 w-4 shrink-0 text-[#5C9BFF]" />
                Automatic fiscal day open/close and receipt counter sequencing
              </li>
              <li className="flex items-center gap-3">
                <Check className="h-4 w-4 shrink-0 text-[#5C9BFF]" />
                Works on desktop browsers, Android POS terminals, and thermal printers
              </li>
            </ul>
          </div>

          <div className="lg:col-span-6">
            <div className="border-l-4 border-[#0047FF] bg-white/[0.04] p-7 backdrop-blur-sm sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-5">
                <div>
                  <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#5C9BFF]">
                    Fiscal Day #114
                  </p>
                  <p className="mt-0.5 text-xl font-extrabold text-white">
                    Shift Reconciliation
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPosOfflineSim((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all",
                    posOfflineSim
                      ? "bg-white text-[#0B1340] hover:bg-blue-50"
                      : "bg-[#0047FF] text-white hover:bg-[#1A5BFF]",
                  )}
                  title="Toggle offline simulation"
                >
                  {posOfflineSim ? (
                    <>
                      <WifiOff className="h-3.5 w-3.5" />
                      Offline · 3 Queued
                    </>
                  ) : (
                    <>
                      <Wifi className="h-3.5 w-3.5" />
                      100% Synced
                    </>
                  )}
                </button>
              </div>
              <div className="mt-6 grid grid-cols-3 divide-x divide-white/10">
                <div className="pr-4">
                  <p className="text-xs font-medium text-blue-200/75">Receipts</p>
                  <p className="mt-1.5 font-mono text-2xl font-extrabold text-white sm:text-3xl">
                    {posOfflineSim ? "187" : "184"}
                  </p>
                </div>
                <div className="px-4">
                  <p className="text-xs font-medium text-blue-200/75">USD Sales</p>
                  <p className="mt-1.5 font-mono text-2xl font-extrabold text-white sm:text-3xl">
                    {posOfflineSim ? "$6,545" : "$6,420"}
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-xs font-medium text-blue-200/75">{CURRENCY} Sales</p>
                  <p className="mt-1.5 font-mono text-2xl font-extrabold text-white sm:text-3xl">
                    {posOfflineSim ? "94,040" : "92,150"}
                  </p>
                </div>
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-blue-200/75">
                <span>
                  {posOfflineSim
                    ? "Local queue active — receipts will sync automatically once online."
                    : "All receipts verified and signed with FDMS in real time."}
                </span>
                <span className="ml-3 shrink-0 font-mono text-[10px] font-bold uppercase tracking-wider text-[#5C9BFF]">
                  Click badge
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Pricing (Open 3-Column Architectural Grid) ─────────────────────── */}
      <section id="pricing" className="landing-deferred-section bg-white py-20 lg:py-24">
        <div className="mx-auto w-full max-w-[1600px] px-5 sm:px-8 lg:px-14 xl:px-20">
          <div className="max-w-2xl">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0047FF]">
              Pricing
            </p>
            <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-[#0B1340] sm:text-4xl">
              Simple, transparent pricing
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Start free in Test Mode. Upgrade when you are ready to go live with {AUTH_NAME}.
            </p>
          </div>

          <div className="mt-14 grid border-y border-[#DCE8FF] lg:grid-cols-3 lg:divide-x lg:divide-[#DCE8FF]">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={cn(
                  "relative flex flex-col p-8 sm:p-10",
                  plan.highlight
                    ? "bg-[#0B1340] text-white"
                    : "bg-white text-[#0B1340]",
                )}
              >
                {plan.highlight && (
                  <div className="absolute inset-x-0 top-0 h-1.5 bg-[#0047FF]" />
                )}

                <div className="flex items-center justify-between gap-2">
                  <h3
                    className={cn(
                      "text-xl font-extrabold",
                      plan.highlight ? "text-white" : "text-[#0B1340]",
                    )}
                  >
                    {plan.name}
                  </h3>
                  {plan.badge && (
                    <span className="rounded-full bg-[#0047FF] px-3 py-1 text-xs font-bold text-white">
                      {plan.badge}
                    </span>
                  )}
                </div>
                <p
                  className={cn(
                    "mt-1.5 text-sm",
                    plan.highlight ? "text-blue-200/80" : "text-slate-500",
                  )}
                >
                  {plan.tagline}
                </p>

                <div className="mt-7 flex items-baseline gap-1 border-l-4 border-[#0047FF] pl-4">
                  <span
                    className={cn(
                      "text-4xl font-black tracking-tight",
                      plan.highlight ? "text-white" : "text-[#0047FF]",
                    )}
                  >
                    {plan.price}
                  </span>
                  {plan.unit && (
                    <span
                      className={cn(
                        "text-sm font-bold",
                        plan.highlight ? "text-blue-200/80" : "text-[#0B1340]/60",
                      )}
                    >
                      {plan.unit}
                    </span>
                  )}
                </div>

                <ul className="mt-8 flex-1 space-y-3.5 text-sm">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check
                        className={cn(
                          "mt-0.5 h-4 w-4 shrink-0",
                          plan.highlight ? "text-[#5C9BFF]" : "text-[#0047FF]",
                        )}
                      />
                      <span className={plan.highlight ? "text-blue-50" : "text-slate-600"}>
                        {feat}
                      </span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() =>
                    plan.cta === "Contact Sales"
                      ? window.open(getWhatsAppUrl(brand.name), "_blank", "noopener,noreferrer")
                      : setLocation("/auth?mode=signup")
                  }
                  className={cn(
                    "mt-9 inline-flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0047FF] focus-visible:ring-offset-2",
                    plan.highlight
                      ? "bg-[#0047FF] text-white shadow-lg shadow-[#0047FF]/30 hover:bg-[#195BFF] focus-visible:ring-offset-[#0B1340]"
                      : "border-2 border-[#0B1340] bg-white text-[#0B1340] hover:bg-[#0B1340] hover:text-white",
                  )}
                >
                  {plan.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ (Open Split List — No Stacked Boxes) ───────────────────────── */}
      <section id="faq" className="landing-deferred-section border-t border-[#E4ECFF] bg-[#F4F8FF] py-20 lg:py-24">
        <div className="mx-auto grid w-full max-w-[1600px] gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:px-14 xl:px-20">
          <div className="lg:col-span-4">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0047FF]">
              FAQ
            </p>
            <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-[#0B1340]">
              Frequently asked questions
            </h2>
            <a
              href={getWhatsAppUrl(brand.name)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#0047FF] transition-colors hover:text-[#0039CC]"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp Support
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>

          {/* Native <details> accordion: findable, keyboard-accessible, no JS state */}
          <div className="divide-y divide-[#D6E4FF] border-y border-[#D6E4FF] lg:col-span-8">
            {faqs.map((item, idx) => (
              <details
                key={item.q}
                name="landing-faq"
                open={idx === 0}
                className="landing-faq-item"
              >
                <summary className="landing-faq-summary flex w-full items-center justify-between gap-4 py-5 text-left text-sm font-semibold text-[#0B1340] transition-colors hover:text-[#0047FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0047FF]">
                  <span className="flex items-center gap-3.5">
                    <span className="landing-faq-index font-mono text-xs font-semibold text-[#0B1340]/35 transition-colors">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span>{item.q}</span>
                  </span>
                  <ChevronDown
                    className="landing-faq-chevron h-4 w-4 shrink-0 text-[#0047FF]"
                    aria-hidden="true"
                  />
                </summary>
                <div className="pb-5 pl-8 pr-8 text-sm leading-relaxed text-slate-600">
                  {item.a}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      </main>

      {/* ── Footer (Full-Bleed Deep Navy + White-Text Logo) ────────────────── */}
      <footer className="landing-deferred-footer bg-[#0B1340] text-blue-100/75">
        <div className="mx-auto flex w-full max-w-[1600px] flex-col items-center justify-between gap-4 px-5 py-9 text-sm sm:flex-row sm:px-8 lg:px-14 xl:px-20">
          <div className="flex items-center gap-4">
            <img
              src={darkSurfaceLogo}
              alt={brand.name}
              className="h-7 w-auto object-contain"
            />
            <span className="text-xs text-blue-200/70">
              © {new Date().getFullYear()} {brand.name}. All rights reserved.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6">
            <a href="#features" className="font-medium transition-colors hover:text-white">
              Features
            </a>
            <a href="#pricing" className="font-medium transition-colors hover:text-white">
              Pricing
            </a>
            <a href="#faq" className="font-medium transition-colors hover:text-white">
              FAQ
            </a>
            <a
              href={getWhatsAppUrl(brand.name)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-bold text-white transition-colors hover:text-[#5C9BFF]"
            >
              <MessageCircle className="h-4 w-4 text-[#5C9BFF]" />
              WhatsApp Support
            </a>
          </div>
        </div>
      </footer>
    </div>
    </MotionConfig>
  );
}
