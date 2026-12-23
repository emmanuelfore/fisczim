import { useState, useEffect, useRef, useId, useCallback } from "react";
import type { KeyboardEvent } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence, MotionConfig, useReducedMotion } from "framer-motion";
import { useBranding } from "@/hooks/use-branding";
import { cn } from "@/lib/utils";
import { FestiveBaubles, FestiveLights, FestiveGreetingBand, FestiveSnow, FestiveTree, FestiveWish } from "@/components/festive";
import { ProductShowcase } from "./ProductShowcase";
import { PRODUCT_ROUTES, ProductNavigation } from "./ProductNavigation";
import { getWhatsAppUrl, WhatsAppContact } from "./WhatsAppContact";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  CloudUpload,
  Coins,
  FileCheck2,
  FileText,
  Headphones,
  Layers,
  Landmark,
  LockKeyhole,
  Menu,
  MessageCircle,
  MonitorSmartphone,
  Package,
  PlayCircle,
  ShieldCheck,
  ShoppingCart,
  Star,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  Zap,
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

const LANDING_NAV = [
  ["Home", "#home"],
  [GATEWAY ? "Features" : "Products", GATEWAY ? "#features" : PRODUCT_ROUTES.catalogue],
  ...(!GATEWAY ? [["Integrations", PRODUCT_ROUTES.integrations]] : []),
  ["Pricing", "#pricing"],
  ...(!GATEWAY ? [["Product Demo", "#product-showcase"]] : []),
  ["FAQ", "#faq"],
];


interface FeatureItem {
  icon: LucideIcon;
  title: string;
  desc: string;
}

