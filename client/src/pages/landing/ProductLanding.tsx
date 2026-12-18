import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Banknote, BarChart3, Bus, CalendarDays, Check, CheckCheck, ChevronDown, ClipboardCheck, FileText, Layers3, MapPin, Menu, Route, ShieldCheck, Ticket, Users, Wallet, X, type LucideIcon } from "lucide-react";
import type { LandingProduct } from "@/lib/product-landing";
import "./product-landing.css";

type Feature = { icon: LucideIcon; title: string; text: string };
const products = {
  payroll: {
    name: "Payroll", label: "PAYROLL & PEOPLE, CONNECTED", title: "A better payday.", accent: "For everyone.",
    intro: "Bring your people, payroll and payslips together. Give your team a clearer process from the first employee record to the final pay run.",
    home: "/hr/payroll", action: "Open payroll", demo: "Explore the payroll workflow", theme: "payroll",
    description: "FiscalStack Payroll brings employee records, pay runs, approvals, payslips and statutory reporting into one workspace.",
    strip: ["Employee records", "Payroll approvals", "Digital payslips", "Statutory reports"],
    featureLabel: "LESS ADMIN. MORE CLARITY.", featureTitle: "Your people deserve more\nthan another spreadsheet.",
    featureIntro: "Keep the details connected, so every pay run starts with the information your team needs.",
    features: [
      { icon: Users, title: "A home for every employee", text: "Organise employee profiles, contracts, banking details and statutory information in one place." },
      { icon: Banknote, title: "Pay runs with a clear process", text: "Manage earnings and deductions, prepare your payroll and send runs through approval before finalising." },
      { icon: FileText, title: "Payslips, ready to share", text: "Access payslips and payroll run reports without piecing together a separate spreadsheet for every period." },
      { icon: ShieldCheck, title: "Stay on top of reporting", text: "Maintain statutory settings and prepare payroll reports and remittance records from the same workspace." },
    ] satisfies Feature[],
    workflowLabel: "FROM PEOPLE TO PAYDAY", workflowTitle: "One connected payroll cycle.",
    steps: [
      ["Set up your people", "Add employees, pay grades and the earnings and deductions that apply to your team."],
      ["Review the pay run", "Prepare a period, check the details and submit the run for approval."],
      ["Close the loop", "Finalise the run, access payslips and keep reports ready for your next task."],
    ],
    faq: [
      ["Is this part of FiscalStack?", "Yes. Payroll is a dedicated entry point to FiscalStack’s HR and payroll tools. You can use your existing FiscalStack account; access depends on your organisation and permissions."],
      ["What can I manage alongside payroll?", "The HR workspace includes employee records, leave, loans, pay grades, earnings, deductions and statutory settings."],
      ["Can I review payroll before finalising it?", "Yes. Payroll runs support a review and approval workflow, with payslips and reports available for the run."],
      ["How do we get started?", "Sign in to open your payroll workspace, or contact us to discuss your team, current payroll process and setup requirements."],
    ],
    closeTitle: "Make room for a calmer payday.", closeText: "Let’s talk about your team and the way you run payroll.",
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
  platform: {
    name: "Platform", label: "BUSINESS OPERATIONS, CONNECTED", title: "Your whole business.", accent: "One connected platform.",
    intro: "Issue ZIMRA-ready invoices, sell online or offline, manage inventory and accounts, and keep your team moving from one connected workspace.",
    home: "/auth?mode=signup", action: "Open FiscalStack", demo: "Explore the workflow", theme: "platform",
    description: "FiscalStack connects fiscal invoicing, point of sale, accounting, inventory and reporting in one business platform.",
    strip: ["ZIMRA-ready invoices", "Offline-capable POS", "Accounting & inventory", "Multi-branch control"],
    featureLabel: "LESS SWITCHING. MORE CONTROL.", featureTitle: "Everything your business needs, working together.",
    featureIntro: "Bring the daily work and the financial record into one clear, connected process.",
    features: [
      { icon: FileText, title: "Invoices that stay connected", text: "Create quotes and invoices, fiscalise them through FDMS and keep payment status and customer balances together." },
      { icon: Wallet, title: "Sell online or offline", text: "Take sales through the POS, keep serving customers when the connection drops and sync queued sales when you are back online." },
      { icon: Layers3, title: "Stock with a clear history", text: "Receive items, transfer between branches and follow quantities and weighted-average stock value from the inventory ledger." },
      { icon: BarChart3, title: "Books and reports in sync", text: "Post sales and purchases into the double-entry ledger, then review financial statements, tax and operating reports." },
    ] satisfies Feature[],
    workflowLabel: "FROM FIRST SALE TO FINAL REPORT", workflowTitle: "One connected business cycle.",
    steps: [
      ["Set up your business", "Add your branches, products, customers, suppliers and the tax settings your team needs."],
      ["Sell and manage stock", "Create fiscal invoices, take POS sales and record stock receipts and transfers as work happens."],
      ["Reconcile with confidence", "Follow ledger postings, stock valuation, receivables and tax reports from the same workspace."],
    ],
    faq: [
      ["Does FiscalStack connect to ZIMRA FDMS?", "Yes. FiscalStack submits fiscal invoices through FDMS and includes the signed receipt details and QR code."],
      ["Can the POS keep working when internet is down?", "The POS can queue sales locally and sync them when the connection returns."],
      ["Can I manage inventory and accounting together?", "Yes. Receipts, sales and other stock movements are recorded in inventory transactions, and supported business transactions post to the general ledger."],
      ["Can I manage more than one branch?", "Yes. FiscalStack supports multi-branch operations, stock transfers and branch-level reporting."],
    ],
    closeTitle: "Put your business on one connected platform.", closeText: "Start in Test Mode, explore the workflow and go live when your team is ready.",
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

function FiscalStackPreview() {
  const [tab, setTab] = useState<"overview" | "invoice">("overview");
  return <div className="pl-preview pl-platform-preview">
    <div className="pl-preview-top"><span className="pl-mini-brand"><Layers3 size={18}/> FiscalStack workspace</span><span className="pl-demo-label">Illustrative preview</span></div>
    <div className="pl-preview-body">
      <div className="pl-preview-heading"><div><p className="pl-eyebrow">YOUR BUSINESS, IN SYNC</p><h3>{tab === "overview" ? "Business overview" : "Fiscal invoice"}</h3></div><span className="pl-avatar">FS</span></div>
      <div className="pl-tabs" role="tablist" aria-label="FiscalStack preview"><button type="button" role="tab" aria-selected={tab === "overview"} onClick={() => setTab("overview")}>Overview</button><button type="button" role="tab" aria-selected={tab === "invoice"} onClick={() => setTab("invoice")}>Invoice</button></div>
      {tab === "overview" ? <div role="tabpanel" aria-label="Business overview preview">
        <div className="pl-platform-metrics"><div className="pl-platform-metric"><span>Sales this month</span><strong>$18,420</strong><small>↑ Connected to your ledger</small></div><div className="pl-platform-metric"><span>Fiscal connection</span><strong>Active</strong><small>FDMS ready</small></div></div>
        <div className="pl-preview-row"><span><span className="pl-row-icon"><Check size={16}/></span>Inventory movements</span><b>Up to date</b></div>
        <div className="pl-preview-row"><span><span className="pl-row-icon"><BarChart3 size={16}/></span>Accounts & reports</span><b>In sync</b></div>
      </div> : <div role="tabpanel" aria-label="Fiscal invoice preview">
        <div className="pl-platform-invoice"><div className="pl-platform-invoice-head"><span><FileText size={15}/> Invoice · INV-1048</span><span className="pl-pill"><CheckCheck size={13}/> Fiscalised</span></div><div className="pl-platform-invoice-meta"><div><span>Customer</span><b>Sample customer</b></div><div><span>Payment</span><b>Awaiting payment</b></div><div><span>Items</span><b>4 line items</b></div><div><span>Tax</span><b>VAT included</b></div></div><div className="pl-platform-invoice-total"><span>Total · USD</span><span>$170.20</span></div></div>
      </div>}
      <div className="pl-preview-footer"><ShieldCheck size={15}/><span>Sales, stock and books in one workspace</span></div>
    </div>
    <div className="pl-floating-note"><span className="pl-note-icon"><BarChart3 size={21}/></span><div><b>One connected platform.</b><span>Fiscalise. Sell. Reconcile.</span></div></div>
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

export default function ProductLanding({ product }: { product: LandingProduct }) {
  const content = products[product];
  const [menuOpen, setMenuOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const reveal = (delay = 0) => product === "platform" ? {
    initial: reducedMotion ? false as const : { opacity: 0, y: 24 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.12 },
    transition: { duration: 0.58, delay: reducedMotion ? 0 : delay, ease: "easeOut" as const },
  } : {};
  const Icon = product === "bus-ticketing" ? Bus : Layers3;
  const contact = `mailto:info@fiscalstack.co.zw?subject=${encodeURIComponent(`FiscalStack ${content.name} enquiry`)}`;

  useEffect(() => {
    const oldTitle = document.title;
    document.title = `FiscalStack ${content.name} | ${product === "payroll" ? "People, payroll & payslips" : product === "platform" ? "Fiscalisation, POS & business management" : "Trips, tickets & cash-up"}`;
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const oldDescription = description?.content;
    if (description) description.content = content.description;
    return () => { document.title = oldTitle; if (description && oldDescription !== undefined) description.content = oldDescription; };
  }, [content]);

  return <div className={`pl-page pl-${content.theme}`}>
    <a className="pl-skip" href="#product-content">Skip to content</a>
    <header className="pl-header"><div className="pl-container pl-nav">
      <a className="pl-brand" href="/" aria-label={`FiscalStack ${content.name} home`}><span className="pl-brand-icon"><Icon size={24}/></span><span><b>FiscalStack<span className="pl-brand-dot">.</span></b><small>{content.name}</small></span></a>
      <nav className="pl-desktop-nav" aria-label="Main navigation">{[["#features", "Features"], ["#workflow", "How it works"], ...(product === "platform" ? [["#pricing", "Pricing"]] : []), ["#questions", "FAQs"]].map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
      <div className="pl-nav-actions"><a className="pl-sign-in" href="/auth">Sign in</a><a className="pl-button pl-button-primary" href={product === "platform" ? "/auth?mode=signup" : contact}>{product === "platform" ? "Start free" : "Talk to our team"}</a><button type="button" className="pl-menu-button" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} aria-controls="product-mobile-nav" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X/> : <Menu/>}</button></div>
    </div>{menuOpen && <nav id="product-mobile-nav" className="pl-mobile-nav" aria-label="Mobile navigation">{[["#features", "Features"], ["#workflow", "How it works"], ...(product === "platform" ? [["#pricing", "Pricing"]] : []), ["#questions", "FAQs"], ["/auth", "Sign in"]].map(([href, label]) => <a key={href} href={href} onClick={() => setMenuOpen(false)}>{label}</a>)}</nav>}</header>
    <main id="product-content">
      <motion.section className="pl-hero" {...(product === "platform" && !reducedMotion ? { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.65, ease: "easeOut" } } : {})}><div className="pl-container pl-hero-grid"><div className="pl-hero-copy"><p className="pl-eyebrow"><span/> {content.label}</p><h1>{content.title}<br/><em>{content.accent}</em></h1><p className="pl-hero-description">{content.intro}</p><div className="pl-hero-actions"><a className="pl-button pl-button-primary" href={product === "platform" ? "/auth?mode=signup" : contact}>{product === "platform" ? "Start Free in Test Mode" : `Let’s talk ${product === "payroll" ? "payroll" : "ticketing"}`}</a><a className="pl-button pl-button-secondary" href="#workflow">See how it works</a></div><p className="pl-hero-footnote"><Check size={16}/> A dedicated product workspace. Powered by FiscalStack.</p></div><div className="pl-hero-visual">{product === "payroll" ? <PayrollPreview/> : product === "platform" ? <FiscalStackPreview/> : <BusPreview/>}</div></div><div className="pl-container"><div className="pl-capabilities">{content.strip.map(item => <span key={item}><Check size={16}/>{item}</span>)}</div></div></motion.section>
      <motion.section id="features" className="pl-section" {...reveal()}><div className="pl-container"><div className="pl-section-intro"><div><p className="pl-eyebrow">{content.featureLabel}</p><h2>{content.featureTitle}</h2></div><p>{content.featureIntro}</p></div><div className="pl-feature-grid">{content.features.map(({icon: FeatureIcon, title, text}, index) => <motion.article className="pl-feature" key={title} {...reveal(index * 0.08)}><span className="pl-feature-icon"><FeatureIcon size={25}/></span><h3>{title}</h3><p>{text}</p></motion.article>)}</div></div></motion.section>
      <motion.section id="workflow" className="pl-workflow" {...reveal()}><div className="pl-container pl-workflow-grid"><div className="pl-workflow-copy"><p className="pl-eyebrow">{content.workflowLabel}</p><h2>{content.workflowTitle}</h2><p>{product === "payroll" ? "Give HR and finance a shared process, with the detail they need at each stage." : product === "platform" ? "Connect the work your customer-facing and finance teams do every day." : "Give the office and the team on the road a shared picture of the operation."}</p><a className="pl-button pl-button-light" href={content.home}>{content.action}</a><span className="pl-access-note">Sign in with your FiscalStack account.</span></div><div className="pl-steps">{content.steps.map(([title, text], index) => <motion.article className="pl-step" key={title} {...reveal(index * 0.08)}><span className="pl-step-icon">{index === 0 ? <CalendarDays size={22}/> : index === 1 ? <ClipboardCheck size={22}/> : <CheckCheck size={22}/>}</span><div><h3>{title}</h3><p>{text}</p></div></motion.article>)}</div></div></motion.section>
      {product === "platform" && <motion.section id="pricing" className="pl-section" {...reveal()}>
        <div className="pl-container"><div className="pl-section-intro"><div><p className="pl-eyebrow">START WHERE YOU ARE</p><h2>Simple, transparent pricing.</h2></div><p>Start free in Test Mode. Upgrade when you are ready to go live with ZIMRA.</p></div><div className="pl-pricing-grid">{[{name:"Test Mode",tagline:"For sandbox testing & integration",price:"Free",unit:"/yr",features:["Unlimited test invoices","Sandboxed FDMS environment","Full API access","Developer support"],cta:"Start Free",popular:false},{name:"Production",tagline:"Per fiscal device / year",price:"$150",unit:"/yr",features:["Unlimited live invoices","Real-time FDMS sync & QR codes","Offline-capable Smart POS","ZIMRA-compliant receipts","Full accounting, inventory & reports","Priority support"],cta:"Get Started",popular:true},{name:"Enterprise",tagline:"For multi-branch & high-volume teams",price:"Custom",unit:"",features:["Unlimited users & branches","Dedicated account manager","Uptime & response SLA","Custom ERP / Zoho integrations","Multi-currency consolidation","Private cloud options"],cta:"Contact Sales",popular:false}].map((plan, index) => <motion.article className={`pl-price-card${plan.popular ? " is-popular" : ""}`} key={plan.name} {...reveal(index * 0.08)}>{plan.popular && <span className="pl-price-badge">Most Popular</span>}<h3>{plan.name}</h3><p>{plan.tagline}</p><div><span className="pl-price-amount">{plan.price}</span><span className="pl-price-unit">{plan.unit}</span></div><ul>{plan.features.map(feature => <li key={feature}><Check aria-hidden="true"/>{feature}</li>)}</ul><a className={`pl-button ${plan.popular ? "pl-button-primary" : "pl-button-secondary"}`} href={plan.name === "Enterprise" ? contact : "/auth?mode=signup"}>{plan.cta}</a></motion.article>)}</div></div>
      </motion.section>}
      <motion.section id="questions" className="pl-section" {...reveal()}><div className="pl-container pl-faq-grid"><div><p className="pl-eyebrow">A FEW THINGS TO KNOW</p><h2>Good questions.<br/>Clear answers.</h2><p className="pl-faq-contact">Have something else in mind?<br/><a href={contact}>Talk to our team.</a></p></div><div className="pl-faq-list">{content.faq.map(([q,a]) => <details key={q}><summary>{q}<ChevronDown size={19}/></summary><p>{a}</p></details>)}</div></div></motion.section>
      <motion.section className="pl-cta" {...reveal()}><div className="pl-container pl-cta-inner"><div><p className="pl-eyebrow">FISCALSTACK {content.name.toUpperCase()}</p><h2>{content.closeTitle}</h2><p>{content.closeText}</p></div><a className="pl-button pl-button-primary" href={product === "platform" ? "/auth?mode=signup" : contact}>{product === "platform" ? "Start Free in Test Mode" : "Talk to our team"}</a></div></motion.section>
    </main>
    <footer className="pl-footer"><div className="pl-container"><div className="pl-footer-top"><a className="pl-brand" href="/"><span className="pl-brand-icon"><Icon size={24}/></span><span><b>FiscalStack<span className="pl-brand-dot">.</span></b><small>{content.name}</small></span></a><p>Purpose-built workflows.<br/>One connected platform.</p><a href={contact}>info@fiscalstack.co.zw</a></div><div className="pl-footer-bottom"><span>© {new Date().getFullYear()} FiscalStack. All rights reserved.</span><nav aria-label="Other FiscalStack products"><a href="https://fiscalstack.co.zw/">FiscalStack platform</a><a href={product === "payroll" ? "https://busticketing.fiscalstack.co.zw/" : "https://payroll.fiscalstack.co.zw/"}>{product === "payroll" ? "Bus Ticketing" : "Payroll"}</a></nav></div></div></footer>
  </div>;
}
