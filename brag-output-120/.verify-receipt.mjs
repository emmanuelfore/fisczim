// <define:import.meta.env>
var define_import_meta_env_default = {};

// brag-output-120/verify-receipt.tsx
import { renderToFile } from "@react-pdf/renderer";

// client/src/components/invoices/payment-receipt-pdf.tsx
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { format, isValid, parseISO } from "date-fns";

// shared/currency.ts
var CURRENCY_SIGNS = {
  USD: "$",
  LSL: "M",
  ZAR: "R",
  // ZiG has no sign of its own; the code is what circulates.
  ZWG: "ZWG",
  ZIG: "ZWG",
  ZWL: "ZWG",
  RTGS: "ZWG"
};
var SIGNED_CURRENCIES = /* @__PURE__ */ new Set(["LSL"]);
var KNOWN_CURRENCIES = new Set(Object.keys(CURRENCY_SIGNS));
function canonicalCurrency(code) {
  const key = normalise(code);
  return CURRENCY_SIGNS[key] === "ZWG" ? "ZWG" : key;
}
var normalise = (value) => String(value || "").trim().toUpperCase();
function currencySign(code) {
  const key = normalise(code);
  if (!key) return "$";
  return CURRENCY_SIGNS[key] ?? key;
}
function formatMoney(amount, code) {
  const value = Number(amount ?? 0);
  const grouped = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number.isFinite(value) ? value : 0);
  const key = canonicalCurrency(code);
  const sign = currencySign(key);
  return sign === key ? `${sign} ${grouped}` : `${sign}${grouped}`;
}
function formatCurrencyAmount(amount, code) {
  const key = normalise(code) || "USD";
  const value = Number.isFinite(amount) ? amount : 0;
  if (SIGNED_CURRENCIES.has(key)) return formatMoney(value, key);
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: key,
      currencyDisplay: "code"
    }).format(value);
  } catch {
    return formatMoney(value, key);
  }
}

// client/src/lib/branding.ts
var BRAND_CONFIGS = {
  fiscalstack: {
    name: "FiscalStack",
    logo: "/fiscalstack-logo.png",
    // The boot screen keeps the previous mark even though the in-app logo has
    // changed; it is the same artwork users saw while the app started.
    loadingLogo: "/fiscalstack-logo-loader.png",
    supportEmail: "info@fiscalstack.co.zw",
    website: "https://fiscalstack.co.zw",
    whatsappMessage: "Hi FiscalStack! I'd like to learn more about your fiscalization platform.",
    heroTitle: "Seamless Fiscal Compliance Invoicing.",
    heroSubtitle: "Manage customers, products, and fiscalization in one secure platform.",
    primaryColor: "256 90% 60%",
    primaryColorHex: "#2563eb"
  },
  fiscalzone: {
    name: "FiscalZone",
    logo: "/fiscalzone-logo.png",
    supportEmail: "support@fiscalzone.com",
    website: "https://fiscalzone.com",
    whatsappMessage: "Hi FiscalZone! I'd like to learn more about your fiscalization platform.",
    heroTitle: "Next-Gen Fiscal Compliance.",
    heroSubtitle: "The most reliable way to manage your fiscalization and business growth.",
    primaryColor: "210 100% 50%",
    primaryColorHex: "#0088ff"
  },
  fiscalstack_lesotho: {
    // The branch is Lekuka: it carries the real FiscalStack logo and the main
    // FiscalStack blue, but it is marketed under its own name.
    name: "Lekuka",
    // Same real FiscalStack mark as the main site, not a separate placeholder.
    logo: "/fiscalstack-logo.png",
    loadingLogo: "/fiscalstack-logo-loader.png",
    supportEmail: "info@fiscalstack.co.ls",
    website: "https://fiscalstack.co.ls",
    whatsappMessage: "Hi Lekuka! I'd like to learn more about your fiscalization platform.",
    heroTitle: "Seamless Fiscal Compliance Invoicing.",
    heroSubtitle: "Manage customers, products, and Lekuka fiscalization in one secure platform.",
    // Identical blue to the main FiscalStack brand, so the Lesotho branch looks
    // the same everywhere — landing, auth and dashboard.
    primaryColor: "221 73% 53%",
    primaryColorHex: "#2563eb"
  }
};
var brandEnv = define_import_meta_env_default.VITE_APP_BRAND?.toLowerCase();
function detectBrand() {
  if (brandEnv === "fiscalzone") return "fiscalzone";
  if (brandEnv === "fiscalstack_lesotho") return "fiscalstack_lesotho";
  if (brandEnv === "lesotho") return "fiscalstack_lesotho";
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host.includes("fiscalstack.co.ls")) return "fiscalstack_lesotho";
  }
  return "fiscalstack";
}
var currentBrand = detectBrand();
var brand = BRAND_CONFIGS[currentBrand];

