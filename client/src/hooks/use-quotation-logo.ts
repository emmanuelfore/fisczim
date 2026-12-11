import { useQuery } from "@tanstack/react-query";
import { resolveMediaUrl } from "@/lib/media";

export function useQuotationLogo(logoUrl: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["quotation-pdf-logo", logoUrl],
    enabled: enabled && Boolean(logoUrl),
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(resolveMediaUrl(logoUrl), { signal });
      if (!response.ok) throw new Error("Could not load the company logo");

      // The PDF renderer accepts PNG and JPEG. Decode the uploaded asset in
      // the browser so SVG and WebP logos work in the PDF as well.
      const src = URL.createObjectURL(await response.blob());
      try {
        const image = new Image();
        image.src = src;
        await image.decode();
        const scale = Math.min(1, 768 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Could not format the company logo");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
      } finally {
        URL.revokeObjectURL(src);
      }
    },
  });
}
