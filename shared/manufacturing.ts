import { z } from "zod";

export const bomSchema = z.object({
  productId: z.coerce.number().int().positive("Select a finished product"),
  name: z.string().trim().min(1, "Name is required").max(255),
  version: z.string().trim().min(1, "Version is required").default("1.0"),
  isActive: z.boolean().default(true),
  lines: z.array(z.object({
    componentProductId: z.coerce.number().int().positive("Select a component"),
    type: z.enum(["COMPONENT", "BY_PRODUCT", "CO_PRODUCT"]).default("COMPONENT"),
    quantity: z.coerce.number().finite().min(0.0001, "Quantity must be at least 0.0001"),
    unitOfMeasure: z.string().trim().min(1, "UOM is required"),
    scrapPercentage: z.coerce.number().finite().min(0).max(100).default(0),
  })).min(1, "At least one component is required"),
}).superRefine((bom, ctx) => {
  bom.lines.forEach((line, index) => {
    if (line.componentProductId === bom.productId) {
      ctx.addIssue({ code: "custom", path: ["lines", index, "componentProductId"], message: "A BOM cannot contain its finished product" });
    }
  });
});