// client/src/lib/country-detect.ts
function isLesothoDomain() {
  if (typeof window === "undefined") return false;
  return window.location.hostname.includes(".co.ls");
}
function isLesothoInstance() {
  return isLesothoDomain() || currentBrand === "fiscalstack_lesotho";
}
function getDefaultCountry() {
  return isLesothoInstance() ? "Lesotho" : "Zimbabwe";
}
function getDefaultCity() {
  return isLesothoInstance() ? "Maseru" : "Harare";
}

// client/src/lib/media.ts
var API_BASE = define_import_meta_env_default.VITE_API_URL ?? "";
function joinUrl(base, path) {
  if (!base) return path;
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}
function resolveMediaUrl(raw) {
  if (!raw) return "";
  const value = String(raw).trim();
  if (!value) return "";
  if (/^https?:/i.test(value)) {
    try {
      const url = new URL(value);
      if (url.pathname.startsWith("/uploads/")) {
        return joinUrl(API_BASE, `${url.pathname}${url.search}`);
      }
    } catch {
    }
    return value;
  }
  if (/^(data:|blob:)/i.test(value)) return value;
  if (value.startsWith("//")) return `${window.location.protocol}${value}`;
  if (value.startsWith("/")) return joinUrl(API_BASE, value);
  return joinUrl(API_BASE, `/${value}`);
}

