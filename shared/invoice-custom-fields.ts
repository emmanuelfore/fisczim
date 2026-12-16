import { z } from "zod";

export const customFieldValuesSchema = z.array(z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,49}$/),
  label: z.string().trim().min(1).max(60),
  value: z.string().trim().max(200),
})).max(12);
export type CustomFieldValue = z.infer<typeof customFieldValuesSchema>[number];
export type CustomFieldDefinition = { key: string; label: string };

export function invoiceFieldDefinitions(settings: unknown): CustomFieldDefinition[] {
  const fields = (settings as any)?.invoiceCustomFields;
  if (!Array.isArray(fields)) return [];
  const seen = new Set<string>();
  return fields.slice(0, 12).flatMap(field => {
    if (!field || typeof field.key !== "string" || !/^[a-z][a-z0-9_]{0,49}$/.test(field.key) ||
        typeof field.label !== "string" || !field.label.trim() || seen.has(field.key)) return [];
    seen.add(field.key);
    return [{ key: field.key, label: field.label.trim().slice(0, 60) }];
  });
}

// Definitions come from the owning company, never from submitted labels.
export function normalizeCustomFields(settings: unknown, input: unknown): CustomFieldValue[] {
  const values = customFieldValuesSchema.parse(input ?? []);
  const definitions = invoiceFieldDefinitions(settings);
  if (values.some(value => !definitions.some(field => field.key === value.key))) {
    throw new Error("Custom field is not configured for this company");
  }
  if (new Set(values.map(value => value.key)).size !== values.length) throw new Error("Duplicate custom field");
  return definitions.flatMap(field => {
    const value = values.find(value => value.key === field.key)?.value.trim();
    return value ? [{ ...field, value }] : [];
  });
}
