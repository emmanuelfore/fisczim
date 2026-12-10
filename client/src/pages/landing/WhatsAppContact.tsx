import { MessageCircle } from "lucide-react";
import { useBranding } from "@/hooks/use-branding";

const whatsappNumber = "263790631752";

export function getWhatsAppUrl(brandName: string) {
  const message = `Hi ${brandName}! I'd like to learn more about your products.`;
  return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
}

export function WhatsAppContact() {
  const { brand } = useBranding();
  return (
    <a
      href={getWhatsAppUrl(brand.name)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chat with ${brand.name} on WhatsApp (opens in a new tab)`}
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 inline-flex h-12 min-w-12 items-center justify-center gap-2 rounded-full bg-[#087b55] px-3 text-sm font-bold text-white shadow-lg shadow-emerald-950/20 transition-colors hover:bg-[#076345] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700 sm:bottom-6 sm:right-6 sm:px-4"
    >
      <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="hidden sm:inline">Chat on WhatsApp</span>
    </a>
  );
}
