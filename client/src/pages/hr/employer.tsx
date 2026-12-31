import { isHrOnly } from "@/lib/product-scope";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  employerKeys,
  employerLabels,
  employerLines,
  resolveEmployer,
  employerSchema,
  type Employer,
} from "@shared/payroll-employer";
export function useEmployer(companyId?: number | null) {
  return useQuery<{
    employer: Employer;
    defaults?: Employer;
    overrides?: Partial<Employer>;
    canEdit: boolean;
  }>({
    queryKey: [`/api/companies/${companyId}/payroll/employer`],
    enabled: !!companyId,
    refetchOnMount: "always",
  });
}
function Header({ value }: { value: Employer }) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-white px-4 py-3 text-slate-900 break-words">
      {value.logoUrl && (
        <img
          className="max-h-16 max-w-32 object-contain"
          alt="Employer logo"
          src={value.logoUrl}
        />
      )}
      <div className="min-w-0 flex-1">
        <strong>{value.name}</strong>
        {employerLines(value).map((line, i) => (
          <div className="mt-1 text-xs text-slate-600" key={i}>
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}
export function EmployerHeader({ companyId }: { companyId?: number | null }) {
  const { data, isError } = useEmployer(companyId);
  const header = data?.employer ? (
    <Header value={data.employer} />
  ) : isError || data ? (
    <p role="alert">Employer information unavailable</p>
  ) : null;
  return isHrOnly ? <div className="hidden print:block">{header}</div> : header;
}
export function EmployerSetup({ companyId }: { companyId: number }) {
  const { data, isError } = useEmployer(companyId);
  const [draft, edit] = useState<Employer | null>(null);
  const [busy, start] = useState(false);
  const { toast } = useToast();
  if (!data)
    return (
      <p>{isError ? "Employer settings unavailable" : "Loading employer…"}</p>
    );
  const form = draft ?? resolveEmployer({}, data.overrides);
  const value = resolveEmployer(data.defaults, form);
  if (!data.canEdit)
    return (
      <>
        <Header value={data.employer} />
        <p>Ask a company administrator to change these details.</p>
      </>
    );
  async function logo(file: File) {
    start(true);
    try {
      if (
        !["image/png", "image/jpeg"].includes(file.type) ||
        file.size > 5000000
      )
        throw Error();
      const image = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 480 / image.width, 200 / image.height);
      canvas.width = Math.max(1, image.width * scale);
      canvas.height = Math.max(1, image.height * scale);
      canvas
        .getContext("2d")!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const logoUrl = canvas.toDataURL("image/png");
      if (logoUrl.length > 190000) throw Error();
      edit({ ...form, logoUrl });
    } catch {
      toast({
        title: "Choose a smaller PNG or JPEG logo (up to 5 MB)",
        variant: "destructive",
      });
    } finally {
      start(false);
    }
  }
  async function save() {
    start(true);
    try {
      const parsed = employerSchema.safeParse(form);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw Error(issue.path.join(".") + " — " + issue.message);
      }
      const url = "/api/companies/" + companyId + "/payroll/employer";
      await apiRequest("PATCH", url, parsed.data);
      await queryClient.invalidateQueries({ queryKey: [url] });
      toast({ title: "Employer details saved" });
      edit(null);
    } catch (e: any) {
      toast({
        title: "Could not save details",
        description: e.message,
        variant: "destructive",
      });
    } finally {
      start(false);
    }
  }
  const missing = (["bpNumber", "tin", "nssaEmployerNumber"] as const).filter(
    (k) => !value[k],
  );
  return (
    <section className="space-y-5">
      <div>
        <h2 className="font-semibold text-xl">Employer numbers & logo</h2>
        <p className="text-sm text-muted-foreground mt-1">
          These details apply to payroll, including reprinted payslips. Blank
          fields use the company details shown as placeholders.
        </p>
      </div>
      <Header value={value} />
      {!!missing.length && (
        <p className="text-amber-800 text-sm">
          Missing {missing.map((k) => employerLabels[k]).join(", ")}
        </p>
      )}
      <fieldset disabled={busy} className="space-y-5">
        <div className="flex items-end flex-wrap gap-2">
          <label className="text-sm font-medium">
            Company logo · PNG or JPEG
            <Input
              className="mt-1"
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void logo(f);
                e.target.value = "";
              }}
            />
          </label>
          {form.logoUrl && (
            <Button
              variant="outline"
              onClick={() => edit({ ...form, logoUrl: "" })}
            >
              Remove payroll logo
            </Button>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {employerKeys.map((k) => (
            <label key={k} className="text-sm font-medium">
              {k === "bpNumber"
                ? "Employer BP number"
                : k === "nssaEmployerNumber"
                  ? "NSSA employer registration number"
                  : employerLabels[k]}
              <Input
                className="mt-1"
                placeholder={data.defaults?.[k] || "Not set"}
                value={form[k]}
                onChange={(e) => edit({ ...form, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Enter employee BP, TIN and NSSA numbers on each employee’s statutory
          details.
        </p>
        <Button disabled={!draft} onClick={save}>
          Save employer details
        </Button>
      </fieldset>
    </section>
  );
}

export function PrintReport({
  companyId,
  title,
  columns,
  rows,
}: {
  companyId?: number | null;
  title: string;
  columns: string[];
  rows: () => unknown[][];
}) {
  const { data } = useEmployer(companyId);
  const { toast } = useToast();
  const print = async () => {
    if (!data) return;
    const win = window.open("", "_blank");
    if (!win)
      return toast({
        title: "Allow pop-ups to print the report",
        variant: "destructive",
      });
    const doc = win.document;
    doc.title = title;
    const style = doc.createElement("style");
    style.textContent =
      "@page{size:A4 landscape;margin:10mm} body{font:10pt Arial;color:#231828}h1{font-size:16pt;margin:0}h2{font-size:12pt;color:#702261}img{max-width:36mm;max-height:18mm;float:right}table{clear:both;width:100%;border-collapse:collapse;font-size:8pt;overflow-wrap:anywhere}th,td{padding:4px;text-align:left;border-bottom:1px solid #ddd}th{color:#702261}tr{break-inside:avoid}";
    doc.head.append(style);
    const e = data.employer;
    const logo = doc.createElement("img");
    if (e.logoUrl) {
      logo.src = e.logoUrl;
      doc.body.append(logo);
    }
    function text(tag: string, value: string) {
      const el = doc.createElement(tag);
      el.textContent = value;
      doc.body.append(el);
    }
    text("h1", e.name);
    employerLines(e).forEach((line) => text("p", line));
    text("h2", title);
    const table = doc.createElement("table");
    const header = table.createTHead().insertRow();
    for (const name of columns) {
      const th = doc.createElement("th");
      th.textContent = name;
      header.append(th);
    }
    const body = table.createTBody();
    for (const row of rows()) {
      const tr = body.insertRow();
      for (const cell of row) tr.insertCell().textContent = String(cell ?? "");
    }
    doc.body.append(table);
    if (e.logoUrl) await logo.decode().catch(() => null);
    win.print();
  };
  return (
    <Button variant="outline" disabled={!data} onClick={print}>
      Print / PDF
    </Button>
  );
}
