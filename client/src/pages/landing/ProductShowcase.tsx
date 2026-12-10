import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, BarChart3, BookOpen, Check, FileCheck2, Maximize2, MonitorSmartphone, Package } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const accounting = {
    id: "accounting",
    name: "Accounting",
    icon: BookOpen,
    title: "See every transaction in the general ledger",
    description: "Invoices, bills, and payments feed into one double-entry ledger, so you can trace balances back to the transactions behind them.",
    benefits: ["Automatic journal postings", "Account and cost center filters", "Debit and credit totals by period"],
    imageAlt: "FiscalStack General Ledger showing debit and credit entries for invoices, bills, and payments",
} as const;

const modules = [
  {
    id: "invoicing",
    name: "Fiscal Invoicing",
    icon: FileCheck2,
    title: "Manage invoices from quotation to payment",
    description: "Create and fiscalise invoices, then see which documents are issued, still open, or awaiting payment from a single workspace.",
    benefits: ["Integrated fiscal submission", "Invoice and payment status filters", "Printable and exportable invoices"],
    imageAlt: "FiscalStack invoice list with a Fiscalised status on a sample invoice",
  },
  {
    id: "pos",
    name: "Point of Sale",
    icon: MonitorSmartphone,
    title: "Keep the till moving, even offline",
    description: "Ring up sales, take payments, and issue receipts from the POS terminal. Sales queue locally when connectivity drops.",
    benefits: ["Offline-capable checkout", "Multi-currency sales", "Automatic receipt sync when back online"],
    imageAlt: "FiscalStack point-of-sale terminal with a product catalogue and checkout panel",
  },
  accounting,
  {
    id: "inventory",
    name: "Inventory Management",
    icon: Package,
    title: "Know what’s in stock and where it is",
    description: "Use the stock ledger to see quantities, costs, and inventory value across locations while tracking how products move.",
    benefits: ["Stock visibility by location", "Unit cost and inventory valuation", "Stock movements and branch transfers"],
    imageAlt: "FiscalStack inventory transaction ledger showing quantity changes, costs, and transaction references",
  },
  {
    id: "reporting",
    name: "Reporting & Analytics",
    icon: BarChart3,
    title: "Find the numbers behind your decisions",
    description: "Review financial statements, sales performance, receivables, and stock from the reports workspace.",
    benefits: ["Profit and loss, balance sheet, and cash flow", "Sales and inventory reporting", "Receivables and payables analysis"],
    imageAlt: "FiscalStack Reports and Analytics hub showing report categories and financial statement options",
  },
] as const;

