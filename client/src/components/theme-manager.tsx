import { useEffect } from "react";
import { useActiveCompany } from "@/hooks/use-active-company";
import { applyTheme } from "@/lib/utils";
import { brand, currentBrand } from "@/lib/branding";

export function ThemeManager() {
  const { activeCompany } = useActiveCompany();

  useEffect(() => {
    const root = document.documentElement;
    if (currentBrand !== "fiscalzone") {
      root.classList.add("fiscalstack-theme");
      return () => root.classList.remove("fiscalstack-theme");
    }
    applyTheme(activeCompany?.primaryColor || brand.primaryColorHex);
  }, [activeCompany?.primaryColor]);

  return null;
}
