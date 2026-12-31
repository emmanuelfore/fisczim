import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Banknote, BarChart3, Bus, CalendarDays, Check, CheckCheck, ChevronDown, ClipboardCheck, FileText, Layers3, MapPin, Menu, MessageCircle, Route, ShieldCheck, Ticket, Users, Wallet, X, type LucideIcon } from "lucide-react";
import type { LandingProduct } from "@/lib/product-landing";
import { getWhatsAppUrl } from "./WhatsAppContact";
import "./product-landing.css";

type Feature = { icon: LucideIcon; title: string; text: string };
const products = {
  payroll: {
    name: "Payroll", label: "PAYROLL & PEOPLE, CONNECTED", title: "A better payday.", accent: "For everyone.",
    intro: "Run payroll in USD, ZiG or a mix of both. Bring employee records, Zimbabwe tax calculations, approvals, payments and payslips into one clear process.",
    home: "/hr/payroll", action: "Open payroll", demo: "Explore the payroll workflow", theme: "payroll",
    description: "FiscalStack Payroll brings USD and ZiG pay runs, Zimbabwe PAYE and NSSA, secure payslips, bank files, journals and payment reconciliation into one workspace.",
    strip: ["USD, ZiG & split pay", "FDS / PAYE, 3% AIDS Levy & NSSA", "ZIMRA P2, P6, ITF16 & ZIMDEF", "Bank CSV, journals & reconciliation"],
    featureLabel: "EVERY STEP OF PAYROLL, CONNECTED", featureTitle: "Your people deserve more\nthan another spreadsheet.",
    featureIntro: "From the first salary calculation to the final bank match, give HR and finance a shared view of payday.",
    features: [
      { icon: Users, title: "Employees, leave & loans in one place", text: "Bulk-import staff via CSV, manage contracts, pay grades, Zimbabwe public-holiday leave, loans and statutory IDs together." },
      { icon: Banknote, title: "USD, ZiG and mixed pay", text: "Prepare single-currency or split pay runs with an exchange rate and a clear breakdown of each currency." },
      { icon: ShieldCheck, title: "Full Zimbabwe statutory compliance", text: "Effective-dated 2026 PAYE tables, FDS (Averaging & Forecasting), 3% AIDS Levy, NSSA, 1% ZIMDEF, APWCS, plus P2, P6 and ITF16 exports." },
      { icon: ClipboardCheck, title: "Review before you lock", text: "Check earnings and deductions, send the run for approval and lock the figures when your team is ready." },
      { icon: FileText, title: "Private payslip delivery", text: "Email employees a time-limited link to their payslip and payment status, without requiring another account." },
      { icon: Wallet, title: "Bank-ready payment files", text: "Export a validated Nedbank Zimbabwe CSV or use a configurable CSV layout for your bank's requirements." },
      { icon: Layers3, title: "Payroll accounting journals", text: "Post payroll costs, liabilities and deductions to the general ledger with a traceable run reference." },
      { icon: BarChart3, title: "Payment reconciliation", text: "Match cleared bank statement debits to a locked run and see how much of the payroll payment remains outstanding." },
    ] satisfies Feature[],
    workflowLabel: "FROM PEOPLE TO PAYDAY", workflowTitle: "One connected payroll cycle.",
    steps: [
      ["Set up your people", "Add employees, pay grades, bank details and the earnings and deductions that apply to your team."],
      ["Calculate and approve", "Choose USD, ZiG or mixed pay, review the PAYE and NSSA calculations, then approve and lock the run."],
      ["Pay and reconcile", "Export the bank file, email private payslip links, post the journal and match cleared bank payments."],
    ],
    faq: [
      ["Can we pay in USD and ZiG?", "Yes. Payroll supports USD runs, ZiG runs and split pay calculations. Set the exchange rate for the period and review the currency breakdown before approval."],
      ["How are Zimbabwe taxes handled?", "Payroll uses effective-dated PAYE tables and configured statutory rules, including NSSA. Review the active settings for your company before filing a return."],
      ["How do employees get their payslips?", "Send a private link by email. It expires after seven days and opens the payslip and payment status without a separate employee login."],
      ["Which bank payment files can we export?", "Use the Nedbank Zimbabwe bulk CSV layout or configure the standard CSV export for your bank's template. Confirm the bank's current upload requirements before submitting."],
      ["Can finance reconcile payroll to the ledger and bank?", "Yes. Locked runs have a payroll journal, and cleared bank statement debits can be matched to the run to track payment."],
      ["Is this part of FiscalStack?", "Yes. Payroll is a dedicated entry point to FiscalStack's HR and payroll tools. Access depends on your organisation and permissions."],
    ],
    closeTitle: "Make room for a calmer payday.", closeText: "Bring your payroll, people and payments into one connected process.",
  },
  "bus-ticketing": {
    name: "Bus Ticketing", label: "BUILT FOR THE PEOPLE WHO KEEP US MOVING", title: "Every trip.", accent: "Every ticket. Connected.",
    intro: "Bring ticket sales, dispatch and cash-up into one view. Give your conductors and operations team a shared picture of the day’s journeys.",
    home: "/bus/dashboard", action: "Open bus ticketing", demo: "Explore the ticketing workflow", theme: "bus",
    description: "FiscalStack Bus Ticketing connects routes, trips, conductors, ticket sales, passenger manifests and cash-up reporting.",
    strip: ["Routes & trips", "Conductor management", "Passenger manifests", "Cash-up reports"],
    featureLabel: "FROM THE FIRST STOP TO THE LAST", featureTitle: "Keep your operation moving.\nKeep the details together.",
    featureIntro: "A focused workspace for the everyday decisions behind every departure.",
    features: [
      { icon: Route, title: "Put the day’s trips in order", text: "Manage your fleet, routes and trips with a central view of the journeys your team is running." },
      { icon: Ticket, title: "Connect tickets to trips", text: "Track issued tickets and passenger details, then review the manifest for each journey." },
      { icon: Users, title: "Bring conductors into the picture", text: "Manage conductors and review their activity alongside the trips and ticket sales they handle." },
      { icon: Wallet, title: "Close the day with clarity", text: "Review revenue, cash-up records and exceptions using daily, date-range and conductor reports." },
    ] satisfies Feature[],
    workflowLabel: "A CLEARER DAY ON THE ROAD", workflowTitle: "From dispatch to cash-up.",
    steps: [
      ["Plan the departure", "Set up your routes and vehicles, then organise the trips your team will run."],
      ["Keep ticketing connected", "Follow ticket sales, passenger manifests and conductor activity for the journey."],
      ["Reconcile the day", "Review trip performance, compare cash-up records and follow up on exceptions."],
    ],
    faq: [
      ["Who is Bus Ticketing for?", "It is designed for bus operators and the teams managing their routes, vehicles, conductors, ticket sales and daily reconciliation."],
      ["Can I review performance by trip or conductor?", "Yes. The workspace includes trip performance, conductor reports and daily or date-range reporting, alongside ticket and passenger records."],
      ["Is this a passenger booking website?", "This is the product site for the operator’s ticketing and operations workspace. It is not a public passenger booking portal."],
      ["Can I use my existing FiscalStack account?", "Yes. Sign in with your FiscalStack account. Your organisation needs bus ticketing enabled and the appropriate permissions to use its tools."],
    ],
    closeTitle: "A clearer view of every journey.", closeText: "Let’s talk about your routes, your fleet and your ticketing workflow.",
  },
};

