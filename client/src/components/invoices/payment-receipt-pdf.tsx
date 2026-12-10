import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { format, isValid, parseISO } from "date-fns";
import { formatCurrencyAmount, formatMoney } from "@shared/currency";
import { getDefaultCity, getDefaultCountry } from "@/lib/country-detect";
import { resolveMediaUrl } from "@/lib/media";

export interface PaymentReceiptData {
  id?: number;
  amount: string | number;
  paymentAmount?: string | number;
  allocatedToThisInvoice?: string | number;
  previousPayments?: number;
  balanceDue?: number;
  paymentMethod: string;
  reference?: string;
  notes?: string;
  currency?: string;
  paymentDate?: string | Date;
  createdAt?: string | Date;
  receiptNumber?: string;
  invoiceNumber?: string;
  customerName?: string;
  customerEmail?: string;
  allocations?: {
    invoiceNumber: string;
    issueDate?: string | Date;
    amount: number | string;
    currency?: string;
  }[];
}

interface PaymentReceiptPDFProps {
  payment: PaymentReceiptData;
  allPayments?: PaymentReceiptData[];
  overallBalance?: number;
  company?: any;
  customer?: any;
  invoice?: any;
}

const ink = "#0f172a";
const muted = "#475569";
const rule = "#dbe4ef";
const blue = "#1e40af";
const s = StyleSheet.create({
  page: { paddingHorizontal: 42, paddingTop: 38, paddingBottom: 36, fontFamily: "Helvetica", fontSize: 10, color: ink, lineHeight: 1.35 },
  header: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: rule, paddingBottom: 17, marginBottom: 20 },
  issuer: { width: "50%" },
  receipt: { width: "46%", textAlign: "right" },
  logo: { width: 122, height: 38, objectFit: "contain", objectPosition: "left center", marginBottom: 9 },
  company: { fontSize: 15, fontWeight: 700, marginBottom: 4 },
  documentTitle: { fontSize: 20, fontWeight: 700, color: blue, marginTop: 3, marginBottom: 6 },
  receiptNumber: { fontSize: 12, fontWeight: 700, marginBottom: 3 },
  columns: { flexDirection: "row", gap: 28, marginBottom: 20 },
  column: { flex: 1 },
  label: { fontSize: 8.5, fontWeight: 700, color: muted, letterSpacing: 1, textTransform: "uppercase", marginBottom: 5 },
  value: { fontSize: 12, fontWeight: 700, marginBottom: 2 },
  meta: { color: muted },
  reference: { marginTop: 6 },
  hero: { backgroundColor: ink, color: "#ffffff", borderRadius: 10, paddingHorizontal: 20, paddingVertical: 16, marginBottom: 21 },
  heroLabel: { color: "#dbeafe", fontSize: 9, fontWeight: 700, letterSpacing: 1, marginBottom: 3 },
  amount: { fontSize: 31, fontWeight: 700, lineHeight: 1.15, marginBottom: 4 },
  confirmation: { color: "#dbeafe", fontSize: 9 },
  sectionTitle: { fontSize: 13, fontWeight: 700, marginBottom: 8 },
  table: { marginBottom: 17, borderWidth: 1, borderColor: rule, borderRadius: 6 },
  headerRow: { backgroundColor: "#eff6ff", flexDirection: "row", paddingHorizontal: 11, paddingVertical: 8, fontWeight: 700, color: "#334155" },
  tableRow: { flexDirection: "row", paddingHorizontal: 11, paddingVertical: 10 },
  invoiceCell: { width: "40%" },
  dateCell: { width: "32%" },
  amountCell: { width: "28%", textAlign: "right" },
  bottom: { flexDirection: "row", gap: 23, marginBottom: 19, alignItems: "flex-start" },
  notes: { flex: 1 },
  totals: { width: "53%" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", gap: 9, paddingBottom: 5 },
  totalValue: { fontWeight: 700, textAlign: "right" },
  balance: { backgroundColor: "#eff6ff", borderRadius: 6, paddingVertical: 9, paddingHorizontal: 11, marginTop: 4 },
  balanceRow: { flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" },
  balanceValue: { fontSize: 17, fontWeight: 700, color: blue },
  status: { color: blue, fontSize: 9, fontWeight: 700, textAlign: "right", marginTop: 3 },
  footer: { textAlign: "center", borderTopWidth: 1, borderTopColor: rule, paddingTop: 13 },
  thanks: { fontSize: 11, fontWeight: 700, marginBottom: 3 },
});

const paymentMethods: Record<string, string> = {
  CASH: "Cash",
  CARD: "Card / Swipe",
  ECOCASH: "EcoCash / Mobile",
  BANK: "Bank Transfer",
  BANK_TRANSFER: "Bank Transfer",
  OTHER: "Other",
};

const cents = (value: string | number) => Math.round(Number(value) * 100);
const dateValue = (value?: string | Date) => {
  if (!value) return undefined;
  const parsed = typeof value === "string" ? parseISO(value) : value;
  return isValid(parsed) ? parsed : undefined;
};
const dateText = (value: string | Date | undefined, pattern: string) => {
  const parsed = dateValue(value);
  return parsed ? format(parsed, pattern) : undefined;
};

export function paymentReceiptNumber(payment: PaymentReceiptData) {
  return payment.receiptNumber || (payment.id ? `REC-${String(payment.id).padStart(6, "0")}` : "Payment receipt");
}

export function PaymentReceiptPDF({ payment, allPayments, overallBalance, company, customer, invoice }: PaymentReceiptPDFProps) {
  const currency = payment.currency || invoice?.currency || "USD";
  const money = (value: number) => formatMoney(value / 100, invoice?.currency || currency);
  const received = cents(payment.paymentAmount ?? payment.amount);
  const invoiceNumber = invoice?.invoiceNumber || payment.invoiceNumber;
  const invoiceTotal = (payment.allocations?.length ?? 0) <= 1 && invoice?.total != null
    ? cents(invoice.total)
    : undefined;
  const allocated = cents(payment.allocatedToThisInvoice ?? payment.amount);
  const allocationRows = payment.allocations?.length
    ? payment.allocations
    : invoiceNumber && invoiceNumber !== "N/A"
      ? [{ invoiceNumber, issueDate: invoice?.issueDate || invoice?.invoiceDate, amount: allocated / 100, currency: invoice?.currency }]
      : [];
  const currentDate = dateValue(payment.paymentDate || payment.createdAt)?.getTime();
  const currentId = payment.id;
  const previousFromHistory = allPayments && currentDate !== undefined && currentId != null
    ? allPayments.reduce((total, row) => {
        const date = dateValue(row.paymentDate || row.createdAt)?.getTime();
        const precedes = date !== undefined && (date < currentDate || (date === currentDate && row.id != null && row.id < currentId));
        return precedes ? total + cents(row.allocatedToThisInvoice ?? row.amount) : total;
      }, 0)
    : undefined;
  const previous = payment.previousPayments != null
    ? cents(payment.previousPayments)
    : previousFromHistory ?? (invoiceTotal != null && payment.balanceDue != null
      ? Math.max(0, invoiceTotal - cents(payment.balanceDue) - allocated)
      : undefined);
  const paid = previous != null ? previous + allocated : undefined;
  const balance = payment.balanceDue != null
    ? cents(payment.balanceDue)
    : invoiceTotal != null && paid != null ? Math.max(0, invoiceTotal - paid) : undefined;
  const contact = customer || invoice?.customer;
  const locality = [company?.city || getDefaultCity(), company?.country || getDefaultCountry()].join(", ");
  const customerLocality = [contact?.city, contact?.country].filter(Boolean).join(", ");
  const logo = resolveMediaUrl(company?.logoUrl);
  const absoluteLogo = logo && !/^(https?:|data:|blob:)/i.test(logo) && typeof window !== "undefined"
    ? new URL(logo, window.location.origin).href
    : logo;

  return (
    <Document title={paymentReceiptNumber(payment)}>
      <Page size="A4" orientation="portrait" style={s.page}>
        <View style={s.header} wrap={false}>
          <View style={s.issuer}>
            {absoluteLogo ? <Image src={absoluteLogo} style={s.logo} /> : null}
            <Text style={s.company}>{company?.name || company?.tradingName}</Text>
            {company?.tradingName && company?.name && company.tradingName !== company.name ? <Text style={s.meta}>{company.tradingName}</Text> : null}
            {company?.address ? <Text style={s.meta}>{company.address}</Text> : null}
            <Text style={s.meta}>{locality}</Text>
            {company?.email ? <Text style={s.meta}>{company.email}</Text> : null}
            {company?.tin ? <Text style={s.meta}>TIN: {company.tin}</Text> : null}
          </View>
          <View style={s.receipt}>
            <Text style={s.documentTitle}>PAYMENT RECEIPT</Text>
            {payment.id || payment.receiptNumber ? <Text style={s.receiptNumber}>{paymentReceiptNumber(payment)}</Text> : null}
            <Text style={s.meta}>{dateText(payment.paymentDate || payment.createdAt, "dd MMMM yyyy")}</Text>
          </View>
        </View>

        <View style={s.columns} wrap={false}>
          <View style={s.column}>
            <Text style={s.label}>Received from</Text>
            <Text style={s.value}>{payment.customerName || contact?.name || "Walk-in customer"}</Text>
            {contact?.address ? <Text style={s.meta}>{contact.address}</Text> : null}
            {customerLocality ? <Text style={s.meta}>{customerLocality}</Text> : null}
            {payment.customerEmail || contact?.email ? <Text style={s.meta}>{payment.customerEmail || contact?.email}</Text> : null}
          </View>
          <View style={s.column}>
            <Text style={s.label}>Payment method</Text>
            <Text style={s.value}>{paymentMethods[payment.paymentMethod?.toUpperCase()] || payment.paymentMethod || "Other"}</Text>
            {payment.reference ? <View style={s.reference}><Text style={s.meta}>Transaction reference</Text><Text>{payment.reference}</Text></View> : null}
          </View>
        </View>

        <View style={s.hero} wrap={false}>
          <Text style={s.heroLabel}>AMOUNT RECEIVED</Text>
          <Text style={s.amount}>{formatCurrencyAmount(received / 100, currency)}</Text>
          <Text style={s.confirmation}>Payment received successfully</Text>
        </View>

        {allocationRows.length ? (
          <View>
            <Text style={s.sectionTitle}>Payment allocation</Text>
            <View style={s.table}>
              <View style={s.headerRow}>
                <Text style={s.invoiceCell}>Invoice number</Text>
                <Text style={s.dateCell}>Invoice date</Text>
                <Text style={s.amountCell}>Amount paid</Text>
              </View>
              {allocationRows.map((allocation, index) => (
                <View key={`${allocation.invoiceNumber}-${index}`} style={s.tableRow} wrap={false}>
                  <Text style={s.invoiceCell}>{allocation.invoiceNumber}</Text>
                  <Text style={s.dateCell}>{dateText(allocation.issueDate, "dd MMM yyyy") || "—"}</Text>
                  <Text style={[s.amountCell, s.totalValue]}>{formatMoney(allocation.amount, allocation.currency || currency)}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <View style={s.bottom}>
          <View style={s.notes}>
            {payment.notes ? <><Text style={s.label}>Payment notes</Text><Text style={s.meta}>{payment.notes}</Text></> : null}
          </View>
          {invoiceTotal != null || overallBalance != null ? (
            <View style={s.totals} wrap={false}>
              {invoiceTotal != null ? <ReceiptTotal label="Invoice total" value={money(invoiceTotal)} /> : null}
              {previous != null ? <ReceiptTotal label="Previous payments" value={money(previous)} /> : null}
              <ReceiptTotal label="Current payment" value={money(allocated)} />
              {paid != null ? <ReceiptTotal label="Total paid to date" value={money(paid)} /> : null}
              {balance != null ? (
                <View style={s.balance}>
                  <View style={s.balanceRow}><Text>Balance due</Text><Text style={s.balanceValue}>{money(balance)}</Text></View>
                  <Text style={s.status}>{balance === 0 ? "Paid in full" : "Partially paid"}</Text>
                </View>
              ) : null}
              {overallBalance != null ? <ReceiptTotal label="Overall statement balance" value={money(cents(overallBalance))} /> : null}
            </View>
          ) : null}
        </View>

        <View style={s.footer} wrap={false}>
          <Text style={s.thanks}>Thank you for your payment.</Text>
          <Text style={s.meta}>This is a system-generated payment receipt.</Text>
        </View>
      </Page>
    </Document>
  );
}

function ReceiptTotal({ label, value }: { label: string; value: string }) {
  return <View style={s.totalRow}><Text style={s.meta}>{label}</Text><Text style={s.totalValue}>{value}</Text></View>;
}
