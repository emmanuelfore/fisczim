import type { ReactNode } from "react";
import { Link } from "wouter";
import { useBranding } from "@/hooks/use-branding";

export function AuthPageLayout({
  children,
  headerAction,
}: {
  children: ReactNode;
  headerAction?: ReactNode;
}) {
  const { brand } = useBranding();

  return (
    <main className="grid min-h-screen place-items-center bg-white px-5 py-10 text-fs-navy antialiased sm:px-8 sm:py-16">
      <div className="w-full max-w-[440px]">
        <div className="mb-9 flex items-center justify-between gap-4 sm:mb-12">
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