// client/src/components/invoices/payment-receipt-pdf.tsx
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
var ink = "#0f172a";
var muted = "#475569";
var rule = "#dbe4ef";
var blue = "#1e40af";
var s = StyleSheet.create({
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
  thanks: { fontSize: 11, fontWeight: 700, marginBottom: 3 }
});
var paymentMethods = {
  CASH: "Cash",
  CARD: "Card / Swipe",
  ECOCASH: "EcoCash / Mobile",
  BANK: "Bank Transfer",
  BANK_TRANSFER: "Bank Transfer",
  OTHER: "Other"
};
var cents = (value) => Math.round(Number(value) * 100);
var dateValue = (value) => {
  if (!value) return void 0;
  const parsed = typeof value === "string" ? parseISO(value) : value;
  return isValid(parsed) ? parsed : void 0;
};
var dateText = (value, pattern) => {
  const parsed = dateValue(value);
  return parsed ? format(parsed, pattern) : void 0;
};
function paymentReceiptNumber(payment2) {
  return payment2.receiptNumber || (payment2.id ? `REC-${String(payment2.id).padStart(6, "0")}` : "Payment receipt");
}
function PaymentReceiptPDF({ payment: payment2, allPayments, overallBalance, company: company2, customer: customer2, invoice: invoice2 }) {
  const currency = payment2.currency || invoice2?.currency || "USD";
  const money = (value) => formatMoney(value / 100, invoice2?.currency || currency);
  const received = cents(payment2.paymentAmount ?? payment2.amount);
  const invoiceNumber = invoice2?.invoiceNumber || payment2.invoiceNumber;
  const invoiceTotal = invoice2?.total != null ? cents(invoice2.total) : void 0;
  const allocated = cents(payment2.allocatedToThisInvoice ?? payment2.amount);
  const currentDate = dateValue(payment2.paymentDate || payment2.createdAt)?.getTime();
  const currentId = payment2.id;
  const previousFromHistory = allPayments && currentDate !== void 0 && currentId != null ? allPayments.reduce((total, row) => {
    const date = dateValue(row.paymentDate || row.createdAt)?.getTime();
    const precedes = date !== void 0 && (date < currentDate || date === currentDate && row.id != null && row.id < currentId);
    return precedes ? total + cents(row.allocatedToThisInvoice ?? row.amount) : total;
  }, 0) : void 0;
  const previous2 = payment2.previousPayments != null ? cents(payment2.previousPayments) : previousFromHistory ?? (invoiceTotal != null && payment2.balanceDue != null ? Math.max(0, invoiceTotal - cents(payment2.balanceDue) - allocated) : void 0);
  const paid = previous2 != null ? previous2 + allocated : void 0;
  const balance = payment2.balanceDue != null ? cents(payment2.balanceDue) : invoiceTotal != null && paid != null ? Math.max(0, invoiceTotal - paid) : void 0;
  const contact = customer2 || invoice2?.customer;
  const locality = [company2?.city || getDefaultCity(), company2?.country || getDefaultCountry()].join(", ");
  const customerLocality = [contact?.city, contact?.country].filter(Boolean).join(", ");
  const logo = resolveMediaUrl(company2?.logoUrl);
  const absoluteLogo = logo && !/^(https?:|data:|blob:)/i.test(logo) && typeof window !== "undefined" ? new URL(logo, window.location.origin).href : logo;
  return /* @__PURE__ */ jsx(Document, { title: paymentReceiptNumber(payment2), children: /* @__PURE__ */ jsxs(Page, { size: "A4", orientation: "portrait", style: s.page, children: [
    /* @__PURE__ */ jsxs(View, { style: s.header, wrap: false, children: [
      /* @__PURE__ */ jsxs(View, { style: s.issuer, children: [
        absoluteLogo ? /* @__PURE__ */ jsx(Image, { src: absoluteLogo, style: s.logo }) : null,
        /* @__PURE__ */ jsx(Text, { style: s.company, children: company2?.name || company2?.tradingName }),
        company2?.tradingName && company2?.name && company2.tradingName !== company2.name ? /* @__PURE__ */ jsx(Text, { style: s.meta, children: company2.tradingName }) : null,
        company2?.address ? /* @__PURE__ */ jsx(Text, { style: s.meta, children: company2.address }) : null,
        /* @__PURE__ */ jsx(Text, { style: s.meta, children: locality }),
        company2?.email ? /* @__PURE__ */ jsx(Text, { style: s.meta, children: company2.email }) : null,
        company2?.tin ? /* @__PURE__ */ jsxs(Text, { style: s.meta, children: [
          "TIN: ",
          company2.tin
        ] }) : null
      ] }),
      /* @__PURE__ */ jsxs(View, { style: s.receipt, children: [
        /* @__PURE__ */ jsx(Text, { style: s.documentTitle, children: "PAYMENT RECEIPT" }),
        payment2.id || payment2.receiptNumber ? /* @__PURE__ */ jsx(Text, { style: s.receiptNumber, children: paymentReceiptNumber(payment2) }) : null,
        /* @__PURE__ */ jsx(Text, { style: s.meta, children: dateText(payment2.paymentDate || payment2.createdAt, "dd MMMM yyyy") })
      ] })
    ] }),
    /* @__PURE__ */ jsxs(View, { style: s.columns, wrap: false, children: [
      /* @__PURE__ */ jsxs(View, { style: s.column, children: [
        /* @__PURE__ */ jsx(Text, { style: s.label, children: "Received from" }),
        /* @__PURE__ */ jsx(Text, { style: s.value, children: payment2.customerName || contact?.name || "Walk-in customer" }),
        contact?.address ? /* @__PURE__ */ jsx(Text, { style: s.meta, children: contact.address }) : null,
        customerLocality ? /* @__PURE__ */ jsx(Text, { style: s.meta, children: customerLocality }) : null,
        payment2.customerEmail || contact?.email ? /* @__PURE__ */ jsx(Text, { style: s.meta, children: payment2.customerEmail || contact?.email }) : null
      ] }),
      /* @__PURE__ */ jsxs(View, { style: s.column, children: [
        /* @__PURE__ */ jsx(Text, { style: s.label, children: "Payment method" }),
        /* @__PURE__ */ jsx(Text, { style: s.value, children: paymentMethods[payment2.paymentMethod?.toUpperCase()] || payment2.paymentMethod || "Other" }),
        payment2.reference ? /* @__PURE__ */ jsxs(View, { style: s.reference, children: [
          /* @__PURE__ */ jsx(Text, { style: s.meta, children: "Transaction reference" }),
          /* @__PURE__ */ jsx(Text, { children: payment2.reference })
        ] }) : null
      ] })
    ] }),
    /* @__PURE__ */ jsxs(View, { style: s.hero, wrap: false, children: [
      /* @__PURE__ */ jsx(Text, { style: s.heroLabel, children: "AMOUNT RECEIVED" }),
      /* @__PURE__ */ jsx(Text, { style: s.amount, children: formatCurrencyAmount(received / 100, currency) }),
      /* @__PURE__ */ jsx(Text, { style: s.confirmation, children: "Payment received successfully" })
    ] }),
    invoiceNumber && invoiceNumber !== "N/A" ? /* @__PURE__ */ jsxs(View, { wrap: false, children: [
      /* @__PURE__ */ jsx(Text, { style: s.sectionTitle, children: "Payment allocation" }),
      /* @__PURE__ */ jsxs(View, { style: s.table, children: [
        /* @__PURE__ */ jsxs(View, { style: s.headerRow, children: [
          /* @__PURE__ */ jsx(Text, { style: s.invoiceCell, children: "Invoice number" }),
          /* @__PURE__ */ jsx(Text, { style: s.dateCell, children: "Invoice date" }),
          /* @__PURE__ */ jsx(Text, { style: s.amountCell, children: "Amount paid" })
        ] }),
        /* @__PURE__ */ jsxs(View, { style: s.tableRow, children: [
          /* @__PURE__ */ jsx(Text, { style: s.invoiceCell, children: invoiceNumber }),
          /* @__PURE__ */ jsx(Text, { style: s.dateCell, children: dateText(invoice2?.issueDate || invoice2?.invoiceDate, "dd MMM yyyy") || "\u2014" }),
          /* @__PURE__ */ jsx(Text, { style: [s.amountCell, s.totalValue], children: money(allocated) })
        ] })
      ] })
    ] }) : null,
    /* @__PURE__ */ jsxs(View, { style: s.bottom, children: [
      /* @__PURE__ */ jsx(View, { style: s.notes, children: payment2.notes ? /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx(Text, { style: s.label, children: "Payment notes" }),
        /* @__PURE__ */ jsx(Text, { style: s.meta, children: payment2.notes })
      ] }) : null }),
      invoiceTotal != null || overallBalance != null ? /* @__PURE__ */ jsxs(View, { style: s.totals, wrap: false, children: [
        invoiceTotal != null ? /* @__PURE__ */ jsx(ReceiptTotal, { label: "Invoice total", value: money(invoiceTotal) }) : null,
        previous2 != null ? /* @__PURE__ */ jsx(ReceiptTotal, { label: "Previous payments", value: money(previous2) }) : null,
        /* @__PURE__ */ jsx(ReceiptTotal, { label: "Current payment", value: money(allocated) }),
        paid != null ? /* @__PURE__ */ jsx(ReceiptTotal, { label: "Total paid to date", value: money(paid) }) : null,
        balance != null ? /* @__PURE__ */ jsxs(View, { style: s.balance, children: [
          /* @__PURE__ */ jsxs(View, { style: s.balanceRow, children: [
            /* @__PURE__ */ jsx(Text, { children: "Balance due" }),
            /* @__PURE__ */ jsx(Text, { style: s.balanceValue, children: money(balance) })
          ] }),
          /* @__PURE__ */ jsx(Text, { style: s.status, children: balance === 0 ? "Paid in full" : "Partially paid" })
        ] }) : null,
        overallBalance != null ? /* @__PURE__ */ jsx(ReceiptTotal, { label: "Overall statement balance", value: money(cents(overallBalance)) }) : null
      ] }) : null
    ] }),
    /* @__PURE__ */ jsxs(View, { style: s.footer, wrap: false, children: [
      /* @__PURE__ */ jsx(Text, { style: s.thanks, children: "Thank you for your payment." }),
      /* @__PURE__ */ jsx(Text, { style: s.meta, children: "This is a system-generated payment receipt." })
    ] })
  ] }) });
}
function ReceiptTotal({ label, value }) {
  return /* @__PURE__ */ jsxs(View, { style: s.totalRow, children: [
    /* @__PURE__ */ jsx(Text, { style: s.meta, children: label }),
    /* @__PURE__ */ jsx(Text, { style: s.totalValue, children: value })
  ] });
}

