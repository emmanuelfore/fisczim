import { ArrowRightLeft, Banknote, BarChart3, BookOpen, Briefcase, LayoutDashboard, Receipt, Settings } from "lucide-react";

export const financeSections = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, pages: [["Overview", "/accounting/dashboard"]] },
  { id: "ledger", label: "General Ledger", icon: BookOpen, pages: [
    ["Chart of Accounts", "/accounting/coa"],
    ["Journal Vouchers", "/accounting/journal"],
    ["General Ledger", "/accounting/reports/ledger"],
  ] },
  { id: "receivable", label: "Accounts Receivable", icon: Receipt, pages: [
    ["Customer Accounts", "/accounting/accounts-receivable"],
    ["Payments Received", "/payments-received"],
    ["Payment Allocation", "/accounting/allocations"],
    ["Statements", "/reports/customer-statements"],
  ] },
  { id: "payable", label: "Accounts Payable", icon: ArrowRightLeft, pages: [
    ["Supplier Accounts", "/accounting/accounts-payable"],
    ["Bills", "/supplier-invoices"],
    ["Credit Notes", "/supplier-credit-notes"],
    ["Expenses", "/expenses"],
    ["Statements", "/reports/supplier-statements"],
  ] },
  { id: "banking", label: "Cash & Banking", icon: Banknote, pages: [
    ["Cashbook", "/accounting/cashbook"],
    ["Bank Reconciliation", "/accounting/reconciliation"],
  ] },
  { id: "assets", label: "Fixed Assets", icon: Briefcase, pages: [
    ["Asset Register", "/accounting/fixed-assets"],
    ["Depreciation Records", "/accounting/fixed-assets/depreciation"],
  ] },
  { id: "reports", label: "Financial Reports", icon: BarChart3, pages: [
    ["Financial Statements", "/accounting/reports/financial"],
    ["Trial Balance", "/accounting/reports/trial-balance"],
    ["General Ledger", "/accounting/reports/ledger"],
  ] },
  { id: "setup", label: "Accounting Setup", icon: Settings, pages: [
    ["Accounting Segments", "/accounting/segments"],
    ["Financial Periods", "/accounting/periods"],
    ["Opening Balances", "/accounting/opening-balances"],
    ["Posting Setup", "/settings?tab=accounting"],
  ] },
] as const;

export type FinanceSection = (typeof financeSections)[number];

export function financeHref(section: FinanceSection["id"], href: string) {
  return `${href}${href.includes("?") ? "&" : "?"}finance=${section}`;
}

function financePagePath(path: string) {
  if (path === "/accounting/reports/balance-sheet" || path === "/accounting/reports/cash-flow") return "/accounting/reports/financial";
  if (path.startsWith("/accounting/ledger/")) return "/accounting/reports/ledger";
  if (path.startsWith("/accounting/debtors/")) return "/accounting/accounts-receivable";
  if (path.startsWith("/accounting/creditors/")) return "/accounting/accounts-payable";
  return path;
}

export function isFinancePageActive(href: string, location: string, search: string) {
  const [path, query] = href.split("?");
  const current = financePagePath(location);
  const params = new URLSearchParams(search);
  if (query && !Array.from(new URLSearchParams(query)).every(([key, value]) => params.get(key) === value)) return false;
  return current === path ||
    (["/supplier-invoices", "/supplier-credit-notes", "/payments-received"].includes(path) && current.startsWith(`${path}/`));
}

export function getFinanceSection(location: string, search: string) {
  const requested = new URLSearchParams(search).get("finance");
  const matches = (section: FinanceSection) => section.pages.some(([, href]) => isFinancePageActive(href, location, search));
  const explicit = financeSections.find((section) => section.id === requested && matches(section));
  return explicit ?? (location.startsWith("/accounting/") ? financeSections.find(matches) : undefined);
}
