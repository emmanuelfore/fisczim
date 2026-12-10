import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight, BookOpen, Bus, Code2, FileCheck2, Globe2, Menu, Monitor,
  Package, Plug, Smartphone, Users, X, type LucideIcon,
} from "lucide-react";
import { useBranding } from "@/hooks/use-branding";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { PRODUCT_ROUTES, ProductNavigation } from "./ProductNavigation";
import { WhatsAppContact } from "./WhatsAppContact";
import { IntegrationShowcase } from "./IntegrationShowcase";
const counterImage = "/product-showcase/counter-pos-studio.jpg";
const handheldImage = "/product-showcase/handheld-pos-studio.jpg";
const tabletImage = "/product-showcase/tablet-pos-studio.jpg";
const printerImage = "/product-showcase/bluetooth-printer-studio.jpg";

const container = "mx-auto w-full max-w-[1600px] px-5 sm:px-8 lg:px-[5.8%]";
const titleStyle = "text-balance text-3xl font-extrabold leading-tight tracking-tight text-fs-navy sm:text-5xl";
const panelStyle = "rounded-3xl border border-fs-outline bg-white p-6 shadow-sm shadow-blue-900/10 sm:p-8";

function Action({ href, children, secondary = false }: { href: string; children: ReactNode; secondary?: boolean }) {
  return (
    <a href={href} className={cn(
      "inline-flex min-h-12 w-fit items-center justify-center gap-2 rounded-2xl border border-fs-cobalt px-5 py-2.5 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt",
      secondary ? "bg-white text-fs-cobalt hover:bg-fs-tint" : "bg-gradient-to-b from-fs-cobalt to-fs-hover text-white hover:shadow-lg hover:shadow-blue-900/20",
    )}>
      {children}<ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
    </a>
  );
}

function IconTile({ icon: Icon }: { icon: LucideIcon }) {
  return <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-fs-tint text-fs-cobalt"><Icon className="h-6 w-6" aria-hidden="true" /></span>;
}

function AppDevicePreview({ app }: { app: "mobile-pos" | "bus-ticketing" }) {
  const isPos = app === "mobile-pos";
  const alt = isPos ? "Mobile POS checkout screen with a sample cart" : "Bus Ticketing mobile screen with ticket issuance and reporting controls";
  return (
    <figure className="mx-auto w-full max-w-56">
      <div className="rounded-[1.85rem] border border-slate-600 bg-slate-950 p-2 shadow-xl shadow-blue-950/20">
        <span className="mx-auto mb-2 block h-1 w-9 rounded-full bg-slate-600" aria-hidden="true" />
        <img src={`/product-showcase/${app}-screen.jpg`} alt={alt} width={1182} height={isPos ? 2317 : 2560} loading="lazy" className="block h-auto w-full rounded-[1.3rem]" />
      </div>
      <figcaption className="mt-3 text-center text-xs font-medium text-slate-600">{isPos ? "Mobile POS with demo items" : "Bus Ticketing with demo data"}</figcaption>
    </figure>
  );
}

