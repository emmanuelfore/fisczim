import { invoiceFieldDefinitions, type CustomFieldValue } from "@shared/invoice-custom-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function InvoiceCustomFields({ settings, values = [], onChange }: {
  settings: unknown; values?: CustomFieldValue[] | null; onChange: (values: CustomFieldValue[]) => void;
}) {
  return <>{invoiceFieldDefinitions(settings).map(field => <div className="space-y-2" key={field.key}>
    <Label htmlFor={`custom-${field.key}`}>{field.label}</Label>
    <Input id={`custom-${field.key}`} maxLength={200} value={values?.find(v => v.key === field.key)?.value || ""}
      onChange={event => onChange([...(values || []).filter(v => v.key !== field.key), { ...field, value: event.target.value }])} />
  </div>)}</>;
}
