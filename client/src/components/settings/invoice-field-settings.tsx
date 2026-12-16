import { useState } from "react";
import { invoiceFieldDefinitions } from "@shared/invoice-custom-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
export function InvoiceFieldSettings({ formData, setFormData }: { formData: any; setFormData: (data: any) => void }) {
  const [label, setLabel] = useState("");
  const fields = invoiceFieldDefinitions(formData.featureSettings);
  const save = (invoiceCustomFields: typeof fields) => setFormData({ ...formData, featureSettings: { ...formData.featureSettings, invoiceCustomFields } });
  return <Card><CardHeader><CardTitle>Custom invoice fields</CardTitle><CardDescription>Fields for this company only. Values appear alongside Device ID on invoices and can be saved on customers. Save Changes to apply.</CardDescription></CardHeader>
    <CardContent className="space-y-3">{fields.map(field => <div key={field.key} className="flex items-center justify-between gap-2"><span>{field.label}</span><Button type="button" variant="ghost" onClick={() => save(fields.filter(f => f.key !== field.key))}>Remove</Button></div>)}
      <div className="flex gap-2"><Input aria-label="Custom field label" placeholder="e.g. Vehicle Number" maxLength={60} value={label} onChange={e => setLabel(e.target.value)} /><Button type="button" disabled={!label.trim() || fields.length >= 12} onClick={() => {
        const base = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
        const key = /^[a-z]/.test(base) ? base : "field_" + base;
        if (fields.some(f => f.key === key)) return;
        save([...fields, { key, label: label.trim() }]); setLabel("");
      }}>Add field</Button></div>
    </CardContent></Card>;
}
