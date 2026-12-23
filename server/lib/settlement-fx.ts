export type AppliedAmount = { amount: number; rate: unknown; previouslyPaid: number };
export type Settlement = {
  kind: "receipt" | "payment";
  amount: number;
  currency: string;
  rate: unknown;
  applications: AppliedAmount[];
  cash: string;
  control: string;
  departmentId?: number | null;
  costCenterId?: number | null;
};

export function checkedRate(value: unknown, currency: string, base: string) {
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate <= 0 || Number(rate.toFixed(6)) !== rate)
    throw new Error("Enter a positive exchange rate with up to six decimal places");
  if (currency === base && rate !== 1) throw new Error("Base currency settlements require a rate of 1");
  return rate;
}

// Rates are document units per base unit. Release the difference between
// cumulative carrying values so partial payments clear the last cent.
export function settlementLines(s: Settlement, base: string, gain: string, loss: string) {
  const { currency, departmentId, costCenterId } = s;
  const rate = checkedRate(s.rate, currency, base);
  const receipt = s.kind === "receipt";
  const cents = Math.round(s.amount * 100);
  const cashBase = Math.round(cents / rate);
  const dimensions = { departmentId, costCenterId };
  const lines: Array<{ accountCode: string; type: "DEBIT" | "CREDIT"; amount: number;
    baseAmount: number; currency: string; exchangeRate: number } & typeof dimensions> = [];
  if (!Number.isSafeInteger(cents) || cashBase <= 0) throw new Error("Settlement must have a positive base value");
  const addControl = (amount: number, carrying: number, exchangeRate: number) => {
    if (carrying <= 0) throw new Error("Allocation is too small at this exchange rate");
    lines.push({ accountCode: s.control, type: receipt ? "CREDIT" : "DEBIT", amount: amount / 100,
      baseAmount: carrying / 100, currency, exchangeRate, ...dimensions });
  };
  let remaining = cents;
  let controlBase = 0;
  for (const application of s.applications) {
    const docRate = checkedRate(application.rate, currency, base);
    const amount = Math.round(application.amount * 100);
    const before = Math.round(application.previouslyPaid * 100);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > remaining || !Number.isSafeInteger(before))
      throw new Error("Invalid payment allocation");
    const carrying = Math.round((before + amount) / docRate) - Math.round(before / docRate);
    addControl(amount, carrying, docRate);
    controlBase += carrying;
    remaining -= amount;
  }
  if (remaining) {
    const advance = Math.round(remaining / rate);
    addControl(remaining, advance, rate);
    controlBase += advance;
  }
  lines.push({ accountCode: s.cash, type: receipt ? "DEBIT" : "CREDIT", amount: cents / 100,
    baseAmount: cashBase / 100, currency, exchangeRate: rate, ...dimensions });
  const variance = receipt ? cashBase - controlBase : controlBase - cashBase;
  if (variance) {
    const amount = Math.abs(variance) / 100;
    lines.push({ accountCode: variance > 0 ? gain : loss, type: variance > 0 ? "CREDIT" : "DEBIT",
      amount, baseAmount: amount, currency: base, exchangeRate: 1, ...dimensions });
  }
  return lines;
}

// Round cumulative values on each side so a document split into many lines
// has the same carrying value as the gross receivable or payable.
export function documentLines<T extends { type: string; amount: number }>(lines: T[], rate: number) {
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Invalid document exchange rate");
  const totals = new Map<string, number>();
  return lines.map(line => {
    const before = totals.get(line.type) ?? 0;
    const after = before + Math.round(line.amount * 100);
    totals.set(line.type, after);
    const baseAmount = (Math.round(after / rate) - Math.round(before / rate)) / 100;
    return { ...line, baseAmount };
  });
}
