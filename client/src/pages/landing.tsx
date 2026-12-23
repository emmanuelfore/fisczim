import ProductLanding from "./landing/ProductLanding";
import { resolveLandingProduct } from "@/lib/product-landing";
import { useBranding } from "@/hooks/use-branding";
import FiscalStackLanding from "./landing/FiscalStackLanding";
import FiscalZoneLanding from "./landing/FiscalZoneLanding";
import { FestiveGreetingBand, FestiveLights, FestiveSnow } from "@/components/festive";

export default function LandingPage() {
  const { brand, currentBrand } = useBranding();
  const product = resolveLandingProduct(window.location.hostname);
  const decorations = (
    <>
      <FestiveLights className="fixed z-[200]" />
      <FestiveSnow className="fixed z-40" count={24} tone="blue" />
      <FestiveGreetingBand name={brand.name} />
    </>
  );
  if (product) return <><ProductLanding product={product} />{decorations}</>;

  if (currentBrand === "fiscalzone") {
    return <><FiscalZoneLanding />{decorations}</>;
  }

  // Lesotho uses the same FiscalStack layout but the component
  // already detects the domain and swaps ZIMRA → RSL / LEKUKA at runtime.
  return <FiscalStackLanding />;
}
