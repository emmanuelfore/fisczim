import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { format } from "date-fns";
import { formatCurrencyAmount } from "@shared/currency";
import { calculateVehiclePaymentPlan } from "@shared/vehicle-payment-plan";
import type { VehicleCostSheetLine } from "@/hooks/use-vehicles";
import { pdfFontFamily } from "@/lib/pdf-fonts";
import { resolveMediaUrl } from "@/lib/media";

const s = StyleSheet.create({ page: { padding: 36, fontSize: 9, color: "#172033", fontFamily: "Helvetica" }, header: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 2, borderBottomColor: "#1d4ed8", paddingBottom: 12, marginBottom: 18 }, logo: { width: 95, height: 45, objectFit: "contain" }, title: { fontSize: 20, fontWeight: 700, color: "#1d4ed8", textAlign: "right" }, muted: { color: "#64748b", marginTop: 3 }, grid: { flexDirection: "row", justifyContent: "space-between", marginBottom: 14 }, box: { width: "48%", padding: 9, borderWidth: 1, borderColor: "#dbe3f0", backgroundColor: "#f8fafc" }, heading: { fontWeight: 700, fontSize: 9, color: "#1d4ed8", marginBottom: 5, textTransform: "uppercase" }, row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#e5e7eb", paddingVertical: 4 }, th: { fontWeight: 700, color: "#fff" }, tableHead: { flexDirection: "row", backgroundColor: "#1d4ed8", padding: 5 }, col1: { width: "24%" }, col2: { width: "25%" }, col3: { width: "25%", textAlign: "right" }, col4: { width: "26%", textAlign: "right" }, terms: { marginTop: 16, padding: 9, backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#dbe3f0", lineHeight: 1.45 }, signatures: { flexDirection: "row", justifyContent: "space-between", marginTop: 34 }, signature: { width: "42%", borderTopWidth: 1, borderTopColor: "#64748b", paddingTop: 5, color: "#64748b" } });
const url = (v?: string | null) => { const r = resolveMediaUrl(v); return r?.startsWith("/") ? `${window.location.origin}${r}` : r || ""; };
export type VehicleScheduleEntry = { id: number; type: string; dueDate: string; amount: string | number; status?: string };

export function VehicleAgreementPDF({ agreement, vehicle, customer, company, schedule, costs = [] }: any) {
  const money = (v: unknown) => formatCurrencyAmount(Number(v || 0), agreement.currency || "USD");
  const agency = agreement.accountingModel !== "principal";
  const rate = Number(agreement.exchangeRate) || 1;
  const scheduled = (schedule ?? []) as VehicleScheduleEntry[];
  const customerCosts = costs as VehicleCostSheetLine[];
  const plan = calculateVehiclePaymentPlan({
    agreedPrice: Number(agreement.agreedPrice), depositAmount: Number(agreement.depositAmount),
    months: Number(agreement.months), interestType: agreement.interestType, interestRate: Number(agreement.interestRate),
    adminFee: Number(agreement.adminFee), startDate: agreement.startDate,
  });
  const totalPayable = scheduled.length ? scheduled.reduce((sum, line) => sum + Number(line.amount), 0) : plan.total;
  return <Document><Page size="A4" style={[s.page, { fontFamily: pdfFontFamily("Helvetica") }]}><View style={s.header}><View>{company?.logoUrl ? <Image src={url(company.logoUrl)} style={s.logo} /> : <Text style={{ fontSize: 16, fontWeight: 700 }}>{company?.name}</Text>}<Text style={s.muted}>{company?.address || company?.email || ""}</Text></View><View><Text style={s.title}>SALES AGREEMENT</Text><Text style={s.muted}>{agreement.agreementNumber}</Text><Text style={s.muted}>Date: {format(new Date(agreement.createdAt || new Date()), "dd MMM yyyy")}</Text></View></View><View style={s.grid}><View style={s.box}><Text style={s.heading}>Customer</Text><Text>{customer?.name || "—"}</Text><Text style={s.muted}>{customer?.email || customer?.phone || ""}</Text></View><View style={s.box}><Text style={s.heading}>Vehicle</Text><Text>{vehicle?.year || ""} {vehicle?.make} {vehicle?.model}</Text><Text style={s.muted}>Stock: {vehicle?.stockNumber} {vehicle?.vin ? `· VIN: ${vehicle.vin}` : ""}</Text></View></View><View style={s.grid}><View style={s.box}><Text style={s.heading}>Commercial terms</Text><Text>Agreed price: {money(agreement.agreedPrice)}</Text><Text>Deposit: {money(agreement.depositAmount)}</Text><Text>Admin fee: {money(agreement.adminFee)}</Text>{agency && <Text>Processing fee included: {money(agreement.processingFeeAmount)}</Text>}<Text>Total interest: {money(plan.interest)}</Text><Text style={{ fontWeight: 700 }}>Total payable: {money(totalPayable)}</Text></View><View style={s.box}><Text style={s.heading}>Delivery & payment</Text><Text>Plan starts: {agreement.startDate}</Text><Text>Term: {agreement.months} month(s)</Text><Text>Estimated delivery: {agreement.estimatedDelivery || "To be confirmed"}</Text><Text>Late fee: {money(agreement.lateFee)} per missed instalment</Text></View></View>{agency && customerCosts.length > 0 && <View style={{ marginBottom: 12 }}>
  <Text style={s.heading}>Vehicle import cost breakdown</Text>
  {customerCosts.map(cost => <View key={cost.id} wrap={false} style={[s.row, { justifyContent: "space-between" }]}>
    <Text style={{ textTransform: "capitalize" }}>{cost.category.replace(/_/g, " ")}{cost.description ? " · " + cost.description : ""}</Text><Text>{money(cost.customerCharge * rate)}</Text>
  </View>)}
</View>}
<View style={s.terms}><Text style={s.heading}>Terms & conditions</Text><Text>{agreement.termsText || "The purchaser agrees to pay each instalment on or before its due date. Ownership and handover remain subject to the agreed terms and full settlement where applicable."}</Text>{agreement.accountingModel !== "principal" && <Text style={s.muted}>Prime Imports acts as agent. Purchase, shipping, duty and other third-party amounts shown on the vehicle cost sheet are customer-funded disbursements; Prime Imports&apos; revenue is the processing fee only. Customer funds held for suppliers remain a liability until settlement.</Text>}</View><View style={s.signatures}><Text style={s.signature}>Customer signature / date</Text><Text style={s.signature}>Authorised representative / date</Text></View></Page></Document>;
}

export function VehiclePaymentSchedulePDF({ agreement, vehicle, customer, company, schedule }: {
  agreement: { agreementNumber: string; currency?: string | null };
  vehicle: { year?: number | string | null; make?: string | null; model?: string | null; stockNumber?: string | null; vin?: string | null };
  customer?: { name?: string | null } | null;
  company: { name?: string | null };
  schedule: VehicleScheduleEntry[];
}) {
  const money = (amount: number | string) => formatCurrencyAmount(Number(amount), agreement.currency || "USD");
  const lines = schedule.filter(line => Number(line.amount) > 0);
  const total = lines.reduce((sum, line) => sum + Number(line.amount), 0);
  return <Document title={`Payment schedule ${agreement.agreementNumber}`}>
    <Page size="A4" style={[s.page, { fontFamily: pdfFontFamily("Helvetica") }]}>
      <View style={s.header}>
        <Text style={{ fontSize: 14, fontWeight: 700 }}>{company.name}</Text>
        <View>
          <Text style={s.title}>PAYMENT SCHEDULE</Text>
          <Text style={s.muted}>Sales agreement {agreement.agreementNumber}</Text>
        </View>
      </View>
      <View style={s.grid}>
        <View style={s.box}>
          <Text style={s.heading}>Customer</Text>
          <Text>{customer?.name || "—"}</Text>
        </View>
        <View style={s.box}>
          <Text style={s.heading}>Vehicle</Text>
          <Text>{[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(" ")}</Text>
          {vehicle.stockNumber && <Text style={s.muted}>Stock: {vehicle.stockNumber}</Text>}
          {vehicle.vin && <Text style={s.muted}>VIN: {vehicle.vin}</Text>}
        </View>
      </View>
      <View style={s.tableHead} minPresenceAhead={20}>
        <Text style={[s.col1, s.th]}>Type</Text>
        <Text style={[s.col2, s.th]}>Due date</Text>
        <Text style={[s.col3, s.th]}>Amount</Text>
        <Text style={[s.col4, s.th]}>Status</Text>
      </View>
      {lines.map(line => <View key={line.id} style={s.row} wrap={false}>
        <Text style={s.col1}>{line.type === "deposit" ? "Deposit" : "Instalment"}</Text>
        <Text style={s.col2}>{line.dueDate}</Text>
        <Text style={s.col3}>{money(line.amount)}</Text>
        <Text style={s.col4}>{line.status || "scheduled"}</Text>
      </View>)}
      <View style={[s.row, { justifyContent: "space-between", fontWeight: 700 }]} wrap={false}>
        <Text>Total scheduled</Text>
        <Text>{money(total)}</Text>
      </View>
    </Page>
  </Document>;
}