function PayrollPreview() {
  const [tab, setTab] = useState<"run" | "people">("run");
  return <div className="pl-preview pl-pay-preview">
    <div className="pl-preview-top"><span className="pl-mini-brand"><Layers3 size={18} /> Payroll workspace</span><span className="pl-demo-label">Illustrative preview</span></div>
    <div className="pl-preview-body">
      <div className="pl-preview-heading"><div><p className="pl-eyebrow">YOUR NEXT PAYDAY, ORGANISED</p><h3>{tab === "run" ? "Monthly payroll" : "Your people"}</h3></div><span className="pl-avatar">FS</span></div>
      <div className="pl-tabs" role="tablist" aria-label="Payroll preview"><button type="button" role="tab" aria-selected={tab === "run"} onClick={() => setTab("run")}>Pay run</button><button type="button" role="tab" aria-selected={tab === "people"} onClick={() => setTab("people")}>Employees</button></div>
      {tab === "run" ? <div role="tabpanel" aria-label="Pay run preview">
        <div className="pl-pay-summary"><div><span>Net payroll · USD</span><strong>$24,680<span>.00</span></strong></div><span className="pl-pill"><ClipboardCheck size={14} /> In review</span></div>
        <div className="pl-summary-pair"><span><small>Employees in this run</small><b>32 people</b></span><span><small>Pay period</small><b>Monthly</b></span></div>
        <div className="pl-preview-row"><span><span className="pl-row-icon"><Check size={16}/></span>Employee details</span><b>Complete</b></div>
        <div className="pl-preview-row"><span><span className="pl-row-icon"><Check size={16}/></span>Earnings & deductions</span><b>Prepared</b></div>
        <div className="pl-preview-row"><span><span className="pl-row-icon"><ClipboardCheck size={16}/></span>Payroll approval</span><b>For review</b></div>
      </div> : <div role="tabpanel" aria-label="Employee preview"><div className="pl-people-intro">The right details, in one place.</div>{[["TM", "Tariro Moyo", "Operations"], ["CN", "Chipo Ncube", "Finance"], ["DM", "David Maseko", "Customer service"]].map(([initials, name, team]) => <div className="pl-person" key={name}><span className="pl-avatar">{initials}</span><span><b>{name}</b><small>{team} · Sample employee</small></span><CheckCheck size={18}/></div>)}</div>}
      <div className="pl-preview-footer"><ShieldCheck size={15}/><span>A clear trail from preparation to approval</span></div>
    </div>
    <div className="pl-floating-note"><span className="pl-note-icon"><FileText size={21}/></span><div><b>Payday, all together.</b><span>People. Pay runs. Payslips.</span></div></div>
  </div>;
}

