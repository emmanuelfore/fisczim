import { BankingSettings } from "@/components/settings/banking-settings";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { usePermissions } from "@/hooks/use-permissions";
import { invoiceFieldDefinitions, type CustomFieldDefinition } from "@shared/invoice-custom-fields";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InvoicePDF } from "@/components/invoices/pdf-document";
import { useCompany } from "@/hooks/use-companies";
import { useUpdateCompany } from "@/hooks/use-companies";
import { useTaxConfig } from "@/hooks/use-tax-config";
import { useFiscalAuthority } from "@/hooks/use-fiscal-authority";
import {
  defaultInvoiceTemplateSettings,
  getStoredInvoiceTemplateSettings,
  invoiceTemplates,
  type InvoiceTemplateDesignerSettings,
  type InvoiceTemplateId,
} from "@/lib/invoice-templates";
import { getDefaultCountry } from "@/lib/country-detect";
import { cn } from "@/lib/utils";
import { Check, Loader2, Palette, Save } from "lucide-react";
import { pdf } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { standardVatRate } from "@shared/vat-rate";

export default function InvoiceTemplateDesignerPage() {
  const companyId = parseInt(localStorage.getItem("selectedCompanyId") || "0");
  const { data: company, isLoading } = useCompany(companyId);
  const { toast } = useToast();
  const { can } = usePermissions();
  const canEdit = can("settings.organization");
  const [defaults, setDefaults] = useState({
    bankName: "", accountName: "", accountNumber: "", branchCode: "",
    defaultInvoiceNotes: "", invoiceTerms: "",
  });
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  useEffect(() => {
    if (!company) return;
    setDefaults({
      bankName: company.bankName || "", accountName: company.accountName || "",
      accountNumber: company.accountNumber || "", branchCode: company.branchCode || "",
      defaultInvoiceNotes: company.defaultInvoiceNotes || "", invoiceTerms: company.invoiceTerms || "",
    });
    setCustomFields(invoiceFieldDefinitions(company.featureSettings));
  }, [company]);
  const updateCompany = useUpdateCompany(companyId);
  const { taxTypes } = useTaxConfig(companyId);
  const fa = useFiscalAuthority();
  const [settings, setSettings] = useState<InvoiceTemplateDesignerSettings>(
    defaultInvoiceTemplateSettings,
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [templateSearch, setTemplateSearch] = useState("");
  const matchingTemplates = invoiceTemplates.filter(({ name, description }) =>
    (name + " " + description).toLowerCase().includes(templateSearch.trim().toLowerCase()),
  );
  const selectedTemplate = useMemo(
    () =>
      invoiceTemplates.find(
        (template) => template.id === settings.defaultTemplateId,
      ) || invoiceTemplates[0],
    [settings.defaultTemplateId],
  );
  const accent = settings.accentColor || selectedTemplate.accent;

  useEffect(() => {
    setSettings(getStoredInvoiceTemplateSettings(companyId, company?.invoiceTemplate, company?.featureSettings));
  }, [companyId, company?.invoiceTemplate, company?.featureSettings]);

  const updateSettings = (patch: Partial<InvoiceTemplateDesignerSettings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  };

  const saveSettings = async () => {
    if (!company || !canEdit || updateCompany.isPending) return;
    if (customFields.some(field => !field.label.trim())) {
      toast({ title: "Enter a label for each custom field", variant: "destructive" });
      return;
    }
    try {
      await updateCompany.mutateAsync({
        ...defaults,
        invoiceTemplate: settings.defaultTemplateId,
        primaryColor: accent,
        featureSettings: {
          ...(company.featureSettings || {}),
          // Kept with the company, so every login prints the same design.
          invoiceDesign: { ...settings, accentColor: accent },
          invoiceCustomFields: customFields.map(field => ({ ...field, label: field.label.trim() })),
        },
      });
      localStorage.setItem(`invoice_template_designer_${companyId}`, JSON.stringify(settings));
      toast({ title: "Invoice template settings saved" });
    } catch (error) {
      toast({ title: "Could not save invoice template settings",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive" });
    }
  };

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    async function renderPreview() {
      setPreviewLoading(true);
      const sampleQr = await QRCode.toDataURL(
        fa?.verifyUrl || "https://sample.example.com/qr",
      );
      const sampleCompany = {
        ...(company || {}),
        ...defaults,
        id: companyId,
        name: company?.name || "Your Company",
        logoUrl: company?.logoUrl || new URL("/fiscalstack-full-logo.png", window.location.origin).href,
        tradingName: company?.tradingName || company?.name || "Your Company",
        address: company?.address || "12 Samora Machel Avenue",
        city: company?.city || "Harare",
        country: company?.country || getDefaultCountry(),
        tin: company?.tin || "1234567890",
        vatNumber: company?.vatNumber || "VAT000000",
        vatRegistered: company?.vatRegistered ?? true,
        fdmsDeviceId: company?.fdmsDeviceId || "FDMS-001",
        fdmsDeviceSerialNo: company?.fdmsDeviceSerialNo || "SERIAL-001",
        primaryColor: accent,
        invoiceTemplate: settings.defaultTemplateId,
        bankName: defaults.bankName,
        accountName: defaults.accountName,
        accountNumber: defaults.accountNumber,
        branchCode: defaults.branchCode,
        qrUrl: company?.qrUrl || fa?.verifyUrl || "",
      };
      const sampleInvoice = {
        id: 0,
        companyId,
        invoiceNumber: "INV-000245",
        issueDate: new Date("2026-05-24").toISOString(),
        dueDate: new Date("2026-06-23").toISOString(),
        status: "issued",
        fiscalCode: "SAMPLE-FISCAL-CODE",
        qrCodeData: "SAMPLE-QR-DATA-1234567890ABCDEF",
        fiscalDayNo: 12,
        receiptCounter: 245,
        receiptGlobalNo: 2450,
        currency: "USD",
        paymentMethod: "CASH",
        transactionType: "FiscalInvoice",
        taxInclusive: false,
        subtotal: "652.17",
        taxAmount: "97.83",
        total: "750.00",
        notes: defaults.defaultInvoiceNotes,
        customFields: customFields.filter(field => field.label.trim()).map(field => ({ ...field, value: "Sample value" })),
        poNumber: "PO-2026-118",
        invoiceTemplate: settings.defaultTemplateId,
        items: [
          {
            description: "Consulting services",
            quantity: "1",
            unitPrice: "250.00",
            taxRate: String(standardVatRate(company, taxTypes.data)),
            lineTotal: "250.00",
            product: { hsCode: "9983" },
          },
          {
            description: "Software licence",
            quantity: "1",
            unitPrice: "250.00",
            taxRate: String(standardVatRate(company, taxTypes.data)),
            lineTotal: "250.00",
            product: { hsCode: "8523" },
          },
          {
            description: "Implementation support",
            quantity: "1",
            unitPrice: "250.00",
            taxRate: String(standardVatRate(company, taxTypes.data)),
            lineTotal: "250.00",
            product: { hsCode: "9983" },
          },
        ],
      };
      const sampleCustomer = {
        name: "Acme Trading Pvt Ltd",
        address: "45 Enterprise Road",
        city: "Harare",
        country: getDefaultCountry(),
        tin: "1098765432",
        vatNumber: "VAT987654",
        email: "accounts@acme.co.zw",
        phone: "+263 77 000 0000",
      };

      const blob = await pdf(
        <InvoicePDF
          invoice={sampleInvoice}
          company={sampleCompany}
          customer={sampleCustomer}
          qrCodeUrl={sampleQr}
          taxTypes={taxTypes.data}
          templateSettings={settings}
        />,
      ).toBlob();

      if (cancelled) return;
      objectUrl = URL.createObjectURL(blob);
      setPreviewUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return objectUrl;
      });
      setPreviewLoading(false);
    }

    renderPreview().catch(() => {
      if (!cancelled) setPreviewLoading(false);
    });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [company, companyId, accent, settings, taxTypes.data, defaults, customFields]);

  return (
    <Layout>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Invoice Template Settings</h1>
          <p className="text-sm text-slate-500">Manage invoice appearance, default banking details, notes, terms, and custom fields.</p>
        </div>
        <Button onClick={saveSettings} disabled={!company || isLoading || !canEdit || updateCompany.isPending}>
          {updateCompany.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Save Invoice Template Settings
        </Button>
      </div>
      <Tabs defaultValue={new URLSearchParams(window.location.search).get("tab") === "appearance" ? "appearance" : "defaults"}>
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="defaults">Defaults &amp; Custom Fields</TabsTrigger>
          <TabsTrigger value="appearance">Appearance &amp; Preview</TabsTrigger>
        </TabsList>
        <TabsContent value="defaults">
          <fieldset disabled={!company || !canEdit || updateCompany.isPending} className="space-y-6">
            <BankingSettings formData={defaults} setFormData={setDefaults} />
            <section className="max-w-3xl rounded-xl border bg-white p-6 space-y-4">
              <h2 className="text-lg font-semibold">Custom Fields</h2>
              <p className="text-sm text-slate-500">Add up to 12 fields to new invoices. Enter their values when creating an invoice; completed fields appear on the PDF.</p>
              {customFields.map((field, index) => (
                <div key={field.key} className="flex items-end gap-3">
                  <div className="flex-1 space-y-2">
                    <Label htmlFor={`field-label-${field.key}`}>Field {index + 1} label</Label>
                    <Input id={`field-label-${field.key}`} value={field.label} maxLength={60}
                      onChange={event => setCustomFields(current => current.map(item => item.key === field.key ? { ...item, label: event.target.value } : item))} />
                  </div>
                  <Button variant="outline" type="button" aria-label={`Remove ${field.label || "field " + (index + 1)}`}
                    onClick={() => setCustomFields(current => current.filter(item => item.key !== field.key))}>Remove</Button>
                </div>
              ))}
              <Button variant="outline" type="button" disabled={customFields.length >= 12}
                onClick={() => setCustomFields(current => [...current, { key: `field_${crypto.randomUUID().replaceAll("-", "")}`, label: "" }])}>Add Custom Field</Button>
            </section>
          </fieldset>
        </TabsContent>
        <TabsContent value="appearance">
      <div className="mx-auto flex flex-col lg:flex-row max-w-[1560px] gap-4 items-start">
        <aside className="w-full lg:w-[330px] shrink-0 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <Palette className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-950">
                  Template Designer
                </h2>
                <p className=" text-slate-500">
                  Choose a default look and tune the invoice details.
                </p>
              </div>
            </div>

          <div className="mb-4 grid min-w-0 grid-cols-1 gap-2">
            <Label htmlFor="find-template">Invoice template</Label>
            <p className="text-sm text-slate-600" aria-live="polite">{selectedTemplate.name}</p>
            <Input id="find-template" type="search" aria-label="Search invoice templates" placeholder="Search invoice templates" value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} />
            {matchingTemplates.length === 0 && <p role="status" className="text-sm text-slate-600">No matching templates</p>}
            <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto p-1">
            {matchingTemplates.map((template) => (
              <button
                key={template.id}
                aria-pressed={settings.defaultTemplateId === template.id}
                type="button"
                onClick={() =>
                  updateSettings({ defaultTemplateId: template.id })
                }
                className={cn(
                  "flex items-center gap-3 rounded-xl border bg-white p-3 text-left shadow-sm transition hover:border-slate-300",
                  settings.defaultTemplateId === template.id
                    ? "border-slate-950 ring-2 ring-slate-950/5"
                    : "border-slate-200",
                )}
              >
                <span
                  className="h-9 w-9 rounded-lg border"
                  style={{
                    background: template.secondary,
                    borderColor: template.border,
                  }}
                >
                  <span
                    className="block h-2 rounded-t-lg"
                    style={{ background: template.accent }}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block  font-bold text-slate-900">
                    {template.name}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    {template.description}
                  </span>
                </span>
                {settings.defaultTemplateId === template.id && (
                  <Check className="h-4 w-4 text-emerald-600" />
                )}
              </button>
            ))}
            </div>
          </div>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Accent color</Label>
                <div className="flex gap-2">
                  <Input
                    type="color"
                    value={accent}
                    onChange={(event) =>
                      updateSettings({ accentColor: event.target.value })
                    }
                    className="h-11 w-16 p-1"
                  />
                  <Input
                    value={accent}
                    onChange={(event) =>
                      updateSettings({ accentColor: event.target.value })
                    }
                    className="h-11 font-mono"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Logo placement</Label>
                <Select
                  value={settings.logoPlacement}
                  onValueChange={(
                    value: InvoiceTemplateDesignerSettings["logoPlacement"],
                  ) => updateSettings({ logoPlacement: value })}
                >
                  <SelectTrigger className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="left">Left</SelectItem>
                    <SelectItem value="center">Center</SelectItem>
                    <SelectItem value="right">Right</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>QR code placement</Label>
                <Select
                  value={settings.qrPlacement}
                  onValueChange={(
                    value: InvoiceTemplateDesignerSettings["qrPlacement"],
                  ) => updateSettings({ qrPlacement: value })}
                >
                  <SelectTrigger className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="header-right">Header right</SelectItem>
                    <SelectItem value="header-center">Header center</SelectItem>
                    <SelectItem value="footer">
                      Footer verification block
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Density</Label>
                <Select
                  value={settings.density}
                  onValueChange={(
                    value: InvoiceTemplateDesignerSettings["density"],
                  ) => updateSettings({ density: value })}
                >
                  <SelectTrigger className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="comfortable">Comfortable</SelectItem>
                    <SelectItem value="compact">Compact</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/50 p-3">
                <div className="space-y-0.5">
                  <Label className="text-sm font-semibold">Partnership Mode</Label>
                  <p className="text-xs text-slate-500">Preview partnership layout & co-branding.</p>
                </div>
                <Switch
                  checked={settings.showPartnership || false}
                  onCheckedChange={(checked) =>
                    updateSettings({ showPartnership: checked })
                  }
                />
              </div>

              {settings.showPartnership && (
                <div className="space-y-2">
                  <Label>Partner logo placement</Label>
                  <Select
                    value={settings.partnerLogoPlacement || "side_by_side"}
                    onValueChange={(value) =>
                      updateSettings({
                        partnerLogoPlacement: value as InvoiceTemplateDesignerSettings["partnerLogoPlacement"],
                      })
                    }
                  >
                    <SelectTrigger className="h-11">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="side_by_side">Side by side</SelectItem>
                      <SelectItem value="primary_secondary">Primary + secondary</SelectItem>
                      <SelectItem value="stacked">Stacked</SelectItem>
                      <SelectItem value="right_header">Right header</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <Button
                className="h-11 w-full gap-2 bg-slate-950 text-white hover:bg-slate-800"
                onClick={saveSettings}
                disabled={!company || !canEdit || updateCompany.isPending}
              >
                <Save className="h-4 w-4" /> Save Invoice Template Settings
              </Button>
            </div>
          </div>

        </aside>

        <main className="w-full flex-1 min-w-0 rounded-2xl border border-slate-200 bg-slate-100 p-3 shadow-sm lg:sticky lg:top-4">
          <div className="flex h-[calc(100vh-180px)] min-h-[580px] max-h-[980px] w-full items-center justify-center overflow-hidden rounded-xl bg-slate-200/70 p-2 sm:p-3">
            {previewLoading || !previewUrl ? (
              <div className="flex h-full items-center justify-center gap-2 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin" /> Rendering exact PDF
                preview...
              </div>
            ) : (
              <div className="h-full w-full max-w-[794px] overflow-hidden rounded-sm bg-white shadow-[0_18px_45px_rgba(15,23,42,0.18)] ring-1 ring-slate-200">
                <iframe
                  src={`${previewUrl}#toolbar=0&navpanes=0&view=Fit`}
                  title="Invoice template PDF preview"
                  className="h-full w-full border-0 bg-white"
                />
              </div>
            )}
          </div>
        </main>
      </div>
        </TabsContent>
      </Tabs>
    </Layout>
  );
}
