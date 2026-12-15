import React, { useRef, useState } from "react";
import { Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { apiFetch } from "../lib/api";
import { useTheme } from "./PremiumColors";

type Sale = { id: number; invoiceNumber: string; customerName: string; currency: string; balance: string };
export function CreditCollectionsModal({ companyId, visible, onClose }: { companyId: number; visible: boolean; onClose: () => void }) {
  const { theme: C } = useTheme();
  const [search, setSearch] = useState("");
  const [sales, setSales] = useState<Sale[]>([]);
  const [selected, setSelected] = useState<Sale | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("CASH");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const pending = useRef<{ invoiceId: number; amount: string; paymentMethod: string; requestId: string } | null>(null);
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
    pending.current ||= { invoiceId: selected.id, amount, paymentMethod: method, requestId: `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    lock.current = true; setBusy(true); setMessage("");
    try {
      const payload = pending.current;
      const res = await apiFetch(`/api/invoices/${payload.invoiceId}/pos-collection`, { method: "POST", body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) { if (res.status >= 400 && res.status < 500) pending.current = null; throw new Error(data.message); }
      setMessage(`Payment #${data.payment.id} recorded: ${selected.currency} ${data.payment.amount}. Remaining: ${selected.currency} ${data.balance}.`);
      setSales(rows => rows.map(row => row.id === selected.id ? { ...row, balance: data.balance } : row).filter(row => Number(row.balance) > 0));
      pending.current = null; setSelected(null); setAmount("");
    } catch (e: any) { setMessage(e.message || "Connection lost. Retry to confirm this payment safely."); }
    finally { lock.current = false; setBusy(false); }
  };
  const button = { padding: 14, borderRadius: 12, backgroundColor: C.bg.hover, marginVertical: 5 };
  return <Modal visible={visible} animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, paddingTop: 55, paddingBottom: 50, backgroundColor: C.bg.base, flexGrow: 1 }}>
      <Text style={{ color: C.text.primary, fontSize: 22, fontWeight: "800" }}>Collect credit payment</Text>
      <Text style={{ color: C.text.secondary, marginVertical: 12 }}>Search by customer or invoice. Partial payments are allowed. Use the invoice currency. Requires internet and an open POS shift.</Text>
      <TextInput accessibilityLabel="Customer or invoice" placeholder="Customer or invoice number" placeholderTextColor={C.text.secondary} value={search} editable={!busy && !pending.current} onChangeText={setSearch} style={{ ...button, color: C.text.primary }} />
      <TouchableOpacity style={button} disabled={busy || !!pending.current} onPress={lookup}><Text style={{ color: C.amber.primary }}>Search</Text></TouchableOpacity>
      {!!message && <Text accessibilityRole="alert" style={{ color: C.text.primary, marginVertical: 12 }}>{message}</Text>}
      {sales.map(sale => <TouchableOpacity key={sale.id} disabled={busy || !!pending.current} style={{ ...button, borderWidth: 1, borderColor: selected?.id === sale.id ? C.amber.primary : C.border.default }} onPress={() => { setSelected(sale); setAmount(Number(sale.balance).toFixed(2)); setMessage(""); }}>
        <Text style={{ color: C.text.primary }}>{sale.customerName} · {sale.invoiceNumber}</Text><Text style={{ color: C.amber.primary }}>{sale.currency} {Number(sale.balance).toFixed(2)}</Text>
      </TouchableOpacity>)}
      {selected && <View>
        <Text style={{ color: C.text.primary, marginTop: 15 }}>Payment for {selected.invoiceNumber} ({selected.currency})</Text>
        <TextInput accessibilityLabel="Payment amount" keyboardType="decimal-pad" value={amount} editable={!busy && !pending.current} onChangeText={setAmount} style={{ ...button, color: C.text.primary }} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{["CASH", "CARD", "ECOCASH", "TRANSFER"].map(m => <TouchableOpacity key={m} disabled={busy || !!pending.current} onPress={() => setMethod(m)} style={button}><Text style={{ color: method === m ? C.amber.primary : C.text.secondary }}>{m}</Text></TouchableOpacity>)}</View>
        <TouchableOpacity style={button} disabled={busy} onPress={collect}><Text style={{ color: C.amber.primary, fontWeight: "800" }}>{busy ? "Please wait…" : pending.current ? "Retry payment confirmation" : "Record payment"}</Text></TouchableOpacity>
      </View>}
      <Text style={{ color: C.text.secondary, marginTop: 15 }}>Showing up to 100 invoices. Search to narrow the results.</Text>
      <TouchableOpacity style={button} disabled={busy} onPress={onClose}><Text style={{ color: C.text.primary }}>Close</Text></TouchableOpacity>
    </ScrollView>
  </Modal>;
}