function BusPreview() {
  const [trip, setTrip] = useState(0);
  const trips = [
    { from: "Harare", to: "Bulawayo", code: "HRE — BUQ", time: "08:00", passengers: 38, sales: "$950", status: "Boarding" },
    { from: "Harare", to: "Mutare", code: "HRE — UTA", time: "09:30", passengers: 26, sales: "$390", status: "Scheduled" },
  ];
  const current = trips[trip];
  return <div className="pl-preview pl-bus-preview">
    <div className="pl-preview-top"><span className="pl-mini-brand"><Bus size={18}/> Operations desk</span><span className="pl-demo-label">Illustrative preview</span></div>
    <div className="pl-preview-body">
      <div className="pl-preview-heading"><div><p className="pl-eyebrow">A VIEW OF THE JOURNEY</p><h3>Today’s departures</h3></div><span className="pl-trip-count">2 trips</span></div>
      <div className="pl-tabs" role="tablist" aria-label="Example bus routes">{trips.map((item, index) => <button type="button" key={item.code} role="tab" aria-selected={trip === index} onClick={() => setTrip(index)}>{item.to}</button>)}</div>
      <div role="tabpanel" aria-label={`${current.from} to ${current.to} trip preview`}>
        <div className="pl-route-display"><div className="pl-route-line" aria-hidden="true"><MapPin size={20}/><span/><Bus size={24}/><span/><MapPin size={20}/></div><div className="pl-route-cities"><div><small>DEPARTURE</small><strong>{current.from}</strong></div><div><small>DESTINATION</small><strong>{current.to}</strong></div></div><div className="pl-route-bottom"><span>{current.time} departure</span><span className="pl-pill">{current.status}</span></div></div>
        <div className="pl-bus-stats"><div><Ticket size={18}/><b>{current.passengers}</b><span>Tickets issued</span></div><div><Banknote size={18}/><b>{current.sales}</b><span>Ticket sales</span></div></div>
        <div className="pl-manifest"><span><Users size={16}/> Passenger manifest</span><b>{current.passengers} / 45 seats</b></div><div className="pl-capacity" aria-label={`${current.passengers} of 45 seats`}><span style={{width: `${current.passengers / 45 * 100}%`}}/></div>
      </div>
      <div className="pl-preview-footer"><BarChart3 size={15}/><span>Ticketing and trip details in the same view</span></div>
    </div>
    <div className="pl-floating-note"><span className="pl-note-icon"><Wallet size={21}/></span><div><b>From ticket to cash-up.</b><span>Keep every journey connected.</span></div></div>
  </div>;
}

