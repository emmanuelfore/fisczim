import { useEffect, useState } from "react";
import { useActiveCompany } from "@/hooks/use-active-company";
import { useUpdateCompany } from "@/hooks/use-companies";
import { usePermissions } from "@/hooks/use-permissions";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PayrollEmailSetup() {
  const { activeCompany } = useActiveCompany();
  const { can } = usePermissions();
  const { toast } = useToast();
  const update = useUpdateCompany(activeCompany?.id ?? 0);
  const [senderName, setSenderName] = useState("");
  const [senderEmail, setSenderEmail] = useState("");
  const [apiKey, setApiKey] = useState("");
  const existing = activeCompany?.emailSettings as any;
  useEffect(() => { setSenderName(existing?.fromName ?? activeCompany?.name ?? ""); setSenderEmail(existing?.fromEmail ?? ""); setApiKey(""); }, [activeCompany?.id, existing?.fromName, existing?.fromEmail]);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await update.mutateAsync({ emailSettings: { ...existing, provider: "resend", fromName: senderName.trim(), fromEmail: senderEmail.trim(), ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) } } as any);
      setApiKey("");
      toast({ title: "Payroll email settings saved" });
    } catch (error: any) { toast({ title: "Could not save email settings", description: error.message, variant: "destructive" }); }
  };
  return <div className="max-w-3xl space-y-5"><div><h2 className="text-2xl font-bold">Payslip email</h2><p className="text-sm text-muted-foreground">Configure the sender used when payroll emails payslips to employees.</p></div>
    <Card><CardHeader><CardTitle>Sender configuration</CardTitle><CardDescription>Use a verified sending domain with Resend. The API key is kept out of the form after saving.</CardDescription></CardHeader><CardContent>
      <form onSubmit={save} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="payroll-sender-name">Sender name</Label><Input id="payroll-sender-name" value={senderName} onChange={e => setSenderName(e.target.value)} required disabled={!can("settings.organization")} /></div><div className="space-y-2"><Label htmlFor="payroll-sender-email">Sender email</Label><Input id="payroll-sender-email" type="email" value={senderEmail} onChange={e => setSenderEmail(e.target.value)} required disabled={!can("settings.organization")} /></div></div>
      <div className="space-y-2"><Label htmlFor="payroll-email-key">Resend API key</Label><Input id="payroll-email-key" type="password" autoComplete="new-password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={existing?.apiKey ? "Configured — leave blank to keep current key" : "Enter your Resend API key"} disabled={!can("settings.organization")} /><p className="text-xs text-muted-foreground">A blank field keeps the current key. Verify the sender domain in Resend before emailing employees.</p></div>
      <Button type="submit" disabled={!activeCompany || !can("settings.organization") || update.isPending}>{update.isPending ? "Saving…" : "Save email settings"}</Button></form>
    </CardContent></Card>
  </div>;
}
