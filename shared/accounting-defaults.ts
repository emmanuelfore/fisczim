/**
 * Single source of truth for default GL account codes.
 *
 * Server posting code and settings screens must import these values instead of
 * maintaining their own literals. A settings save that fabricates defaults can
 * otherwise silently repoint VAT/FX postings at the wrong account.
 */
export const DEFAULT_ACCOUNTING_SYSTEM_ACCOUNTS = {
  cashAccountCode: "1000",
  posBankAccountCode: "1080",
  cardPaymentAccountCode: "1081",
  mobilePaymentAccountCode: "1082",
  ecoCashPaymentAccountCode: "1083",
  oneMoneyPaymentAccountCode: "1084",
  accountsReceivableCode: "1200",
  inventoryAccountCode: "1300",
  stockAdjustmentAccountCode: "5001",
  workInProgressAccountCode: "1005",
  productionAbsorptionAccountCode: "5000",
  inventoryInTransitCode: "1310",
  accountsPayableCode: "2000",
  vatOutputAccountCode: "2200",
  vatInputAccountCode: "1420",
  salesRevenueAccountCode: "4000",
  cogsAccountCode: "5000",
  generalExpenseAccountCode: "5100",
  fxGainAccountCode: "4505",
  fxLossAccountCode: "5507",
  withholdingTaxPayableCode: "2012",
  grniAccountCode: "2015",
  landedCostClearingAccountCode: "2016",
  partnerPayableAccountCode: "2017",
  // Vehicle-import agency accounting: customer money held for third parties is
  // a liability; the processing fee is revenue only when earned.
  customerFundsHeldAccountCode: "2022",
  deferredVehicleFeeRevenueAccountCode: "2023",
  vehicleProcessingFeeRevenueAccountCode: "4120",
  payrollExpenseAccountCode: "5004",
  wagesPayableAccountCode: "2004",
  payrollTaxPayableAccountCode: "2013",
  employerPayrollLevyAccountCode: "5020",
  statutoryContributionsPayableAccountCode: "2018",
  employeeDeductionsPayableAccountCode: "2019",
  staffLoansReceivableAccountCode: "1320",
  customerDepositsAccountCode: "2010",
  commissionPayableAccountCode: "2021",
  commissionExpenseAccountCode: "5021",
  otherIncomeAccountCode: "4900",
  busConductorCashAccountCode: "1060",
  busCashOnHandAccountCode: "1000",
  busMobileMoneyAccountCode: "1070",
  busCardClearingAccountCode: "1070",
  busRevenueAccountCode: "4110",
  busCashShortageAccountCode: "5920",
  busCashOverageAccountCode: "4920",
} as const;

export type AccountingSystemAccountKey = keyof typeof DEFAULT_ACCOUNTING_SYSTEM_ACCOUNTS;

export const PAYMENT_ACCOUNT_SETTINGS = {
  cashAccountCode: { label: "Cash", methods: ["CASH"] },
  posBankAccountCode: { label: "Bank transfer", methods: ["TRANSFER", "BANK", "BANK_TRANSFER", "BANKTRANSFER", "EFT", "RTGS", "ZIPIT"], clearingName: "POS Bank Transfer Clearing" },
  cardPaymentAccountCode: { label: "Card", methods: ["CARD", "SWIPE", "DEBIT_CARD", "CREDIT_CARD", "VISA", "MASTERCARD"], clearingName: "Card Payment Clearing" },
  mobilePaymentAccountCode: { label: "Other mobile wallets", methods: ["MOBILE", "MOBILE_MONEY", "MOBILE_WALLET", "MOBILEWALLET", "TELE_CASH", "TELECASH"], clearingName: "Mobile Wallet Clearing" },
  ecoCashPaymentAccountCode: { label: "EcoCash", methods: ["ECOCASH", "ECO_CASH"], clearingName: "EcoCash Clearing" },
  oneMoneyPaymentAccountCode: { label: "OneMoney", methods: ["ONE_MONEY", "ONEMONEY"], clearingName: "OneMoney Clearing" },
} satisfies Partial<Record<AccountingSystemAccountKey, { label: string; methods: string[]; clearingName?: string }>>;

export type PaymentAccountKey = keyof typeof PAYMENT_ACCOUNT_SETTINGS;
export const PAYMENT_ACCOUNT_KEYS = Object.keys(PAYMENT_ACCOUNT_SETTINGS) as PaymentAccountKey[];

export function getPaymentAccountKey(method: unknown): PaymentAccountKey {
  const normalized = String(method ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  return PAYMENT_ACCOUNT_KEYS.find((key) => PAYMENT_ACCOUNT_SETTINGS[key].methods.includes(normalized)) ?? "cashAccountCode";
}

export function isPosBankPayment(method: unknown): boolean {
  const normalized = String(method ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  return PAYMENT_ACCOUNT_SETTINGS.posBankAccountCode.methods.includes(normalized);
}

export function isCashbookAccount(
  account: { type: string; code: string; name: string; category?: string | null },
  settings: unknown,
): boolean {
  const systemAccounts = mergeAccountingSystemAccounts(settings);
  return account.type === "ASSET" && (
    PAYMENT_ACCOUNT_KEYS.some((key) => account.code === systemAccounts[key] || account.code === DEFAULT_ACCOUNTING_SYSTEM_ACCOUNTS[key]) ||
    /\b(cash|bank)\b/i.test(`${account.category ?? ""} ${account.name}`)
  );
}

export function mergeAccountingSystemAccounts(settings: unknown): typeof DEFAULT_ACCOUNTING_SYSTEM_ACCOUNTS {
  const raw = settings && typeof settings === "object" ? (settings as Record<string, unknown>) : {};
  return Object.fromEntries(
    Object.entries(DEFAULT_ACCOUNTING_SYSTEM_ACCOUNTS).map(([key, fallback]) => {
      const value = raw[key];
      return [key, typeof value === "string" && value.trim() ? value.trim() : fallback];
    })
  ) as typeof DEFAULT_ACCOUNTING_SYSTEM_ACCOUNTS;
}
