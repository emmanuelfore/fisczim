import ProductAuth from "./auth/ProductAuth";
import { resolveLandingProduct } from "@/lib/product-landing";
import { useBranding } from "@/hooks/use-branding";
import FiscalStackAuth from "./auth/FiscalStackAuth";
import FiscalZoneAuth from "./auth/FiscalZoneAuth";
import { FestiveLights, FestiveSnow } from "@/components/festive";

export default function AuthPage() {
  const { currentBrand } = useBranding();
  // FiscalStack's own sign-in sits in a full Christmas scene, which brings its own snow.
  const hasOwnBackground = currentBrand === "fiscalzone" || !!resolveLandingProduct(window.location.hostname);
  return (
    <>
      <AuthScreen />
      {hasOwnBackground && <FestiveSnow className="fixed z-40" count={24} tone="blue" />}
      <FestiveLights className="fixed z-40" />
    </>
  );
}

function AuthScreen() {
  const { currentBrand } = useBranding();
  const product = resolveLandingProduct(window.location.hostname);
  if (product) return <ProductAuth product={product} />;

  if (currentBrand === "fiscalzone") {
    return <FiscalZoneAuth />;
  }

  return <FiscalStackAuth />;
}
