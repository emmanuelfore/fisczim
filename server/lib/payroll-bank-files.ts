export type NedbankPayment = {
  name: string; account: string; branchCode: string; amount: number;
  reference: string; email?: string | null; phone?: string | null;
};

export type BankPaymentRow = {
  name: string;
  account: string;
  branchCode?: string | null;
  bankName?: string | null;
  ecocashNumber?: string | null;
  amount: number;
  currency: string;
  reference: string;
  email?: string | null;
  phone?: string | null;
};

function sanitizeAlphaNum(value: string, maxLen = 35): string {
  return String(value || "")
    .replace(/['’-]+/g, " ")
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function csvCell(v: unknown): string {
  return `"${String(v ?? "").replace(/"/g, '""')}"`;
}

export function nedbankZimbabweCsv(rows: NedbankPayment[]): string {
  if (!rows.length) throw new Error("No payment rows to export");
  const cells = rows.map((row, index) => {
    const n = index + 1;
    const name = sanitizeAlphaNum(row.name, 35);
    const account = row.account.trim();
    const branch = row.branchCode.trim();
    const reference = sanitizeAlphaNum(row.reference, 35);
    if (!/^[A-Za-z0-9 ]{1,35}$/.test(name)) throw new Error(`Row ${n}: account holder name must be 1-35 letters, numbers or spaces`);
    if (!/^\d{4,24}$/.test(account)) throw new Error(`Row ${n}: account number is missing or invalid`);
    if (!/^\d{5}$/.test(branch)) throw new Error(`Row ${n}: branch code must be exactly 5 digits`);
    if (!Number.isFinite(row.amount) || row.amount <= 0) throw new Error(`Row ${n}: amount must be positive`);
    if (!/^[A-Za-z0-9 ]{1,35}$/.test(reference)) throw new Error(`Row ${n}: reference must be 1-35 letters, numbers or spaces`);
    const email = (row.email || "").trim();
    const phone = (row.phone || "").trim();
    const method = email ? "1" : phone ? "2" : "";
    const detail = email || phone;
    if (!method || !detail) throw new Error(`Row ${n}: employee needs an email address or phone for bank notification`);
    return [name, account, branch, row.amount.toFixed(2), reference, method, detail].map(csvCell).join(",");
  });
  // Nedbank Zimbabwe's published bulk CSV has seven columns and no header row.
  return cells.join("\r\n") + "\r\n";
}

export function cbzZimbabweCsv(rows: BankPaymentRow[]): string {
  if (!rows.length) throw new Error("No payment rows to export");
  const header = ["Account Number", "Beneficiary Name", "Branch Code", "Amount", "Currency", "Reference", "Notification"].map(csvCell).join(",");
  const lines = rows.map((row, idx) => {
    const n = idx + 1;
    const account = String(row.account || "").replace(/\s+/g, "");
    const name = sanitizeAlphaNum(row.name, 50);
    if (!account) throw new Error(`Row ${n} (${row.name}): bank account number is missing`);
    if (!Number.isFinite(row.amount) || row.amount <= 0) throw new Error(`Row ${n} (${row.name}): amount must be positive`);
    return [
      account,
      name,
      String(row.branchCode || "").trim(),
      row.amount.toFixed(2),
      row.currency || "USD",
      sanitizeAlphaNum(row.reference, 35),
      (row.email || row.phone || "").trim(),
    ].map(csvCell).join(",");
  });
  return [header, ...lines].join("\r\n") + "\r\n";
}

export function stanbicZimbabweCsv(rows: BankPaymentRow[]): string {
  if (!rows.length) throw new Error("No payment rows to export");
  const header = ["Beneficiary Name", "Beneficiary Account", "Branch Code", "Bank Name", "Currency", "Amount", "Payment Reference"].map(csvCell).join(",");
  const lines = rows.map((row, idx) => {
    const n = idx + 1;
    const account = String(row.account || "").replace(/\s+/g, "");
    const name = sanitizeAlphaNum(row.name, 50);
    if (!account) throw new Error(`Row ${n} (${row.name}): bank account number is missing`);
    if (!Number.isFinite(row.amount) || row.amount <= 0) throw new Error(`Row ${n} (${row.name}): amount must be positive`);
    return [
      name,
      account,
      String(row.branchCode || "").trim(),
      String(row.bankName || "Stanbic Bank").trim(),
      row.currency || "USD",
      row.amount.toFixed(2),
      sanitizeAlphaNum(row.reference, 35),
    ].map(csvCell).join(",");
  });
  return [header, ...lines].join("\r\n") + "\r\n";
}

function normalizeZwMobile(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("263") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return "263" + digits.slice(1);
  if (digits.length === 9 && digits.startsWith("7")) return "263" + digits;
  return digits;
}

export function ecocashBulkCsv(rows: BankPaymentRow[]): string {
  if (!rows.length) throw new Error("No payment rows to export");
  const header = ["EcoCash Mobile", "Recipient Name", "Amount", "Currency", "Reference"].map(csvCell).join(",");
  const lines = rows.map((row, idx) => {
    const n = idx + 1;
    const mobile = normalizeZwMobile(row.ecocashNumber || row.phone || "");
    if (!/^2637[78]\d{7}$/.test(mobile)) {
      throw new Error(`Row ${n} (${row.name}): valid Zimbabwe EcoCash number (077/078) is required`);
    }
    if (!Number.isFinite(row.amount) || row.amount <= 0) {
      throw new Error(`Row ${n} (${row.name}): amount must be positive`);
    }
    return [
      mobile,
      sanitizeAlphaNum(row.name, 40),
      row.amount.toFixed(2),
      row.currency || "USD",
      sanitizeAlphaNum(row.reference, 30),
    ].map(csvCell).join(",");
  });
  return [header, ...lines].join("\r\n") + "\r\n";
}