const FEATURES: FeatureItem[] = [
  {
    icon: ShieldCheck,
    title: `${AUTH_NAME} Fiscalization`,
    desc: `Direct FDMS integration with cryptographic receipt signing, automatic VAT returns, and ${AUTH_NAME}-verified QR codes on every invoice.`,
  },
  {
    icon: BookOpen,
    title: "Double-Entry General Ledger",
    desc: "Automated journal postings from invoices, bills, and payments — complete with Trial Balance, P&L, Balance Sheet, and Cash Flow.",
  },
  {
    icon: MonitorSmartphone,
    title: "Offline-Capable Smart POS",
    desc: "Keep selling when connectivity drops. Receipts queue locally and reconcile automatically with FDMS the moment you're back online.",
  },
  {
    icon: Coins,
    title: `${CURRENCY} & USD Ready`,
    desc: `Invoice, collect payments, and report across ${CURRENCY}, USD, and multi-currency accounts with exchange-rate tracking built in.`,
  },
  {
    icon: Package,
    title: "Multi-Branch Stock Control",
    desc: "Track stock levels, branch transfers, low-stock alerts, serial/warranty items, and FIFO/weighted-average valuation in real time.",
  },
  {
    icon: Calculator,
    title: "Automated Tax & Withholding",
    desc: "Standard VAT, zero-rated, exempt, and withholding tax rules applied automatically per item and HS code.",
  },
  {
    icon: TrendingDown,
    title: "Asset Register & Depreciation",
    desc: "Maintain fixed asset schedules and post monthly depreciation runs directly to your ledger without manual spreadsheets.",
  },
  {
    icon: BarChart3,
    title: "Sales & ABC Reports",
    desc: "Actionable sales summaries, customer statements, AR/AP aging, product profitability, and Pareto ABC rankings.",
  },
  {
    icon: Landmark,
    title: "Bank Reconciliation",
    desc: "Match bank statement entries to recorded transactions and identify outstanding items before closing the period.",
  },
  {
    icon: ShoppingCart,
    title: "Purchasing & Receiving",
    desc: "Create supplier purchase orders and track incoming deliveries against what you ordered.",
  },
  {
    icon: Wallet,
    title: "Receivables & Payables",
    desc: "See which customers owe you and what you owe suppliers, with aging reports for both.",
  },
  {
    icon: FileText,
    title: "Quotations",
    desc: "Prepare and track customer quotations alongside your invoicing workflow.",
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
      className="h-9 w-9 text-fs-navy"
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
      <rect x="10" y="10" width="4" height="4" className="text-fs-cobalt" />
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
  const reducedMotion = useReducedMotion();
  const reveal = (delay = 0) => ({
    initial: reducedMotion ? false as const : { opacity: 0, y: 26 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.15 },
    transition: { duration: 0.62, delay: reducedMotion ? 0 : delay, ease: "easeOut" as const },
  });
  const { brand } = useBranding();
  const [, setLocation] = useLocation();
  const idPrefix = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasScrolled, setHasScrolled] = useState(false);
  const [previewTab, setPreviewTab] = useState<PreviewTabKey>("invoice");

  const progressBarRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const panelRefs = useRef<Record<PreviewTabKey, HTMLDivElement | null>>({
    invoice: null,
    pos: null,
    ledger: null,
  });

  useEffect(() => {
    const animateProgressInJs =
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      !window.CSS?.supports("animation-timeline", "scroll()");

    const updateHeader = () => {
      setHasScrolled(window.scrollY > 0);
      if (!animateProgressInJs) return;
      const el = progressBarRef.current;
      if (!el) return;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      el.style.transform = `scaleX(${ratio})`;
    };

    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    return () => window.removeEventListener("scroll", updateHeader);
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

  const brandLogo = brand.loadingLogo || brand.logo;
  const lightSurfaceLogo = brandLogo === "/fiscalstack-logo-loader.png"
    ? "/fiscalstack-landing-logo.webp"
    : brandLogo;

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
      <div className="min-h-screen overflow-x-clip bg-white text-fs-navy antialiased selection:bg-fs-cobalt selection:text-white">
        {/* ── Top Navigation (State-Aware Sticky Header + CSS Scroll Progress) ── */}
        <header className="landing-sticky-header" data-scrolled={hasScrolled}>
          <a
            href="#main-content"
            className="visually-hidden fixed left-4 top-3 z-[60] rounded-full bg-fs-cobalt px-4 py-2 text-sm font-bold text-white shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-navy"
          >
            Skip to main content
          </a>
          <FestiveLights className="top-full" />
          <div className="landing-sticky-surface bg-white">
            <div className={cn(
              "mx-auto flex h-14 w-full max-w-[1776px] items-center justify-between px-5 sm:h-16 sm:px-8 lg:h-[4.5rem]",
              GATEWAY ? "lg:px-12 xl:px-16" : "lg:pl-[5.8%] lg:pr-[4.5%]",
            )}>
              <a href="#home" className="group flex shrink-0 items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fs-cobalt">
                <img
                  src={lightSurfaceLogo}
                  alt={brand.name}
                  fetchPriority="high"
                  decoding="async"
                  className="h-7 w-auto object-contain transition-transform duration-200 group-hover:scale-[1.02] lg:h-10"
                />
              </a>

              <nav className="hidden items-center gap-3 lg:flex xl:gap-8" aria-label="Primary">
                {LANDING_NAV.map(([label, href]) => href === PRODUCT_ROUTES.catalogue ? <ProductNavigation key={href} /> : (
                  <a
                    key={label}
                    href={href}
                    className={cn(
                      "relative whitespace-nowrap py-1 text-base font-bold transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full hover:text-fs-cobalt hover:after:bg-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt",
                      href === "#home" && "text-fs-cobalt after:bg-current",
                    )}
                  >
                    {label}
                  </a>
                ))}
              </nav>

              <div className="hidden shrink-0 items-center gap-3 lg:flex">
                <button
                  type="button"
                  onClick={() => setLocation("/auth")}
                  className="rounded-2xl border border-fs-cobalt px-4 py-2.5 text-base font-bold text-fs-cobalt transition-colors hover:bg-fs-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt xl:px-6"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setLocation("/auth?mode=signup")}
                  className="rounded-2xl bg-gradient-to-b from-fs-cobalt to-fs-hover px-4 py-2.5 text-base font-bold text-white transition-shadow hover:shadow-lg hover:shadow-fs-cobalt/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt xl:px-6"
                >
                  Get Started
                </button>
              </div>

              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg p-2 text-fs-navy hover:bg-fs-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt lg:hidden"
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
              className="landing-scroll-progress h-[2px] w-full bg-fs-cobalt"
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
                  className="overflow-hidden border-t border-[#E4ECFF] bg-white px-5 py-4 lg:hidden"
                >
                  <div className="flex flex-col gap-2">
                    {LANDING_NAV.map(([label, href]) => href === PRODUCT_ROUTES.catalogue ? <ProductNavigation key={href} mobile /> : (
                      <a
                        key={label}
                        href={href}
                        onClick={() => setMenuOpen(false)}
                        className="rounded-xl px-3 py-2 text-sm font-semibold text-fs-navy hover:bg-fs-tint hover:text-fs-cobalt"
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
                        className="flex-1 rounded-full border-2 border-fs-navy py-2.5 text-sm font-bold text-fs-navy"
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setLocation("/auth?mode=signup");
                        }}
                        className="flex-1 rounded-full bg-fs-cobalt py-2.5 text-sm font-bold text-white"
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
          <section id="home" className="relative scroll-mt-24 overflow-hidden bg-white">
            {/* Subtle Architectural Dot-Grid + Brand Cobalt Corner Accent */}
            {GATEWAY && (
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
                <div className="absolute -bottom-20 -right-20 hidden h-44 w-44 rotate-45 bg-fs-cobalt lg:block" />
              </div>
            )}

            {!GATEWAY && (
              <div
                className="landing-hero-backdrop pointer-events-none absolute inset-y-0 right-0 hidden w-[55%] lg:block"
                aria-hidden="true"
              />
            )}
            <FestiveSnow tone="blue" />
            <FestiveBaubles className="left-[43%] hidden w-36 lg:block" />
            <FestiveTree className="absolute bottom-0 left-[50%] hidden w-[13%] lg:block" />

            <div className={cn(
              "relative mx-auto grid w-full max-w-[1776px] items-center px-5 sm:px-8 lg:grid-cols-12",
              GATEWAY ? "gap-12 py-16 lg:gap-16 lg:px-12 lg:py-24 xl:px-16" : "gap-7 pt-10 sm:pt-14 lg:gap-4 lg:pl-[5.8%] lg:pr-[2.4%] lg:pt-5",
            )}>
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
                className={cn("relative z-10 lg:col-span-6", !GATEWAY && "lg:self-start lg:pb-9 lg:pt-[clamp(1.75rem,3vw,3.25rem)]")}
              >
                <FestiveWish className="mb-5 mt-5 lg:mt-0" />
                {GATEWAY && <div className="mb-6 inline-flex items-center gap-2 rounded-full border-2 border-fs-navy bg-white px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-fs-navy">
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full motion-safe:animate-ping rounded-full bg-fs-cobalt opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-fs-cobalt" />
                  </span>
                  {AUTH_NAME} / {GATEWAY} Certified · {COUNTRY}
                </div>}

                <h1 className={cn(
                  "text-4xl font-extrabold tracking-tight text-fs-navy sm:text-5xl",
                  GATEWAY ? "text-balance xl:text-[3.5rem] xl:leading-[1.1]" : "max-w-[13em] leading-[1.02] sm:text-6xl sm:leading-[1.02] lg:text-[clamp(2.75rem,4.45vw,4.9rem)]",
                )}>
                  {GATEWAY ? "Fiscal invoicing, POS, and accounting " : (
                    <>Get Fiscalised and <br className="hidden lg:block" />Keep Your Business <br className="hidden lg:block" /></>
                  )}
                  <span className="relative mt-1 inline-block">
                    <span className={cn("relative z-10 inline-block", GATEWAY ? "rounded-2xl bg-fs-cobalt px-3.5 py-1 text-white shadow-lg shadow-fs-cobalt/20" : "text-fs-cobalt")}>
                      {GATEWAY ? `built for ${COUNTRY}.` : "Compliant"}
                    </span>
                    <svg
                      className="mt-1 h-2 w-full text-fs-cobalt"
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

                <p className="mt-5 max-w-[38rem] text-pretty text-base leading-snug text-fs-navy sm:text-xl xl:mt-6 xl:text-[clamp(1.25rem,1.55vw,1.7rem)]">
                  {GATEWAY
                    ? `Issue ${AUTH_NAME}-compliant invoices in seconds, sell offline at the till, and keep your general ledger, inventory, and VAT returns reconciled automatically.`
                    : "Issue ZIMRA FDMS-compliant invoices, sell offline at the till, and keep your books, inventory, and VAT returns in sync."}
                </p>

            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => setLocation("/auth?mode=signup")}
                className="group inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-fs-cobalt to-fs-hover px-7 py-3.5 text-base font-bold text-white transition-shadow hover:shadow-lg hover:shadow-fs-cobalt/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fs-cobalt focus-visible:ring-offset-2 sm:px-9"
              >
                Start Free in Test Mode
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <a
                href="#pricing"
                className="inline-flex items-center gap-2 rounded-full border-2 border-fs-cobalt bg-white px-7 py-3 text-base font-bold text-fs-navy transition-colors hover:bg-fs-tint hover:text-fs-cobalt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fs-cobalt focus-visible:ring-offset-2"
              >
                View Pricing
              </a>
            </div>

            {GATEWAY ? <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-2.5 text-xs font-semibold text-fs-navy/80">
              <span className="inline-flex items-center gap-2">
                <Check className="h-4 w-4 text-fs-cobalt" /> Real-time FDMS signing
              </span>
              <span className="inline-flex items-center gap-2">
                <Check className="h-4 w-4 text-fs-cobalt" /> {CURRENCY} &amp; USD multi-currency
              </span>
              <span className="inline-flex items-center gap-2">
                <Check className="h-4 w-4 text-fs-cobalt" /> No credit card for Test Mode
              </span>
            </div> : (
              <ul className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-4 text-sm font-bold leading-tight xl:mt-12">
                <li className="flex items-center gap-2.5 sm:border-r sm:border-fs-outline sm:pr-5">
                  <MonitorSmartphone className="h-8 w-8 text-fs-cobalt" aria-hidden="true" />
                  Virtual fiscalisation
                </li>
                <li className="flex items-center gap-2.5 sm:border-r sm:border-fs-outline sm:pr-5">
                  <CloudUpload className="h-8 w-8 text-fs-cobalt" aria-hidden="true" />
                  ZIMRA FDMS integration
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="h-8 w-8 text-fs-cobalt" aria-hidden="true" />
                  Secure &amp; reliable
                </li>
              </ul>
            )}
          </motion.div>

          {GATEWAY ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            className="lg:col-span-6"
          >
            <div className="overflow-hidden rounded-2xl bg-white shadow-2xl shadow-fs-navy/12 ring-1 ring-fs-outline">
              {/* Deep Navy Header Bar + Pill Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-fs-navy px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-white/25" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/25" />
                  <span className="h-2.5 w-2.5 rounded-full bg-fs-cobalt" />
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
                            className="absolute inset-0 rounded-full bg-fs-cobalt"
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
                  className="focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-fs-cobalt"
                >
                  <div className="space-y-5 p-6">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-mono text-xs font-bold text-fs-cobalt">
                          INV-2026-01482
                        </p>
                        <h2 className="text-lg font-extrabold text-fs-navy">
                          Savanna Logistics (Pvt) Ltd
                        </h2>
                        <p className="text-xs text-slate-500">
                          Issued 06 Dec 2026 · 14:22
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-bold text-fs-cobalt">
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Fiscalised
                      </span>
                    </div>

                    <div className="divide-y divide-[#EBF2FF] border-y border-[#E4ECFF] text-xs">
                      <div className="flex justify-between py-3">
                        <span className="font-medium text-fs-navy">
                          Commercial Freight Service × 2
                        </span>
                        <span className="font-mono font-bold tabular-nums text-fs-navy">
                          $1,200.00
                        </span>
                      </div>
                      <div className="flex justify-between py-3">
                        <span className="font-medium text-fs-navy">
                          Handling &amp; Clearing Fee
                        </span>
                        <span className="font-mono font-bold tabular-nums text-fs-navy">
                          $180.00
                        </span>
                      </div>
                      <div className="flex justify-between py-3 text-slate-500">
                        <span>VAT (15%)</span>
                        <span className="font-mono font-semibold tabular-nums text-fs-navy">$207.00</span>
                      </div>
                      <div className="flex justify-between py-3.5 text-sm font-extrabold text-fs-navy">
                        <span>Total</span>
                        <span className="font-mono tabular-nums text-fs-cobalt">$1,587.00 USD</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-fs-canvas px-4 py-3">
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-fs-cobalt">
                          {AUTH_NAME} Verification Code
                        </p>
                        <p className="font-mono text-xs font-bold text-fs-navy">
                          FDMS-8941-2026-993A
                        </p>
                      </div>
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-white p-1.5 shadow-sm ring-1 ring-fs-outline">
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
                  className="focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-fs-cobalt"
                >
                  <div className="space-y-5 p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-mono text-xs font-bold text-fs-cobalt">
                          TILL #02 · MAIN BRANCH
                        </p>
                        <h2 className="text-lg font-extrabold text-fs-navy">
                          Offline-Resilient Fiscal Queue
                        </h2>
                      </div>
                      <span className="rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-bold text-fs-cobalt">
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
                            <p className="font-mono font-bold text-fs-navy">{row.no}</p>
                            <p className="tabular-nums text-slate-500">{row.amt}</p>
                          </div>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold",
                              row.ok
                                ? "bg-[#E8F0FE] text-fs-cobalt"
                                : "bg-fs-navy text-white",
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                row.ok ? "bg-fs-cobalt" : "motion-safe:animate-pulse bg-white",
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
                  className="focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-fs-cobalt"
                >
                  <div className="space-y-5 p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-mono text-xs font-bold text-fs-cobalt">
                          GENERAL LEDGER
                        </p>
                        <h2 className="text-lg font-extrabold text-fs-navy">
                          Automated Double-Entry Postings
                        </h2>
                      </div>
                      <span className="rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-bold text-fs-cobalt">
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
                          <span className="font-semibold text-fs-navy">{acct}</span>
                          <div className="flex items-center gap-3">
                            <span
                              className={cn(
                                "rounded px-2 py-0.5 text-[10px] font-extrabold uppercase",
                                side === "Debit"
                                  ? "bg-[#E8F0FE] text-fs-cobalt"
                                  : "bg-fs-navy text-white",
                              )}
                            >
                              {side}
                            </span>
                            <span className="w-20 text-right font-mono font-bold tabular-nums text-fs-navy">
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
          ) : (
            <div className="relative isolate mx-auto w-full max-w-[760px] self-end lg:col-span-6 lg:mr-0">
              <div
                className="landing-hero-backdrop pointer-events-none absolute inset-x-[-20%] bottom-0 -z-10 h-[88%] lg:hidden"
                aria-hidden="true"
              />
              <img
                src="/fiscalstack-hero-invoice-768.webp"
                srcSet="/fiscalstack-hero-invoice-480.webp 480w, /fiscalstack-hero-invoice-768.webp 768w, /fiscalstack-hero-invoice-1254.webp 1254w"
                sizes="(min-width: 1600px) 760px, (min-width: 1024px) 48vw, (min-width: 800px) 760px, calc(100vw - 40px)"
                alt="Woman using a laptop beside an example of a ZIMRA FDMS fiscal invoice"
                width={1254}
                height={1254}
                fetchPriority="high"
                className="block h-auto w-full"
              />
            </div>
          )}
        </div>
      </section>
          <FestiveGreetingBand name={brand.name} />

      <section id="features" className="landing-platform relative scroll-mt-24 overflow-hidden pt-12 pb-20 sm:pt-16 lg:pb-24">
        <div className="relative mx-auto w-full max-w-[1760px] px-5 sm:px-8 lg:px-[2.25%]">
          <motion.div {...reveal()} className="mx-auto max-w-6xl text-center">
            <p className="inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-fs-canvas to-blue-100 px-5 py-2 text-lg font-extrabold text-fs-cobalt sm:text-xl">
              <Layers className="h-6 w-6" aria-hidden="true" />
              Platform
            </p>
            <h2 className="mt-4 text-balance text-3xl font-extrabold leading-[1.08] tracking-tight text-fs-navy sm:text-4xl xl:text-[3.25rem]">
              Everything your <span className="text-fs-cobalt">finance and retail</span> teams run on.
            </h2>
            <p className="mx-auto mt-3 max-w-4xl text-pretty text-base leading-snug text-fs-navy sm:text-xl">
              Built from the ground up for {COUNTRY} tax compliance, multi-currency operations, and real-time reporting without stitching together five separate tools.
            </p>
            <span className="landing-platform-underline mx-auto mt-4 block h-4 w-2/5 max-w-72" aria-hidden="true" />
          </motion.div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:gap-6">
            {FEATURES.map((f, idx) => {
              const Icon = f.icon;
              return (
                <motion.div
                  key={f.title}
                  {...reveal(0.08 + (idx % 4) * 0.12)}
                  className="landing-platform-card group relative isolate flex flex-col overflow-hidden rounded-[1.25rem] border border-fs-outline bg-white p-5 shadow-[0_8px_22px_rgb(11_19_64/0.05)] hover:border-fs-cobalt hover:bg-fs-canvas sm:p-6"
                >
                  <div className="landing-platform-icon flex h-16 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-fs-canvas to-blue-100 text-fs-cobalt xl:h-20 xl:w-24">
                    <Icon className="h-9 w-9 xl:h-12 xl:w-12" strokeWidth={2.25} aria-hidden="true" />
                  </div>
                  <h3 className="mt-3 text-xl font-extrabold leading-[1.08] tracking-tight text-fs-navy xl:text-[1.65rem]">
                    {f.title}
                  </h3>
                  <p className="mt-3 text-base leading-snug text-fs-navy xl:text-lg">
                    {f.desc}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {!GATEWAY && <ProductShowcase />}
      {!GATEWAY && (
        <section id="integrations" aria-labelledby="integrations-summary-title" className="scroll-mt-24 border-y border-fs-outline bg-fs-canvas py-8 sm:py-10">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-5 px-5 sm:px-8 lg:px-[4.85%]">
            <div>
              <h2 id="integrations-summary-title" className="text-2xl font-extrabold tracking-tight text-fs-navy">Fiscalise from the software you already use</h2>
              <p className="mt-2 text-slate-700">Connect your accounting software to ZIMRA through FiscalStack, or integrate your own system with our API.</p>
            </div>
            <a href={PRODUCT_ROUTES.integrations} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-fs-cobalt px-5 py-2.5 text-sm font-bold text-fs-cobalt hover:bg-fs-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt">
              Explore integrations <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </section>
      )}

      {!GATEWAY && (
        <section aria-labelledby="explore-products" className="bg-white py-14 sm:py-20">
          <div className="mx-auto max-w-[1600px] px-5 sm:px-8 lg:px-[4.85%]">
            <motion.h2 {...reveal()} id="explore-products" className="text-center text-4xl font-extrabold tracking-tight text-fs-navy sm:text-5xl">
              Explore our <span className="text-fs-cobalt">products</span>
            </motion.h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {([
                ["Web Accounting", `${PRODUCT_ROUTES.catalogue}#accounting`, BookOpen],
                ["Point of Sale", PRODUCT_ROUTES.pos, MonitorSmartphone],
                ["Virtual Fiscalization", `${PRODUCT_ROUTES.catalogue}#fiscalization`, FileCheck2],
                ["Hardware & POS Kits", PRODUCT_ROUTES.hardware, Package],
              ] as const).map(([label, href, Icon], index) => (
                <motion.a key={href} href={href} {...reveal(index * 0.09)} className="landing-platform-card group relative isolate flex items-center gap-3 overflow-hidden rounded-2xl border border-fs-outline bg-white p-4 font-extrabold text-fs-navy shadow-sm hover:border-fs-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt">
                  <span className="landing-platform-icon grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-fs-tint text-fs-cobalt"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  <span className="flex-1 leading-tight">{label}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-fs-cobalt motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
                </motion.a>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="landing-deferred-section bg-gradient-to-b from-fs-tint to-fs-canvas py-14 lg:py-20">
        <div className="mx-auto grid w-full max-w-[1600px] items-center gap-12 px-5 sm:px-8 lg:grid-cols-2 lg:px-[4.85%]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-blue-100 px-4 py-2 text-sm font-extrabold text-fs-cobalt">
              <Star className="h-4 w-4" aria-hidden="true" /> Why Choose {brand.name}
            </p>
            <h2 className="mt-4 max-w-lg text-4xl font-extrabold leading-none tracking-tight text-fs-navy xl:text-5xl">
              Built for {GATEWAY ? "Lesotho" : "Zimbabwean"} Businesses
            </h2>
            <p className="mt-4 max-w-lg text-lg leading-snug text-fs-navy">
              Manage fiscal invoicing, sales, and accounting in one platform built for local businesses and integrated with {AUTH_NAME}.
            </p>
            <ul className="mt-7 grid gap-4 sm:grid-cols-2">
              {([
                [ShieldCheck, `${AUTH_NAME} Compliant`, GATEWAY ? "Direct LEKUKA integration" : "Direct FDMS integration"],
                [MonitorSmartphone, "Access Anywhere", "On web, desktop or mobile"],
                [Zap, "Reliable & Fast", "Keep selling even offline"],
                [LockKeyhole, "Secure by Design", "Encrypted data and backups"],
                [Headphones, "Local Support", "A team that understands your business"],
                [TrendingUp, "Grow Without Limits", "From small business to enterprise"],
              ] as const).map(([Icon, title, description]) => (
                <li key={title} className="flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-blue-100 text-fs-cobalt">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="font-extrabold leading-tight text-fs-navy">{title}</h3>
                    <p className="mt-0.5 text-sm leading-snug">{description}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={() => setLocation("/auth?mode=signup")} className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-b from-fs-cobalt to-fs-hover px-6 py-3 font-bold text-white hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt">
                Get Started Free <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <a href={GATEWAY ? "#features" : "#product-showcase"} className="inline-flex items-center gap-2 rounded-2xl border border-fs-cobalt bg-white px-5 py-3 font-bold text-fs-cobalt hover:bg-fs-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt">
                <PlayCircle className="h-4 w-4" aria-hidden="true" /> {GATEWAY ? "Explore Features" : "See Product Demo"}
              </a>
            </div>
          </div>

          <figure className="landing-showcase-frame relative min-w-0 rounded-[1.35rem] border border-blue-200 bg-white/80 p-2.5 shadow-2xl shadow-blue-900/15 sm:p-3">
            <div className="mb-2 flex gap-1.5 px-1" aria-hidden="true">
              <span className="h-2 w-2 rounded-full bg-blue-200" />
              <span className="h-2 w-2 rounded-full bg-blue-100" />
              <span className="h-2 w-2 rounded-full bg-blue-100" />
            </div>
            <img
              src="/product-showcase/dashboard-720.webp"
              srcSet="/product-showcase/dashboard-720.webp 720w, /product-showcase/dashboard-1440.webp 1440w"
              sizes="(min-width: 1600px) 850px, (min-width: 1024px) 54vw, calc(100vw - 64px)"
              alt="FiscalStack dashboard showing sales trends, recent invoice statuses, and an active fiscal connection"
              width={1440}
              height={900}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full rounded-xl border border-fs-outline"
            />
          </figure>
        </div>
      </section>

      <section id="faq" className="scroll-mt-24 border-t border-fs-outline bg-white py-16 lg:py-24">
        <div className="mx-auto grid w-full max-w-[1440px] gap-8 px-5 sm:px-8 lg:grid-cols-12 lg:gap-12 lg:px-12 xl:px-16">
          <motion.div {...reveal()} className="lg:col-span-4">
            <p className="inline-flex rounded-full bg-blue-100 px-4 py-2 text-sm font-extrabold text-fs-cobalt">
              FAQ
            </p>
            <h2 className="mt-4 max-w-sm text-balance text-4xl font-extrabold leading-tight tracking-tight text-fs-navy xl:text-5xl">
              Frequently asked <span className="text-fs-cobalt">questions</span>
            </h2>
            <a
              href={getWhatsAppUrl(brand.name)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex items-center gap-2 rounded-2xl border border-fs-cobalt px-4 py-3 text-sm font-bold text-fs-cobalt transition-colors hover:bg-fs-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp Support
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </motion.div>

          {/* Native <details> accordion: findable, keyboard-accessible, no JS state */}
          <motion.div {...reveal(0.12)} className="space-y-3 lg:col-span-8">
            {faqs.map((item, idx) => (
              <details
                key={item.q}
                name="landing-faq"
                open={idx === 0}
                className="landing-faq-item group rounded-2xl border border-fs-outline bg-white shadow-sm transition-colors open:border-blue-300 open:bg-fs-canvas"
              >
                <summary className="landing-faq-summary flex w-full items-center justify-between gap-4 rounded-2xl px-4 py-3.5 text-left text-base font-bold text-fs-navy transition-colors hover:text-fs-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt sm:px-6">
                  {item.q}
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fs-tint text-fs-cobalt group-open:bg-fs-cobalt group-open:text-white" aria-hidden="true">
                    <ChevronDown className="landing-faq-chevron h-4 w-4" />
                  </span>
                </summary>
                <div className="px-4 pb-5 pr-14 text-base leading-relaxed text-slate-700 sm:px-6 sm:pr-16">
                  {item.a}
                </div>
              </details>
            ))}
          </motion.div>
        </div>
      </section>

      <section id="pricing" className="scroll-mt-24 bg-gradient-to-b from-white to-fs-canvas py-16 lg:py-24">
        <div className="mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:px-12 xl:px-16">
          <motion.div {...reveal()} className="mx-auto max-w-2xl text-center">
            <p className="inline-flex rounded-full bg-blue-100 px-4 py-2 text-sm font-extrabold text-fs-cobalt">
              Pricing
            </p>
            <h2 className="mt-4 text-balance text-4xl font-extrabold leading-tight tracking-tight text-fs-navy sm:text-5xl">
              Simple, <span className="text-fs-cobalt">transparent pricing</span>
            </h2>
            <p className="mt-3 text-pretty text-lg text-slate-700">
              Start free in Test Mode. Upgrade when you are ready to go live with {AUTH_NAME}.
            </p>
          </motion.div>

          <div className="mx-auto mt-10 grid max-w-lg gap-5 lg:mt-14 lg:max-w-none lg:grid-cols-3 lg:gap-6">
            {PLANS.map((plan, idx) => (
              <motion.div
                key={plan.name}
                {...reveal(idx * 0.09)}
                className={cn(
                  "flex flex-col overflow-hidden rounded-[1.5rem] border p-6 sm:p-8",
                  plan.highlight
                    ? "border-fs-cobalt bg-gradient-to-br from-fs-tint via-white to-white shadow-xl shadow-fs-cobalt/10"
                    : "border-fs-outline bg-white shadow-sm",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-2xl font-extrabold tracking-tight text-fs-navy">
                    {plan.name}
                  </h3>
                  {plan.badge && (
                    <span className="rounded-full bg-fs-cobalt px-3 py-1 text-xs font-bold text-white">
                      {plan.badge}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-sm text-slate-600">
                  {plan.tagline}
                </p>

                <div className="mt-6 flex items-baseline gap-1.5 border-b border-fs-outline pb-5">
                  <span className={cn("text-5xl font-black tracking-tight", plan.highlight ? "text-fs-cobalt" : "text-fs-navy")}>
                    {plan.price}
                  </span>
                  {plan.unit && (
                    <span className="text-sm font-bold text-slate-600">
                      {plan.unit}
                    </span>
                  )}
                </div>

                <ul className="mt-6 flex-1 space-y-3.5 text-sm">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-fs-tint text-fs-cobalt" aria-hidden="true"><Check className="h-3.5 w-3.5" /></span>
                      <span className="font-medium text-fs-navy">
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
                    "mt-8 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fs-cobalt focus-visible:ring-offset-2",
                    plan.highlight
                      ? "bg-gradient-to-b from-fs-cobalt to-fs-hover text-white hover:shadow-lg hover:shadow-fs-cobalt/25"
                      : "border-2 border-fs-cobalt bg-white text-fs-navy hover:bg-fs-tint",
                  )}
                >
                  {plan.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="landing-final-cta" className="landing-final-cta relative isolate overflow-hidden bg-[#0034c9] px-5 py-16 text-center text-white sm:px-8 sm:py-24">
        <motion.div {...reveal()} className="relative mx-auto max-w-3xl">
          <h2 id="landing-final-cta" className="text-balance text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
            Ready to put {brand.name} to work?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-pretty text-lg text-white/90">
            Explore fiscal invoicing, POS, and accounting in free Test Mode. Go live when you’re ready.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href="/auth?mode=signup" className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-white px-6 py-3 font-bold text-fs-cobalt shadow-lg shadow-blue-950/20 transition-colors hover:bg-fs-tint focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
              Get Started Free <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a href={getWhatsAppUrl(brand.name)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-white/70 px-6 py-3 font-bold text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> Talk to Sales
            </a>
          </div>
        </motion.div>
      </section>

      </main>

      {/* ── Footer ────────────────── */}
      <footer className="landing-deferred-footer border-t border-fs-outline bg-white text-fs-navy">
        <div className="mx-auto flex w-full max-w-[1760px] flex-col items-center justify-between gap-4 px-5 py-9 text-sm sm:flex-row sm:px-8 lg:px-12 xl:px-16">
          <div className="flex items-center gap-4">
            <img
              src={lightSurfaceLogo}
              alt={brand.name}
              loading="lazy"
              decoding="async"
              className="h-7 w-auto object-contain"
            />
            <span className="text-xs text-slate-600">
              © {new Date().getFullYear()} {brand.name}. All rights reserved.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6">
            <a href={GATEWAY ? "#features" : PRODUCT_ROUTES.catalogue} className="font-medium transition-colors hover:text-fs-cobalt">
              {GATEWAY ? "Features" : "Products"}
            </a>
            <a href="#pricing" className="font-medium transition-colors hover:text-fs-cobalt">
              Pricing
            </a>
            <a href="#faq" className="font-medium transition-colors hover:text-fs-cobalt">
              FAQ
            </a>
            <a
              href={getWhatsAppUrl(brand.name)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-bold text-fs-cobalt transition-colors hover:text-fs-hover"
            >
              <MessageCircle className="h-4 w-4 text-fs-cobalt" />
              WhatsApp Support
            </a>
          </div>
        </div>
      </footer>
      <WhatsAppContact />
    </div>
    </MotionConfig>
  );
}
