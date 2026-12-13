import React, { useEffect, useState } from "react";
import { ScrollView, Switch, Text, TouchableOpacity, View } from "react-native";
import { CalendarDays, ChevronLeft, Package, Printer, Receipt, ToggleLeft, ToggleRight } from "lucide-react-native";
import { useTheme, hexAlpha } from "../ui/PremiumColors";
import { PrinterSettingsModal } from "../ui/PrinterSettingsModal";
import { usePrinter } from "../hooks/usePrinter";
import {
  getBlockOutOfStock, getFiscalizationEnabled, getShowSaleDateOnPos, getShowStockOnPos,
  getAllowPriceEditOnPos, setAllowPriceEditOnPos,
  setBlockOutOfStock, setFiscalizationEnabled, setShowSaleDateOnPos, setShowStockOnPos,
} from "../lib/storage";

export function POSSettingsScreen({ companyId, onOpenDrawer, onBack }: { companyId: number; onOpenDrawer: () => void; onBack: () => void }) {
  const { theme: C } = useTheme();
  const { config: printerConfig } = usePrinter();
  const [printerOpen, setPrinterOpen] = useState(false);
  const [fiscalization, setFiscalization] = useState(true);
  const [stock, setStock] = useState(true);
  const [blockStock, setBlockStock] = useState(false);
  const [saleDate, setSaleDate] = useState(true);
  const [priceEdit, setPriceEdit] = useState(true);

  useEffect(() => {
    Promise.all([getFiscalizationEnabled(companyId), getShowStockOnPos(companyId), getBlockOutOfStock(companyId), getShowSaleDateOnPos(companyId), getAllowPriceEditOnPos(companyId)])
      .then(([f, s, b, d, p]) => { setFiscalization(f); setStock(s); setBlockStock(b); setSaleDate(d); setPriceEdit(p); }).catch(() => {});
  }, [companyId]);

  const row = (icon: React.ReactNode, title: string, description: string, value: boolean, change: (v: boolean) => void) => (
    <View style={{ flexDirection: "row", alignItems: "center", padding: 15, borderRadius: 16, backgroundColor: C.bg.hover, marginBottom: 10 }}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: value ? hexAlpha(C.amber.primary, 0.14) : C.bg.card, alignItems: "center", justifyContent: "center", marginRight: 13 }}>{icon}</View>
      <View style={{ flex: 1, marginRight: 10 }}><Text style={{ color: C.text.primary, fontSize: 14, fontWeight: "800" }}>{title}</Text><Text style={{ color: C.text.secondary, fontSize: 11, marginTop: 3 }}>{description}</Text></View>
      <Switch value={value} onValueChange={change} trackColor={{ false: C.border.default, true: hexAlpha(C.amber.primary, 0.45) }} thumbColor={value ? C.amber.primary : C.text.secondary} />
    </View>
  );

  return <View style={{ flex: 1, backgroundColor: C.bg.base }}>
    <View style={{ padding: 18, paddingTop: 24, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: C.border.default }}>
      <TouchableOpacity onPress={onBack} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.bg.hover, alignItems: "center", justifyContent: "center", marginRight: 12 }}><ChevronLeft size={20} color={C.text.primary} /></TouchableOpacity>
      <View style={{ flex: 1 }}><Text style={{ color: C.text.primary, fontSize: 23, fontWeight: "900" }}>POS Settings</Text><Text style={{ color: C.text.secondary, fontSize: 12, marginTop: 2 }}>Configure checkout and sales behaviour</Text></View>
      <TouchableOpacity onPress={onOpenDrawer}><Receipt size={22} color={C.amber.primary} /></TouchableOpacity>
    </View>
    <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
      <Text style={{ color: C.text.secondary, fontSize: 11, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase", marginBottom: 10 }}>Sales</Text>
      {row(<ToggleRight size={20} color={C.amber.primary} />, "Fiscalisation", fiscalization ? "Sales are fiscalised" : "Non-fiscal receipts", fiscalization, v => { setFiscalization(v); setFiscalizationEnabled(companyId, v); })}
      {row(<CalendarDays size={20} color={C.amber.primary} />, "Allow Previous Sale Dates", saleDate ? "Sale date is available at checkout" : "Checkout uses today only", saleDate, v => { setSaleDate(v); setShowSaleDateOnPos(companyId, v); })}
      {row(<Receipt size={20} color={C.amber.primary} />, "Allow Unit Price Editing", priceEdit ? "Cashiers can edit item prices" : "Item prices are read-only", priceEdit, v => { setPriceEdit(v); setAllowPriceEditOnPos(companyId, v); })}
      <Text style={{ color: C.text.secondary, fontSize: 11, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase", marginTop: 14, marginBottom: 10 }}>Inventory</Text>
      {row(<Package size={20} color={C.amber.primary} />, "Show Stock Quantity", stock ? "Stock count visible on POS items" : "Stock count hidden", stock, v => { setStock(v); setShowStockOnPos(companyId, v); })}
      {row(<Package size={20} color={C.amber.primary} />, "Block Out-of-Stock", blockStock ? "Prevent selling at zero stock" : "Allow selling at zero stock", blockStock, v => { setBlockStock(v); setBlockOutOfStock(companyId, v); })}
      <Text style={{ color: C.text.secondary, fontSize: 11, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase", marginTop: 14, marginBottom: 10 }}>Hardware</Text>
      <TouchableOpacity onPress={() => setPrinterOpen(true)} style={{ flexDirection: "row", alignItems: "center", padding: 15, borderRadius: 16, backgroundColor: C.bg.hover }}><Printer size={20} color={C.amber.primary} /><View style={{ flex: 1, marginLeft: 13 }}><Text style={{ color: C.text.primary, fontSize: 14, fontWeight: "800" }}>Receipt Printer</Text><Text style={{ color: C.text.secondary, fontSize: 11, marginTop: 3 }}>{printerConfig.macAddress || printerConfig.targetPrinter ? "Connected" : "Not configured"}</Text></View><Text style={{ color: C.amber.primary, fontWeight: "800" }}>Configure</Text></TouchableOpacity>
    </ScrollView>
    <PrinterSettingsModal visible={printerOpen} onClose={() => setPrinterOpen(false)} />
  </View>;
}