// brag-output-120/verify-receipt.tsx
import { jsx as jsx2 } from "react/jsx-runtime";
var company = { name: "ABC Enterprises (Pvt) Ltd", city: "Harare", country: "Zimbabwe", email: "accounts@example.com", tin: "200XXXXXXX" };
var customer = { name: "XYZ Holdings (Pvt) Ltd", city: "Harare", country: "Zimbabwe", email: "finance@example.com" };
var invoice = { invoiceNumber: "INV-000245", issueDate: "2026-12-01", total: "1500", currency: "USD" };
var payment = { id: 128, amount: "750", allocatedToThisInvoice: "750", previousPayments: 250, balanceDue: 500, currency: "USD", paymentMethod: "BANK_TRANSFER", paymentDate: "2026-12-09", reference: "TRX-008291", notes: "Payment towards invoice INV-000245." };
await renderToFile(/* @__PURE__ */ jsx2(PaymentReceiptPDF, { payment, company, customer, invoice }), process.argv[2]);
var previous = { id: 128, amount: "750", allocatedToThisInvoice: "750", paymentMethod: "BANK_TRANSFER", paymentDate: "2026-12-09" };
var earlier = { id: 127, amount: "250", paymentMethod: "BANK_TRANSFER", paymentDate: "2026-12-02" };
var finalPayment = { id: 129, amount: "500", paymentMethod: "BANK_TRANSFER", paymentDate: "2026-12-09", currency: "USD" };
await renderToFile(/* @__PURE__ */ jsx2(PaymentReceiptPDF, { payment: finalPayment, allPayments: [earlier, previous, finalPayment], company, customer, invoice }), process.argv[3]);
