import { useEffect } from "react";
import { ArrowRight, Code2, FileInput, Plug, QrCode, ShieldCheck } from "lucide-react";
import { PRODUCT_ROUTES } from "./ProductNavigation";

const integrations = [
  {
    name: "Xero",
    logo: "xero.svg",
    method: "Custom connector",
    description: "Connect your Xero sales invoices to the FiscalStack API through a connector configured for your business.",
  },
  {
    name: "QuickBooks",
    logo: "quickbooks.svg",
    method: "Custom connector",
    description: "Send QuickBooks Online invoice data to FiscalStack through an API integration matched to your workflow.",
  },
  {
    name: "Sage Business Cloud",
    logo: "sage.svg",
    method: "Cloud integration",
    description: "Fiscalise eligible Sage sales invoices and attach the fiscal PDF to the original Sage invoice.",
  },
  {
    name: "Zoho Books",
    logo: "zoho.svg",
    method: "Zoho Books extension",
    description: "Fiscalise from the invoice screen and show the verification QR on your Zoho invoice PDF.",
  },
  {
    name: "Microsoft Excel",
    logo: "excel.svg",
    method: "File-based setup",
    description: "Work with us to map invoice rows from an Excel export to the fields needed for fiscalisation.",
  },
  {
    name: "Palladium Accounting",
    logo: "palladium.png",
    method: "FiscalBridge",
    description: "Send Palladium invoice printouts through FiscalBridge to produce an A4 fiscal invoice with a verification QR.",
  },
] as const;

const flow = [
  { icon: FileInput, title: "Your invoice", detail: "Start in the software you already use." },
  { icon: Plug, title: "FiscalStack", detail: "Receive the invoice through your configured connection." },
  { icon: ShieldCheck, title: "ZIMRA FDMS", detail: "Submit the fiscal sales data." },
  { icon: QrCode, title: "Fiscal invoice", detail: "Get your fiscal details and verification QR." },
] as const;

export function IntegrationShowcase({ supportEmail }: { supportEmail: string }) {
  const enquiry = `mailto:${supportEmail}?subject=${encodeURIComponent("FiscalStack integration enquiry")}`;

  useEffect(() => {
    if (window.location.hash === "#integrations") {
      document.getElementById("integrations")?.scrollIntoView();
    }
  }, []);

  return (
    <section id="integrations" aria-labelledby="integrations-title" className="scroll-mt-24 border-y border-fs-outline bg-fs-canvas py-16 sm:py-24">
      <div className="mx-auto max-w-[1600px] px-5 sm:px-8 lg:px-[4.85%]">
        <div className="mx-auto max-w-4xl text-center">
          <h2 id="integrations-title" className="text-balance text-3xl font-extrabold leading-[1.05] tracking-tight text-fs-navy sm:text-5xl lg:text-6xl">
            Fiscalise invoices from <span className="text-fs-cobalt">the software you already use.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-pretty text-lg leading-relaxed text-slate-700">
            Keep your existing invoicing workflow and connect it to ZIMRA through FiscalStack.
          </p>
        </div>

        <ul aria-label="Accounting software integrations" className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {integrations.map(({ name, logo, method, description }) => (
            <li key={name} className="flex h-full flex-col gap-3 rounded-2xl border border-fs-outline bg-white p-5 shadow-sm sm:p-6">
              <div className="flex min-w-0 items-center gap-4">
                <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl border border-fs-outline bg-white">
                  <img src={`/integrations/${logo}`} width={40} height={40} className="h-10 w-10 object-contain" alt="" loading="lazy" decoding="async" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold leading-tight text-fs-navy">{name}</h3>
                  <p className="mt-1 text-sm font-semibold text-fs-cobalt">{method}</p>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-slate-700 sm:text-base">{description}</p>
            </li>
          ))}
        </ul>

        <article aria-labelledby="fiscalstack-api-title" className="mt-5 grid items-center gap-5 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:p-6 xl:grid-cols-[auto_minmax(0,1fr)_auto]">
          <div className="grid h-14 w-14 place-items-center rounded-xl bg-blue-100 text-fs-cobalt">
            <Code2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 id="fiscalstack-api-title" className="text-2xl font-extrabold tracking-tight text-fs-navy">
              FiscalStack Fiscalisation API
            </h3>
            <p className="mt-2 max-w-3xl text-slate-700">
              Connect your own billing system, ERP, or point of sale. Submit a sale and receive a fiscal code, receipt number, and verification QR.
            </p>
            <code className="mt-3 inline-block break-all rounded-md bg-fs-tint px-2.5 py-1 text-sm font-semibold text-fs-navy">
              POST /api/v1/fiscalize
            </code>
          </div>
          <a href={PRODUCT_ROUTES.apiDocs} className="inline-flex min-h-11 w-fit items-center gap-2 rounded-xl bg-fs-cobalt px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-fs-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fs-cobalt sm:col-start-2 xl:col-start-3">
            View API documentation <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </article>

        <figure className="mt-9 rounded-3xl bg-[#0c1c3e] p-5 text-white sm:p-8 lg:p-10">
          <figcaption className="text-xl font-extrabold tracking-tight sm:text-2xl">How an invoice gets fiscalised</figcaption>
          <ol className="mt-6 grid gap-7 md:grid-cols-4 md:gap-8">
            {flow.map(({ icon: Icon, title, detail }, index) => (
              <li key={title} className="relative flex items-start gap-3 rounded-2xl border border-blue-200/25 bg-white/10 p-4 md:block">
                <Icon className="h-6 w-6 shrink-0 text-blue-200 md:mb-3" aria-hidden="true" />
                <div>
                  <p className="font-bold">{title}</p>
                  <p className="mt-1 text-sm leading-snug text-blue-100">{detail}</p>
                </div>
                {index < flow.length - 1 && (
                  <ArrowRight aria-hidden="true" className="absolute -bottom-6 left-1/2 h-5 w-5 -translate-x-1/2 rotate-90 text-blue-200 md:-right-7 md:bottom-auto md:left-auto md:top-1/2 md:translate-x-0 md:-translate-y-1/2 md:rotate-0" />
                )}
              </li>
            ))}
          </ol>
        </figure>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-fs-outline bg-white p-5 sm:px-7">
          <p className="max-w-2xl text-slate-700">
            <strong className="font-bold text-fs-navy">Use another accounting package?</strong>{" "}
            Ask us about connecting it through the FiscalStack API or a file-based setup.
          </p>
          <a href={enquiry} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-fs-cobalt px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-fs-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fs-cobalt">
            Talk to us about integrations <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