function MobileHardwareLinks({ includeTablet = false }: { includeTablet?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Compatible hardware setups">
      {([
        ...(includeTablet ? [["Tablet POS kit", "#tablet-pos-kit"]] : []),
        ["Phone + Bluetooth printer", "#bluetooth-printers"],
        ["Handheld POS terminal", "#handheld"],
      ]).map(([label, hash]) => (
        <li key={hash}>
          <a href={`${PRODUCT_ROUTES.hardware}${hash}`} className="inline-flex items-center gap-1.5 rounded-xl border border-fs-outline bg-white px-3 py-2 text-sm font-bold text-fs-cobalt hover:border-fs-cobalt hover:bg-fs-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt">
            {label}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  );
}

function ProductShell({ children, title, integrations = false }: { children: ReactNode; title: string; integrations?: boolean }) {
  const { brand } = useBranding();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const updateHeader = () => setScrolled(window.scrollY > 0);
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    return () => window.removeEventListener("scroll", updateHeader);
  }, []);

  useEffect(() => {
    const previous = document.title;
    document.title = `${title} | ${brand.name}`;
    return () => { document.title = previous; };
  }, [title, brand.name]);

  useEffect(() => {
    const anchor = window.location.hash.slice(1);
    if (anchor) document.getElementById(anchor)?.scrollIntoView();
  }, []);

  return (
    <div className="min-h-screen bg-white text-fs-navy">
      <header className="landing-sticky-header" data-scrolled={scrolled}>
        <div className="landing-sticky-surface bg-white">
          <div className={cn(container, "flex h-14 items-center justify-between gap-4 sm:h-16 lg:h-[4.5rem]")}>
            <a href="/" aria-label={`${brand.name} home`} className="shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt">
              <img src={brand.loadingLogo || brand.logo} alt={brand.name} className="h-7 w-auto lg:h-10" />
            </a>
            <nav aria-label="Primary" className="hidden items-center gap-7 font-bold lg:flex">
              <a href="/" className="hover:text-fs-cobalt">Home</a>
              <ProductNavigation active={!integrations} />
              <a href={PRODUCT_ROUTES.integrations} aria-current={integrations ? "page" : undefined} className="hover:text-fs-cobalt aria-[current=page]:text-fs-cobalt">Integrations</a>
              <a href="/#pricing" className="hover:text-fs-cobalt">Pricing</a>
              <a href="/#product-showcase" className="hover:text-fs-cobalt">Product Demo</a>
            </nav>
            <div className="hidden items-center gap-3 lg:flex">
              <a href="/auth" className="rounded-2xl border border-fs-cobalt px-5 py-2.5 font-bold text-fs-cobalt hover:bg-fs-tint">Sign In</a>
              <Action href="/auth?mode=signup">Get Started</Action>
            </div>
            <button type="button" aria-expanded={menuOpen} aria-controls="product-mobile-menu" aria-label={menuOpen ? "Close menu" : "Open menu"} onClick={() => setMenuOpen(!menuOpen)} className="grid h-10 w-10 place-items-center rounded-xl hover:bg-fs-tint lg:hidden">
              {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            </button>
          </div>
          {menuOpen && (
            <nav id="product-mobile-menu" aria-label="Mobile" onClick={(event) => {
              if (event.target instanceof Element && event.target.closest("a")) setMenuOpen(false);
            }} className="space-y-1 border-t border-fs-outline px-5 py-4 text-sm font-bold lg:hidden">
              <a href="/" className="block rounded-xl px-3 py-2 hover:bg-fs-tint">Home</a>
              <ProductNavigation active={!integrations} mobile />
              <a href={PRODUCT_ROUTES.integrations} aria-current={integrations ? "page" : undefined} className="block rounded-xl px-3 py-2 hover:bg-fs-tint aria-[current=page]:text-fs-cobalt">Integrations</a>
              <a href="/#pricing" className="block rounded-xl px-3 py-2 hover:bg-fs-tint">Pricing</a>
              <a href="/auth" className="block rounded-xl px-3 py-2 hover:bg-fs-tint">Sign In</a>
              <a href="/auth?mode=signup" className="block rounded-xl px-3 py-2 text-fs-cobalt hover:bg-fs-tint">Get Started</a>
            </nav>
          )}
        </div>
      </header>
      <main>{children}</main>
      <footer className="border-t border-fs-outline bg-white">
        <div className={cn(container, "flex flex-wrap items-center justify-between gap-5 py-8 text-sm")}>
          <a href="/" aria-label={`${brand.name} home`}><img src={brand.loadingLogo || brand.logo} alt={brand.name} className="h-7 w-auto" /></a>
          <nav aria-label="Footer" className="flex flex-wrap gap-5 font-semibold">
            <a href={PRODUCT_ROUTES.catalogue} className="hover:text-fs-cobalt">Products</a>
            <a href={PRODUCT_ROUTES.pos} className="hover:text-fs-cobalt">POS</a>
            <a href={PRODUCT_ROUTES.hardware} className="hover:text-fs-cobalt">Hardware</a>
            <a href={`mailto:${brand.supportEmail}`} className="hover:text-fs-cobalt">Contact</a>
          </nav>
        </div>
      </footer>
      <WhatsAppContact />
    </div>
  );
}

function ProductHero({ title, accent, description, children, image, alt, cutout = false }: {
  title: string; accent: string; description: string; children: ReactNode; image: string; alt: string; cutout?: boolean;
}) {
  return (
    <section className="relative isolate overflow-hidden">
      <div className="landing-hero-backdrop pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[54%] lg:block" aria-hidden="true" />
      <div className={cn(container, "grid items-center gap-8 pb-12 pt-10 sm:pb-16 sm:pt-14 lg:grid-cols-[1fr_1.12fr] lg:gap-12 lg:py-20")}>
        <div>
          <h1 className="text-balance text-[clamp(2.75rem,6vw,5.25rem)] font-extrabold leading-[1.02] tracking-tight text-fs-navy">
            {title} <span className="text-fs-cobalt">{accent}</span>
          </h1>
          <p className="mt-5 max-w-xl text-pretty text-lg leading-relaxed text-fs-navy sm:text-xl">{description}</p>
          <div className="mt-7 flex flex-wrap gap-3">{children}</div>
        </div>
        <img
          src={image}
          alt={alt}
          fetchPriority="high"
          className={cn(
            "relative block w-full",
            cutout
              ? "aspect-[1619/972] object-contain drop-shadow-xl"
              : "aspect-[8/5] rounded-3xl border border-fs-outline bg-white object-cover object-top shadow-xl shadow-blue-900/15",
          )}
        />
      </div>
    </section>
  );
}

function ProductClose({ title, text, href, action }: { title: string; text: string; href: string; action: string }) {
  return (
    <section className="landing-final-cta relative isolate overflow-hidden bg-[#0034c9] px-5 py-16 text-center text-white sm:py-20">
      <h2 className="mx-auto max-w-3xl text-balance text-3xl font-extrabold tracking-tight text-white sm:text-5xl">{title}</h2>
      <p className="mx-auto mt-4 max-w-xl text-lg text-white/90">{text}</p>
      <div className="mt-7 flex justify-center"><Action href={href} secondary>{action}</Action></div>
    </section>
  );
}

const catalogue = [
  { id: "accounting", name: "Web Accounting", icon: BookOpen, description: "Work in your browser to manage the general ledger, reconcile bank transactions, and prepare financial statements.", image: "/product-showcase/accounting.png", alt: "The FiscalStack General Ledger", action: "Start in Test Mode", href: "/auth?mode=signup" },
  { id: "point-of-sale", name: "Point of Sale", icon: Monitor, description: "Choose Desktop, Web, or Mobile POS to suit the way you sell, from a staffed counter to a sales floor.", image: "/product-showcase/pos.png", alt: "FiscalStack POS with a product list and an open order", action: "Compare POS software", href: PRODUCT_ROUTES.pos },
  { id: "fiscalization", name: "Virtual Fiscalization", icon: FileCheck2, description: "Create fiscal invoices in FiscalStack and track their fiscalization status from your invoice list.", image: "/product-showcase/invoicing.png", alt: "FiscalStack invoice list showing a Fiscalised invoice", action: "Try fiscal invoicing", href: "/auth?mode=signup" },
  { id: "hardware", name: "Hardware & POS Kits", icon: Package, description: "Choose a complete till setup or individual hardware, including the SUNMI V2, thermal printers, barcode scanners, and cash drawers.", image: counterImage, alt: "Touchscreen counter POS setup with a keyboard and thermal printer", action: "Browse hardware", href: PRODUCT_ROUTES.hardware },
];

const specialistProducts = [
  { id: "bus-ticketing", name: "Bus Ticketing", icon: Bus, description: "Manage ticket sales, trip schedules, and conductor operations in one workspace.", features: ["Trip scheduling", "Ticket details", "Cash-up and reconciliation"] },
  { id: "payroll", name: "Payroll Management", icon: Users, description: "Run payroll and keep employee records, leave, and statutory reports together.", features: ["Payroll processing", "Employee and leave records", "Statutory reports and remittances"] },
];

export function IntegrationsPage() {
  const { brand } = useBranding();
  return (
    <ProductShell title="Integrations" integrations>
      <IntegrationShowcase supportEmail={brand.supportEmail} />
    </ProductShell>
  );
}

export function ProductsPage() {
  const { brand } = useBranding();

  return (
    <ProductShell title="Products">
      <ProductHero title="Find the right tools" accent="for your business." description="Explore web accounting, point of sale, virtual fiscalization, and the hardware that brings it all together at the till." image="/product-showcase/catalogue-hero-cutout.png" alt="Countertop point-of-sale touchscreen on a stand beside a thermal receipt printer" cutout>
        <Action href="#catalogue">Explore products</Action>
      </ProductHero>
      <section id="catalogue" className="scroll-mt-24 bg-fs-canvas py-14 sm:py-20">
        <div className={container}>
          <h2 className={titleStyle}>Explore products</h2>
          <nav aria-label="Product categories" className="mt-5 flex flex-wrap gap-2">
            {[...catalogue, ...specialistProducts].map(({ id, name }) => <a key={id} href={`#${id}`} className="rounded-full border border-fs-outline bg-white px-4 py-2 text-sm font-bold text-fs-cobalt hover:border-fs-cobalt">{name}</a>)}
            <a href="#integrations" className="rounded-full border border-fs-outline bg-white px-4 py-2 text-sm font-bold text-fs-cobalt hover:border-fs-cobalt">Accounting Integrations</a>
            <a href="#fiscalization-api" className="rounded-full border border-fs-outline bg-white px-4 py-2 text-sm font-bold text-fs-cobalt hover:border-fs-cobalt">Fiscalization API</a>
          </nav>
          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            {catalogue.map(({ id, name, icon, description, image, alt, action, href }) => (
              <article key={id} id={id} className={cn(panelStyle, "flex scroll-mt-24 flex-col gap-4")}>
                <IconTile icon={icon} />
                <div><h3 className="text-2xl font-extrabold tracking-tight">{name}</h3><p className="mt-2 text-slate-700">{description}</p></div>
                <img src={image} alt={alt} loading="lazy" className="aspect-[8/5] w-full rounded-2xl border border-fs-outline object-cover object-top" />
                <div className="mt-auto pt-1"><Action href={href} secondary>{action}</Action></div>
              </article>
            ))}
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            {specialistProducts.map(({ id, name, icon, description, features }) => (
              <article key={id} id={id} className={cn(panelStyle, "grid scroll-mt-24 items-center gap-6", id === "bus-ticketing" && "sm:grid-cols-[1fr_minmax(8rem,0.8fr)]")}>
                <div className="flex flex-col items-start gap-4">
                  <IconTile icon={icon} />
                <div>
                  <h3 className="text-2xl font-extrabold tracking-tight">{name}</h3>
                  <p className="mt-2 text-slate-700">{description}</p>
                </div>
                <ul className="flex flex-wrap gap-2">
                  {features.map((feature) => <li key={feature} className="rounded-full bg-fs-tint px-3 py-1 text-sm font-semibold text-fs-navy">{feature}</li>)}
                </ul>
                {id === "payroll" && <img src="/product-showcase/payroll.jpg" alt="Payroll checklist, calculator, and laptop on a blue desk" width={1536} height={1024} loading="lazy" className="w-full rounded-2xl border border-fs-outline" />}
                {id === "bus-ticketing" && (
                  <div className="space-y-2">
                    <p className="text-sm text-slate-700">Issue and print tickets from a phone paired with a Bluetooth printer or from a handheld POS terminal.</p>
                    <MobileHardwareLinks />
                  </div>
                )}
                <div className="pt-1">
                  <Action href={`mailto:${brand.supportEmail}?subject=${encodeURIComponent(`Demo enquiry: ${name}`)}`} secondary>Request a demo</Action>
                </div>
                </div>
                {id === "bus-ticketing" && <AppDevicePreview app="bus-ticketing" />}
              </article>
            ))}
          </div>
          <article id="integrations" className={cn(panelStyle, "mt-5 flex scroll-mt-24 flex-wrap items-center gap-4")}>
            <IconTile icon={Plug} />
            <div className="min-w-0 flex-1 basis-60"><h3 className="text-2xl font-extrabold tracking-tight">Accounting Integrations</h3><p className="mt-1 text-slate-700">Connect Xero, QuickBooks, Sage, Zoho Books, Excel, or Palladium to your fiscal invoicing workflow.</p></div>
            <Action href={PRODUCT_ROUTES.integrations} secondary>Explore integrations</Action>
          </article>
          <article id="fiscalization-api" className={cn(panelStyle, "mt-5 flex scroll-mt-24 flex-wrap items-center gap-4")}>
            <IconTile icon={Code2} />
            <div className="min-w-0 flex-1 basis-60"><h3 className="text-2xl font-extrabold tracking-tight">Fiscalization API</h3><p className="mt-1 text-slate-700">Integrate fiscal invoicing into your existing billing software or ERP.</p></div>
            <Action href={PRODUCT_ROUTES.apiDocs} secondary>View API documentation</Action>
          </article>
        </div>
      </section>
      <ProductClose title="See FiscalStack in action" text="Explore product screenshots before choosing your setup." href="/#product-showcase" action="View product demo" />
    </ProductShell>
  );
}

const posModes = [
  { id: "desktop", label: "Desktop POS", icon: Monitor, title: "A dedicated till for a staffed counter", text: "Use the desktop application at a fixed checkout. Ask about single-screen and dual-screen counter configurations when selecting hardware.", hardware: `${PRODUCT_ROUTES.hardware}#all-in-one`, action: "Explore counter hardware" },
  { id: "web", label: "Web POS", icon: Globe2, title: "Run your till in a browser", text: "Open the web terminal from FiscalStack and sell from a browser-based workstation. Confirm your printer and scanner setup when choosing equipment.", hardware: `${PRODUCT_ROUTES.hardware}#accessories`, action: "Browse POS accessories" },
  { id: "mobile", label: "Mobile POS", icon: Smartphone, title: "Take checkout to the customer", text: "Run Mobile POS on a tablet or phone with a Bluetooth receipt printer, or sell and print directly from a handheld POS terminal." },
];

export function PointOfSalePage() {
  return (
    <ProductShell title="Point of Sale">
      <ProductHero title="Point of Sale" accent="wherever you sell." description="Choose the right FiscalStack till for your counter, browser, or sales floor." image="/product-showcase/pos.png" alt="FiscalStack point of sale with a sample cart ready for checkout">
        <Action href="#pos-versions">Compare POS versions</Action>
        <Action href={PRODUCT_ROUTES.hardware} secondary>Explore hardware</Action>
      </ProductHero>
      <section id="pos-versions" className="scroll-mt-24 bg-fs-canvas py-14 sm:py-20">
        <div className={container}>
          <h2 className={titleStyle}>Choose how you’ll sell</h2>
          <Tabs defaultValue="desktop" className="mt-6">
            <TabsList aria-label="POS versions" className="flex h-auto flex-wrap justify-start gap-2 rounded-2xl border border-fs-outline bg-white p-2">
              {posModes.map(({ id, label, icon: Icon }) => <TabsTrigger key={id} value={id} className="gap-2 rounded-xl px-4 py-2.5 font-bold data-[state=active]:bg-fs-cobalt data-[state=active]:text-white"><Icon className="h-4 w-4" aria-hidden="true" />{label}</TabsTrigger>)}
            </TabsList>
            {posModes.map(({ id, icon, title, text, hardware, action }) => (
              <TabsContent key={id} value={id} className={cn(panelStyle, "mt-4")}>
                <div className="grid items-center gap-6 md:grid-cols-[1fr_0.85fr]">
                  <div className="flex max-w-2xl items-start gap-4">
                    <IconTile icon={icon} />
                    <div>
                      <h3 className="text-xl font-extrabold sm:text-2xl">{title}</h3>
                      <p className="mt-2 text-slate-700">{text}</p>
                      {id === "mobile" && <div className="mt-4"><MobileHardwareLinks includeTablet /></div>}
                      {hardware && <div className="mt-4"><Action href={hardware} secondary>{action}</Action></div>}
                    </div>
                  </div>
                  {id === "mobile" ? <AppDevicePreview app="mobile-pos" /> : (
                    <img
                      src={id === "desktop" ? counterImage : "/product-showcase/pos.png"}
                      alt={id === "desktop" ? "Desktop POS counter setup" : "FiscalStack web POS with an open order"}
                      loading="lazy"
                      className="w-full rounded-2xl border border-fs-outline"
                    />
                  )}
                </div>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </section>
      <ProductClose title="Try FiscalStack POS" text="Start in Test Mode and explore the checkout workflow." href="/auth?mode=signup" action="Get started free" />
    </ProductShell>
  );
}

const accessories = [
  { id: "desktop-thermal-printers", name: "Desktop Thermal Receipt Printers", image: "/product-showcase/receipt-printer.jpg", alt: "Representative desktop thermal receipt printer", illustrative: true, detail: "Print receipts from a fixed checkout. Ask about Epson options and compatibility with your till." },
  { id: "bluetooth-printers", name: "Bluetooth Thermal Printers", image: printerImage, alt: "Compact Bluetooth thermal receipt printer", illustrative: false, detail: "Print receipts or tickets wirelessly from a compatible phone or tablet." },
  { id: "barcode-scanners", name: "Barcode Scanners", image: "/product-showcase/barcode-scanner.jpg", alt: "Representative handheld 2D barcode scanner in a stand", illustrative: true, detail: "Scan products at checkout. Ask about 2D support and compatibility with your till." },
  { id: "cash-drawers", name: "Cash Drawers", image: "/product-showcase/cash-drawer.jpg", alt: "Representative cash drawer showing its empty compartments", illustrative: true, detail: "Add a cash drawer to your counter setup and confirm its connection with your receipt printer." },
];

export function HardwarePage() {
  const { brand } = useBranding();
  const quote = (product: string) => `mailto:${brand.supportEmail}?subject=${encodeURIComponent(`Hardware quote: ${product}`)}`;

  return (
    <ProductShell title="Hardware & POS Kits">
      <ProductHero title="Build your" accent="checkout setup." description="Shop counter POS systems, handheld terminals including the SUNMI V2, and the printers, scanners, and cash drawers your store needs." image={counterImage} alt="Touchscreen counter POS setup with a keyboard and thermal printer">
        <Action href="#all-in-one">Explore POS kits</Action>
        <Action href="#accessories" secondary>Browse accessories</Action>
      </ProductHero>
      <section className="bg-fs-canvas py-14 sm:py-20">
        <div className={cn(container, "grid gap-5 lg:grid-cols-2")}>
          <article id="all-in-one" className={cn(panelStyle, "flex scroll-mt-24 flex-col items-start gap-4")}>
            <figure className="w-full">
              <img src="/product-showcase/all-in-one.jpg" alt="Illustrative counter kit with a touchscreen, cash drawer, keyboard, scanner, and printer" width={1536} height={1024} loading="lazy" className="w-full rounded-2xl" />
              <figcaption className="mt-2 text-xs text-slate-600">Illustrative kit configuration</figcaption>
            </figure>
            <h2 className="text-3xl font-extrabold tracking-tight">All-in-One POS Kit</h2>
            <p className="text-slate-700">Set up a checkout counter with a POS unit, cash drawer, keyboard, barcode scanner, and thermal receipt printer. Ask about single-screen and dual-screen options for your store.</p>
            <div className="mt-auto flex flex-wrap gap-3"><Action href={quote("All-in-One POS Kit")}>Request a kit quote</Action><Action href={PRODUCT_ROUTES.pos} secondary>Compare POS software</Action></div>
          </article>
          <article id="tablet-pos-kit" className={cn(panelStyle, "flex scroll-mt-24 flex-col items-start gap-4")}>
            <img src={tabletImage} alt="Tablet in a black countertop stand beside a Bluetooth thermal printer" width={1536} height={1024} loading="lazy" className="w-full rounded-2xl" />
            <h2 className="text-3xl font-extrabold tracking-tight">Tablet POS Kit</h2>
            <p className="text-slate-700">A compact checkout setup with a tablet, stand, and Bluetooth thermal receipt printer.</p>
            <div className="mt-auto"><Action href={quote("Tablet POS Kit")}>Request a tablet kit quote</Action></div>
          </article>
          <article id="handheld" className={cn(panelStyle, "flex scroll-mt-24 flex-col items-start gap-4")}>
            <img src={handheldImage} alt="Red handheld Android POS terminal with its screen off" width={1536} height={1024} loading="lazy" className="w-full rounded-2xl" />
            <h2 className="text-3xl font-extrabold tracking-tight">Handheld Android POS Terminal</h2>
            <p className="text-slate-700">Take the till to the shop floor. Ask which terminal and printer configuration suits the way you plan to use Mobile POS.</p>
            <div className="mt-auto"><Action href={quote("Handheld Android POS Terminal")}>Request a terminal quote</Action></div>
          </article>
          <article id="sunmi-v2" className={cn(panelStyle, "flex scroll-mt-24 flex-col items-start gap-4")}>
            <figure className="w-full">
              <img src="/product-showcase/handheld-example.jpg" alt="Representative handheld checkout terminal with a built-in printer" width={1536} height={1024} loading="lazy" className="w-full rounded-2xl" />
              <figcaption className="mt-2 text-xs text-slate-600">Illustrative handheld terminal</figcaption>
            </figure>
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight">SUNMI V2</h2>
              <p className="mt-1 text-slate-700">A handheld POS option for checkout away from a fixed counter.</p>
            </div>
            <div className="mt-auto"><Action href={quote("SUNMI V2")} secondary>Request a SUNMI V2 quote</Action></div>
          </article>
        </div>
      </section>
      <section id="accessories" className={cn(container, "scroll-mt-24 py-14 sm:py-20")}>
        <h2 className={titleStyle}>POS accessories</h2>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {accessories.map(({ id, name, detail, image, alt, illustrative }) => (
            <article key={name} id={id} className={cn(panelStyle, "flex scroll-mt-24 flex-col items-start gap-4")}>
              <figure className="w-full">
                <img src={image} alt={alt} width={1536} height={1024} loading="lazy" className="w-full rounded-2xl" />
                {illustrative && <figcaption className="mt-2 text-xs text-slate-600">Illustrative product image</figcaption>}
              </figure>
              <h3 className="text-xl font-extrabold">{name}</h3><p className="text-slate-700">{detail}</p>
              <div className="mt-auto"><Action href={quote(name)} secondary>Request a quote</Action></div>
            </article>
          ))}
        </div>
      </section>
      <ProductClose title="Need help choosing hardware?" text="Tell us how you sell and which equipment you already use. We’ll help you put together the right setup." href={quote("POS hardware consultation")} action="Ask about your setup" />
    </ProductShell>
  );
}
