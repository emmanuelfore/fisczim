import React, { useRef, useState } from "react";
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Download, Printer } from "lucide-react-native";
import { useTheme } from "../ui/PremiumColors";

type Cell = string | number | null | undefined;

export type PrintableReport = {
  title: string;
  details: string[];
  tables: { title?: string; columns: string[]; rows: Cell[][] }[];
};

function escapeHtml(value: Cell): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function buildReportHtml(report: PrintableReport): string {
  const tables = report.tables.map(({ title, columns, rows }) => `
    ${title ? `<h2>${escapeHtml(title)}</h2>` : ""}
    <table>
      <thead><tr>${columns.map(column => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead>
      <tbody>${rows.length
        ? rows.map(row => `<tr>${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")
        : `<tr><td colspan="${columns.length}">No records for this selection.</td></tr>`}
      </tbody>
    </table>`).join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(report.title)}</title>
    <style>
      @page { margin: 14mm; }
      body { font: 12px Arial, sans-serif; color: #171717; }
      h1 { font-size: 22px; margin-bottom: 8px; }
      h2 { font-size: 15px; margin: 18px 0 6px; break-after: avoid; }
      p { margin: 0 0 12px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
      thead { display: table-header-group; }
      tr { break-inside: avoid; }
      th, td { text-align: left; padding: 6px; border-bottom: 1px solid #ccc; overflow-wrap: anywhere; }
    </style></head><body>
    <h1>${escapeHtml(report.title)}</h1>
    <p>${report.details.filter(Boolean).map(escapeHtml).join("<br>")}</p>
    ${tables}</body></html>`;
}

export function ReportOutput({ getReport, disabled, printLabel = "Print report" }: {
  getReport: () => PrintableReport; disabled?: boolean; printLabel?: string;
}) {
  const { theme: C } = useTheme();
  const busy = useRef(false);
  const [working, setWorking] = useState(false);

  const output = async (pdf: boolean) => {
    if (disabled || busy.current) return;
    busy.current = true;
    setWorking(true);
    try {
      const report = getReport();
      const html = buildReportHtml(report);
      if (pdf) {
        if (!(await Sharing.isAvailableAsync())) throw new Error("PDF sharing is unavailable on this device.");
        const { uri } = await Print.printToFileAsync({ html });
        await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: report.title });
      } else {
        await Print.printAsync({ html });
      }
    } catch (error) {
      Alert.alert(pdf ? "PDF export failed" : "Print failed", error instanceof Error ? error.message : "Please try again.");
    } finally {
      busy.current = false;
      setWorking(false);
    }
  };

  if (Platform.OS === "web") return null;
  return (
    <View style={styles.row}>
      {([false, true] as const).map(pdf => {
        const Icon = pdf ? Download : Printer;
        const label = pdf ? "Share PDF" : printLabel;
        return (
          <TouchableOpacity
            key={label}
            accessibilityRole="button"
            disabled={disabled || working}
            onPress={() => output(pdf)}
            style={[styles.button, {
              backgroundColor: C.bg.card, borderColor: C.border.default, opacity: disabled || working ? 0.5 : 1,
            }]}
          >
            <Icon size={16} color={C.amber.primary} />
            <Text style={{ color: C.text.primary, fontWeight: "700" }}>{label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8, marginVertical: 10 },
  button: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center" },
});
