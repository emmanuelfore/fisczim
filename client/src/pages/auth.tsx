import ProductAuth from "./auth/ProductAuth";
import { resolveLandingProduct } from "@/lib/product-landing";
import { useBranding } from "@/hooks/use-branding";
import FiscalStackAuth from "./auth/FiscalStackAuth";
import FiscalZoneAuth from "./auth/FiscalZoneAuth";
import { FestiveLights, FestiveSnow } from "@/components/festive";

export default function AuthPage() {
  return (
    <>
      <AuthScreen />
      <FestiveSnow />
      <FestiveLights id="festive-lights-auth" className="fixed z-40" />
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
