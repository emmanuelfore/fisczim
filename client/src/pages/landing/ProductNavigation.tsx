import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const PRODUCT_ROUTES = {
  catalogue: "/solutions",
  pos: "/solutions/pos",
  hardware: "/solutions/hardware",
  apiDocs: `${(import.meta.env.VITE_API_URL || "").replace(/\/$/, "")}/api-docs/`,
};

const productLinks = [
  ["Web Accounting", `${PRODUCT_ROUTES.catalogue}#accounting`],
  ["Point of Sale", PRODUCT_ROUTES.pos],
  ["Virtual Fiscalization", `${PRODUCT_ROUTES.catalogue}#fiscalization`],
  ["Accounting Integrations", `${PRODUCT_ROUTES.catalogue}#integrations`],
  ["Bus Ticketing", `${PRODUCT_ROUTES.catalogue}#bus-ticketing`],
  ["Payroll Management", `${PRODUCT_ROUTES.catalogue}#payroll`],
  ["Hardware", PRODUCT_ROUTES.hardware],
];

export function ProductNavigation({ active = false, mobile = false }: { active?: boolean; mobile?: boolean }) {
  const linkStyle = "block rounded-xl px-3 py-2.5 text-sm font-semibold text-fs-navy hover:bg-fs-tint hover:text-fs-cobalt focus-visible:outline-2 focus-visible:outline-fs-cobalt";

  return (
    <div className={cn("relative", !mobile && "flex items-center gap-1")}>
      <a href={PRODUCT_ROUTES.catalogue} className={cn("font-bold hover:text-fs-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fs-cobalt", mobile ? "block px-3 py-2 text-sm" : "py-1", active && "text-fs-cobalt")}>
        Products
      </a>
      {mobile ? (
        <div className="ml-3 border-l border-fs-outline pl-2">
          {productLinks.map(([label, href]) => <a key={href} href={href} className={linkStyle}>{label}</a>)}
        </div>
      ) : (
        <details className="group" onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary aria-label="Browse products" className="grid h-8 w-7 cursor-pointer list-none place-items-center rounded-lg text-fs-cobalt hover:bg-fs-tint focus-visible:outline-2 focus-visible:outline-fs-cobalt [&::-webkit-details-marker]:hidden">
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="absolute left-0 top-full z-50 mt-2 w-56 rounded-2xl border border-fs-outline bg-white p-2 shadow-xl shadow-blue-900/10">
            {productLinks.map(([label, href]) => <a key={href} href={href} className={linkStyle} onClick={(event) => {
              const menu = event.currentTarget.closest("details");
              if (menu) menu.open = false;
            }}>{label}</a>)}
          </div>
        </details>
      )}
    </div>
  );
}
