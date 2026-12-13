import ProductLanding from "./landing/ProductLanding";
import { resolveLandingProduct } from "@/lib/product-landing";
import { useBranding } from "@/hooks/use-branding";
import FiscalStackLanding from "./landing/FiscalStackLanding";
import FiscalZoneLanding from "./landing/FiscalZoneLanding";

export default function LandingPage() {
  const { currentBrand } = useBranding();
  const product = resolveLandingProduct(window.location.hostname);
  if (product) return <ProductLanding product={product} />;

  if (currentBrand === "fiscalzone") {
    return <FiscalZoneLanding />;
  }

  // Lesotho uses the same FiscalStack layout but the component
  // already detects the domain and swaps ZIMRA → RSL / LEKUKA at runtime.
  return <FiscalStackLanding />;
}