export function ProductShowcase() {
  const [slide, setSlide] = useState({ index: 0, direction: 1 });
  const reducedMotion = useReducedMotion();

  function moveBy(offset: number) {
    setSlide(({ index }) => ({
      index: (index + offset + modules.length) % modules.length,
      direction: offset,
    }));
  }

  return (
    <section id="product-showcase" aria-labelledby="product-showcase-heading" className="landing-showcase relative isolate overflow-hidden scroll-mt-24 bg-white pb-16 pt-20 sm:pb-24 sm:pt-28 lg:pb-28">
      <div className="relative mx-auto max-w-[1600px] px-5 sm:px-8 lg:px-[4.85%]">
        <div className="mx-auto max-w-3xl text-center">
          <p className="inline-flex rounded-full bg-blue-100 px-4 py-2 text-sm font-extrabold text-fs-cobalt">See FiscalStack in Action</p>
          <h2 id="product-showcase-heading" className="mt-5 text-balance text-4xl font-extrabold leading-[1.02] tracking-tight text-fs-navy sm:text-5xl lg:text-6xl">
            Powerful software. <span className="text-fs-cobalt">Connected operations.</span>
          </h2>
          <p className="mt-4 text-pretty text-lg text-fs-navy">
            From your first sale to your final financial statement, manage your entire business from one connected platform.
          </p>
        </div>

        <Tabs value={modules[slide.index].id} onValueChange={(id) => {
          const index = modules.findIndex((module) => module.id === id);
          if (index !== -1) setSlide((current) => ({ index, direction: index < current.index ? -1 : 1 }));
        }} className="mt-9 sm:mt-12">
          <TabsList aria-label="FiscalStack modules" className="mx-auto flex h-auto w-fit max-w-full flex-wrap justify-center gap-1 rounded-2xl border border-fs-outline bg-white p-1.5 shadow-sm sm:gap-2 sm:p-2">
            {modules.map(({ id, icon: Icon, name }) => (
              <TabsTrigger key={id} value={id} className="min-h-11 gap-2 whitespace-normal rounded-xl px-3 text-sm font-bold text-fs-navy hover:bg-fs-tint focus-visible:ring-fs-cobalt data-[state=active]:bg-fs-cobalt data-[state=active]:text-white sm:px-4">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {name}
              </TabsTrigger>
            ))}
          </TabsList>
          {modules.map(({ id, title, description, benefits, imageAlt }) => (
            <TabsContent key={id} value={id} className="mt-8 focus-visible:ring-fs-cobalt sm:mt-12">
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, x: 22 * slide.direction }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.28, ease: "easeOut" }}
                className="grid items-center gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.25fr)] lg:gap-12 xl:gap-20"
              >
                <a href={`/product-showcase/${id}.png`} target="_blank" rel="noopener noreferrer" aria-label={`Open full-size screenshot: ${imageAlt}`} className="landing-showcase-frame group relative block rounded-2xl border border-white bg-white/75 p-2 shadow-xl shadow-blue-900/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt sm:p-3 lg:col-start-2 lg:row-start-1">
                  <img
                    src={`/product-showcase/${id}-720.webp`}
                    srcSet={`/product-showcase/${id}-720.webp 720w, /product-showcase/${id}-1440.webp 1440w`}
                    sizes="(min-width: 1600px) 950px, (min-width: 1024px) 62vw, calc(100vw - 56px)"
                    alt={imageAlt}
                    width={1440}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="block h-auto w-full"
                  />
                  <span className="absolute bottom-4 right-4 grid h-9 w-9 place-items-center rounded-full border border-fs-outline bg-white text-fs-cobalt shadow-sm group-hover:bg-fs-tint" aria-hidden="true"><Maximize2 className="h-4 w-4" /></span>
                </a>
                <div className="px-1 lg:col-start-1 lg:row-start-1 lg:px-0">
                  <h3 className="text-3xl font-extrabold leading-tight tracking-tight text-fs-navy xl:text-4xl">{title}</h3>
                  <p className="mt-3 text-base leading-relaxed text-slate-700">{description}</p>
                  <ul className="mt-5 space-y-3 text-sm font-semibold text-fs-navy">
                    {benefits.map((benefit) => (
                      <li key={benefit} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-fs-cobalt" aria-hidden="true" />
                        {benefit}
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            </TabsContent>
          ))}
        </Tabs>
        <div className="mt-8 flex items-center justify-center gap-4 sm:mt-10">
          <button type="button" aria-label="Previous module" onClick={() => moveBy(-1)} className="grid h-11 w-11 place-items-center rounded-full border border-fs-cobalt text-fs-cobalt hover:bg-fs-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></button>
          <span aria-live="polite" className="min-w-36 text-center text-sm font-bold text-fs-navy">{modules[slide.index].name} <span className="block text-xs font-medium text-fs-cobalt">{slide.index + 1} / {modules.length}</span></span>
          <button type="button" aria-label="Next module" onClick={() => moveBy(1)} className="grid h-11 w-11 place-items-center rounded-full bg-fs-cobalt text-white hover:bg-fs-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt"><ArrowRight className="h-5 w-5" aria-hidden="true" /></button>
        </div>
      </div>
    </section>
  );
}
