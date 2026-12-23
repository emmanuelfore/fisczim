import type { ReactNode } from "react";
import { Link } from "wouter";
import { useBranding } from "@/hooks/use-branding";
import { FestiveHolly, FestiveScene } from "@/components/festive";
import { useFestiveSeason } from "@/lib/festive";
import { cn } from "@/lib/utils";

export function AuthPageLayout({
  children,
  headerAction,
}: {
  children: ReactNode;
  headerAction?: ReactNode;
}) {
  const { brand } = useBranding();
  const isFestive = useFestiveSeason();

  return (
    <main className={cn(
      "grid min-h-screen place-items-center px-5 text-fs-navy antialiased sm:px-8",
      isFestive ? "relative isolate pb-10 pt-16 sm:pb-14 sm:pt-20" : "bg-white py-10 sm:py-16",
    )}>
      <FestiveScene className="fixed -z-10" />
      <div className={cn(
        "w-full",
        isFestive ? "relative max-w-[504px] rounded-3xl bg-white p-6 shadow-2xl sm:p-8" : "max-w-[440px]",
      )}>
        <FestiveHolly className="absolute -right-4 -top-5 h-12 w-[4.5rem] rotate-12" />
        <FestiveHolly className="absolute -left-4 -top-5 h-12 w-[4.5rem] -rotate-12" />
        <div className={cn("flex items-center justify-between gap-4", isFestive ? "mb-7" : "mb-9 sm:mb-12")}>
          <Link href="/" className="inline-flex rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fs-cobalt">
            <img src={brand.loadingLogo || brand.logo} alt={brand.name} className="h-8 w-auto max-w-[60vw] object-contain sm:h-9" />
          </Link>
          {headerAction}
        </div>
        {children}
        <Link href="/" className="mt-8 inline-flex text-sm font-semibold text-fs-cobalt hover:underline">
          ← Back to {brand.name}
        </Link>
      </div>
    </main>
  );
}
