import { useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

type CreditSale = { id: number; invoiceNumber: string; customerName: string; currency: string; balance: string };
export function PosCreditCollections({ companyId, open, onOpenChange }: { companyId: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [search, setSearch] = useState("");
  const [sales, setSales] = useState<CreditSale[]>([]);
  const [selected, setSelected] = useState<CreditSale | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("CASH");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef<{ invoiceId: number; amount: string; paymentMethod: string; requestId: string } | null>(null);
  const lock = useRef(false);
  const lookup = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage(""); setSelected(null);
    try {
      const res = await apiFetch(`/api/companies/${companyId}/pos/credit-sales?search=${encodeURIComponent(search)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setSales(data);
      if (!data.length) setMessage("No outstanding credit sales found.");
    } catch (e: any) { setSales([]); setMessage(e.message || "Connect to the internet and try again."); }
    finally { lock.current = false; setBusy(false); }
  };
  const collect = async () => {
    if (!selected || lock.current) return;
    if (!pending.current && (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > Number(selected.balance))) {
      setMessage("Enter an amount greater than zero and no more than the balance."); return;
    }
    pending.current ||= { invoiceId: selected.id, amount, paymentMethod: method, requestId: crypto.randomUUID() };
    lock.current = true; setBusy(true); setMessage("");
    try {
      const payment = pending.current;
      const res = await apiFetch(`/api/invoices/${payment.invoiceId}/pos-collection`, { method: "POST", body: JSON.stringify(payment) });
      const data = await res.json();
      if (!res.ok) { if (res.status >= 400 && res.status < 500) pending.current = null; throw new Error(data.message); }
      setMessage(`Payment #${data.payment.id} recorded: ${selected.currency} ${data.payment.amount}. Remaining balance: ${selected.currency} ${data.balance}.`);
      setSales(rows => rows.map(row => row.id === selected.id ? { ...row, balance: data.balance } : row).filter(row => Number(row.balance) > 0));
      pending.current = null; setSelected(null); setAmount("");
    } catch (e: any) { setMessage(e.message || "Connection lost. Retry to confirm this payment safely."); }
    finally { lock.current = false; setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={value => { if (!busy) onOpenChange(value); }}>
    <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Collect credit payment</DialogTitle><DialogDescription>Find a customer or invoice. Collect all or part of the balance in the invoice currency. An open shift and internet connection are required.</DialogDescription></DialogHeader>
      <div className="flex gap-2"><Input aria-label="Customer or invoice" placeholder="Customer name or invoice number" value={search} disabled={busy || !!pending.current} onChange={e => setSearch(e.target.value)} /><Button disabled={busy || !!pending.current} onClick={lookup}>Search</Button></div>
      {message && <p role="status" className="text-sm">{message}</p>}
      <div className="space-y-2 max-h-56 overflow-y-auto">{sales.map(sale => <Button key={sale.id} variant={selected?.id === sale.id ? "default" : "outline"} className="w-full h-auto text-left justify-between whitespace-normal" disabled={busy || !!pending.current} onClick={() => { setSelected(sale); setAmount(Number(sale.balance).toFixed(2)); setMessage(""); }}><span>{sale.customerName}<br />{sale.invoiceNumber}</span><span>{sale.currency} {Number(sale.balance).toFixed(2)}</span></Button>)}</div>
      {selected && <div className="space-y-3">
        <p className="text-sm">Paying {selected.invoiceNumber} · {selected.customerName}</p>
        <label className="block text-sm">Amount ({selected.currency})<Input type="number" min="0.01" step="0.01" max={selected.balance} value={amount} disabled={busy || !!pending.current} onChange={e => setAmount(e.target.value)} /></label>
        <label className="block text-sm">Payment method<select className="block border rounded p-2 w-full" value={method} disabled={busy || !!pending.current} onChange={e => setMethod(e.target.value)}>{["CASH", "CARD", "ECOCASH", "TRANSFER"].map(m => <option key={m}>{m}</option>)}</select></label>
        <Button className="w-full" disabled={busy} onClick={collect}>{busy ? "Please wait…" : pending.current ? "Retry payment confirmation" : "Record payment"}</Button>
      </div>}
      <p className="text-xs text-muted-foreground">Showing up to 100 invoices. Search to narrow the results.</p>
    </DialogContent>
  </Dialog>;
}
