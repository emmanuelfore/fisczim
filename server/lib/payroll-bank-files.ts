export type NedbankPayment = {
  name: string; account: string; branchCode: string; amount: number;
  reference: string; email?: string | null; phone?: string | null;
};

export function nedbankZimbabweCsv(rows: NedbankPayment[]): string {
  if (!rows.length) throw new Error("No payment rows to export");
  const cells = rows.map((row, index) => {
    const n = index + 1;
    const name = row.name.trim();
    const account = row.account.trim();
    const branch = row.branchCode.trim();
    const reference = row.reference.trim();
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
    return [name, account, branch, row.amount.toFixed(2), reference, method, detail].map(value => `"${value.replace(/"/g, '""')}"`).join(",");
  });
  // Nedbank Zimbabwe's published bulk CSV has seven columns and no header row.
  return cells.join("\r\n") + "\r\n";
}