function PayrollHeader({ menuOpen, onToggle, onClose }: { menuOpen: boolean; onToggle: () => void; onClose: () => void }) {
  const links = [["Home", "#home"], ["Features", "#features"], ["How it works", "#workflow"], ["FAQs", "#questions"]];
  const [current, setCurrent] = useState("#home");
  useEffect(() => {
    const onResize = () => { if (window.innerWidth >= 900 && menuOpen) onClose(); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [menuOpen, onClose]);
  useEffect(() => {
    const ids = ["home", "features", "workflow", "questions"];
    const onScroll = () => {
      let active = "#home";
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 140) active = `#${id}`;
      }
      setCurrent(active);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return <header className="pl-header fs-main-header"><div className="fs-main-header-inner">
    <a className="fs-main-logo" href="#home" onClick={() => setCurrent("#home")} aria-label="FiscalStack Payroll home"><span className="fs-payroll-logo-glyph" aria-hidden="true"/><span className="fs-payroll-brand-name">Payroll</span></a>
    <nav className="fs-primary-nav" aria-label="Primary">{links.map(([label, href]) => <a key={label} className={current === href ? "is-current" : ""} href={href} onClick={() => setCurrent(href)}>{label}</a>)}</nav>
    <div className="fs-header-actions"><a className="fs-header-signin" href="/auth">Sign In</a><a className="fs-header-start" href="/auth?mode=signup">Get Started</a></div>
    <button type="button" className="fs-mobile-toggle" onClick={onToggle} aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="fs-mobile-nav">{menuOpen ? <X size={20}/> : <Menu size={20}/>}</button>
  </div>{menuOpen && <nav id="fs-mobile-nav" className="fs-mobile-nav" aria-label="Mobile">{links.map(([label, href]) => <a key={label} href={href} onClick={() => { setCurrent(href); onClose(); }}>{label}</a>)}<div className="fs-mobile-actions"><a href="/auth" onClick={onClose}>Sign In</a><a href="/auth?mode=signup" onClick={onClose}>Get Started</a></div></nav>}</header>;
}
function PayrollFooter() {
  return <footer className="pl-footer fs-main-footer"><div className="fs-main-footer-inner"><div className="fs-footer-brand"><a href="https://fiscalstack.co.zw/" aria-label="FiscalStack"><img src="/product-pages/fiscalstack-landing-logo.webp" alt="FiscalStack" loading="lazy"/></a><span>© {new Date().getFullYear()} FiscalStack. All rights reserved.</span></div><nav aria-label="Footer"><a href="/solutions">Products</a><a href="https://fiscalstack.co.zw/#pricing">Pricing</a><a href="#questions">FAQ</a><a className="fs-footer-support" href={getWhatsAppUrl("FiscalStack")} target="_blank" rel="noopener noreferrer"><MessageCircle size={16}/>WhatsApp Support</a></nav></div></footer>;
}

export default function ProductLanding({ product }: { product: LandingProduct }) {
  const content = products[product];
  const [menuOpen, setMenuOpen] = useState(false);
  const Icon = product === "payroll" ? Layers3 : Bus;
  const contact = `mailto:info@fiscalstack.co.zw?subject=${encodeURIComponent(`FiscalStack ${content.name} enquiry`)}`;
  const reducedMotion = useReducedMotion();
  const reveal = (delay = 0) => ({
    initial: reducedMotion ? false as const : { opacity: 0, y: 12 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.01 },
    transition: { duration: 0.32, delay: reducedMotion ? 0 : Math.min(delay, 0.15), ease: "easeOut" as const },
  });

  useEffect(() => {
    const oldTitle = document.title;
    document.title = `FiscalStack ${content.name} | ${product === "payroll" ? "People, payroll & payslips" : "Trips, tickets & cash-up"}`;
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const oldDescription = description?.content;
    if (description) description.content = content.description;
    return () => { document.title = oldTitle; if (description && oldDescription !== undefined) description.content = oldDescription; };
  }, [content]);

  return <div className={`pl-page pl-${content.theme}`}>
    <a className="pl-skip" href="#product-content">Skip to content</a>
    {product === "payroll" ? <PayrollHeader menuOpen={menuOpen} onToggle={() => setMenuOpen(!menuOpen)} onClose={() => setMenuOpen(false)}/> : (
    <header className="pl-header"><div className="pl-container pl-nav">
      <a className="pl-brand" href="/" aria-label={`FiscalStack ${content.name} home`}><span className="pl-brand-icon"><Icon size={24}/></span><span><b>FiscalStack<span className="pl-brand-dot">.</span></b><small>{content.name}</small></span></a>
      <nav className="pl-desktop-nav" aria-label="Main navigation"><a href="#features">Features</a><a href="#workflow">How it works</a><a href="#questions">FAQs</a></nav>
      <div className="pl-nav-actions"><a className="pl-sign-in" href="/auth">Sign in</a>{product === "payroll" ? <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}><a className="pl-button pl-button-primary" href="/auth?mode=signup">Get Started Free</a><a className="pl-button pl-button-light" href={getWhatsAppUrl("FiscalStack Payroll")} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a></div> : <a className="pl-button pl-button-primary" href={contact}>Talk to our team</a>}<button type="button" className="pl-menu-button" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} aria-controls="product-mobile-nav" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X/> : <Menu/>}</button></div>
    </div>{menuOpen && <nav id="product-mobile-nav" className="pl-mobile-nav" aria-label="Mobile navigation">{[["#features", "Features"], ["#workflow", "How it works"], ["#questions", "FAQs"], ["/auth", "Sign in"]].map(([href, label]) => <a key={href} href={href} onClick={() => setMenuOpen(false)}>{label}</a>)}</nav>}</header>
    )}
    <main id="product-content">
      <motion.section id="home" className="pl-hero" {...(reducedMotion ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, ease: "easeOut" as const } })}><div className="pl-container pl-hero-grid"><div className="pl-hero-copy"><p className="pl-eyebrow"><span/> {content.label}</p><h1>{content.title}<br/><em>{content.accent}</em></h1><p className="pl-hero-description">{content.intro}</p><div className="pl-hero-actions"><a className="pl-button pl-button-primary" href={contact}>Let’s talk {product === "payroll" ? "payroll" : "ticketing"}</a><a className="pl-button pl-button-secondary" href="#workflow">See how it works</a></div><p className="pl-hero-footnote"><Check size={16}/> A dedicated product workspace. Powered by FiscalStack.</p></div>{product === "payroll" ? <div id="product-showcase" className="pl-hero-visual pl-payroll-hero"><div className="pl-payroll-photo-frame"><img src="/product-pages/payroll-people-hero.webp" alt="Payroll manager reviewing a pay run with a colleague"/></div></div> : <div id="product-showcase" className="pl-hero-visual"><BusPreview/></div>}</div><div className="pl-container"><div className="pl-capabilities">{content.strip.map(item => <span key={item}><Check size={16}/>{item}</span>)}</div></div></motion.section>
      <motion.section id="features" className="pl-section" {...reveal()}><div className="pl-container"><div className="pl-section-intro"><div><p className="pl-eyebrow">{content.featureLabel}</p><h2>{content.featureTitle}</h2></div><p>{content.featureIntro}</p></div><div className="pl-feature-grid">{content.features.map(({icon: FeatureIcon, title, text}, index) => <motion.article className="pl-feature" key={title} {...reveal(index * 0.08)}><span className="pl-feature-icon"><FeatureIcon size={25}/></span><h3>{title}</h3><p>{text}</p></motion.article>)}</div></div></motion.section>
      {product === "payroll" && <motion.section id="payroll-teams" className="pl-payroll-teams" {...reveal()}>
        <div className="pl-container">
          <div className="pl-payroll-teams-heading">
            <p className="pl-eyebrow">BUILT FOR THE WHOLE PAYROLL TEAM</p>
            <h2>People and numbers.<br/><em>One clear picture.</em></h2>
            <p>Payroll touches more than one desk. Keep employee information, pay preparation and reporting in a connected workflow that your team can follow.</p>
          </div>
          <div className="pl-payroll-teams-grid">
            <article className="pl-payroll-team-card">
              <span className="pl-payroll-team-icon"><Users size={28}/></span>
              <span className="pl-payroll-team-number">01 / PEOPLE</span>
              <h3>Give HR a dependable starting point.</h3>
              <p>Keep employee details, contracts, pay grades and leave information close to the payroll process.</p>
              <span className="pl-payroll-team-detail">Employee records <span aria-hidden="true">↗</span></span>
            </article>
            <article className="pl-payroll-team-card">
              <span className="pl-payroll-team-icon"><ClipboardCheck size={28}/></span>
              <span className="pl-payroll-team-number">02 / PAYROLL</span>
              <h3>Make each pay run easier to review.</h3>
              <p>Prepare earnings and deductions, check the period and move the run through approval before finalising.</p>
              <span className="pl-payroll-team-detail">Preparation &amp; approval <span aria-hidden="true">↗</span></span>
            </article>
            <article className="pl-payroll-team-card">
              <span className="pl-payroll-team-icon"><BarChart3 size={28}/></span>
              <span className="pl-payroll-team-number">03 / FINANCE</span>
              <h3>Keep the outcome within reach.</h3>
              <p>Find payslips, payroll reports and remittance records in the same workspace when the run is complete.</p>
              <span className="pl-payroll-team-detail">Payslips &amp; reports <span aria-hidden="true">↗</span></span>
            </article>
          </div>
        </div>
      </motion.section>}
      <motion.section id="workflow" className="pl-workflow" {...reveal()}><div className="pl-container pl-workflow-grid"><div className="pl-workflow-copy"><p className="pl-eyebrow">{content.workflowLabel}</p><h2>{content.workflowTitle}</h2><p>{product === "payroll" ? "Give HR and finance a shared process, with the detail they need at each stage." : "Give the office and the team on the road a shared picture of the operation."}</p><a className="pl-button pl-button-light" href="/auth">{content.action}</a><span className="pl-access-note">Sign in with your FiscalStack account.</span></div><div className="pl-steps">{content.steps.map(([title, text], index) => <motion.article className="pl-step" key={title} {...reveal(index * 0.08)}><span className="pl-step-icon">{index === 0 ? <CalendarDays size={22}/> : index === 1 ? <ClipboardCheck size={22}/> : <CheckCheck size={22}/>}</span><div><h3>{title}</h3><p>{text}</p></div></motion.article>)}</div></div></motion.section>
      <motion.section id="questions" className="pl-section" {...reveal()}><div className="pl-container pl-faq-grid"><div><p className="pl-eyebrow">A FEW THINGS TO KNOW</p><h2>Good questions.<br/>Clear answers.</h2><p className="pl-faq-contact">Have something else in mind?<br/><a href={contact}>Talk to our team.</a></p></div><div className="pl-faq-list">{content.faq.map(([q,a], index) => <motion.details key={q} {...reveal(index * 0.05)}><summary>{q}<ChevronDown size={19}/></summary><p>{a}</p></motion.details>)}</div></div></motion.section>
      <motion.section className="pl-cta" {...reveal()}><div className="pl-container pl-cta-inner"><div><p className="pl-eyebrow">FISCALSTACK {content.name.toUpperCase()}</p><h2>{content.closeTitle}</h2><p>{content.closeText}</p></div><a className="pl-button pl-button-primary" href={contact}>Talk to our team</a></div></motion.section>
    </main>
    {product === "payroll" ? <PayrollFooter/> : (
    <footer className="pl-footer"><div className="pl-container"><div className="pl-footer-top"><a className="pl-brand" href="/"><span className="pl-brand-icon"><Icon size={24}/></span><span><b>FiscalStack<span className="pl-brand-dot">.</span></b><small>{content.name}</small></span></a><p>Purpose-built workflows.<br/>One connected platform.</p><a href={contact}>info@fiscalstack.co.zw</a></div><div className="pl-footer-bottom"><span>© {new Date().getFullYear()} FiscalStack. All rights reserved.</span><nav aria-label="Other FiscalStack products"><a href="https://fiscalstack.co.zw/">FiscalStack platform</a><a href={(product as string) === "payroll" ? "https://busticketing.fiscalstack.co.zw/" : "https://payroll.fiscalstack.co.zw/"}>{(product as string) === "payroll" ? "Bus Ticketing" : "Payroll"}</a></nav></div></div></footer>
    )}
  </div>;
}
