import React, { useEffect, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiJson } from "../lib/api";
import { useTheme } from "../ui/PremiumColors";
import { ReportOutput } from "./ReportOutput";

export type SavedQuotation = {
  id: number;
  quotationNumber: string;
  currency: string;
  total: string;
};

type QuotationDetails = SavedQuotation & {
  issueDate: string;
  subtotal: string;
  taxAmount: string;
  customer?: { name: string };
  items: { description: string; quantity: string; unitPrice: string; lineTotal: string }[];
};

export function CheckoutQuotation({ quote, companyName, onClose }: {
  quote: SavedQuotation; companyName: string; onClose: () => void;
}) {
  const { theme: C } = useTheme();
  const insets = useSafeAreaInsets();
  const [details, setDetails] = useState<QuotationDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiJson<QuotationDetails>(`/api/quotations/${quote.id}`)
      .then(data => { if (!cancelled) setDetails(data); })
      .catch(() => { if (!cancelled) setDetails(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [quote.id, attempt]);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.65)" }}>
        <View style={{ maxHeight: "85%", backgroundColor: C.bg.base, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: Math.max(insets.bottom, 20) }}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text accessibilityRole="header" style={{ color: C.text.primary, fontSize: 22, fontWeight: "800" }}>
              Quotation {quote.quotationNumber}
            </Text>
            <Text style={{ color: C.text.secondary, marginVertical: 8 }}>
              {quote.currency} {quote.total}
            </Text>
            {loading ? <ActivityIndicator color={C.amber.primary} /> : details ? (
              <ReportOutput printLabel="Print quote" getReport={() => ({
                title: `Quotation ${details.quotationNumber}`,
                details: [companyName, details.customer?.name || "", new Date(details.issueDate).toLocaleDateString(), details.currency],
                tables: [{
                  columns: ["Description", "Quantity", "Unit price", "Line amount"],
                  rows: details.items.map(item => [item.description, item.quantity, item.unitPrice, item.lineTotal]),
                }, {
                  columns: ["Subtotal", "Tax", "Total"],
                  rows: [[details.subtotal, details.taxAmount, details.total]],
                }],
              })} />
            ) : (
              <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={{ paddingVertical: 12 }}>
                <Text style={{ color: C.amber.primary }}>Couldn’t load the saved quote. Tap to retry.</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" onPress={onClose} style={{ alignSelf: "flex-end", padding: 12 }}>
            <Text style={{ color: C.text.primary, fontWeight: "700" }}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
