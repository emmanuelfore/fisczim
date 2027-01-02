import { bookCompany } from "./lib/active-books.js";
import { normalizeCustomFields } from "../shared/invoice-custom-fields";
import { paidAtCutoff } from "./lib/settlement-cutoff.js";
import { documentRate } from "./lib/document-rate.js";
import { isNotVatRegistered } from "./lib/vat-status.js";
import { documentLines, settlementLines, type AppliedAmount, type Settlement } from "./lib/settlement-fx.js";
import { assertAllocation, isMoney } from "../shared/settlement.js";
import { acquisitionLines } from "../shared/asset-acquisition.js";
import { getAdjustmentNoteReasonError } from "../shared/adjustment-note.js";

import { DEFAULT_ACCOUNTING_SYSTEM_ACCOUNTS, getPaymentAccountKey, isCashbookAccount, isPosBankPayment, mergeAccountingSystemAccounts } from "../shared/accounting-defaults.js";
import { seedCompanyStatutoryConfig } from "./lib/statutory-config-seeding.js";
import {
  users, companies, customers, products, invoices, invoiceItems, companyUsers, productTaxLevies,
  companyRoles, companyRolePermissions, approvalRequests, companyPartners,
  type User, type InsertUser, type Company, type InsertCompany, type CompanyListEntry, companyListColumns,
  type CompanyRole, type InsertCompanyRole, type ApprovalRequest, type InsertApprovalRequest,
  type CompanyPartner, type InsertCompanyPartner,
  type Customer, type Product, type Invoice, type InvoiceItem, type InsertInvoiceItem,
  type InsertCustomer, type InsertProduct, type CreateInvoiceRequest, type InsertInvoice,
  taxTypes, taxCategories, type TaxType, type TaxCategory, type InsertTaxCategory, type InsertTaxType,
  currencies, type Currency, type InsertCurrency,
  payments, type Payment, type InsertPayment,
  auditLogs, type AuditLog, type InsertAuditLog,
  recurringInvoices, type RecurringInvoice, type InsertRecurringInvoice,
  quotations, quotationItems, type Quotation, type QuotationItem, type InsertQuotation, type InsertQuotationItem,
  zimraLogs, type ZimraLog, type InsertZimraLog,
  apiLogs, type ApiLog,
  validationErrors, type ValidationError, type InsertValidationError,
  subscriptions, type Subscription, type InsertSubscription,
  posShifts, type PosShift, type InsertPosShift,
  posHolds, type PosHold, type InsertPosHold,
  branches, branchUsers, branchStocks, branchProducts,
  type Branch, type InsertBranch, type BranchUser, type BranchStock,
  type BranchProduct, type InsertBranchProduct,
  costCenters, departments, accountingSegments, type CostCenter, type InsertCostCenter,
  productCategories, type ProductCategory, type InsertProductCategory,
  resetTokens, insertResetTokenSchema,
  suppliers, inventoryTransactions, expenses, purchaseOrders, purchaseOrderItems, goodsDeliveryNotes,
  type Supplier, type InsertSupplier,
  type InventoryTransaction, type InsertInventoryTransaction,
  type Expense, type InsertExpense,
  stockTakes, stockTakeItems,
  type StockTake, type InsertStockTake,
  type StockTakeItem, type InsertStockTakeItem,
  restaurantSections, restaurantTables, recipeItems,
  productVariations, productBatches,
  type RestaurantSection, type InsertRestaurantSection,
  type RestaurantTable, type InsertRestaurantTable,
  type RecipeItem, type InsertRecipeItem,
  type ProductVariation, type InsertProductVariation,
  type ProductBatch, type InsertProductBatch,
  priceAdjustments, type PriceAdjustment, type InsertPriceAdjustment,
  accounts, journalEntries, ledgerEntries, journalEntryDrafts, journalEntryDraftLines,
  cashbookEntries, cashbookEntryLines,
  type Account, type JournalEntry, type LedgerEntry, type JournalEntryDraft,
  type InsertAccount, type InsertJournalEntry, type InsertLedgerEntry, type InsertJournalEntryDraft,
  financialPeriods, bankStatements, bankStatementLines,
  type FinancialPeriod, type InsertFinancialPeriod,
  type BankStatement, type InsertBankStatement,
  type BankStatementLine, type InsertBankStatementLine,
  supplierInvoices, supplierInvoiceItems, supplierBillMatches, supplierPayments, paymentAllocations,
  type SupplierInvoice, type InsertSupplierInvoice,
  type SupplierInvoiceItem, type InsertSupplierInvoiceItem,
  type SupplierPayment, type InsertSupplierPayment,
  fixedAssets,
  depreciationRuns,
  type FixedAsset,
  type InsertFixedAsset,
  type DepreciationRun,
  productSerialNumbers, warrantyClaims, laybys, laybyItems, laybyPayments,
  type ProductSerialNumber, type InsertProductSerialNumber,
  type WarrantyClaim, type InsertWarrantyClaim,
  type Layby, type InsertLayby, type LaybyItem, type InsertLaybyItem,
  type LaybyPayment, type InsertLaybyPayment,
  inventoryValuationSnapshots,
  payrollRuns,
  inventoryLocations,
  inventoryLocationStocks,
  salesOrders, salesOrderItems, salesPickLists, salesPickListItems,
  payrollElements, payrollCalculationAudits,
  type PayrollElement, type InsertPayrollElement,
  type PayrollCalculationAudit, type InsertPayrollCalculationAudit,
  jobLogs, type JobLog, type InsertJobLog,
  vehicles, vehicleCosts, vehicleSalesAgreements, vehiclePaymentSchedules
} from "../shared/schema.js";
import { stockAccounts } from "./lib/stock-accounts.js";
import { baseCurrencyOf, defaultCurrencySeeds } from "../shared/currency.js";
import { addToBucket, daysOverdue, emptyAgingAmounts, legacyAgingFields, resolveDueDate, type AgingAmounts } from "../shared/aging.js";
import { throughEndOfDay } from "../shared/report-dates.js";
import { DRAFT_INVOICE_STATUSES, invoiceFiscalEvidence } from "./lib/invoice-lifecycle.js";
import { db, numberingDb, transactionWithRetry } from "./db.js";
import { eq, and, asc, desc, lte, gte, lt, ne, or, isNull, isNotNull, sql, ilike, count, inArray, notInArray, gt, not, getTableColumns } from "drizzle-orm";
import { hasDedicatedBranchFiscalDevice } from "./lib/fiscal-state.js";
import { type FiscalDayCounter } from "./zimra.js";
import { scrypt, randomBytes } from "crypto";
import { promisify } from "util";
import { format } from "date-fns";

const scryptAsync = promisify(scrypt);

// Drafts and quotes may be changed or removed. An issued invoice may still be
// corrected so a failed fiscal preflight can be fixed and resubmitted, but it
// can only be deleted while it is a draft without fiscal evidence.
const DELETABLE_INVOICE_STATUSES = DRAFT_INVOICE_STATUSES;

// Codes the postings above resolve to that many live charts were seeded without.
// Created on first use so a missing default cannot abort a posting.
const SUPPLEMENTAL_SYSTEM_ACCOUNTS = [
  { code: "3105", name: "Opening Balance Equity", type: "EQUITY", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Equity", isControlAccount: false, isSystem: true },
  { code: "5001", name: "Inventory Adjustments", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-2", category: "Operating Expenses", isControlAccount: false, isSystem: true },
  { code: DEFAULT_ACCOUNTING_SYSTEM_ACCOUNTS.posBankAccountCode, name: "POS Bank Transfer Clearing", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-7", category: "Current Assets", cashFlowCategory: "Operating", isControlAccount: false, isSystem: true },
  { code: "1310", name: "Inventory In-Transit", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-2", category: "Current Assets", cashFlowCategory: "Operating", isControlAccount: true, isSystem: true },
  { code: "2010", name: "Customer Deposits", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Current Liabilities", isControlAccount: false, isSystem: true },
  { code: "2021", name: "Commission Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-19", category: "Current Liabilities", isControlAccount: false, isSystem: true },
  { code: "4900", name: "Other Income", type: "REVENUE", subType: "Other Income", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Other Income", isControlAccount: false, isSystem: true },
  { code: "5021", name: "Sales Commission Expense", type: "EXPENSE", subType: "Cost of Sales", normalBalance: "DEBIT", ifrsMappingTag: "IAS-19", category: "Cost of Sales", isControlAccount: false, isSystem: true },
  { code: "4505", name: "Foreign Exchange Gain", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-21", category: "Other Income", isControlAccount: false, isSystem: true },
  { code: "5507", name: "Foreign Exchange Loss", type: "EXPENSE", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IAS-21", category: "Finance Costs", isControlAccount: false, isSystem: true },
  { code: "2015", name: "Goods Received Not Invoiced", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Current Liabilities", isControlAccount: false, isSystem: true },
  { code: "2016", name: "Landed Cost Clearing", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-2", category: "Current Liabilities", isControlAccount: false, isSystem: true },
  { code: "2017", name: "Partner Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Current Liabilities", isControlAccount: false, isSystem: true },
  { code: "2022", name: "Customer Funds Held — Vehicle Imports", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Current Liabilities", isControlAccount: false, isSystem: true },
  { code: "2023", name: "Deferred Vehicle Processing Fees", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Current Liabilities", isControlAccount: false, isSystem: true },
  { code: "4120", name: "Vehicle Processing Fee Revenue", type: "REVENUE", subType: "Fees", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Fee Income", isControlAccount: false, isSystem: true },
  { code: "1320", name: "Staff Loans Receivable", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-19", category: "Current Assets", cashFlowCategory: "Operating", isControlAccount: false, isSystem: true },
  { code: "2018", name: "Statutory Contributions Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-19", category: "Current Liabilities", isControlAccount: true, isSystem: true },
  { code: "2019", name: "Employee Deductions Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-19", category: "Current Liabilities", isControlAccount: true, isSystem: true },
  { code: "5020", name: "Employer Payroll Levies", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-19", category: "Operating Expenses", isControlAccount: false, isSystem: true },
  // The payroll trio is part of the standard chart, but a hand-built one can be
  // missing it; a lock should create the gap rather than fail on it.
  { code: "5004", name: "Payroll Expenses", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-19", category: "Operating Expenses", isControlAccount: false, isSystem: true },
  { code: "2004", name: "Wages Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-19", category: "Current Liabilities", isControlAccount: false, isSystem: true },
  { code: "2013", name: "Payroll Tax Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-37", category: "Current Liabilities", isControlAccount: true, isSystem: true },
] as const;


type AccountingSystemAccountKey = keyof typeof DEFAULT_ACCOUNTING_SYSTEM_ACCOUNTS;

function getAccountCodeRange(type?: string, category?: string): { start: number; end: number } {
  if (type === "ASSET") {
    return category === "Non-current Assets" ? { start: 1500, end: 1999 } : { start: 1000, end: 1499 };
  }
  if (type === "LIABILITY") {
    return category === "Non-current Liabilities" ? { start: 2300, end: 2999 } : { start: 2000, end: 2299 };
  }
  if (type === "EQUITY") return { start: 3000, end: 3999 };
  if (type === "REVENUE") return category === "Other Income" ? { start: 4200, end: 4999 } : { start: 4000, end: 4199 };
  if (type === "EXPENSE") {
    if (category === "Cost of Sales") return { start: 5000, end: 5099 };
    if (category === "Finance Costs") return { start: 5150, end: 5899 };
    if (category === "Other Expenses") return { start: 5900, end: 5999 };
    return { start: 5100, end: 5899 };
  }
  return { start: 9000, end: 9999 };
}

function parseOwnerGroups(raw?: string): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      String(raw)
        .split(",")
        .map((v) => v.trim())
        .filter((v) => v.length > 0 && v.toLowerCase() !== "all")
    )
  );
}

function buildOwnerGroupSql(column: any, raw?: string) {
  const groups = parseOwnerGroups(raw).map((v) => v.toLowerCase());
  if (groups.length === 0) return undefined;
  if (groups.length === 1) {
    return sql`lower(coalesce(${column}, '')) = ${groups[0]}`;
  }
  return sql`lower(coalesce(${column}, '')) in (${sql.join(groups.map((g) => sql`${g}`), sql`, `)})`;
}

type LedgerPostLine = {
  accountCode?: string;
  accountId?: number;
  type?: "DEBIT" | "CREDIT";
  amount?: number;
  debit?: string | number;
  credit?: string | number;
  branchId?: number | null;
  memo?: string;
  costCenterId?: number | null;
  departmentId?: number | null;
  segmentId?: number | null;
  vatTypeId?: number | null;
  vatAmount?: number | null;
  withholdingTaxAmount?: number | null;
  currency?: string;
  exchangeRate?: number | string;
  baseAmount?: number;
};

const verifiedExpense = Symbol("validated paid expense");
type LedgerPostData = {
  [verifiedExpense]?: true;
  entryDate?: Date;
  date?: Date | string;
  description: string;
  referenceType?: string;
  referenceId?: string;
  reference?: string;
  createdBy?: string;
  branchId?: number | null; // Optional branch context for GL segregation
  deduplicate?: boolean;
  /** Durable idempotency key. Preferred over the legacy opt-in deduplicate flag. */
  postingKey?: string;
  currency?: string;
  exchangeRate?: number | string;
  lines: LedgerPostLine[];
};

export interface IStorage {
  // User & Auth
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, user: Partial<User>): Promise<User>;
  setUserPin(userId: string, pin: string): Promise<void>;
  verifyUserPin(userId: string, pin: string): Promise<boolean>;

  // Password Reset
  createResetToken(userId: string): Promise<string>;
  verifyResetToken(token: string): Promise<string | null>; // Returns userId if valid
  consumeResetToken(token: string): Promise<void>;

  // Companies
  createCompany(company: InsertCompany, userId: string): Promise<Company>;
  getCompanies(userId: string, knownUser?: User | null): Promise<Company[]>;
  getCompanies(userId: string, knownUser: User | null | undefined, view: "summary"): Promise<CompanyListEntry[]>;
  getCompany(id: number): Promise<Company | undefined>;
  getCompanyByApiKey(apiKey: string): Promise<Company | undefined>;
  updateCompany(id: number, data: Partial<InsertCompany>): Promise<Company>;

  // Customers
  getCustomers(companyId: number): Promise<(Customer & { balance?: number })[]>;
  getCustomer(id: number): Promise<Customer | undefined>;
  createCustomer(customer: InsertCustomer): Promise<Customer>;
  updateCustomer(id: number, customer: Partial<InsertCustomer>): Promise<Customer>;
  ensureGenericCustomer(companyId: number): Promise<number>;

  // Products
  getProducts(companyId: number, branchId?: number, ownerGroup?: string, includeInactive?: boolean): Promise<(Product & { branchStock?: string })[]>;
  getBranchProductIds(branchId: number): Promise<number[]>;
  setBranchProductIds(branchId: number, productIds: number[], catalogEnabled?: boolean): Promise<void>;
  addBranchProduct(branchId: number, productId: number): Promise<void>;
  createProduct(product: InsertProduct): Promise<Product>;
  createProducts(productsData: InsertProduct[]): Promise<Product[]>;
  updateProduct(id: number, product: Partial<InsertProduct>): Promise<Product>;
  updateProductCostWithLedger(id: number, product: Partial<InsertProduct>, actor?: string): Promise<Product>;
  recordInitialProductStock(product: Product, quantity: number, unitCost: number, actor?: string): Promise<void>;
  getProductBySku(companyId: number, sku: string): Promise<Product | undefined>;
  deleteCompanyProducts(companyId: number): Promise<void>;
  getProductsForExport(companyId: number): Promise<any[]>;
  getProductSerialNumbers(companyId: number, productId?: number, status?: string): Promise<any[]>;
  createProductSerialNumbers(data: Array<InsertProductSerialNumber & { companyId: number }>): Promise<ProductSerialNumber[]>;
  updateProductSerialNumber(id: number, companyId: number, data: Partial<InsertProductSerialNumber>): Promise<ProductSerialNumber>;
  getWarrantyClaims(companyId: number): Promise<WarrantyClaim[]>;
  createWarrantyClaim(data: InsertWarrantyClaim & { companyId: number; createdBy?: string | null }): Promise<WarrantyClaim>;
  updateWarrantyClaim(id: number, companyId: number, data: Partial<InsertWarrantyClaim>): Promise<WarrantyClaim>;
  getLaybys(companyId: number): Promise<(Layby & { items: LaybyItem[]; payments: LaybyPayment[] })[]>;
  createLayby(companyId: number, data: InsertLayby & { items: InsertLaybyItem[]; createdBy?: string | null; branchId?: number | null }): Promise<Layby>;
  addLaybyPayment(laybyId: number, companyId: number, data: InsertLaybyPayment & { createdBy?: string | null; branchId?: number | null }): Promise<LaybyPayment>;

  // Invoices
  getInvoicesPaginated(companyId: number, page?: number, limit?: number, search?: string, status?: string, type?: string, dateFrom?: Date, dateTo?: Date, isPos?: boolean, branchId?: number, customerId?: string, documentScope?: "invoice" | "quotation"): Promise<{ data: (Invoice & { customer?: Customer; latestError?: { message: string, color: string }; relatedInvoiceNumber?: string | null; linkedDocuments?: Array<{ id: number; invoiceNumber: string; transactionType: string | null }> })[]; total: number; pages: number; stats: { fiscalizedCount: number; pendingCount: number; failedCount: number; issuedCount: number; draftCount: number; openCount: number } }>;
  getInvoices(companyId: number, branchId?: number): Promise<(Invoice & { customer?: Customer })[]>;
  getInvoiceByNumber(companyId: number, invoiceNumber: string): Promise<Invoice | undefined>;
  getInvoice(id: number): Promise<(Invoice & { items: (InvoiceItem & { product?: Product })[]; customer?: Customer; validationErrors?: any[]; relatedInvoiceNumber?: string; relatedInvoiceDate?: Date | null; relatedFiscalCode?: string; relatedReceiptGlobalNo?: number; relatedReceiptCounter?: number; vehicle?: any; vehicleCosts?: any[] }) | undefined>;
  getInvoiceWithItems(id: number): Promise<(Invoice & { items: (InvoiceItem & { product?: Product })[]; customer?: Customer; validationErrors?: any[]; relatedInvoiceNumber?: string; relatedInvoiceDate?: Date | null; relatedFiscalCode?: string; relatedReceiptGlobalNo?: number; relatedReceiptCounter?: number; vehicle?: any; vehicleCosts?: any[] }) | undefined>;
  createInvoice(invoice: CreateInvoiceRequest, tx?: any, draftNoteId?: number): Promise<Invoice>;
  getAcceptedReceiptLines(invoiceId: number): Promise<any[]>;
  createInvoiceItem(item: InsertInvoiceItem): Promise<InvoiceItem>;
  updateInvoice(id: number, data: Partial<InsertInvoice>): Promise<Invoice>;
  deleteInvoice(id: number): Promise<void>;
  fiscalizeInvoice(id: number, fiscalData: { fiscalCode: string; qrCodeData: string; fiscalSignature?: string; fiscalDayNo?: number; receiptCounter?: number; receiptGlobalNo?: number; syncedWithFdms?: boolean; fdmsStatus?: string; validationStatus?: string; lastValidationAttempt?: Date }): Promise<Invoice>;
  createValidationErrors(errors: Array<{ invoiceId: number; errorCode: string; errorMessage: string; errorColor: string; requiresPreviousReceipt: boolean }>): Promise<void>;

  // Tax Config
  getTaxTypes(companyId?: number): Promise<TaxType[]>;
  createTaxType(taxType: InsertTaxType & { companyId: number }): Promise<TaxType>;
  updateTaxType(id: number, companyId: number, taxType: Partial<InsertTaxType>): Promise<TaxType | undefined>;
  getTaxCategories(companyId?: number): Promise<TaxCategory[]>;
  createTaxCategory(category: InsertTaxCategory & { companyId: number }): Promise<TaxCategory>;
  updateTaxCategory(id: number, companyId: number, category: Partial<InsertTaxCategory>): Promise<TaxCategory | undefined>;
  syncTaxTypes(companyId: number, zimraTaxes: any[]): Promise<TaxType[]>;
  syncLekukaTaxes(companyId: number, gatewayTaxes: any[], environment: "test" | "production"): Promise<{ synced: TaxType[]; added: number; updated: number; deactivated: number }>;
  remapLekukaTaxesForEnv(companyId: number, environment: "test" | "production"): Promise<{ remappedProducts: number; remappedLevies: number; unmapped: Array<{ kind: string; productId?: number; taxTypeId: number; reason: string }> }>;

  // Currencies
  getCurrencies(companyId: number): Promise<Currency[]>;
  createCurrency(currency: InsertCurrency): Promise<Currency>;
  updateCurrency(id: number, currency: Partial<InsertCurrency>): Promise<Currency>;
  deleteCurrency(id: number): Promise<void>;

  // User Management
  getCompanyUsers(companyId: number): Promise<(User & { role: string; companyRoleId?: number | null; companyRoleName?: string | null })[]>;
  addUserToCompany(userId: string, companyId: number, role: string, companyRoleId?: number): Promise<void>;
  updateUserRole(userId: string, companyId: number, role: string): Promise<void>;
  assignUserCompanyRole(userId: string, companyId: number, companyRoleId: number | null): Promise<void>;
  removeUserFromCompany(userId: string, companyId: number): Promise<void>;
  getCompanyUserRole(userId: string, companyId: number): Promise<string | undefined>;
  getCompanyMembership(userId: string, companyId: number): Promise<{ legacyRole: string; companyRoleId: number | null } | undefined>;

  // Roles & Permissions
  seedDefaultRolesForCompany(companyId: number): Promise<void>;
  getCompanyRoles(companyId: number): Promise<(CompanyRole & { permissions: string[] })[]>;
  getCompanyRole(roleId: number, companyId: number): Promise<(CompanyRole & { permissions: string[] }) | undefined>;
  createCompanyRole(companyId: number, data: { name: string; description?: string; permissions: string[] }): Promise<CompanyRole & { permissions: string[] }>;
  updateCompanyRole(roleId: number, companyId: number, data: { name?: string; description?: string; permissions?: string[] }): Promise<CompanyRole & { permissions: string[] }>;
  deleteCompanyRole(roleId: number, companyId: number): Promise<void>;
  getRolePermissions(roleId: number): Promise<string[]>;

  // Approvals
  createApprovalRequest(data: InsertApprovalRequest): Promise<ApprovalRequest>;
  getApprovalRequest(id: number, companyId: number): Promise<ApprovalRequest | undefined>;
  getApprovalRequests(companyId: number, status?: string): Promise<(ApprovalRequest & { requesterName?: string; reviewerName?: string })[]>;
  updateApprovalRequest(id: number, companyId: number, data: Partial<ApprovalRequest>): Promise<ApprovalRequest>;
  /** Atomically claim a pending request; returns undefined if another reviewer won. */
  claimApprovalRequest(id: number, companyId: number, reviewerId: string): Promise<ApprovalRequest | undefined>;
  /** Terminal failure: a failed execution may have produced side effects. */
  failApprovalRequest(id: number, companyId: number, error: string): Promise<void>;
  /** Administrator closes a failed execution after manual reconciliation. */
  resolveFailedApprovalRequest(id: number, companyId: number, adminId: string, notes: string): Promise<ApprovalRequest | undefined>;
  getPendingApprovalCount(companyId: number): Promise<number>;

  // Partnerships
  getCompanyPartners(companyId: number, includeInactive?: boolean): Promise<CompanyPartner[]>;
  getCompanyPartner(partnerId: number, companyId: number): Promise<CompanyPartner | undefined>;
  createCompanyPartner(companyId: number, data: Partial<InsertCompanyPartner>): Promise<CompanyPartner>;
  updateCompanyPartner(partnerId: number, companyId: number, data: Partial<InsertCompanyPartner>): Promise<CompanyPartner>;
  deactivateCompanyPartner(partnerId: number, companyId: number): Promise<void>;
  getReportPartnershipSales(companyId: number, startDate: Date, endDate: Date, partnerId?: number): Promise<{
    summary: { partnerId: number | null; partnerName: string; invoiceCount: number; grossTotal: number; partnerShare: number; issuerShare: number }[];
    invoices: any[];
  }>;

  // Analytics
  getCompanyStats(companyId: number): Promise<{ totalRevenue: number; pendingAmount: number; invoicesCount: number; customersCount: number }>;
  getRevenueOverTime(companyId: number, days?: number): Promise<{ date: string; amount: number }[]>;
  getFiscalYearStats(companyId: number, currency?: string): Promise<{
    totalSales: number;
    totalReceipts: number;
    totalExpenses: number;
    monthlyData: { month: string; sales: number; expenses: number }[];
  }>;
  calculateFiscalCounters(companyId: number, fiscalDayNo: number, deviceBranchId?: number): Promise<FiscalDayCounter[]>;

  // Locking
  lockInvoice(id: number, userId: string): Promise<boolean>;
  unlockInvoice(id: number, userId: string): Promise<void>;

  // Atomic counter claim — prevents race conditions on concurrent fiscalizations
  claimNextReceiptNumbers(companyId: number, branchId?: number): Promise<{ receiptGlobalNo: number; receiptCounter: number }>;

  // Utils
  getNextInvoiceNumber(companyId: number, prefix: string): Promise<string>;
  generateNextDeviceSerial(companyId: number): Promise<string>;

  // Payments
  createPayment(payment: InsertPayment & { companyId: number; skipLedger?: boolean }, tx?: any): Promise<Payment>;
  getPayments(invoiceId: number, companyId: number): Promise<Payment[]>;
  getPayment(id: number): Promise<(Payment & { invoice?: Invoice; customer?: Customer; company?: Company }) | undefined>;
  deletePayment(id: number): Promise<void>;

  // Reports
  getStatementData(customerId: number, startDate: Date, endDate: Date, currency?: string): Promise<{
    customer: Customer;
    openingBalance: number;
    closingBalance: number;
    transactions: any[];
  }>;
  getSalesReport(companyId: number, startDate: Date, endDate: Date, cashierId?: string, ownerGroup?: string): Promise<any[]>;
  getPaymentsReport(companyId: number, startDate: Date, endDate: Date): Promise<any[]>;
  getFiscalReportData(companyId: number, date: Date, cashierId?: string): Promise<any>;

  // Audit Logs
  createAuditLog(log: InsertAuditLog): Promise<AuditLog>;
  getAuditLogs(companyId: number, limit?: number): Promise<AuditLog[]>;

  // Recurring Invoices
  getRecurringInvoices(companyId: number): Promise<RecurringInvoice[]>;
  getDueRecurringInvoices(): Promise<RecurringInvoice[]>;
  createRecurringInvoice(data: InsertRecurringInvoice): Promise<RecurringInvoice>;
  updateRecurringInvoice(id: number, data: Partial<InsertRecurringInvoice>): Promise<RecurringInvoice>;
  deleteRecurringInvoice(id: number): Promise<void>;

  // Quotations
  getQuotations(companyId: number): Promise<Quotation[]>;
  getQuotation(id: number): Promise<(Quotation & { items: QuotationItem[]; customer?: Customer }) | undefined>;
  getInvoice(id: number): Promise<(Invoice & { items: (InvoiceItem & { product?: Product })[]; customer?: Customer; validationErrors?: any[]; relatedInvoiceNumber?: string; relatedInvoiceDate?: Date | null; relatedFiscalCode?: string; relatedReceiptGlobalNo?: number; relatedReceiptCounter?: number; vehicle?: any; vehicleCosts?: any[] }) | undefined>;
  createQuotation(data: InsertQuotation & { items: InsertQuotationItem[] }): Promise<Quotation>;

  updateQuotation(id: number, data: Partial<InsertQuotation> & { items?: InsertQuotationItem[] }, reviseIssued?: boolean): Promise<Quotation>;
  deleteQuotation(id: number): Promise<void>;
  getNextQuotationNumber(companyId: number): Promise<string>;

  // ZIMRA Logs
  createZimraLog(log: InsertZimraLog): Promise<ZimraLog>;
  getZimraLogs(invoiceId: number): Promise<ZimraLog[]>;
  getCompanyZimraLogs(companyId: number, limit?: number): Promise<ZimraLog[]>;

  // API Logs (Incoming)
  createApiLog(log: typeof apiLogs.$inferInsert): Promise<ApiLog>;
  getApiLogs(companyId: number, limit?: number): Promise<ApiLog[]>;
  // ZIMRA Helpers
  resolveGreyErrors(companyId: number, fiscalDayNo: number, skipInvoiceId?: number): Promise<void>;
  getInvoicesByFiscalDay(companyId: number, fiscalDayNo: number, deviceBranchId?: number): Promise<Invoice[]>;
  getAllCompanies(): Promise<Company[]>;

  // Job Logs
  createJobLog(log: InsertJobLog): Promise<JobLog>;
  updateJobLog(id: number, data: Partial<InsertJobLog>): Promise<JobLog>;
  getJobLogs(filters?: { jobName?: string; status?: string; companyId?: number; limit?: number }): Promise<JobLog[]>;
  getJobLogById(id: number): Promise<JobLog | null>;
  getJobReport(jobName?: string, startDate?: Date, endDate?: Date): Promise<any>;

  // Subscriptions
  createSubscription(data: InsertSubscription): Promise<Subscription>;
  getSubscription(id: number): Promise<Subscription | undefined>;
  getSubscriptionByReference(reference: string): Promise<Subscription | undefined>;
  updateSubscription(id: number, data: Partial<Subscription>): Promise<Subscription>;
  getActiveSubscriptionByDevice(companyId: number, deviceSerialNo: string, macAddress: string): Promise<Subscription | undefined>;
  getSubscriptionsByCompany(companyId: number): Promise<Subscription[]>;
  hasActiveSubscriptionByMac(companyId: number, macAddress: string): Promise<boolean>;

  // POS
  getPosHolds(companyId: number, userId: string, branchId?: number): Promise<PosHold[]>;
  createPosHold(data: InsertPosHold): Promise<PosHold>;
  deletePosHold(id: number, userId: string): Promise<void>;
  bulkConvertServicesToProducts(companyId: number, productIds: number[]): Promise<void>;
  getPosShifts(companyId: number, userId: string, branchId?: number): Promise<PosShift[]>;
  getActivePosShift(companyId: number, userId: string, branchId?: number): Promise<PosShift | undefined>;
  getPosSales(companyId: number, startDate: Date, endDate: Date, cashierId?: string, paymentMethod?: string, status?: string, search?: string, branchId?: number, ownerGroup?: string): Promise<any[]>;
  getFinancialSummary(companyId: number, dateFrom?: Date, dateTo?: Date, cashierId?: string, drillDown?: boolean, ownerGroup?: string): Promise<any>;
  getARAgingReport(companyId: number, asOfDate?: Date, originalCurrency?: string): Promise<any[]>;
  getAPAgingReport(companyId: number, asOfDate?: Date, originalCurrency?: string): Promise<any[]>;
  getCostCenterReport(companyId: number, startDate?: Date, endDate?: Date, costCenterId?: number): Promise<any[]>;

  // Fixed Assets
  getFixedAssets(companyId: number): Promise<FixedAsset[]>;
  createFixedAsset(data: InsertFixedAsset, fundingId: number, userId: string, requestId: string): Promise<FixedAsset>;
  runDepreciation(companyId: number, asOfDate: Date, userId: string): Promise<{ success: boolean; depreciatedCount: number; amount: number }>;
  getDepreciationRuns(companyId: number): Promise<any[]>;
  
  // Financial Periods
  getFinancialPeriods(companyId: number): Promise<FinancialPeriod[]>;
  createFinancialPeriod(data: InsertFinancialPeriod): Promise<FinancialPeriod>;
  toggleFinancialPeriod(id: number, status: string, companyId?: number): Promise<FinancialPeriod>;
  runYearEndClose(companyId: number, asOfDate: Date, currentYearEarningsCode?: string, retainedEarningsCode?: string): Promise<void>;
  createPosShift(data: InsertPosShift): Promise<PosShift>;
  updatePosShift(id: number, userId: string, data: Partial<PosShift>): Promise<PosShift>;

  // Product Categories
  getProductCategories(companyId: number): Promise<ProductCategory[]>;
  createProductCategory(data: InsertProductCategory & { companyId: number }): Promise<ProductCategory>;
  deleteProductCategory(id: number, companyId: number): Promise<void>;

  // Reports
  getSalesByCategory(companyId: number, startDate: Date, endDate: Date): Promise<{ category: string; totalSales: number; count: number; byCurrency?: Record<string, number> }[]>;
  getSalesByUser(companyId: number, startDate: Date, endDate: Date): Promise<{ userId: string; userName: string; totalSales: number; count: number; byCurrency?: Record<string, number> }[]>;
  getProductPerformance(companyId: number, startDate: Date, endDate: Date, isPosOnly?: boolean): Promise<{ productId: number; productName: string; quantity: number; revenue: number }[]>;

  // Maintenance
  clearTestInvoices(companyId: number): Promise<number>;

  // Suppliers
  getSuppliers(companyId: number): Promise<(Supplier & { balance?: number })[]>;
  getSupplier(id: number): Promise<Supplier | undefined>;
  createSupplier(data: InsertSupplier & { companyId: number }, actor?:string): Promise<Supplier>;
  updateSupplier(id: number, data: Partial<InsertSupplier>, actor?:string): Promise<Supplier | undefined>;
  createSupplierInvoice(data: InsertSupplierInvoice & { items: Array<Omit<InsertSupplierInvoiceItem, "supplierInvoiceId">>, createdBy?: string, onAfterInsert?: (tx: any, invoiceId: number) => Promise<void> }): Promise<SupplierInvoice>;
  createSupplierPayment(data: InsertSupplierPayment, options?: {
    supplierVersion?:number;
    skipInvoiceUpdate?: boolean;
    onAfterInsert?: (tx: any, paymentId: number) => Promise<AppliedAmount[]>;
  }): Promise<SupplierPayment>;
  getSupplierInvoices(companyId: number): Promise<any[]>;
  getSupplierPayments(companyId: number): Promise<any[]>;

  // Inventory Transactions
  getInventoryTransactions(companyId: number, productId?: number, ownerGroup?: string, branchId?: number): Promise<InventoryTransaction[]>;
  createInventoryTransaction(data: InsertInventoryTransaction & { companyId: number }): Promise<InventoryTransaction>;
  createInventoryValuationSnapshot(companyId: number, asOfDate: Date, userId?: string, branchId?: number): Promise<any>;

  // Expenses
  getExpenses(companyId: number): Promise<Expense[]>;
  createExpense(data: InsertExpense & { companyId: number }, actor?: string): Promise<Expense>;
  postPaidExpense(expense: Expense, tx: any, actor?: string): Promise<JournalEntry>;
  updateExpense(id: number, data: Partial<InsertExpense>, companyId?: number): Promise<Expense | undefined>;

  // Reports & Analytics
  getStockValuationReport(companyId: number, ownerGroup?: string): Promise<any[]>;

  // Report Module Methods
  getReportSalesSummary(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ date: string; invoiceCount: number; subtotal: string; taxAmount: string; total: string }[]>;
  getReportSalesByCustomer(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ customerId: number; customerName: string; invoiceCount: number; total: string }[]>;
  getReportSalesByItem(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ productId: number | null; description: string; quantitySold: string; revenue: string }[]>;
  getReportArAgingSummary(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ currency: string; customerId: number; customerName: string; current: string; days1_30: string; days31_60: string; days61_90: string; days90plus: string; total: string }[]>;
  getReportInvoiceDetails(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ currency: string; invoiceId: number; invoiceNumber: string; customerName: string; issueDate: string; dueDate: string; status: string; total: string; paidAmount: string; balanceDue: string }[]>;
  getReportCustomerBalanceSummary(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ currency: string; customerId: number; customerName: string; totalInvoiced: string; totalPaid: string; balance: string }[]>;
  getReportReceivableDetails(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ currency: string; invoiceId: number; invoiceNumber: string; customerName: string; issueDate: string; total: string; paidAmount: string; balanceDue: string; status: string }[]>;
  getReportBadDebts(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ currency: string; invoiceId: number; invoiceNumber: string; customerName: string; dueDate: string; daysOverdue: number; balanceDue: string }[]>;
  getReportTimeToGetPaid(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ currency: string; invoiceId: number; invoiceNumber: string; customerName: string; issueDate: string; paymentDate: string; daysToPayment: number; amount: string }[]>;
  getReportWithholdingTax(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ currency: string; invoiceId: number; invoiceNumber: string; customerName: string; issueDate: string; withheldAmount: string; total: string }[]>;
  getReportExpenseDetails(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ expenseId: number; expenseDate: string; category: string; description: string; supplierName: string | null; paymentMethod: string | null; reference: string | null; amount: string; currency: string }[]>;
  getReportExpensesByCategory(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ currency: string; category: string; total: string; percentage: string; count: number }[]>;
  getReportTaxSummary(companyId: number, start: Date, end: Date, branchId?: number): Promise<{ taxCode: string; taxName: string; taxRate: string; taxableAmount: string; outputTax: string; inputTax: string; netVat: string }[]>;
  getOperationalMetrics(companyId: number, startDate: Date, endDate: Date): Promise<{ atv: number; profitMargin: number; itemsPerReceipt: number; totalRevenue: number; totalCogs: number; totalRevenueByCurrency?: Record<string, number> }>;
  getLowStockItems(companyId: number): Promise<(Product & { categoryName?: string })[]>;
  getReportStockOnHand(companyId: number, ownerGroup?: string): Promise<{ currency: string; productId: number; name: string; sku: string | null; category: string | null; stockLevel: string; unitCost: string; totalValue: string }[]>;
  getReportInventoryMovements(companyId: number, start: Date, end: Date, ownerGroup?: string): Promise<{ currency: string; transactionId: number; date: string; productName: string; type: string; quantity: string; unitCost: string | null; reference: string | null; notes: string | null }[]>;
  getReportStockAdjustments(companyId: number, start: Date, end: Date, ownerGroup?: string): Promise<{ currency: string; transactionId: number; date: string; productName: string; sku: string | null; type: string; quantity: string; unitCost: string | null; totalCost: string | null; referenceType: string | null; reference: string | null; notes: string | null; userName: string | null }[]>;
  getReportPurchaseHistory(companyId: number, start: Date, end: Date, ownerGroup?: string): Promise<{ currency: string; transactionId: number; date: string; productName: string; supplierName: string | null; quantity: string; unitCost: string; totalCost: string; reference: string | null }[]>;
  getReportDeadStock(companyId: number, start: Date, end: Date, branchId?: number): Promise<any[]>;
  getReportProfitMargins(companyId: number, start: Date, end: Date, branchId?: number): Promise<any[]>;
  getOperationalDailyReport(companyId: number, start: Date, end: Date): Promise<any>;
  getOperationalWeeklyReport(companyId: number, start: Date, end: Date): Promise<any>;
  getOperationalMonthlyReport(companyId: number, start: Date, end: Date): Promise<any>;
  getStockMovementReport(companyId: number, start: Date, end: Date): Promise<any>;

  // Stock Takes
  getStockTakes(companyId: number): Promise<StockTake[]>;
  getStockTake(id: number, companyId?: number): Promise<(StockTake & { items: (StockTakeItem & { product: Product })[] }) | undefined>;
  createStockTake(data: InsertStockTake): Promise<StockTake>;
  updateStockTake(id: number, data: Partial<StockTake>, companyId?: number): Promise<StockTake>;
  createStockTakeItems(items: InsertStockTakeItem[], companyId?: number): Promise<void>;
  updateStockTakeItem(id: number, data: Partial<StockTakeItem>, companyId?: number): Promise<void>;
  deleteStockTakeItem(id: number): Promise<void>;

  // Restaurant & BOM
  getRestaurantSections(companyId: number): Promise<RestaurantSection[]>;
  createRestaurantSection(section: InsertRestaurantSection): Promise<RestaurantSection>;
  getRestaurantTables(sectionId: number): Promise<RestaurantTable[]>;
  updateRestaurantTable(id: number, table: Partial<RestaurantTable>): Promise<RestaurantTable>;
  createRestaurantTable(table: InsertRestaurantTable): Promise<RestaurantTable>;
  getRecipeItems(productId: number): Promise<any[]>;
  setRecipeItems(productId: number, items: InsertRecipeItem[]): Promise<void>;

  // Pharmacy / Batches / Variations
  getProductVariations(productId: number): Promise<ProductVariation[]>;
  createProductVariation(variation: InsertProductVariation): Promise<ProductVariation>;
  getProductBatches(productId: number): Promise<ProductBatch[]>;
  getExpiringBatches(companyId: number, days: number): Promise<any[]>;
  createProductBatch(batch: InsertProductBatch): Promise<ProductBatch>;
  getActiveBatches(productId: number): Promise<ProductBatch[]>;

  // Order Status Display (Restaurant)
  getActiveOrders(companyId: number): Promise<any[]>;

  // Branches
  getBranches(companyId: number): Promise<Branch[]>;
  getBranch(id: number): Promise<Branch | undefined>;
  createBranch(data: InsertBranch): Promise<Branch>;
  updateBranch(id: number, data: Partial<Branch>): Promise<Branch>;
  deleteBranch(id: number): Promise<void>;
  getUserBranches(userId: string): Promise<Branch[]>;
  addUserToBranch(userId: string, branchId: number, role?: string): Promise<void>;

  // Cost Centers
  getCostCenters(companyId: number): Promise<CostCenter[]>;
  getCostCenter(id: number): Promise<CostCenter | undefined>;
  createCostCenter(data: InsertCostCenter): Promise<CostCenter>;
  updateCostCenter(id: number, data: Partial<CostCenter>): Promise<CostCenter>;
  deleteCostCenter(id: number): Promise<void>;

  // Branch Stock
  getBranchStock(branchId: number, productId: number): Promise<BranchStock | undefined>;
  updateBranchStock(branchId: number, productId: number, stockLevel: string): Promise<void>;
  getBranchStocks(branchId: number): Promise<(BranchStock & { product: Product })[]>;

  // Price Adjustments
  recordPriceAdjustment(data: InsertPriceAdjustment): Promise<PriceAdjustment>;
  getPriceHistory(productId: number, variationId?: number): Promise<(PriceAdjustment & { user?: { username: string } })[]>;

  // Combined Inventory Adjustments
  adjustInventory(companyId: number, data: { productId: number, branchId?: number, quantity: string | number, type: string, notes?: string, userId: string }): Promise<void>;

  // Accounting
  getAccounts(companyId: number): Promise<Account[]>;
  getAccountById(companyId: number, id: number): Promise<Account | undefined>;
  getAccountByCode(companyId: number, code: string): Promise<Account | undefined>;
  createAccount(data: InsertAccount): Promise<Account>;
  initializeCompanyAccounts(companyId: number): Promise<void>;
  getJournalEntries(companyId: number, dateFrom?: Date, dateTo?: Date, branchId?: number): Promise<any[]>;
  getJournalEntryDrafts(companyId: number): Promise<any[]>;
  createJournalEntryDraft(companyId: number, data: InsertJournalEntryDraft & { lines: LedgerPostLine[] }): Promise<any>;
  postJournalEntryDraft(companyId: number, draftId: number, userId?: string): Promise<JournalEntry>;
  getLedgerEntries(companyId: number, accountId?: number, dateFrom?: Date, dateTo?: Date, branchId?: number, costCenterId?: number, scope?: "cashbook" | "credit-sales"): Promise<any[]>;
  getTrialBalance(companyId: number, date?: Date, branchId?: number, costCenterId?: number): Promise<any[]>;
  getVatReturn(companyId: number, fromDate?: Date, toDate?: Date): Promise<{ outputVat: number; inputVat: number; netVat: number; outputVatByCurrency: Record<string, number>; inputVatByCurrency: Record<string, number>; netVatByCurrency: Record<string, number>; dailyBreakdown: any[]; inputVatBreakdown?: any[]; outputVatBreakdown?: any[]; includedInvoiceCount: number; availableCurrencies: string[]; }>;
  postToLedger(companyId: number, entryData: LedgerPostData, tx?: any): Promise<JournalEntry>;
  
  // Bank Reconciliation
  uploadBankStatement(data: InsertBankStatement, lines: InsertBankStatementLine[]): Promise<BankStatement>;
  getBankStatements(companyId: number, accountId?: number): Promise<BankStatement[]>;
  getBankStatementLines(companyId: number, statementId: number): Promise<BankStatementLine[]>;
  getUnreconciledLedger(companyId: number, accountId: number): Promise<any[]>;
  reconcileBankLine(companyId: number, lineId: number, ledgerEntryId: number): Promise<void>;
  autoReconcile(companyId: number, statementId: number): Promise<number>;
  createCashTransaction(data: { companyId: number, type: 'RECEIPT' | 'PAYMENT', bankAccountId: number, counterpartyAccountId: number, amount: number, date: Date, description: string, reference?: string, currency?: string, exchangeRate?: number, branchId?: number, method?: string, counterpartyName?: string, createdBy?: string }): Promise<JournalEntry>;

  // Recovered Methods
  getBudgets(companyId: number): Promise<any[]>;
  createBudget(data: any): Promise<any>;
  createBillOfMaterial(data: any): Promise<any>;
  createWorkOrder(data: any): Promise<any>;
  completeWorkOrder(id: number, goodQty: number, rejectedQty: number, userId: string): Promise<any>;

  // Payroll Elements & Audits
  createPayrollElement(data: InsertPayrollElement): Promise<PayrollElement>;
  updatePayrollElement(id: number, data: Partial<InsertPayrollElement>): Promise<PayrollElement>;
  deletePayrollElement(id: number): Promise<void>;
  listPayrollElements(companyId: number): Promise<PayrollElement[]>;
  createPayrollAudit(data: InsertPayrollCalculationAudit): Promise<PayrollCalculationAudit>;
  listPayrollAudits(runEmployeeId: number): Promise<PayrollCalculationAudit[]>;
}

export class DatabaseStorage implements IStorage {
  // Short-lived membership cache. Every guarded endpoint calls
  // getCompanyMembership (often twice: access check + permission check), and
  // each lookup is a multi-second round-trip on a high-latency link.
  // Trade-off: role changes take up to MEMBERSHIP_CACHE_TTL_MS to reflect.
  private static membershipCache = new Map<string, { value: { legacyRole: string; companyRoleId: number | null } | undefined; expiresAt: number }>();
  private static readonly MEMBERSHIP_CACHE_TTL_MS = 60_000;

  private roundMoney(value: number): number {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  private async requireDeletableInvoice(id: number) {
    const [invoice] = await db
      .select({
        id: invoices.id,
        status: invoices.status,
        fiscalCode: invoices.fiscalCode,
        fiscalSignature: invoices.fiscalSignature,
        qrCodeData: invoices.qrCodeData,
        verificationCode: invoices.verificationCode,
        submissionId: invoices.submissionId,
        syncedWithFdms: invoices.syncedWithFdms,
        fdmsStatus: invoices.fdmsStatus,
        isFiscalized: invoices.isFiscalized,
      })
      .from(invoices)
      .where(eq(invoices.id, id))
      .limit(1);

    if (!invoice) throw new Error("Invoice not found");

    const status = String(invoice.status || "").toLowerCase();
    if (!DELETABLE_INVOICE_STATUSES.has(status) || invoiceFiscalEvidence(invoice).length > 0) {
      throw new Error("Only drafts without fiscal receipts can be deleted.");
    }

    return invoice;
  }

  private async requireDeletablePayment(id: number) {
    const [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.id, id))
      .limit(1);

    if (!payment) throw new Error("Payment not found");
    if (payment.journalEntryId || payment.clearingJournalEntryId || payment.clearedAt || payment.isDeposit) {
      throw new Error("Posted, cleared or deposit receipts cannot be deleted. Use a reversal instead.");
    }

    const [activeAllocation] = await db
      .select({ id: paymentAllocations.id })
      .from(paymentAllocations)
      .where(and(
        eq(paymentAllocations.paymentId, id),
        isNull(paymentAllocations.reversedAt),
      ))
      .limit(1);
    if (activeAllocation) {
      throw new Error("This receipt is allocated to an invoice and cannot be deleted. Reverse the allocation first.");
    }

    return payment;
  }

  private async normalizeLedgerLines(
    companyId: number,
    lines: LedgerPostLine[],
    tx: any = db,
    defaults: { currency?: string; exchangeRate?: number | string } = {}
  ): Promise<Array<{
    accountId: number;
    accountCode: string;
    accountName: string;
    type: "DEBIT" | "CREDIT";
    amount: number;
    baseAmount: number;
    currency: string;
    exchangeRate: number;
    lineOrdinal: number;
    memo?: string;
    branchId?: number | null;
    costCenterId?: number | null;
    departmentId?: number | null;
    segmentId?: number | null;
    vatTypeId?: number | null;
    vatAmount?: number | null;
    withholdingTaxAmount?: number | null;
  }>> {
    const normalized = [];
    const defaultCurrency = String(defaults.currency || "USD").trim().toUpperCase() || "USD";
    const defaultRate = Number(defaults.exchangeRate ?? 1);
    if (!Number.isFinite(defaultRate) || defaultRate <= 0) {
      throw new Error(`Invalid exchange rate: ${defaults.exchangeRate}`);
    }

    for (const line of lines || []) {
      const debit = Number(line.debit || 0);
      const credit = Number(line.credit || 0);
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) {
        throw new Error("Journal line amounts must be non-negative finite numbers");
      }
      if (debit > 0 && credit > 0) {
        throw new Error("A journal line cannot have both positive debit and credit amounts");
      }
      const amount = Number(line.amount ?? (debit > 0 ? debit : credit));
      const type = line.type ?? (debit > 0 ? "DEBIT" : "CREDIT");
      if (!Number.isFinite(amount) || amount < 0) {
        throw new Error("Journal line amounts must be non-negative finite numbers");
      }
      if (amount === 0) {
        // Empty voucher placeholder lines are harmless; a targeted account line is not.
        if (line.accountCode || line.accountId) {
          throw new Error("Journal line amount must be greater than zero");
        }
        continue;
      }

      if (type !== "DEBIT" && type !== "CREDIT") {
        throw new Error("Journal lines must be marked as DEBIT or CREDIT");
      }

      const currency = String(line.currency ?? defaultCurrency).trim().toUpperCase() || "USD";
      const exchangeRate = Number(line.exchangeRate ?? defaultRate);
      if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
        throw new Error(`Invalid exchange rate on ledger line: ${line.exchangeRate}`);
      }
      let baseAmount: number;
      if (line.baseAmount != null) {
        const parsedBase = Number(line.baseAmount);
        if (!Number.isFinite(parsedBase) || parsedBase <= 0) {
          throw new Error("Journal line baseAmount must be a positive finite number");
        }
        baseAmount = this.roundMoney(parsedBase);
      } else {
        baseAmount = this.roundMoney(amount / exchangeRate);
      }

      const accountWhere = line.accountCode
        ? and(eq(accounts.companyId, companyId), eq(accounts.code, line.accountCode))
        : and(eq(accounts.companyId, companyId), eq(accounts.id, Number(line.accountId)));
      const [account] = await tx.select().from(accounts).where(accountWhere);
      if (!account) {
        const identifier = line.accountCode ? `code ${line.accountCode}` : `ID ${line.accountId}`;
        throw new Error(`Account ${identifier} not found for company ${companyId}`);
      }

      if (account.isActive === false) throw new Error("Cannot post to inactive account " + account.code);

      // Use source dimensions or account defaults when available. A company
      // can use analytical dimensions on some transactions and omit them on others.
      const costCenterId = line.costCenterId
        ? Number(line.costCenterId)
        : (account.defaultCostCenterId ?? null);
      if (costCenterId) {
        const [cc] = await tx.select({ id: costCenters.id }).from(costCenters)
          .where(and(eq(costCenters.id, costCenterId), eq(costCenters.companyId, companyId)))
          .limit(1);
        if (!cc) throw new Error(`Cost centre ${costCenterId} not found for company ${companyId}`);
      }

      let departmentId = line.departmentId
        ? Number(line.departmentId)
        : (account.defaultDepartmentId ?? null);
      if (!departmentId && costCenterId) {
        const [departmentByCostCenter] = await tx.select({ id: departments.id }).from(departments)
          .where(and(eq(departments.companyId, companyId), eq(departments.costCenterId, costCenterId)))
          .limit(1);
        departmentId = departmentByCostCenter?.id ?? null;
      }
      if (departmentId) {
        const [department] = await tx.select({ id: departments.id }).from(departments)
          .where(and(eq(departments.id, departmentId), eq(departments.companyId, companyId)))
          .limit(1);
        if (!department) throw new Error(`Department ${departmentId} not found for company ${companyId}`);
      }

      const segmentId = line.segmentId ? Number(line.segmentId) : null;
      if (segmentId) {
        const [seg] = await tx.select({ id: accountingSegments.id }).from(accountingSegments)
          .where(and(eq(accountingSegments.id, segmentId), eq(accountingSegments.companyId, companyId)))
          .limit(1);
        if (!seg) throw new Error(`Segment ${segmentId} not found for company ${companyId}`);
      }

      normalized.push({
        accountId: account.id,
        accountCode: account.code,
        accountName: account.name,
        type,
        amount,
        baseAmount,
        currency,
        exchangeRate,
        lineOrdinal: normalized.length,
        memo: line.memo,
        branchId: line.branchId ?? null,
        costCenterId,
        departmentId,
        segmentId,
        vatTypeId: line.vatTypeId ?? null,
        vatAmount: line.vatAmount ?? null,
        withholdingTaxAmount: line.withholdingTaxAmount ?? null,
      });
    }

    return normalized;
  }

  private assertBalancedLedgerLines(lines: Array<{ type: "DEBIT" | "CREDIT"; amount: number; baseAmount?: number; currency?: string }>) {
    if (lines.length < 2) {
      throw new Error("A journal entry must contain at least two lines");
    }

    const totalBaseDebit = lines
      .filter((line) => line.type === "DEBIT")
      .reduce((sum, line) => sum + Number(line.baseAmount ?? line.amount), 0);
    const totalBaseCredit = lines
      .filter((line) => line.type === "CREDIT")
      .reduce((sum, line) => sum + Number(line.baseAmount ?? line.amount), 0);

    if (Math.abs(totalBaseDebit - totalBaseCredit) > 0.005) {
      throw new Error(`Journal entry is out of balance (base currency). Debits: ${totalBaseDebit.toFixed(2)}, Credits: ${totalBaseCredit.toFixed(2)}`);
    }

    const currencies = new Set(lines.map((line) => String(line.currency || "USD").trim().toUpperCase()));
    if (currencies.size <= 1) {
      const totalDebit = lines
        .filter((line) => line.type === "DEBIT")
        .reduce((sum, line) => sum + Number(line.amount), 0);
      const totalCredit = lines
        .filter((line) => line.type === "CREDIT")
        .reduce((sum, line) => sum + Number(line.amount), 0);

      if (Math.abs(totalDebit - totalCredit) > 0.005) {
        throw new Error(`Journal entry is out of balance. Debits: ${totalDebit.toFixed(2)}, Credits: ${totalCredit.toFixed(2)}`);
      }
    }
  }

  private async checkControlAccounts(companyId: number, lines: Array<{ accountId: number; accountName: string; accountCode: string }>, referenceType?: string, tx: any = db) {
    const normalizedRef = referenceType ? referenceType.toUpperCase() : undefined;
    const isManual = !normalizedRef || ["JOURNAL", "MANUAL", "GENERAL", "CASHBOOK", "EXPENSE"].includes(normalizedRef);
    if (!isManual) return; // Permit system postings

    const accountIds = lines.map(line => line.accountId);
    if (accountIds.length === 0) return;

    // Check if any of these accounts are control accounts
    const controlAccounts = await tx.select({
      id: accounts.id,
      name: accounts.name,
      code: accounts.code
    })
    .from(accounts)
    .where(and(
      eq(accounts.companyId, companyId),
      eq(accounts.isControlAccount, true),
      inArray(accounts.id, accountIds)
    ));

    if (controlAccounts.length > 0) {
      const names = controlAccounts.map((a: any) => `${a.name} (${a.code})`).join(", ");
      throw new Error(`Cannot manually post to Control Account(s): ${names}. Control accounts only accept system-generated postings.`);
    }
  }

  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(sql`lower(${users.email}) = lower(${email.trim()})`);
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async updateUser(id: string, updateUser: Partial<User>): Promise<User> {
    const [user] = await db
      .update(users)
      .set(updateUser)
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async setUserPin(userId: string, pin: string): Promise<void> {
    const salt = randomBytes(16).toString("hex");
    const buf = (await scryptAsync(pin, salt, 64)) as Buffer;
    const hashedPin = `${buf.toString("hex")}.${salt}`;

    await db.update(users)
      .set({ pin: hashedPin })
      .where(eq(users.id, userId));
  }

  async verifyUserPin(userId: string, pin: string): Promise<boolean> {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user || !user.pin) return false;

    const [hashed, salt] = user.pin.split(".");
    const buf = (await scryptAsync(pin, salt, 64)) as Buffer;
    const computed = buf.toString("hex");

    return computed === hashed;
  }

  async createCompany(company: InsertCompany, userId: string): Promise<Company> {
    return await db.transaction(async (tx) => {
      const normalizedCompany = {
        ...company,
        tin: company.tin?.trim() || null,
        vatNumber: company.vatNumber?.trim() || null,
        bpNumber: company.bpNumber?.trim() || null,
        vatEnabled: !!company.vatNumber?.trim(),
        vatRegistered: !!company.vatNumber?.trim(),
      };
      const [newCompany] = await tx.insert(companies).values(normalizedCompany).returning();
      await tx.insert(companyUsers).values({
        userId,
        companyId: newCompany.id,
        role: "owner"
      });

      // Initialize default Chart of Accounts
      await this.initializeCompanyAccounts(newCompany.id, tx);

      // Seed the currencies this tenant books in: USD/ZWG here, loti for Lesotho.
      await tx.insert(currencies).values(
        defaultCurrencySeeds(normalizedCompany).map((seed) => ({
          companyId: newCompany.id,
          ...seed,
          isActive: true
        }))
      );

      // Verified 2026 statutory settings are tenant data, seeded atomically so a
      // new company can run payroll immediately. APWCS stays unpriced until an
      // effective-dated industry premium is configured.
      await seedCompanyStatutoryConfig(newCompany.id, tx);

      return newCompany;
    });
  }


  async createResetToken(userId: string): Promise<string> {
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1); // 1 hour expiry

    await db.insert(resetTokens).values({
      userId,
      token,
      expiresAt,
      used: false,
      createdAt: new Date()
    });

    return token;
  }

  async verifyResetToken(token: string): Promise<string | null> {
    const [record] = await db
      .select()
      .from(resetTokens)
      .where(eq(resetTokens.token, token));

    if (!record) return null;
    if (record.used) return null;
    if (new Date() > record.expiresAt) return null;

    return record.userId;
  }

  async consumeResetToken(token: string): Promise<void> {
    await db
      .update(resetTokens)
      .set({ used: true })
      .where(eq(resetTokens.token, token));
  }

  // Companies
  // `knownUser` lets callers that already resolved the authenticated user (the
  // auth middleware caches it per request) skip a second DB round-trip here.
  async getCompanies(userId: string, knownUser?: User | null): Promise<(Company & { role: string })[]>;
  async getCompanies(userId: string, knownUser: User | null | undefined, view: "summary"): Promise<CompanyListEntry[]>;
  async getCompanies(userId: string, knownUser?: User | null, view?: "summary"): Promise<CompanyListEntry[]> {
    const user = knownUser ?? await this.getUser(userId);
    const columns = view === "summary" ? companyListColumns : getTableColumns(companies);
    const isSystemAdmin = Boolean((user as any)?.canAccessRestricted);
    console.log(`[STORAGE] getCompanies for user: ${userId}, email: ${user?.email}, isSuper: ${user?.isSuperAdmin}, isSystemAdmin: ${isSystemAdmin}`);

    if (user?.isSuperAdmin) {
      let allCompanies = await db.select(columns).from(companies);

      // Deployment scoping (lekuka branch): a country-scoped deployment
      // only exposes that country's clients to superadmins. Set
      // COUNTRY_SCOPE=Lesotho in the Lesotho deployment's environment.
      const countryScope = (process.env.COUNTRY_SCOPE || "").trim().toLowerCase();
      if (countryScope) {
        allCompanies = allCompanies.filter((c) => {
          if ((c.country || "").toLowerCase() === countryScope) return true;
          // LEKUKA-fiscalized companies belong to Lesotho even if the
          // country field was never backfilled.
          if (countryScope === "lesotho" && (c as any).fiscalProvider === "LEKUKA") return true;
          return false;
        });
      }

      if (!isSystemAdmin) {
        allCompanies = allCompanies.filter((c) => c.cfg1 !== false);
      }

      console.log(`[STORAGE] Superuser ${userId} found ${allCompanies.length} accessible companies`);
      return allCompanies.map(c => ({ ...c, role: "owner" }));
    }

    const result = await db
      .select({
        company: columns,
        role: companyUsers.role
      })
      .from(companyUsers)
      .innerJoin(companies, eq(companyUsers.companyId, companies.id))
      .where(eq(companyUsers.userId, userId));

    return result.map(r => ({
      ...r.company,
      role: r.role || "member"
    }));
  }

  async getCompany(id: number): Promise<Company | undefined> {
    const [company] = await db.select().from(companies).where(eq(companies.id, id));
    return company;
  }

  async getCompanyByApiKey(apiKey: string): Promise<Company | undefined> {
    const [company] = await db.select().from(companies).where(eq(companies.apiKey, apiKey));
    return company;
  }

  async buildSettlement(companyId: number, tx: any, settlement: Settlement) {
    const [company] = await tx.select({ currency: companies.currency, country: companies.country })
      .from(companies).where(eq(companies.id, companyId));
    const gain = await this.getSystemAccountCode(companyId, "fxGainAccountCode", tx);
    const loss = await this.getSystemAccountCode(companyId, "fxLossAccountCode", tx);
    return settlementLines(settlement, baseCurrencyOf(company), gain, loss);
  }

  async getSystemAccountCode(companyId: number, key: AccountingSystemAccountKey, tx?: any): Promise<string> {
    const executor = tx || db;
    const [company] = await executor
      .select({ accountingSettings: companies.accountingSettings })
      .from(companies)
      .where(eq(companies.id, companyId));
    const code = mergeAccountingSystemAccounts(company?.accountingSettings)[key];
    await this.ensureSystemAccountCode(companyId, code, executor);
    return code;
  }

  async ensureSystemAccountCode(companyId: number, code: string, tx?: any): Promise<void> {
    const spec = SUPPLEMENTAL_SYSTEM_ACCOUNTS.find((account) => account.code === code);
    if (!spec) return;
    const executor = tx || db;
    await executor.insert(accounts).values({
      companyId,
      ...spec,
      isActive: true,
    }).onConflictDoNothing({ target: [accounts.companyId, accounts.code] });
  }

  async ensureGenericCustomer(companyId: number): Promise<number> {
    const [c] = await db.select().from(customers).where(and(eq(customers.companyId, companyId), ilike(customers.name, 'General%')));
    if (c) return c.id;
    const [company] = await db
      .select({ currency: companies.currency, country: companies.country, fiscalProvider: companies.fiscalProvider })
      .from(companies)
      .where(eq(companies.id, companyId));
    const [nc] = await db.insert(customers).values({
      companyId,
      name: 'General Customer',
      customerType: 'individual',
      isActive: true,
      currency: baseCurrencyOf(company)
    }).returning();
    return nc.id;
  }

  async generateNextDeviceSerial(companyId: number): Promise<string> {
    // Get the highest device serial number across ALL companies to ensure global uniqueness (or per company if preferred)
    // The user requested "starting with FS-00001 going upwards" which implies a global or incremental sequence.
    // However, usually serial numbers are unique identifiers. Let's find the max FS- number in the system.
    const allSerials = await db
      .select({ fdmsDeviceSerialNo: companies.fdmsDeviceSerialNo })
      .from(companies)
      .where(
        and(
          sql`${companies.fdmsDeviceSerialNo} IS NOT NULL`,
          sql`${companies.fdmsDeviceSerialNo} != ''`
        )
      );

    let maxNumber = 0;
    for (const item of allSerials) {
      if (item.fdmsDeviceSerialNo) {
        const match = item.fdmsDeviceSerialNo.match(/FS-(\d+)/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNumber) {
            maxNumber = num;
          }
        }
      }
    }

    const nextNumber = maxNumber + 1;
    return `FS-${nextNumber.toString().padStart(5, '0')}`;
  }

  async getCustomers(companyId: number): Promise<(Customer & { balance?: number })[]> {
    const results = await db.select({
      customer: customers,
      balance: sql<number>`COALESCE(SUM(
        CASE 
          WHEN lower(coalesce(${invoices.status}, '')) NOT IN ('draft', 'quote', 'cancelled', 'void')
          THEN (
            CASE WHEN ${invoices.transactionType} = 'CreditNote' THEN -1 ELSE 1 END
          ) * (${invoices.total} - ${invoices.paidAmount}) / NULLIF(COALESCE(${invoices.exchangeRate}, 1), 0)
          ELSE 0 
        END
      ), 0)`
    })
    .from(customers)
    .leftJoin(invoices, and(eq(customers.id, invoices.customerId), bookCompany(invoices, companyId)))
    .where(
      and(
        eq(customers.companyId, companyId),
        eq(customers.isActive, true)
      )
    )
    .groupBy(customers.id);

    return results.map(r => ({
      ...r.customer,
      balance: Number(r.balance)
    }));
  }

  async getCustomer(id: number): Promise<Customer | undefined> {
    const [customer] = await db.select().from(customers).where(eq(customers.id, id));
    return customer;
  }

  async createCustomer(customer: InsertCustomer): Promise<Customer> {
    if (customer.customFields) customer.customFields = normalizeCustomFields((await this.getCompany(customer.companyId))?.featureSettings, customer.customFields);
    if (!customer.name?.trim()) throw new Error("Customer name is required");
    customer.name = customer.name.trim();
    const [newCustomer] = await db.insert(customers).values(customer).returning();
    return newCustomer;
  }

  async updateCustomer(id: number, customer: Partial<InsertCustomer>): Promise<Customer> {
    if (customer.customFields) {
      const existing = await this.getCustomer(id);
      if (!existing) throw new Error("Customer not found");
      customer.customFields = normalizeCustomFields((await this.getCompany(existing.companyId))?.featureSettings, customer.customFields);
    }
    const [updated] = await db.update(customers).set(customer).where(eq(customers.id, id)).returning();
    return updated;
  }

  async getProducts(companyId: number, branchId?: number, ownerGroup?: string, includeInactive = false): Promise<(Product & { branchStock?: string })[]> {
    const baseFilters: any[] = [eq(products.companyId, companyId)];
    if (!includeInactive) baseFilters.push(eq(products.isActive, true));
    const ownerGroups = parseOwnerGroups(ownerGroup);
    if (ownerGroups.length === 1) {
      baseFilters.push(eq(products.ownerGroup, ownerGroups[0]));
    } else if (ownerGroups.length > 1) {
      baseFilters.push(inArray(products.ownerGroup, ownerGroups));
    }

    if (branchId) {
      const [branch] = await db
        .select({ catalogEnabled: branches.productCatalogEnabled })
        .from(branches)
        .where(eq(branches.id, branchId))
        .limit(1);

      if (branch?.catalogEnabled) {
        const mappings = await db
          .select({ productId: branchProducts.productId })
          .from(branchProducts)
          .where(and(
            eq(branchProducts.branchId, branchId),
            eq(branchProducts.isAvailable, true),
          ));

        baseFilters.push(
          inArray(products.id, mappings.length > 0 ? mappings.map((m) => m.productId) : [-1]),
        );
      }
    }

    const stockSubquery = db.select({
      productId: inventoryTransactions.productId,
      globalStock: sql<string>`COALESCE(SUM(${inventoryTransactions.quantity}), '0')`.as("global_stock")
    })
    .from(inventoryTransactions)
    .where(eq(inventoryTransactions.companyId, companyId))
    .groupBy(inventoryTransactions.productId)
    .as("stock_sub");

    if (branchId) {
      const branchStockSubquery = db.select({
        productId: inventoryTransactions.productId,
        branchStock: sql<string>`COALESCE(SUM(${inventoryTransactions.quantity}), '0')`.as("branch_stock")
      })
      .from(inventoryTransactions)
      .where(and(
         eq(inventoryTransactions.companyId, companyId),
         eq(inventoryTransactions.branchId, branchId)
      ))
      .groupBy(inventoryTransactions.productId)
      .as("branch_stock_sub");

      const result = await db
        .select({
          product: products,
          globalStock: stockSubquery.globalStock,
          branchStock: branchStockSubquery.branchStock
        })
        .from(products)
        .leftJoin(stockSubquery, eq(stockSubquery.productId, products.id))
        .leftJoin(branchStockSubquery, eq(branchStockSubquery.productId, products.id))
        .where(and(...baseFilters));

      return result.map(r => ({
        ...r.product,
        stockLevel: r.product.isTracked ? (r.globalStock || "0") : r.product.stockLevel,
        branchStock: r.product.isTracked ? (r.branchStock || "0") : undefined
      }));
    }

    const result = await db
      .select({
        product: products,
        globalStock: stockSubquery.globalStock,
      })
      .from(products)
      .leftJoin(stockSubquery, eq(stockSubquery.productId, products.id))
      .where(and(...baseFilters));

    return result.map(r => ({
      ...r.product,
      stockLevel: r.product.isTracked ? (r.globalStock || "0") : r.product.stockLevel
    }));
  }

  async getProductBySku(companyId: number, sku: string): Promise<Product | undefined> {
    const [product] = await db
      .select()
      .from(products)
      .where(
        and(
          eq(products.companyId, companyId),
          eq(sql`lower(${products.sku})`, sku.toLowerCase()),
          eq(products.isActive, true)
        )
      );
    return product;
  }

  async createProduct(product: InsertProduct): Promise<Product> {
    const data = { ...product };
    if (data.isTracked === false) {
      data.productType = 'service';
    }
    const [newProduct] = await db.insert(products).values(data as any).returning();
    return newProduct;
  }

  async createProducts(productsData: InsertProduct[]): Promise<Product[]> {
    if (!productsData.length) return [];
    
    const dataToInsert = productsData.map(p => {
      const data = { ...p };
      if (data.isTracked === false) {
        data.productType = 'service';
      }
      return data;
    });

    return await db.insert(products).values(dataToInsert as any).returning();
  }

  async updateProduct(id: number, product: Partial<InsertProduct>): Promise<Product> {
    // Stock changes belong to explicit inventory operations, never product edits.
    const { stockLevel: _ignoredStockLevel, ...data } = product;
    if (data.isTracked === false) {
      data.productType = 'service';
    }
    const [updated] = await db.update(products).set(data as any).where(eq(products.id, id)).returning();
    return updated;
  }

  /** Update a product's unit cost and revalue the stock currently on hand.
   * The stock audit row, product update, and balanced GL journal commit together.
   */
  async updateProductCostWithLedger(id: number, product: Partial<InsertProduct>, actor?: string): Promise<Product> {
    if (product.costPrice === undefined) return this.updateProduct(id, product);

    return db.transaction(async (tx) => {
      const [current] = await tx.select().from(products).where(eq(products.id, id)).for("update");
      if (!current) throw new Error("Product not found");

      const previousCost = Number(current.costPrice || 0);
      const nextCost = Number(product.costPrice);
      if (!Number.isFinite(nextCost) || nextCost < 0) throw new Error("Cost price must be a non-negative number");
      const oldQty = Number(current.stockLevel || 0);
      if (oldQty > 0 && previousCost > 0 && nextCost !== previousCost) {
        throw new Error("Direct cost edits are blocked for stocked items that already have a cost. Record a priced inventory transaction instead.");
      }

      // Product edits (including cost edits) are not stock movements.
      const nextQty = oldQty;
      const quantityDelta: number = 0;
      const stockMovementValue = quantityDelta * (quantityDelta >= 0 ? nextCost : previousCost);
      const oldCarryingValue = Math.max(0, oldQty) * previousCost;
      const newCarryingValue = Math.max(0, nextQty) * nextCost;
      const revaluation = Math.round((newCarryingValue - oldCarryingValue - stockMovementValue) * 100) / 100;
      const inventoryValueDelta = Math.round((newCarryingValue - oldCarryingValue) * 100) / 100;
      const { stockLevel: _ignoredStockLevel, ...data } = product;
      if (data.isTracked === false) data.productType = "service";
      const [updated] = await tx.update(products).set(data as any).where(eq(products.id, id)).returning();

      // Record every explicit cost edit in the stock ledger, including edits
      // made while the product has no positive stock.
      if (current.isTracked) {
        if (quantityDelta !== 0) {
          const movementCost = quantityDelta >= 0 ? nextCost : previousCost;
          await tx.insert(inventoryTransactions).values({
            companyId: current.companyId,
            productId: current.id,
            type: "ADJUSTMENT",
            quantity: quantityDelta.toFixed(2),
            unitCost: movementCost.toFixed(6),
            totalCost: stockMovementValue.toFixed(2),
            referenceType: "PRODUCT_EDIT",
            referenceId: `PRODUCT-${current.id}-${Date.now()}`,
            notes: `Stock quantity changed from ${oldQty} to ${nextQty}`,
            createdBy: actor || null,
          });
        }
        await tx.insert(inventoryTransactions).values({
          companyId: current.companyId,
          productId: current.id,
          type: "COST_ADJUSTMENT",
          quantity: "0",
          unitCost: nextCost.toFixed(6),
          totalCost: revaluation.toFixed(2),
          referenceType: "COST_EDIT",
          referenceId: `PRODUCT-${current.id}-${Date.now()}`,
          notes: `Cost price changed from ${previousCost.toFixed(4)} to ${nextCost.toFixed(4)}`,
          createdBy: actor || null,
        });
      }

      if (current.isTracked && inventoryValueDelta !== 0) {
        const inventoryCode = await this.getSystemAccountCode(current.companyId, "inventoryAccountCode", tx);
        await this.ensureSystemAccountCode(current.companyId, "5001", tx);
        await this.ensureSystemAccountCode(current.companyId, "3105", tx);
        const offsetCode = oldQty > 0 && previousCost === 0 && nextCost > 0 ? "3105" : "5001";
        await this.postToLedger(current.companyId, {
          entryDate: new Date(),
          description: `Inventory cost revaluation: ${current.name}`,
          referenceType: "INVENTORY",
          referenceId: `PRODUCT-COST-${current.id}-${Date.now()}`,
          postingKey: `product-cost-revaluation:${current.id}:${Date.now()}`,
          createdBy: actor,
          lines: [
            { accountCode: inventoryCode, type: inventoryValueDelta > 0 ? "DEBIT" : "CREDIT", amount: Math.abs(inventoryValueDelta), memo: current.name },
            { accountCode: offsetCode, type: inventoryValueDelta > 0 ? "CREDIT" : "DEBIT", amount: Math.abs(inventoryValueDelta), memo: current.name },
          ],
        }, tx);
      }

      return updated;
    });
  }

  /** Record the initial quantity and its opening inventory value with a GL journal. */
  async recordInitialProductStock(product: Product, quantity: number, unitCost: number, actor?: string): Promise<void> {
    if (!product.isTracked || quantity <= 0) return;
    if (!Number.isFinite(quantity) || !Number.isFinite(unitCost) || unitCost < 0) {
      throw new Error("Initial stock quantity and cost must be valid non-negative numbers");
    }
    const amount = Math.round(quantity * unitCost * 100) / 100;
    await db.transaction(async (tx) => {
      const referenceId = `INITIAL-STOCK-${product.id}-${Date.now()}`;
      await tx.insert(inventoryTransactions).values({
        companyId: product.companyId,
        productId: product.id,
        type: "STOCK_IN",
        quantity: quantity.toFixed(2),
        unitCost: unitCost.toFixed(6),
        totalCost: amount.toFixed(2),
        referenceType: "INITIAL_STOCK",
        referenceId,
        remainingQuantity: quantity.toFixed(2),
        notes: "Initial stock and cost valuation",
        createdBy: actor || null,
      });
      if (amount === 0) return;

      const inventoryCode = await this.getSystemAccountCode(product.companyId, "inventoryAccountCode", tx);
      await this.ensureSystemAccountCode(product.companyId, "3105", tx);
      await this.postToLedger(product.companyId, {
        entryDate: new Date(),
        description: `Initial inventory valuation: ${product.name}`,
        referenceType: "INVENTORY",
        referenceId,
        postingKey: `initial-stock:${product.id}:${referenceId}`,
        createdBy: actor,
        lines: [
          { accountCode: inventoryCode, type: "DEBIT", amount, memo: product.name },
          { accountCode: "3105", type: "CREDIT", amount, memo: product.name },
        ],
      }, tx);
    });
  }

  async getProductSerialNumbers(companyId: number, productId?: number, status?: string): Promise<any[]> {
    const filters: any[] = [eq(productSerialNumbers.companyId, companyId)];
    if (productId) filters.push(eq(productSerialNumbers.productId, productId));
    if (status) filters.push(eq(productSerialNumbers.status, status));
    const rows = await db
      .select({
        id: productSerialNumbers.id,
        companyId: productSerialNumbers.companyId,
        branchId: productSerialNumbers.branchId,
        productId: productSerialNumbers.productId,
        serialNumber: productSerialNumbers.serialNumber,
        status: productSerialNumbers.status,
        supplierId: productSerialNumbers.supplierId,
        receivedInventoryTransactionId: productSerialNumbers.receivedInventoryTransactionId,
        soldInvoiceId: productSerialNumbers.soldInvoiceId,
        soldInvoiceItemId: productSerialNumbers.soldInvoiceItemId,
        soldAt: productSerialNumbers.soldAt,
        warrantyExpiresAt: productSerialNumbers.warrantyExpiresAt,
        notes: productSerialNumbers.notes,
        createdAt: productSerialNumbers.createdAt,
        updatedAt: productSerialNumbers.updatedAt,
        soldInvoiceNumber: invoices.invoiceNumber,
      })
      .from(productSerialNumbers)
      .leftJoin(invoices, eq(productSerialNumbers.soldInvoiceId, invoices.id))
      .where(and(...filters))
      .orderBy(desc(productSerialNumbers.createdAt));
    return rows;
  }

  async createProductSerialNumbers(data: Array<InsertProductSerialNumber & { companyId: number }>): Promise<ProductSerialNumber[]> {
    if (!data.length) return [];
    return await db.insert(productSerialNumbers).values(data as any).returning();
  }

  async updateProductSerialNumber(id: number, companyId: number, data: Partial<InsertProductSerialNumber>): Promise<ProductSerialNumber> {
    const [updated] = await db
      .update(productSerialNumbers)
      .set({ ...data, updatedAt: new Date() } as any)
      .where(and(eq(productSerialNumbers.id, id), eq(productSerialNumbers.companyId, companyId)))
      .returning();
    if (!updated) throw new Error("Serial number not found");
    return updated;
  }

  async getWarrantyClaims(companyId: number): Promise<WarrantyClaim[]> {
    return await db
      .select()
      .from(warrantyClaims)
      .where(eq(warrantyClaims.companyId, companyId))
      .orderBy(desc(warrantyClaims.createdAt));
  }

  async createWarrantyClaim(data: InsertWarrantyClaim & { companyId: number; createdBy?: string | null }): Promise<WarrantyClaim> {
    const claimNumber = data.claimNumber || await this.getNextInvoiceNumber(data.companyId, "WCL");
    const [claim] = await db.insert(warrantyClaims).values({ ...data, claimNumber } as any).returning();
    if (claim.serialNumberId) {
      await db.update(productSerialNumbers)
        .set({ status: "WARRANTY_CLAIM", updatedAt: new Date() } as any)
        .where(and(eq(productSerialNumbers.id, claim.serialNumberId), eq(productSerialNumbers.companyId, data.companyId)));
    }
    return claim;
  }

  async updateWarrantyClaim(id: number, companyId: number, data: Partial<InsertWarrantyClaim>): Promise<WarrantyClaim> {
    const [updated] = await db
      .update(warrantyClaims)
      .set(data as any)
      .where(and(eq(warrantyClaims.id, id), eq(warrantyClaims.companyId, companyId)))
      .returning();
    if (!updated) throw new Error("Warranty claim not found");
    return updated;
  }

  async getLaybys(companyId: number): Promise<(Layby & { items: LaybyItem[]; payments: LaybyPayment[] })[]> {
    const rows = await db.select().from(laybys).where(eq(laybys.companyId, companyId)).orderBy(desc(laybys.createdAt));
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    const [items, paymentsRows] = await Promise.all([
      db.select().from(laybyItems).where(inArray(laybyItems.laybyId, ids)),
      db.select().from(laybyPayments).where(inArray(laybyPayments.laybyId, ids)).orderBy(desc(laybyPayments.paymentDate)),
    ]);
    return rows.map((row) => ({
      ...row,
      items: items.filter((item) => item.laybyId === row.id),
      payments: paymentsRows.filter((payment) => payment.laybyId === row.id),
    }));
  }

  async createLayby(companyId: number, data: InsertLayby & { items: InsertLaybyItem[]; createdBy?: string | null; branchId?: number | null }): Promise<Layby> {
    return await db.transaction(async (tx) => {
      const laybyNumber = await this.getNextInvoiceNumber(companyId, "LAY");
      const [layby] = await tx.insert(laybys).values({
        ...data,
        companyId,
        laybyNumber,
        paidAmount: "0.00",
      } as any).returning();

      if (data.items?.length) {
        await tx.insert(laybyItems).values(data.items.map((item) => ({
          ...item,
          laybyId: layby.id,
        })) as any);

        const { lockProducts } = await import("./lib/location-stock.js");
        await lockProducts(tx, companyId, data.items.map((item: any) => item.productId));
        for (const item of data.items as any[]) {
          const [product] = await tx.select().from(products).where(and(eq(products.id, item.productId), eq(products.companyId, companyId)));
          if (!product?.isTracked) continue;
          const quantity = Number(item.quantity || 0);
          if (quantity <= 0) continue;
          await tx.insert(inventoryTransactions).values({
            companyId,
            branchId: data.branchId || null,
            productId: item.productId,
            type: "RESERVED",
            quantity: (-quantity).toString(),
            referenceType: "LAYBY",
            referenceId: layby.id.toString(),
            notes: `Lay-by reservation ${layby.laybyNumber}`,
          } as any);
          await tx.update(products)
            .set({ stockLevel: (Number(product.stockLevel || 0) - quantity).toString() } as any)
            .where(eq(products.id, item.productId));

          if (data.branchId) {
            const [currentBranchStock] = await tx.select().from(branchStocks).where(and(
              eq(branchStocks.branchId, data.branchId),
              eq(branchStocks.productId, item.productId)
            ));
            const newBranchStock = (Number(currentBranchStock?.stockLevel || 0) - quantity).toString();
            await tx.insert(branchStocks)
              .values({ branchId: data.branchId, productId: item.productId, stockLevel: newBranchStock })
              .onConflictDoUpdate({
                target: [branchStocks.branchId, branchStocks.productId],
                set: { stockLevel: newBranchStock },
              });
          }
        }

        const serialIds = data.items.map((item: any) => item.serialNumberId).filter(Boolean);
        if (serialIds.length) {
          await tx.update(productSerialNumbers)
            .set({ status: "RESERVED", updatedAt: new Date() } as any)
            .where(and(eq(productSerialNumbers.companyId, companyId), inArray(productSerialNumbers.id, serialIds)));
        }
      }

      return layby;
    });
  }

  async addLaybyPayment(laybyId: number, companyId: number, data: InsertLaybyPayment & { createdBy?: string | null; branchId?: number | null }): Promise<LaybyPayment> {
    return await db.transaction(async (tx) => {
      const [layby] = await tx.select().from(laybys).where(and(eq(laybys.id, laybyId), eq(laybys.companyId, companyId))).for("update");
      if (!layby) throw new Error("Lay-by not found");
      if (layby.status !== "ACTIVE") throw new Error("Only active lay-bys can receive payments");
      const amount = Number(data.amount);
      const outstanding = Math.max(0, Number(layby.total || 0) - Number(layby.paidAmount || 0));
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter a payment amount greater than zero");
      if (amount > outstanding + 0.005) {
        throw new Error(`Only ${outstanding.toFixed(2)} is outstanding on ${layby.laybyNumber}. Enter that amount or less.`);
      }

      const [payment] = await tx.insert(laybyPayments).values({
        ...data,
        laybyId,
        companyId,
      } as any).returning();

      const newPaidAmount = Number(layby.paidAmount || 0) + Number(data.amount || 0);
      const nextStatus = newPaidAmount + 0.005 >= Number(layby.total || 0) ? "COMPLETED" : "ACTIVE";
      await tx.update(laybys)
        .set({ paidAmount: newPaidAmount.toFixed(2), status: nextStatus, updatedAt: new Date() } as any)
        .where(eq(laybys.id, laybyId));

      return payment;
    });
  }

  async deleteCompanyProducts(companyId: number): Promise<void> {
    await db.transaction(async (tx) => {
      // 1. Identify non-test products for this company
      // We exclude any product that has "TEST" in its name (case-insensitive)
      const nonTestProducts = await tx
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.companyId, companyId),
            sql`LOWER(${products.name}) NOT LIKE '%test%'`
          )
        );

      const productIds = nonTestProducts.map(p => p.id);

      if (productIds.length === 0) return;

      // 2. Clear related data for these products

      // Nullify references in invoice items
      await tx.update(invoiceItems)
        .set({ productId: null })
        .where(inArray(invoiceItems.productId, productIds));

      // Nullify references in quotation items
      await tx.update(quotationItems)
        .set({ productId: null })
        .where(inArray(quotationItems.productId, productIds));

      // Delete inventory transactions
      await tx.delete(inventoryTransactions)
        .where(inArray(inventoryTransactions.productId, productIds));

      // 3. Clear company-wide product structures

      // Delete POS holds (since they contain cart snapshots)
      await tx.delete(posHolds)
        .where(eq(posHolds.companyId, companyId));

      // 4. Finally delete the products themselves
      await tx.delete(products)
        .where(inArray(products.id, productIds));

      // 5. Delete categories (only if they belong to this company)
      await tx.delete(productCategories)
        .where(eq(productCategories.companyId, companyId));
    });
  }

  async bulkConvertServicesToProducts(companyId: number, productIds: number[]): Promise<void> {

    if (productIds.length === 0) return;

    await db.update(products)
      .set({
        productType: 'good',
        isTracked: true
      })
      .where(and(
        eq(products.companyId, companyId),
        inArray(products.id, productIds)
      ));
  }

  async getProductsForExport(companyId: number): Promise<any[]> {
    return await db
      .select({
        id: products.id,
        name: products.name,
        description: products.description,
        sku: products.sku,
        barcode: products.barcode,
        price: products.price,
        costPrice: products.costPrice,
        taxRate: products.taxRate,
        taxCode: taxTypes.code,
        category: products.category,
        ownerGroup: products.ownerGroup,
        productType: products.productType,
        stockLevel: products.stockLevel,
        hsCode: products.hsCode,
        isTracked: products.isTracked,
        isActive: products.isActive
      })
      .from(products)
      .leftJoin(taxTypes, eq(products.taxTypeId, taxTypes.id))
      .where(and(
        eq(products.companyId, companyId),
        eq(products.isActive, true)
      ));
  }

  async getInvoices(companyId: number, branchId?: number): Promise<(Invoice & { customer?: Customer })[]> {
    const filters: any[] = [bookCompany(invoices, companyId)];
    if (branchId) {
      filters.push(or(eq(invoices.branchId, branchId), isNull(invoices.branchId)));
    }

    const rows = await db
      .select({
        invoice: invoices,
        customer: customers
      })
      .from(invoices)
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .where(and(...filters))
      .orderBy(desc(invoices.createdAt));

    return rows.map(r => ({
      ...r.invoice,
      customer: r.customer || undefined
    }));
  }

  async getInvoiceByNumber(companyId: number, invoiceNumber: string): Promise<Invoice | undefined> {
    const [invoice] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.companyId, companyId), eq(invoices.invoiceNumber, invoiceNumber)))
      .limit(1);
    return invoice;
  }

  async getInvoicesPaginated(
    companyId: number,
    page: number = 1,
    limit: number = 20,
    search?: string,
    status?: string,
    type?: string,
    dateFrom?: Date,
    dateTo?: Date,
    isPos?: boolean,
    branchId?: number,
    customerId?: string,
    documentScope?: "invoice" | "quotation",
  ): Promise<{ data: (Invoice & { customer?: Customer; latestError?: { message: string, color: string }; relatedInvoiceNumber?: string | null; linkedDocuments?: Array<{ id: number; invoiceNumber: string; transactionType: string | null }> })[]; total: number; pages: number; stats: { fiscalizedCount: number; pendingCount: number; failedCount: number; issuedCount: number; draftCount: number; openCount: number } }> {
    const offset = (page - 1) * limit;

    const filters: any[] = [bookCompany(invoices, companyId)];

    if (branchId) {
      filters.push(or(eq(invoices.branchId, branchId), isNull(invoices.branchId)));
    }

    if (documentScope) {
      const quotation = sql`(lower(trim(coalesce(${invoices.transactionType}, ''))) in ('quote', 'quotation') or lower(trim(coalesce(${invoices.status}, ''))) in ('quote', 'quotation'))`;
      filters.push(documentScope === "quotation" ? quotation : sql`not ${quotation}`);
    }

    // Add POS filter if specified
    if (isPos !== undefined) {
      filters.push(eq(invoices.isPos, isPos));
    }

    if (customerId && customerId !== 'all') {
      if (customerId === 'walk-in' || customerId === '0') {
        filters.push(isNull(invoices.customerId));
      } else {
        const parsedCustomerId = parseInt(customerId, 10);
        if (!isNaN(parsedCustomerId)) {
          filters.push(eq(invoices.customerId, parsedCustomerId));
        }
      }
    }

    if (search) {
      const searchTerm = `%${search}%`;
      filters.push(
        or(
          ilike(invoices.invoiceNumber, searchTerm),
          ilike(customers.name, searchTerm),
          sql`CAST(${invoices.total} AS TEXT) ILIKE ${searchTerm}`
        )
      );
    }

    if (status && status !== 'all') {
      if (status === 'fiscalized') {
        filters.push(eq(invoices.syncedWithFdms, true));
      } else if (status === 'pending-sync') {
        filters.push(and(
          eq(invoices.syncedWithFdms, false),
          eq(invoices.status, 'issued')
        ));
      } else if (status === 'unpaid') {
        filters.push(or(
          eq(invoices.status, 'issued'),
          eq(invoices.status, 'partial')
        ));
      } else if (status === 'failed') {
        filters.push(or(
          eq(invoices.validationStatus, 'red'),
          eq(invoices.fdmsStatus, 'failed')
        ));
      } else {
        filters.push(eq(invoices.status, status));
      }
    }

    if (type && type !== 'all') {
      filters.push(eq(invoices.transactionType, type));
    }

    if (dateFrom) {
      filters.push(gte(invoices.issueDate, dateFrom));
    }

    if (dateTo) {
      // Add one day to include the end date fully
      const nextDay = new Date(dateTo);
      nextDay.setDate(nextDay.getDate() + 1);
      filters.push(lt(invoices.issueDate, nextDay));
    }

    const whereClause = and(...filters);

    const [totalResult] = await db
      .select({
        count: count(),
        fiscalizedCount: sql<number>`COALESCE(SUM(CASE WHEN NOT (LOWER(COALESCE(${invoices.fdmsStatus}, '')) = 'failed' OR ${invoices.validationStatus} = 'red') AND (COALESCE(${invoices.fiscalCode}, '') <> '' OR ${invoices.status} = 'fiscalized') THEN 1 ELSE 0 END), 0)::int`,
        pendingCount: sql<number>`COALESCE(SUM(CASE WHEN NOT (LOWER(COALESCE(${invoices.fdmsStatus}, '')) = 'failed' OR ${invoices.validationStatus} = 'red') AND NOT (COALESCE(${invoices.fiscalCode}, '') <> '' OR ${invoices.status} = 'fiscalized') AND ${invoices.status} IS DISTINCT FROM 'draft' THEN 1 ELSE 0 END), 0)::int`,
        failedCount: sql<number>`COALESCE(SUM(CASE WHEN LOWER(COALESCE(${invoices.fdmsStatus}, '')) = 'failed' OR ${invoices.validationStatus} = 'red' THEN 1 ELSE 0 END), 0)::int`,
        issuedCount: sql<number>`COALESCE(SUM(CASE WHEN LOWER(COALESCE(${invoices.status}, '')) IN ('issued', 'paid') THEN 1 ELSE 0 END), 0)::int`,
        draftCount: sql<number>`COALESCE(SUM(CASE WHEN ${invoices.status} = 'draft' THEN 1 ELSE 0 END), 0)::int`,
        openCount: sql<number>`COALESCE(SUM(CASE WHEN ${invoices.status} IS DISTINCT FROM 'paid' AND ${invoices.status} IS DISTINCT FROM 'partial' THEN 1 ELSE 0 END), 0)::int`,
      })
      .from(invoices)
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .where(whereClause);

    const total = totalResult?.count || 0;
    const pages = Math.ceil(total / limit);
    const stats = {
      fiscalizedCount: Number(totalResult?.fiscalizedCount || 0),
      pendingCount: Number(totalResult?.pendingCount || 0),
      failedCount: Number(totalResult?.failedCount || 0),
      issuedCount: Number(totalResult?.issuedCount || 0),
      draftCount: Number(totalResult?.draftCount || 0),
      openCount: Number(totalResult?.openCount || 0),
    };

    // Subquery to get the latest error for each invoice
    const latestErrorSubquery = db
      .select({
        invoiceId: validationErrors.invoiceId,
        errorMessage: validationErrors.errorMessage,
        errorColor: validationErrors.errorColor,
        rn: sql`row_number() over (partition by ${validationErrors.invoiceId} order by ${validationErrors.createdAt} desc)`.as("rn"),
      })
      .from(validationErrors)
      .as("latest_errors");

    const rows = await db
      .select({
        invoice: invoices,
        customer: customers,
        latestErrorMsg: latestErrorSubquery.errorMessage,
        latestErrorColor: latestErrorSubquery.errorColor,
        createdByName: users.name,
      })
      .from(invoices)
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .leftJoin(users, eq(invoices.createdBy, users.id))
      .leftJoin(latestErrorSubquery, and(
        eq(invoices.id, latestErrorSubquery.invoiceId),
        eq(latestErrorSubquery.rn, 1)
      ))
      .where(whereClause)
      .limit(limit)
      .offset(offset)
      .orderBy(desc(invoices.createdAt));

    const data: Array<Invoice & {
      customer?: Customer;
      createdByName?: string;
      latestError?: { message: string; color: string };
      relatedInvoiceNumber?: string | null;
      linkedDocuments?: Array<{ id: number; invoiceNumber: string; transactionType: string | null }>;
    }> = rows.map(r => ({
      ...r.invoice,
      customer: r.customer || undefined,
      createdByName: r.createdByName || undefined,
      latestError: r.latestErrorMsg ? {
        message: r.latestErrorMsg,
        color: r.latestErrorColor || 'Red'
      } : undefined
    }));

    const invoiceIds = data.map(inv => inv.id);
    const relatedIds = Array.from(
      new Set(data.map(inv => inv.relatedInvoiceId).filter((id): id is number => typeof id === "number"))
    );
    const linkLookupIds = Array.from(new Set([...invoiceIds, ...relatedIds]));

    if (linkLookupIds.length > 0) {
      const linkRows = await db
        .select({
          id: invoices.id,
          invoiceNumber: invoices.invoiceNumber,
          transactionType: invoices.transactionType,
          relatedInvoiceId: invoices.relatedInvoiceId,
        })
        .from(invoices)
        .where(and(
          eq(invoices.companyId, companyId),
          or(
            inArray(invoices.id, linkLookupIds),
            inArray(invoices.relatedInvoiceId, linkLookupIds)
          )
        ));

      const numberById = new Map(linkRows.map(row => [row.id, row.invoiceNumber]));
      const linkedByOriginalId = new Map<number, Array<{ id: number; invoiceNumber: string; transactionType: string | null }>>();

      for (const row of linkRows) {
        if (!row.relatedInvoiceId) continue;
        const links = linkedByOriginalId.get(row.relatedInvoiceId) || [];
        links.push({
          id: row.id,
          invoiceNumber: row.invoiceNumber,
          transactionType: row.transactionType,
        });
        linkedByOriginalId.set(row.relatedInvoiceId, links);
      }

      for (const inv of data) {
        inv.relatedInvoiceNumber = inv.relatedInvoiceId ? (numberById.get(inv.relatedInvoiceId) ?? null) : null;
        inv.linkedDocuments = linkedByOriginalId.get(inv.id) || [];
      }
    } else {
      for (const inv of data) {
        inv.relatedInvoiceNumber = null;
        inv.linkedDocuments = [];
      }
    }

    return { data, total, pages, stats };
  }

  async getInvoice(id: number): Promise<(Invoice & { items: (InvoiceItem & { product?: Product })[]; customer?: Customer; validationErrors?: any[]; relatedInvoiceNumber?: string; relatedInvoiceDate?: Date | null; relatedFiscalCode?: string; relatedReceiptGlobalNo?: number; relatedReceiptCounter?: number; vehicle?: any; vehicleCosts?: any[] }) | undefined> {
    const [invoice] = await db.select().from(invoices).where(eq(invoices.id, id));
    if (!invoice) return undefined;

    const [customer] = invoice.customerId
      ? await db.select().from(customers).where(and(eq(customers.id, invoice.customerId), eq(customers.companyId, invoice.companyId)))
      : [];

    // Fetch linked vehicle and vehicle costs if this invoice is for a vehicle sale
    const [linkedVehicle] = await db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.invoiceId, id), eq(vehicles.companyId, invoice.companyId)))
      .limit(1);

    let vehicleCostsRows: any[] = [];
    if (linkedVehicle) {
      vehicleCostsRows = await db
        .select()
        .from(vehicleCosts)
        .where(and(eq(vehicleCosts.vehicleId, linkedVehicle.id), ne(vehicleCosts.status, "cancelled")))
        .orderBy(asc(vehicleCosts.costDate), asc(vehicleCosts.id));
    }

    let dealSummary;
    let itemizedAgencyInvoice = false;
    if (linkedVehicle && linkedVehicle.accountingModel !== "principal") {
      const [agencyPosting] = await db.select({ id: journalEntries.id }).from(journalEntries).where(and(
        eq(journalEntries.companyId, invoice.companyId),
        eq(journalEntries.referenceType, "INVOICE"),
        eq(journalEntries.referenceId, String(invoice.id)),
        eq(journalEntries.postingKey, `vehicle-agency-invoice:${linkedVehicle.id}`),
      ));
      itemizedAgencyInvoice = Boolean(agencyPosting);
      const [agreement] = await db.select({
        price: vehicleSalesAgreements.agreedPrice,
        status: vehicleSalesAgreements.status,
      }).from(vehicleSalesAgreements).where(and(
        eq(vehicleSalesAgreements.vehicleId, linkedVehicle.id),
        eq(vehicleSalesAgreements.companyId, invoice.companyId),
        eq(vehicleSalesAgreements.currency, invoice.currency ?? "USD"),
      ));
      if (agreement) {
        const [receipts] = await db.select({
          total: sql<string>`coalesce(sum(${payments.amount} / nullif(coalesce(${payments.exchangeRate}, 1), 0)), 0)`,
        }).from(payments).where(and(eq(payments.companyId, invoice.companyId),
          or(eq(payments.vehicleId, linkedVehicle.id), eq(payments.invoiceId, invoice.id))));
        const [schedule] = await db.select({ total: sql<string | null>`sum(${vehiclePaymentSchedules.amount})` })
          .from(vehiclePaymentSchedules).where(and(eq(vehiclePaymentSchedules.vehicleId, linkedVehicle.id),
            ne(vehiclePaymentSchedules.status, "waived")));
        dealSummary = { ...agreement, paid: Number(receipts.total) * Number(invoice.exchangeRate || 1),
          scheduleTotal: schedule.total };
      }
    }

    // Fetch related invoice details if this is a credit/debit note
    // ZIMRA Fields [26], [27], [28]
    let relatedInvoiceNumber: string | undefined;
    let relatedInvoiceDate: Date | null | undefined;
    let relatedFiscalCode: string | undefined;
    let relatedReceiptGlobalNo: number | undefined;
    let relatedReceiptCounter: number | undefined;

    if (invoice.relatedInvoiceId) {
      const [relatedInvoice] = await db.select({
        invoiceNumber: invoices.invoiceNumber,
        issueDate: invoices.issueDate,
        fiscalCode: invoices.fiscalCode,
        receiptGlobalNo: invoices.receiptGlobalNo,
        receiptCounter: invoices.receiptCounter
      }).from(invoices).where(eq(invoices.id, invoice.relatedInvoiceId));
      relatedInvoiceNumber = relatedInvoice?.invoiceNumber;
      relatedInvoiceDate = relatedInvoice?.issueDate;
      relatedFiscalCode = relatedInvoice?.fiscalCode || undefined;
      relatedReceiptGlobalNo = relatedInvoice?.receiptGlobalNo || undefined;
      relatedReceiptCounter = relatedInvoice?.receiptCounter || undefined;
    }

    const rows = await db
      .select({
        item: invoiceItems,
        product: products
      })
      .from(invoiceItems)
      .leftJoin(products, eq(invoiceItems.productId, products.id))
      .where(eq(invoiceItems.invoiceId, id));

    const items = rows.map(r => ({
      ...r.item,
      product: r.product || undefined
    }));

    // Fetch validation errors if any
    const validationErrorsRows = await db
      .select()
      .from(validationErrors)
      .where(eq(validationErrors.invoiceId, id))
      .orderBy(validationErrors.createdAt);

    return {
      ...invoice,
      items,
      customer,
      validationErrors: validationErrorsRows,
      relatedInvoiceNumber,
      relatedInvoiceDate,
      relatedFiscalCode,
      relatedReceiptGlobalNo,
      relatedReceiptCounter,
      vehicle: linkedVehicle ? { ...linkedVehicle, dealSummary, itemizedAgencyInvoice } : undefined,
      vehicleCosts: vehicleCostsRows.length ? vehicleCostsRows : undefined,
    };
  }

  async getInvoiceWithItems(id: number): Promise<(Invoice & { items: (InvoiceItem & { product?: Product })[]; customer?: Customer; validationErrors?: any[]; relatedInvoiceNumber?: string; relatedInvoiceDate?: Date | null; relatedFiscalCode?: string; relatedReceiptGlobalNo?: number; relatedReceiptCounter?: number; vehicle?: any; vehicleCosts?: any[] }) | undefined> {
    return this.getInvoice(id);
  }

  async createInvoiceItem(item: InsertInvoiceItem & { invoiceId: number }): Promise<InvoiceItem> {
    const [created] = await db.insert(invoiceItems).values(item).returning();
    return created;
  }

  async deleteInvoice(id: number): Promise<void> {
    await this.requireDeletableInvoice(id);

    await db.transaction(async (tx) => {
      // Receipts are financial records in their own right. Never cascade-delete
      // them from an invoice delete path; require an explicit reversal instead.
      const [attachedPayment] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(eq(payments.invoiceId, id))
        .limit(1);
      if (attachedPayment) {
        throw new Error("This draft invoice already has a receipt. Reverse the receipt before deleting the invoice.");
      }

      // 1. Delete items (Foreign Key Constraint)
      await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));

      // 2. Delete validation errors
      await tx.delete(validationErrors).where(eq(validationErrors.invoiceId, id));

      // 3. Nullify zimra_logs references (preserve logs for audit, but break the link to deleted invoice)
      await tx.update(zimraLogs)
        .set({ invoiceId: null })
        .where(eq(zimraLogs.invoiceId, id));

      // 4. Finally delete the invoice
      await tx.delete(invoices).where(eq(invoices.id, id));
    });
  }

  async createInvoice(data: CreateInvoiceRequest & {
    agencyDisbursements?: { accountCode: string; amount: number; postingKey: string };
  }, providedTx?: any, draftNoteId?: number): Promise<Invoice> {
    const { applyPartnershipToInvoiceData } = await import("./lib/partnerships.js");
    const enriched = data.agencyDisbursements ? data : await applyPartnershipToInvoiceData(data, providedTx ?? db);
    const revenueAccountCodeOverride = (data as any).revenueAccountCode
      ? String((data as any).revenueAccountCode)
      : null;

    const execute = async (tx: any) => {
      const { items: suppliedItems, ...invoiceData } = enriched as any;
      if (invoiceData.notes == null && (!invoiceData.transactionType || invoiceData.transactionType === "FiscalInvoice")) {
        const [companyDefaults] = await tx.select({ defaultInvoiceNotes: companies.defaultInvoiceNotes }).from(companies).where(eq(companies.id, invoiceData.companyId));
        invoiceData.notes = companyDefaults?.defaultInvoiceNotes || null;
      }
      if (invoiceData.customFields) {
        const [owner] = await tx.select({ featureSettings: companies.featureSettings }).from(companies).where(eq(companies.id, invoiceData.companyId));
        invoiceData.customFields = normalizeCustomFields(owner?.featureSettings, invoiceData.customFields);
      }
      let items: any[] = suppliedItems;
      if (invoiceData.status && !DRAFT_INVOICE_STATUSES.has(invoiceData.status.toLowerCase())) {
        const reasonError = getAdjustmentNoteReasonError(invoiceData.transactionType, invoiceData.notes);
        if (reasonError) throw Object.assign(new Error(reasonError), { statusCode: 422 });
      }
      if (invoiceData.exchangeRate != null && !(Number(invoiceData.exchangeRate) > 0 && Number.isFinite(Number(invoiceData.exchangeRate)))) {
        throw Object.assign(new Error("Enter an exchange rate greater than zero."), { statusCode: 400 });
      }
      // Request-only flags; not columns on the invoices table.
      const requestedFiscal = invoiceData.isFiscalized !== false;
      // The goods of a sale that waited on the till have left already, whatever stock says now.
      const alreadySold = invoiceData.alreadySold === true;
      delete invoiceData.alreadySold;
      delete invoiceData.isFiscalized;
      delete invoiceData.revenueAccountCode;
      delete invoiceData.agencyDisbursements;

      if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Cannot create an invoice without at least one line item.");
      }

      // Auto-assign order number for POS/Restaurant sales if not provided
      let orderNumber = data.orderNumber;
      let receiptNums = { receiptGlobalNo: 0, receiptCounter: 0 };

      if (!orderNumber && (invoiceData.isPos || invoiceData.tableId)) {
        orderNumber = await this.getNextOrderNumber(invoiceData.companyId);
      }

      const invoiceValues = {
        ...invoiceData,
        orderNumber,
        dueDate: invoiceData.dueDate 
          ? new Date(invoiceData.dueDate) 
          : (invoiceData.issueDate ? new Date(new Date(invoiceData.issueDate).getTime() + 7 * 24 * 60 * 60 * 1000) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
      };
      const isNote = invoiceData.transactionType === "CreditNote" || invoiceData.transactionType === "DebitNote";
      const fromDelivery = Boolean(invoiceData.sourcePickListId);
      const originalCosts = invoiceData.transactionType === "CreditNote"
        ? await (await import("./lib/credit-cap.js")).checkCreditCapacity(tx, invoiceData, items, draftNoteId)
        : undefined;
      let invoice: Invoice;
      if (draftNoteId !== undefined) {
        const [draft] = await tx.select().from(invoices).where(and(
          eq(invoices.id, draftNoteId),
          eq(invoices.companyId, invoiceData.companyId),
        )).for("update");
        const [posted] = await tx.select({ id: journalEntries.id }).from(journalEntries).where(and(
          eq(journalEntries.companyId, invoiceData.companyId),
          eq(journalEntries.referenceType, "INVOICE"),
          eq(journalEntries.referenceId, String(draftNoteId)),
          ne(journalEntries.status, "VOID"),
        )).limit(1);
        // Only a till ticket is paid at the moment it is issued.
        const issuable = invoiceData.status === "issued" ||
          (invoiceData.status === "paid" && invoiceData.isPos && draft?.isPos);
        if (!issuable || draft?.status !== "draft" ||
          (draft.sourcePickListId ?? null) !== (invoiceData.sourcePickListId ?? null) ||
          ((isNote || fromDelivery) && draft.transactionType !== invoiceData.transactionType) || posted || invoiceFiscalEvidence(draft).length) {
          throw Object.assign(new Error("This document can no longer be issued from draft."), { statusCode: 409 });
        }
        if (fromDelivery) {
          const [order] = await tx.select().from(salesOrders).where(and(
            eq(salesOrders.id, draft.salesOrderId!), eq(salesOrders.companyId, draft.companyId),
          )).for("update");
          const [delivery] = await tx.select().from(salesPickLists).where(and(
            eq(salesPickLists.id, draft.sourcePickListId!), eq(salesPickLists.salesOrderId, draft.salesOrderId!),
            eq(salesPickLists.companyId, draft.companyId), eq(salesPickLists.status, "DISPATCHED"),
          ));
          if (!order || !delivery || ["cancelled", "closed"].includes(order.status ?? "") ||
              ["pending", "rejected"].includes(order.approvalStatus ?? "none")) {
            throw Object.assign(new Error("The originating delivery is no longer available."), { statusCode: 409 });
          }
          const storedItems: InvoiceItem[] = await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, draft.id));
          const rows: { line: typeof salesOrderItems.$inferSelect; delivered: string; pickItemId: number }[] =
            await tx.select({ line: salesOrderItems, delivered: salesPickListItems.pickedQuantity, pickItemId: salesPickListItems.id })
            .from(salesPickListItems)
            .innerJoin(salesOrderItems, and(eq(salesOrderItems.id, salesPickListItems.salesOrderItemId), eq(salesOrderItems.salesOrderId, order.id)))
            .where(eq(salesPickListItems.pickListId, delivery.id));
          const linkedItems = storedItems.filter(item => item.sourcePickListItemId != null);
          const quantities = new Map(linkedItems.map(item => [item.sourcePickListItemId, Number(item.quantity)]));
          if (linkedItems.length && (linkedItems.length !== storedItems.length || quantities.size !== storedItems.length ||
              linkedItems.some(item => !rows.some(row => row.pickItemId === item.sourcePickListItemId)))) {
            throw Object.assign(new Error("The draft lines no longer match this delivery."), { statusCode: 409 });
          }
          for (const { line, delivered, pickItemId } of rows) {
            const alreadyInvoiced = Number(line.invoicedQuantity);
            const quantity = linkedItems.length ? quantities.get(pickItemId) ?? 0
              : Math.max(0, Math.min(Number(delivered), Number(line.quantity)) - alreadyInvoiced);
            const invoicedQuantity = alreadyInvoiced + quantity;
            if (quantity > Number(delivered) || invoicedQuantity - Number(line.quantity) > 0.000001) {
              throw Object.assign(new Error("The draft exceeds the quantities available on this delivery."), { statusCode: 409 });
            }
            if (!quantity) continue;
            await tx.update(salesOrderItems).set({ invoicedQuantity: invoicedQuantity.toFixed(2) }).where(eq(salesOrderItems.id, line.id));
          }
          items = storedItems.map(({ id: _id, invoiceId: _invoiceId, ...item }) => item);
          Object.assign(invoiceValues, { subtotal: draft.subtotal, taxAmount: draft.taxAmount, total: draft.total, discountAmount: draft.discountAmount });
          const [remaining] = await tx.select({ id: salesOrderItems.id }).from(salesOrderItems).where(and(
            eq(salesOrderItems.salesOrderId, order.id), sql`${salesOrderItems.invoicedQuantity} < ${salesOrderItems.quantity}`,
          )).limit(1);
          await tx.update(salesOrders).set({ status: remaining ? "partially_invoiced" : "invoiced" }).where(eq(salesOrders.id, order.id));
        }
        [invoice] = await tx.update(invoices).set({
          ...invoiceValues,
          invoiceNumber: isNote ? draft.invoiceNumber : invoiceData.invoiceNumber || draft.invoiceNumber,
          // Till reports and shift totals go by when the sale was made, not when the table sat down.
          createdAt: invoiceData.isPos ? new Date() : undefined,
          lockedAt: undefined,
          lastValidationAttempt: undefined,
        })
          .where(eq(invoices.id, draftNoteId)).returning();
        await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, draftNoteId));
        items = items.map(({ id: _id, invoiceId: _invoiceId, product: _product, cogsAmount: _cogsAmount, ...item }: any) => item);
      } else {
        [invoice] = await tx.insert(invoices).values({
          ...invoiceValues,
          invoiceNumber: await this.getNextInvoiceNumber(
            invoiceData.companyId,
            (() => {
              const rawTx = String(invoiceData.transactionType || "").trim().toLowerCase();
              const rawSt = String(invoiceData.status || "").trim().toLowerCase();
              if (rawTx === "creditnote") return "CN";
              if (rawTx === "debitnote") return "DN";
              if (rawTx.includes("proforma") || rawSt.includes("proforma")) return "PF";
              if (rawTx === "quote" || rawTx === "quotation" || rawSt === "quote" || rawSt === "quotation") return "QT";
              if (invoiceData.isPos && !requestedFiscal) return "POS";
              return "INV";
            })()
          ),
        }).returning();
      }
      const normalizedStatus = String(invoice.status || "").toLowerCase();
      if (DRAFT_INVOICE_STATUSES.has(normalizedStatus)) {
        const savedItems = await tx.insert(invoiceItems).values(items.map(item => ({ ...item, invoiceId: invoice.id }))).returning();
        return { ...invoice, items: savedItems };
      }

      // Every product this sale can touch, recipe ingredients included, is held up front.
      const { ensureCompanyInventoryLocations, lockProducts } = await import("./lib/location-stock.js");
      const soldIds = items.map((item) => Number(item.productId)).filter((id) => id > 0);
      const ingredients = soldIds.length
        ? await tx.select({ id: recipeItems.ingredientProductId }).from(recipeItems).where(inArray(recipeItems.parentProductId, soldIds))
        : [];
      await lockProducts(tx, invoiceData.companyId, [...soldIds, ...ingredients.map((row: { id: number }) => row.id)]);

      // Enterprise Inventory Isolation:
      // Resolve the branch warehouse location and adjust stock through inventory_location_stocks.
      const resolveInventoryLocation = async (
        tempTx: any,
        compId: number,
        brId: number | null
      ) => {
        const locations = await ensureCompanyInventoryLocations(tempTx, compId);
        let location;
        if (brId) {
          location = locations.find((l: any) => l.branchId === brId);
        }
        if (!location) {
          location = locations.find((l: any) => l.isDefaultDispatch);
        }
        if (!location) {
          location = locations.find((l: any) => l.type === "WAREHOUSE");
        }
        if (!location) {
          throw new Error("No default inventory location or warehouse found for this company.");
        }
        return location;
      };

      const invoiceLocation = await resolveInventoryLocation(tx, invoiceData.companyId, invoiceData.branchId || null);
      const { assertSaleStockAvailability } = await import("./lib/costing.js");
      const [inventoryPolicy] = await tx
        .select({ allowNegativeStock: companies.allowNegativeStock })
        .from(companies)
        .where(eq(companies.id, invoiceData.companyId))
        .limit(1);
      const allowNegativeStock = alreadySold || (inventoryPolicy?.allowNegativeStock ?? false);

      const assertListStockAvailable = async (productId: number, quantity: number, productName: string) => {
        const [stock] = await tx
          .select({ stockLevel: sql<string>`coalesce(sum(${inventoryTransactions.quantity}::numeric), 0)` })
          .from(inventoryTransactions)
          .where(and(
            eq(inventoryTransactions.companyId, invoiceData.companyId),
            eq(inventoryTransactions.productId, productId),
          ));
        const available = Number(stock?.stockLevel || 0);
        assertSaleStockAvailability(available, quantity, allowNegativeStock, productName);
      };

      const adjustLocationStock = async (
        tempTx: any,
        pId: number,
        qtyDelta: number,
        loc: any
      ) => {
        // 1. Update/Insert inventory_location_stocks
        const [stock] = await tempTx
          .select()
          .from(inventoryLocationStocks)
          .where(and(eq(inventoryLocationStocks.locationId, loc.id), eq(inventoryLocationStocks.productId, pId)))
          .limit(1);
        const next = Number(stock?.stockLevel || 0) + qtyDelta;
        const nextText = next.toString();

        if (stock) {
          await tempTx
            .update(inventoryLocationStocks)
            .set({
              stockLevel: nextText,
              availableQuantity: nextText,
              updatedAt: new Date(),
            })
            .where(eq(inventoryLocationStocks.id, stock.id));
        } else {
          await tempTx.insert(inventoryLocationStocks).values({
            locationId: loc.id,
            productId: pId,
            stockLevel: nextText,
            reservedQuantity: "0",
            availableQuantity: nextText,
          });
        }

        // 2. Sum branch stocks
        if (loc.branchId) {
          const branchLocations = await tempTx
            .select({ id: inventoryLocations.id })
            .from(inventoryLocations)
            .where(eq(inventoryLocations.branchId, loc.branchId));
          
          const locationIds = branchLocations.map((l: any) => l.id);
          let totalBranchStock = 0;
          if (locationIds.length > 0) {
            const [sumRow] = await tempTx
              .select({
                total: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric), 0)`
              })
              .from(inventoryLocationStocks)
              .where(and(
                inArray(inventoryLocationStocks.locationId, locationIds),
                eq(inventoryLocationStocks.productId, pId)
              ));
            totalBranchStock = Number(sumRow?.total || 0);
          }

          const [branchStock] = await tempTx
            .select()
            .from(branchStocks)
            .where(and(eq(branchStocks.branchId, loc.branchId), eq(branchStocks.productId, pId)))
            .limit(1);

          if (branchStock) {
            await tempTx.update(branchStocks).set({ stockLevel: totalBranchStock.toString() }).where(eq(branchStocks.id, branchStock.id));
          } else {
            await tempTx.insert(branchStocks).values({
              branchId: loc.branchId,
              productId: pId,
              stockLevel: totalBranchStock.toString(),
            });
          }
        }

        // 3. Sum global stock
        const companyLocations = await tempTx
          .select({ id: inventoryLocations.id })
          .from(inventoryLocations)
          .where(eq(inventoryLocations.companyId, loc.companyId));
        
        const companyLocIds = companyLocations.map((l: any) => l.id);
        let totalCompanyStock = 0;
        if (companyLocIds.length > 0) {
          const [sumRow] = await tempTx
            .select({
              total: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric), 0)`
            })
            .from(inventoryLocationStocks)
            .where(and(
              inArray(inventoryLocationStocks.locationId, companyLocIds),
              eq(inventoryLocationStocks.productId, pId)
            ));
          totalCompanyStock = Number(sumRow?.total || 0);
        }

        await tempTx.update(products).set({ stockLevel: totalCompanyStock.toString() }).where(eq(products.id, pId));
      };

      const { calculateCOGS } = await import("./lib/inventory.js");

      if (items.length > 0) {
        // We will process items one by one to calculate COGS for each
        for (const item of items) {
          let cogsAmount: number | null = null;

          if (item.productId && fromDelivery) {
            // Dispatch already removed the stock. Recognise its cost at issue.
            const [dispatch] = await tx.select({
              qty:sql<string>`sum(abs(${inventoryTransactions.quantity}))`,
              cost:sql<string>`sum(${inventoryTransactions.totalCost})`,
            }).from(inventoryTransactions).where(and(eq(inventoryTransactions.companyId,invoice.companyId),
              eq(inventoryTransactions.productId,item.productId),eq(inventoryTransactions.referenceType,"SALES_PICK_LIST"),
              eq(inventoryTransactions.referenceId,String(invoiceData.sourcePickListId))));
            if (!Number(dispatch.qty) || dispatch.cost == null) throw new Error("Delivery has no recorded issue cost");
            cogsAmount = this.roundMoney(Number(dispatch.cost) * Number(item.quantity) / Number(dispatch.qty));
          } else if (item.productId) {
            const [product] = await tx.select().from(products).where(and(
              eq(products.id, item.productId),
              eq(products.companyId, invoiceData.companyId),
            )).for("no key update");

            let actualQuantity = parseFloat(item.quantity.toString());
            let baseUnitMultiplier = 1;

            if (item.variationId) {
              const [variation] = await tx.select().from(productVariations).where(eq(productVariations.id, item.variationId));
              if (variation && variation.baseUnitMultiplier) {
                baseUnitMultiplier = parseFloat(variation.baseUnitMultiplier.toString());
                actualQuantity = actualQuantity * baseUnitMultiplier;
              }
            }

            if (product && product.batchTrackingEnabled && invoiceData.transactionType !== 'CreditNote') {
              if (item.batchId) {
                const [batch] = await tx.select().from(productBatches).where(eq(productBatches.id, item.batchId));
                if (!batch) throw new Error(`Batch not found for product ${product.name}`);
                if (!alreadySold && (new Date(batch.expiryDate) <= new Date() || batch.isExpired)) {
                  throw new Error(`Cannot sell expired batch ${batch.batchNumber} for product ${product.name}`);
                }
              } else {
                // FEFO: Find oldest unexpired batch with enough stock
                const availableBatches = await tx.select().from(productBatches)
                  .where(and(
                    eq(productBatches.productId, product.id),
                    gt(productBatches.expiryDate, new Date().toISOString()),
                    sql`${productBatches.stockLevel}::numeric >= ${actualQuantity}`
                  ))
                  .orderBy(productBatches.expiryDate)
                  .limit(1);

                if (availableBatches.length > 0) {
                  item.batchId = availableBatches[0].id;
                  item.batchNumber = availableBatches[0].batchNumber;
                  item.expiryDate = availableBatches[0].expiryDate;
                }
              }
            }

            // --- BOM / Recipe Deduction Logic ---
            if (product && product.hasRecipe) {
              const recipes = await tx.select().from(recipeItems).where(eq(recipeItems.parentProductId, product.id));
              let totalRecipeCogs = 0;

              for (const recipe of recipes) {
                const ingredientQty = actualQuantity * parseFloat(recipe.quantity.toString());
                const [ingredient] = await tx.select().from(products).where(and(
                  eq(products.id, recipe.ingredientProductId),
                  eq(products.companyId, invoiceData.companyId),
                )).for("no key update");

                if (ingredient && ingredient.isTracked) {
                  if (invoiceData.transactionType !== 'CreditNote') {
                    if (!allowNegativeStock) await assertListStockAvailable(ingredient.id, ingredientQty, ingredient.name);
                    const ingredientCogs = await calculateCOGS(ingredient.id, ingredientQty, invoiceData.companyId, invoiceData.branchId || null, tx);
                    totalRecipeCogs += (ingredientCogs || 0);

                    await tx.insert(inventoryTransactions).values({
                      companyId: invoiceData.companyId,
                      branchId: invoiceData.branchId || null,
                      locationId: invoiceLocation.id,
                      productId: ingredient.id,
                      type: "STOCK_OUT",
                      quantity: (-ingredientQty).toString(),
                      unitCost: ingredientQty > 0 ? ((ingredientCogs || 0) / ingredientQty).toString() : "0",
                      totalCost: ingredientCogs?.toString() || null,
                      referenceType: "INVOICE",
                      referenceId: invoice.id.toString(),
                      notes: `Recipe Ingredient for ${product.name} - Invoice ${invoice.invoiceNumber}`,
                      remainingQuantity: (Number(ingredient.stockLevel) - ingredientQty).toString()
                    });
                  } else {
                    const returnedIngredientCost = this.roundMoney(Number(ingredient.costPrice || 0) * ingredientQty);
                    if (returnedIngredientCost > 0) {
                      totalRecipeCogs += returnedIngredientCost;
                    }
                    await tx.insert(inventoryTransactions).values({
                      companyId: invoiceData.companyId,
                      branchId: invoiceData.branchId || null,
                      locationId: invoiceLocation.id,
                      productId: ingredient.id,
                      type: "ADJUSTMENT",
                      quantity: ingredientQty.toString(),
                      totalCost: returnedIngredientCost > 0 ? returnedIngredientCost.toFixed(2) : null,
                      referenceType: "INVOICE",
                      referenceId: invoice.id.toString(),
                      notes: `Recipe Return for ${product.name} - Credit Note ${invoice.invoiceNumber}`,
                      remainingQuantity: ingredientQty.toString(),
                      createdBy: invoiceData.createdBy
                    });
                  }

                  const recipeStockChange = invoiceData.transactionType === 'CreditNote' ? ingredientQty : -ingredientQty;
                  await adjustLocationStock(tx, recipe.ingredientProductId, recipeStockChange, invoiceLocation);
                }
              }
              cogsAmount = totalRecipeCogs;
            }
            // --- Standard Tracked Product Logic ---
            else if (product && product.isTracked) {
              const quantity = actualQuantity;

              if (invoiceData.transactionType !== 'CreditNote') {
                if (!allowNegativeStock) await assertListStockAvailable(item.productId, quantity, product.name);
                // Calculate and deduct for sales
                cogsAmount = await calculateCOGS(item.productId, quantity, invoiceData.companyId, invoiceData.branchId || null, tx);

                // Record the STOCK_OUT transaction
                await tx.insert(inventoryTransactions).values({
                  companyId: invoiceData.companyId,
                  branchId: invoiceData.branchId || null,
                  locationId: invoiceLocation.id,
                  productId: item.productId,
                  type: "STOCK_OUT",
                  quantity: (-quantity).toString(),
                  unitCost: quantity > 0 ? (cogsAmount / quantity).toString() : "0",
                  totalCost: cogsAmount?.toString() || null,
                  referenceType: "INVOICE",
                  referenceId: invoice.id.toString(),
                  notes: `Sale - Invoice ${invoice.invoiceNumber}`,
                  remainingQuantity: "0"
                });
              } else {
                // Restoring stock for Credit Note — compute returned COGS so Inventory & COGS reverse in GL
                const returnedUnitCost = originalCosts?.get(item) ?? Number(product.costPrice || 0);
                const returnedCogs = returnedUnitCost > 0 ? this.roundMoney(returnedUnitCost * quantity) : 0;
                if (returnedCogs > 0) {
                  cogsAmount = returnedCogs;
                }
                await tx.insert(inventoryTransactions).values({
                  companyId: invoiceData.companyId,
                  branchId: invoiceData.branchId || null,
                  locationId: invoiceLocation.id,
                  productId: item.productId,
                  type: "ADJUSTMENT",
                  quantity: quantity.toString(),
                  unitCost: returnedUnitCost.toFixed(6),
                  totalCost: returnedCogs > 0 ? returnedCogs.toFixed(2) : null,
                  referenceType: "INVOICE",
                  referenceId: invoice.id.toString(),
                  notes: `Return - Credit Note ${invoice.invoiceNumber}`,
                  remainingQuantity: quantity.toString(),
                  createdBy: invoiceData.createdBy
                });
              }

              // Update stock level through location-scoped stock logic
              const stockChange = invoiceData.transactionType === 'CreditNote' ? quantity : -quantity;
              await adjustLocationStock(tx, item.productId, stockChange, invoiceLocation);

              // Update Batch Stock if applicable
              if (item.batchId) {
                const [batch] = await tx.select().from(productBatches).where(eq(productBatches.id, item.batchId));
                if (batch) {
                  const newBatchStock = (parseFloat(batch.stockLevel || "0") + stockChange).toString();
                  await tx.update(productBatches).set({ stockLevel: newBatchStock }).where(eq(productBatches.id, item.batchId));
                }
              }
            }
          }

          const productWarrantyMonths = item.productId
            ? Number((await tx.select({ warrantyMonths: products.warrantyMonths }).from(products).where(eq(products.id, item.productId)).limit(1))[0]?.warrantyMonths || 0)
            : 0;
          const itemWarrantyMonths = Number((item as any).warrantyMonths || productWarrantyMonths || 0);
          const warrantyExpiresAt = itemWarrantyMonths > 0
            ? new Date(new Date(invoice.issueDate || new Date()).setMonth(new Date(invoice.issueDate || new Date()).getMonth() + itemWarrantyMonths))
            : null;

          // Insert the invoice item with COGS
          const [createdItem] = await tx.insert(invoiceItems).values({
            ...item,
            invoiceId: invoice.id,
            cogsAmount: cogsAmount?.toString() || null,
            warrantyMonths: itemWarrantyMonths || null,
            warrantyExpiresAt,
          } as any).returning();

          if ((item as any).serialNumber && item.productId && invoiceData.transactionType !== "CreditNote") {
            await tx.update(productSerialNumbers)
              .set({
                status: "SOLD",
                soldInvoiceId: invoice.id,
                soldInvoiceItemId: createdItem.id,
                soldAt: invoice.issueDate || new Date(),
                warrantyExpiresAt,
                updatedAt: new Date(),
              } as any)
              .where(and(
                eq(productSerialNumbers.companyId, invoiceData.companyId),
                eq(productSerialNumbers.productId, item.productId),
                eq(productSerialNumbers.serialNumber, String((item as any).serialNumber))
              ));
          }
        }
      }

      // Manually construct the full invoice object using tx to avoid transaction visibility issues
      // 1. Fetch Customer
      let customer: Customer | undefined;
      if (invoice.customerId) {
        const [c] = await tx.select().from(customers).where(eq(customers.id, invoice.customerId));
        customer = c;
      }

      // 2. Fetch Related Invoice Details
      let relatedInvoiceNumber: string | undefined;
      let relatedInvoiceDate: Date | null | undefined;
      let relatedFiscalCode: string | undefined;
      let relatedReceiptGlobalNo: number | undefined;
      let relatedReceiptCounter: number | undefined;

      if (invoice.relatedInvoiceId) {
        const [related] = await tx.select({
          invoiceNumber: invoices.invoiceNumber,
          issueDate: invoices.issueDate,
          fiscalCode: invoices.fiscalCode,
          receiptGlobalNo: invoices.receiptGlobalNo,
          receiptCounter: invoices.receiptCounter
        }).from(invoices).where(eq(invoices.id, invoice.relatedInvoiceId));

        if (related) {
          relatedInvoiceNumber = related.invoiceNumber;
          relatedInvoiceDate = related.issueDate;
          relatedFiscalCode = related.fiscalCode || undefined;
          relatedReceiptGlobalNo = related.receiptGlobalNo || undefined;
          relatedReceiptCounter = related.receiptCounter || undefined;
        }
      }

      // 3. Fetch Items with Products
      const invoiceItemsRows = await tx
        .select({
          item: invoiceItems,
          product: products
        })
        .from(invoiceItems)
        .leftJoin(products, eq(invoiceItems.productId, products.id))
        .where(eq(invoiceItems.invoiceId, invoice.id));

      const fullItems = invoiceItemsRows.map((r: any) => ({
        ...r.item,
        product: r.product || undefined
      }));

      await this.postInvoiceJournal(invoice, fullItems, tx, {
        revenueAccountCode: revenueAccountCodeOverride,
        agencyDisbursements: data.agencyDisbursements,
      });

      return {
        ...invoice,
        items: fullItems,
        customer,
        validationErrors: [],
        relatedInvoiceNumber,
        relatedInvoiceDate,
        relatedFiscalCode,
        relatedReceiptGlobalNo,
        relatedReceiptCounter
      } as Invoice;
    };
    return providedTx ? await execute(providedTx) : await transactionWithRetry(execute);
  }

  /** Writes the accounting entries for an invoice. The caller makes sure there are none yet. */
  private async postInvoiceJournal(invoice: any, lines: any[], tx: any, options: {
    revenueAccountCode?: string | null;
    agencyDisbursements?: { accountCode: string; amount: number; postingKey: string };
  } = {}): Promise<void> {
    const totalCogs = lines.reduce((sum: number, item: any) => sum + Number(item.cogsAmount || 0), 0);

    const isCreditNote = invoice.transactionType === 'CreditNote';
    // Outside systems send credit notes as negative amounts; the side of the entry already says so.
    const signed = (value: unknown) => isCreditNote ? Math.abs(Number(value)) : Number(value);
    const total = signed(invoice.total);
    const taxAmount = signed(invoice.taxAmount);
    const description = `${isCreditNote ? 'Credit Note' : 'Invoice'} ${invoice.invoiceNumber}`;
    const arAccountCode = await this.getSystemAccountCode(invoice.companyId, "accountsReceivableCode", tx);
    const isImmediateSale = invoice.isPos && invoice.paymentMethod !== "CREDIT";
    // Agency fee invoices park the fee in deferred revenue until handover;
    // normal invoices recognise sales revenue immediately.
    const salesAccountCode = options.revenueAccountCode
      || await this.getSystemAccountCode(invoice.companyId, "salesRevenueAccountCode", tx);
    const vatOutputAccountCode = await this.getSystemAccountCode(invoice.companyId, "vatOutputAccountCode", tx);
    const cogsAccountCode = await this.getSystemAccountCode(invoice.companyId, "cogsAccountCode", tx);
    const inventoryAccountCode = await this.getSystemAccountCode(invoice.companyId, "inventoryAccountCode", tx);
    const ledgerTotal = this.roundMoney(total);
    const ledgerTaxAmount = this.roundMoney(taxAmount);
    const ledgerSubtotal = this.roundMoney(ledgerTotal - ledgerTaxAmount);

    const settlementType = isCreditNote ? "CREDIT" : "DEBIT";
    const settlementLines = [];
    if (isImmediateSale) {
      const bankTender = invoice.paymentMethod === "SPLIT" && Array.isArray(invoice.splitPayments)
        ? invoice.splitPayments.reduce((sum: number, tender: { method: string; amount: number } | null) => {
          const amount = Number(tender?.amount);
          return isPosBankPayment(tender?.method) && Number.isFinite(amount) && amount > 0 ? sum + amount : sum;
        }, 0)
        : (isPosBankPayment(invoice.paymentMethod) ? ledgerTotal : 0);
      const bankAmount = Math.min(ledgerTotal, this.roundMoney(bankTender));
      const cashAmount = this.roundMoney(ledgerTotal - bankAmount);
      if (bankAmount > 0) {
        const accountCode = await this.getSystemAccountCode(invoice.companyId, "posBankAccountCode", tx);
        settlementLines.push({ accountCode, type: settlementType, amount: bankAmount });
      }
      if (cashAmount > 0) {
        const accountCode = await this.getSystemAccountCode(invoice.companyId, "cashAccountCode", tx);
        settlementLines.push({ accountCode, type: settlementType, amount: cashAmount });
      }
    } else {
      settlementLines.push({ accountCode: arAccountCode, type: settlementType, amount: ledgerTotal });
    }
    const postLines: any[] = [
      ...settlementLines,
      { accountCode: vatOutputAccountCode, type: isCreditNote ? "DEBIT" : "CREDIT", amount: ledgerTaxAmount },
    ];

    // PARTNERSHIP REVENUE SPLIT
    if (options.agencyDisbursements) {
      const disbursements = this.roundMoney(options.agencyDisbursements.amount);
      postLines.push(
        { accountCode: salesAccountCode, type: "CREDIT", amount: this.roundMoney(ledgerSubtotal - disbursements) },
        { accountCode: options.agencyDisbursements.accountCode, type: "CREDIT", amount: disbursements },
      );
    } else if (invoice.partnerShareAmount && Number(invoice.partnerShareAmount) > 0) {
      const partnerShare = this.roundMoney(Number(invoice.partnerShareAmount));
      const issuerShare = this.roundMoney(ledgerSubtotal - partnerShare);
      const rawPartnerAccount = await this.getSystemAccountCode(invoice.companyId, "partnerPayableAccountCode", tx).catch(() => null);
      const apAccountCode = await this.getSystemAccountCode(invoice.companyId, "accountsPayableCode", tx);
      const partnerPayableAccountCode = rawPartnerAccount || apAccountCode; // Default liability account if not mapped
      
      if (issuerShare > 0) {
        postLines.push({ accountCode: salesAccountCode, type: isCreditNote ? "DEBIT" : "CREDIT", amount: issuerShare });
      }
      if (partnerShare > 0) {
        postLines.push({ accountCode: partnerPayableAccountCode, type: isCreditNote ? "DEBIT" : "CREDIT", amount: partnerShare });
      }
    } else {
      // Standard full revenue recognition
      postLines.push({ accountCode: salesAccountCode, type: isCreditNote ? "DEBIT" : "CREDIT", amount: ledgerSubtotal });
    }

    // Carry the invoice's department/cost centre onto every analytical GL
    // line so departmental P&L and cost-centre reports reconcile to source.
    const invoiceAnalytics = {
      departmentId: (invoice as any).departmentId ?? undefined,
      costCenterId: (invoice as any).costCenterId ?? undefined,
    };
    const validPostLines = postLines
      .filter((line) => Number(line.amount) > 0)
      .map((line) => ({ ...line, ...invoiceAnalytics }));
    if (validPostLines.length >= 2) {
      const invoiceCurrency = invoice.currency || "USD";
      const parsedRate = Number(invoice.exchangeRate || 1);
      const invoiceExchangeRate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : 1;
      await this.postToLedger(invoice.companyId, {
        entryDate: invoice.issueDate || new Date(),
        description,
        referenceType: "INVOICE",
        referenceId: invoice.id.toString(),
        branchId: invoice.branchId ?? undefined,
        currency: invoiceCurrency,
        exchangeRate: invoiceExchangeRate,
        ...(options.agencyDisbursements ? {
          postingKey: options.agencyDisbursements.postingKey,
        } : {}),
        createdBy: invoice.createdBy || undefined,
        lines: options.agencyDisbursements ? validPostLines : documentLines(validPostLines, invoiceExchangeRate)
      }, tx);
    }

    if (totalCogs > 0) {
      await this.postToLedger(invoice.companyId, {
        entryDate: invoice.issueDate || new Date(),
        description: `COGS for ${description}`,
        currency: baseCurrencyOf((await tx.select({ currency: companies.currency, country: companies.country }).from(companies).where(eq(companies.id, invoice.companyId)))[0]),
        referenceType: "INVOICE",
        referenceId: invoice.id.toString(),
        branchId: invoice.branchId ?? undefined,
        createdBy: invoice.createdBy || undefined,
        lines: [
          { accountCode: cogsAccountCode, type: isCreditNote ? "CREDIT" : "DEBIT", amount: totalCogs, ...invoiceAnalytics },
          { accountCode: inventoryAccountCode, type: isCreditNote ? "DEBIT" : "CREDIT", amount: totalCogs, ...invoiceAnalytics },
        ]
      }, tx);
    }
  }

  /**
   * Puts an issued invoice into the accounts if it is not there yet, for documents that are
   * issued by the revenue authority's answer rather than by createInvoice. Stock is not moved.
   * Returns false when there was nothing to do.
   */
  async postIssuedInvoice(companyId: number, invoiceId: number): Promise<boolean> {
    return await transactionWithRetry(async (tx: any) => {
      const [saved] = await tx.select().from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.companyId, companyId))).for("update");
      if (!saved || !["issued", "partial", "paid", "overdue"].includes(String(saved.status).toLowerCase())) return false;
      const [posted] = await tx.select({ id: journalEntries.id }).from(journalEntries).where(and(
        eq(journalEntries.companyId, companyId),
        eq(journalEntries.referenceType, "INVOICE"),
        eq(journalEntries.referenceId, String(invoiceId)),
        ne(journalEntries.status, "VOID"),
      )).limit(1);
      if (posted) return false;
      // Outside systems do not send a rate, so a foreign amount would be posted one for one.
      if (Number(saved.exchangeRate || 1) === 1) {
        saved.exchangeRate = String(await documentRate(tx, companyId, saved.currency || "USD"));
        await tx.update(invoices).set({ exchangeRate: saved.exchangeRate }).where(eq(invoices.id, invoiceId));
      }
      const lines = await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
      await this.postInvoiceJournal(saved, lines, tx);
      return true;
    });
  }

  async updateInvoice(id: number, data: Partial<InsertInvoice> & { items?: any[] }): Promise<Invoice> {
    return await db.transaction(async (tx) => {
      // 1. Update invoice details
      const { items, ...invoiceData } = data;
      if (invoiceData.customFields) {
        const [existing] = await tx.select({ companyId: invoices.companyId }).from(invoices).where(eq(invoices.id, id));
        if (!existing) throw new Error("Invoice not found");
        const [owner] = await tx.select({ featureSettings: companies.featureSettings }).from(companies).where(eq(companies.id, existing.companyId));
        invoiceData.customFields = normalizeCustomFields(owner?.featureSettings, invoiceData.customFields);
      }
      const [updated] = await tx
        .update(invoices)
        .set(invoiceData)
        .where(eq(invoices.id, id))
        .returning();

      if (!updated) throw new Error("Invoice not found");

      // 2. If items are provided, replace them in the same transaction.
      if (data.items) {
        await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));

        await tx.insert(invoiceItems).values(
          data.items.map(item => ({
            ...item,
            invoiceId: id
          }))
        );
      }

      return updated;
    });
  }

  async fiscalizeInvoice(id: number, fiscalData: {
    fiscalCode: string;
    qrCodeData: string;
    verificationCode?: string;
    fiscalSignature?: string;
    fiscalDayNo?: number;
    receiptCounter?: number;
    receiptGlobalNo?: number;
    syncedWithFdms?: boolean;
    fdmsStatus?: string;
    submissionId?: string;
    validationStatus?: string;
    lastValidationAttempt?: Date;
  }): Promise<Invoice> {
    const { syncedWithFdms = true, fdmsStatus = "issued", validationStatus, lastValidationAttempt, submissionId, verificationCode, ...rest } = fiscalData;

    const setData: Record<string, any> = {
      ...rest,
      submissionId,
      verificationCode,
      syncedWithFdms,
      fdmsStatus,
      validationStatus,
      lastValidationAttempt,
      status: syncedWithFdms
        ? sql`case when ${invoices.status} in ('issued', 'partial', 'paid') then ${invoices.status} else 'issued' end`
        : invoices.status,
    };
    // Strip null/undefined values to prevent drizzle Object.entries(null) crash on JSONB columns
    for (const key of Object.keys(setData)) {
      if (setData[key] === null || setData[key] === undefined) {
        delete setData[key];
      }
    }

    await db
      .update(invoices)
      .set(setData)
      .where(eq(invoices.id, id));


    // Return full invoice with items for the receipt
    const fullInvoice = await this.getInvoice(id);
    if (!fullInvoice) throw new Error("Invoice not found after fiscalization");
    return fullInvoice as Invoice;
  }

  async createValidationErrors(errors: Array<{ invoiceId: number; errorCode: string; errorMessage: string; errorColor: string; requiresPreviousReceipt: boolean }>): Promise<void> {
    if (errors.length === 0) return;

    // Import validationErrors table
    const { validationErrors } = await import("../shared/schema.js");

    // Clear existing validation errors for this invoice
    await db.delete(validationErrors).where(eq(validationErrors.invoiceId, errors[0].invoiceId));

    // Insert new validation errors
    await db.insert(validationErrors).values(
      errors.map(error => ({
        invoiceId: error.invoiceId,
        errorCode: error.errorCode,
        errorMessage: error.errorMessage,
        errorColor: error.errorColor as any,
        requiresPreviousReceipt: error.requiresPreviousReceipt
      }))
    );
  }

  async lockInvoice(id: number, userId: string): Promise<boolean> {
    // Check if locked by someone else and lock is fresh (< 5 mins)
    const [existing] = await db.select().from(invoices).where(eq(invoices.id, id));
    if (!existing) return false;

    if (existing.lockedBy && existing.lockedBy !== userId) {
      const lockTime = new Date(existing.lockedAt!).getTime();
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
      if (lockTime > fiveMinutesAgo) {
        return false; // Still locked by someone else
      }
    }

    // Acquire lock
    const [locked] = await db
      .update(invoices)
      .set({ lockedBy: userId, lockedAt: new Date() })
      .where(eq(invoices.id, id))
      .returning();

    return !!locked;
  }

  async unlockInvoice(id: number, userId: string): Promise<void> {
    await db
      .update(invoices)
      .set({ lockedBy: null, lockedAt: null })
      .where(
        and(
          eq(invoices.id, id),
          eq(invoices.lockedBy, userId)
        )
      );
  }

  /**
   * Atomically increments both receipt counters in a single UPDATE...RETURNING.
   * This is the only safe way to claim numbers — no two concurrent calls can
   * get the same pair because Postgres serialises the row-level update.
   */
  async claimNextReceiptNumbers(companyId: number, branchId?: number): Promise<{ receiptGlobalNo: number; receiptCounter: number }> {
    if (branchId) {
      const [updated] = await db
        .update(branches)
        .set({
          lastReceiptGlobalNo: sql`${branches.lastReceiptGlobalNo} + 1`,
          dailyReceiptCount: sql`${branches.dailyReceiptCount} + 1`,
        })
        .where(eq(branches.id, branchId))
        .returning({
          receiptGlobalNo: branches.lastReceiptGlobalNo,
          receiptCounter: branches.dailyReceiptCount,
        });

      if (!updated) throw new Error(`Branch ${branchId} not found when claiming receipt numbers`);
      return { receiptGlobalNo: updated.receiptGlobalNo!, receiptCounter: updated.receiptCounter! };
    }

    const [updated] = await db
      .update(companies)
      .set({
        lastReceiptGlobalNo: sql`${companies.lastReceiptGlobalNo} + 1`,
        dailyReceiptCount: sql`${companies.dailyReceiptCount} + 1`,
      })
      .where(eq(companies.id, companyId))
      .returning({
        receiptGlobalNo: companies.lastReceiptGlobalNo,
        receiptCounter: companies.dailyReceiptCount,
      });

    if (!updated) throw new Error(`Company ${companyId} not found when claiming receipt numbers`);
    return { receiptGlobalNo: updated.receiptGlobalNo!, receiptCounter: updated.receiptCounter! };
  }

  async updateCompany(id: number, data: Partial<InsertCompany>): Promise<Company> {
    // Check if we are switching environment
    if (data.zimraEnvironment) {
      const current = await this.getCompany(id);
      if (current && current.zimraEnvironment && current.zimraEnvironment !== data.zimraEnvironment) {
        console.log(`[ZIMRA] Environment switch to ${data.zimraEnvironment} for company ${id}. Resetting counters.`);

        // 1. Reset global counters AND force sync
        data.lastReceiptGlobalNo = 0;
        data.dailyReceiptCount = 0;
        data.lastFiscalHash = null;
        data.fiscalDayOpen = false;
        data.currentFiscalDayNo = null;

        if (data.zimraEnvironment === 'production') {
          // 2. Delete all test data associated with the company
          try {
            // Get all invoice IDs for this company
            const companyInvoices = await db
            .select({ id: invoices.id })
            .from(invoices)
            .where(eq(invoices.companyId, id));

          const invoiceIds = companyInvoices.map(inv => inv.id);

          if (invoiceIds.length > 0) {
            // Delete related records first due to foreign key constraints
            await db.delete(invoiceItems).where(inArray(invoiceItems.invoiceId, invoiceIds));
            await db.delete(validationErrors).where(inArray(validationErrors.invoiceId, invoiceIds));
            await db.delete(payments).where(inArray(payments.invoiceId, invoiceIds));

            // Finally delete the invoices themselves
            await db.delete(invoices).where(inArray(invoices.id, invoiceIds));
            console.log(`[ZIMRA] Successfully deleted ${invoiceIds.length} test invoices and related data for company ${id}.`);
          }
        } catch (cleanupErr) {
          console.error(`[ZIMRA] Error during production cleanup for company ${id}:`, cleanupErr);
          // We continue with the update even if cleanup fails, but log the error
        }
      }
      }
    }

    // Strip null/undefined values to prevent drizzle Object.entries(null) crash on JSONB columns
    const cleanData: Record<string, any> = {};
    for (const key of Object.keys(data)) {
      const val = (data as any)[key];
      if (val !== null && val !== undefined) {
        cleanData[key] = val;
      }
    }

    const [updated] = await db
      .update(companies)
      .set(cleanData)
      .where(eq(companies.id, id))
      .returning();
    return updated;
  }

  async getAllCompanies(): Promise<Company[]> {
    return await db.select().from(companies);
  }

  async getTaxTypes(companyId?: number): Promise<TaxType[]> {
    const taxes = await db
      .select()
      .from(taxTypes)
      .where(
        and(
          companyId ? or(eq(taxTypes.companyId, companyId), isNull(taxTypes.companyId)) : isNull(taxTypes.companyId),
          eq(taxTypes.isActive, true)
        )
      )
      .orderBy(taxTypes.rate);
      
    // Deduplicate by code, preferring company-specific over system defaults
    if (companyId) {
      const hasCompanyExempt = taxes.some(tax =>
        tax.companyId === companyId && tax.zimraTaxId && /\bexempt\b/i.test(tax.name),
      );
      const deduped = new Map<string, TaxType>();
      for (const tax of taxes) {
        if (hasCompanyExempt && tax.companyId === null && /\bexempt\b/i.test(tax.name)) continue;
        const existing = deduped.get(tax.code);
        if (!existing || (existing.companyId === null && tax.companyId !== null)) {
          deduped.set(tax.code, tax);
        }
      }
      return Array.from(deduped.values()).sort((a, b) => Number(a.rate) - Number(b.rate));
    }
    
    return taxes;
  }

  async createTaxType(taxType: InsertTaxType & { companyId: number }): Promise<TaxType> {
    const [newTaxType] = await db.insert(taxTypes).values({
      ...taxType,
      rate: taxType.rate.toString()
    }).returning();
    return newTaxType;
  }

  async updateTaxType(id: number, companyId: number, taxType: Partial<InsertTaxType>): Promise<TaxType | undefined> {
    const updateData = { ...taxType };
    if (updateData.rate !== undefined) {
      updateData.rate = updateData.rate.toString();
    }
    const [updated] = await db
      .update(taxTypes)
      .set(updateData as any)
      .where(and(eq(taxTypes.id, id), eq(taxTypes.companyId, companyId)))
      .returning();
    return updated;
  }

  async getTaxCategories(companyId?: number): Promise<TaxCategory[]> {
    if (companyId) {
      return await db
        .select()
        .from(taxCategories)
        .where(
          and(
            or(eq(taxCategories.companyId, companyId), isNull(taxCategories.companyId)),
            eq(taxCategories.isActive, true)
          )
        );
    }
    return await db.select().from(taxCategories).where(eq(taxCategories.isActive, true));
  }

  async createTaxCategory(category: InsertTaxCategory & { companyId: number }): Promise<TaxCategory> {
    const [newCategory] = await db.insert(taxCategories).values(category).returning();
    return newCategory;
  }

  async updateTaxCategory(id: number, companyId: number, category: Partial<InsertTaxCategory>): Promise<TaxCategory | undefined> {
    const [updated] = await db.update(taxCategories).set(category).where(and(eq(taxCategories.id, id), eq(taxCategories.companyId, companyId))).returning();
    return updated;
  }


  async getCurrencies(companyId: number): Promise<Currency[]> {
    const [company] = await db
      .select({ currency: companies.currency, country: companies.country, fiscalProvider: companies.fiscalProvider })
      .from(companies)
      .where(eq(companies.id, companyId));

    const selectOrdered = () => db.select().from(currencies).where(
      eq(currencies.companyId, companyId)
    ).orderBy(currencies.id);

    const existing = await selectOrdered();
    if (existing.length > 0) return existing;

    await db.insert(currencies).values(
      defaultCurrencySeeds(company).map((seed) => ({ companyId, ...seed, isActive: true }))
    );

    return await selectOrdered();
  }

  async createCurrency(currency: InsertCurrency): Promise<Currency> {
    return db.transaction(async (tx) => {
      if (currency.isBase) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${currency.companyId})`);
        await tx.update(currencies).set({ isBase: false }).where(eq(currencies.companyId, currency.companyId));
        await tx.update(companies).set({ currency: currency.code }).where(eq(companies.id, currency.companyId));
      }
      const [created] = await tx.insert(currencies).values({
        ...currency,
        exchangeRate: currency.exchangeRate ? String(currency.exchangeRate) : "1.000000",
      }).returning();
      return created;
    });
  }

  async updateCurrency(id: number, currency: Partial<InsertCurrency>): Promise<Currency> {
    return db.transaction(async (tx) => {
      const [existing] = await tx.select().from(currencies).where(eq(currencies.id, id)).limit(1);
      if (!existing) return undefined as unknown as Currency;
      const updateData = { ...currency };
      if (updateData.exchangeRate !== undefined) {
        updateData.exchangeRate = updateData.exchangeRate.toString();
      }
      if (updateData.isBase) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${existing.companyId})`);
        await tx.update(currencies).set({ isBase: false }).where(eq(currencies.companyId, existing.companyId));
        await tx.update(companies).set({ currency: updateData.code || existing.code }).where(eq(companies.id, existing.companyId));
      }
      const [updated] = await tx.update(currencies)
        .set(updateData as any)
        .where(eq(currencies.id, id))
        .returning();
      return updated;
    });
  }

  async deleteCurrency(id: number): Promise<void> {
    await db.delete(currencies).where(eq(currencies.id, id));
  }
  // Tax Sync
  async syncTaxTypes(companyId: number, zimraTaxes: any[]): Promise<TaxType[]> {
    return await db.transaction(async (tx) => {
      // Get company to check VAT registration status
      const [company] = await tx.select().from(companies).where(eq(companies.id, companyId)).for("update");
      const explicitlyNotVatRegistered = isNotVatRegistered(company, zimraTaxes);

      // Get existing tax types for this company
      const existing = await tx.select().from(taxTypes).where(eq(taxTypes.companyId, companyId));
      const isExempt = (name: unknown) => typeof name === "string" && /\bexempt\b/i.test(name);
      const existingByZimraId = new Map(existing.map(t => [t.zimraTaxId, t]));
      const zimraTaxIds = new Set(zimraTaxes.filter(t => t.taxID).map(t => t.taxID.toString()));

      const results: TaxType[] = [];
      const processedZimraIds = new Set<string>();
      const claimedIds = new Set<number>();

      // Upsert: update existing or insert new.
      // Matching is rate-aware: a stored ZIMRA ID whose live percent differs
      // from the local rate is a stale mapping. The live device is
      // authoritative, so we prefer the local tax whose RATE matches the live
      // tax (and reassign its ZIMRA ID) instead of clobbering its rate.
      for (const zTax of zimraTaxes) {
        if (!zTax.taxID) continue;

        const zimraTaxId = zTax.taxID.toString();

        // Skip if we already processed this zimraTaxId (prevent duplicates from ZIMRA response)
        if (processedZimraIds.has(zimraTaxId)) continue;
        processedZimraIds.add(zimraTaxId);

        const percent = zTax.taxPercent !== undefined ? zTax.taxPercent : 0;
        const taxRate = percent.toFixed(2);
        const zimraCode = zTax.taxCode || zTax.taxName?.substring(0, 1).toUpperCase() || "V";
        const code = zTax.taxCode ? `VAT-${zTax.taxCode}` : `VAT-${zTax.taxID}`;
        const taxName = zTax.taxName || `VAT ${percent}%`;
        const effectiveFrom = (zTax.validFrom || new Date().toISOString()).split('T')[0];

        const existingTax = existingByZimraId.get(zimraTaxId);
        const exactIsClaimed = !!existingTax && claimedIds.has(existingTax.id);
        const exactMatchesRate =
          !!existingTax &&
          !exactIsClaimed &&
          isExempt(existingTax.name) === isExempt(taxName) &&
          Math.abs(parseFloat(existingTax.rate) - percent) < 0.01;

        let match: TaxType | undefined;

        if (exactMatchesRate) {
          // Stored ID matches AND rate matches — keep using it.
          match = existingTax;
        } else {
          // Stored ID is missing or stale (percent differs): find the local
          // tax whose rate matches this live tax, so wrong IDs get healed.
          const rateCandidates = existing.filter(
            (t) =>
              !claimedIds.has(t.id) &&
              isExempt(t.name) === isExempt(taxName) &&
              Math.abs(parseFloat(t.rate) - percent) < 0.01,
          );
          if (rateCandidates.length === 1) {
            match = rateCandidates[0];
          }
          // If the stored-ID row exists with a different rate, leave it
          // untouched; the live tax at its true rate claims it when processed.
        }

        if (match) {
          const [updated] = await tx.update(taxTypes)
            .set({
              code: code,
              name: taxName,
              rate: taxRate,
              description: `ZIMRA Tax Level ${zTax.taxID} (${zTax.taxName})`,
              ...(match.zimraTaxId !== zimraTaxId ? { zimraTaxId: zimraTaxId } : {}),
              zimraCode: zimraCode,
              effectiveFrom: effectiveFrom,
              isActive: true
            })
            .where(eq(taxTypes.id, match.id))
            .returning();
          results.push(updated);
          claimedIds.add(updated.id);
          existingByZimraId.set(zimraTaxId, updated);
        } else {
          // Insert new
          const [created] = await tx.insert(taxTypes).values({
            companyId: companyId,
            code: code,
            name: taxName,
            rate: taxRate,
            description: `ZIMRA Tax Level ${zTax.taxID} (${zTax.taxName})`,
            zimraTaxId: zimraTaxId,
            zimraCode: zimraCode,
            effectiveFrom: effectiveFrom,
            isActive: true
          }).returning();
          results.push(created);
          claimedIds.add(created.id);
        }
      }

      // A unique Exempt entry in the device config supersedes local duplicates,
      // including protected default entries. Keep the old rows for historical items.
      const liveExempt = results.filter(tax => isExempt(tax.name));
      const duplicateExemptIds = liveExempt.length === 1
        ? existing.filter(tax => isExempt(tax.name) && !claimedIds.has(tax.id)).map(tax => tax.id)
        : [];
      if (duplicateExemptIds.length) {
        await tx.update(products)
          .set({ taxTypeId: liveExempt[0].id })
          .where(and(eq(products.companyId, companyId), inArray(products.taxTypeId, duplicateExemptIds)));
        await tx.update(taxTypes)
          .set({ isActive: false })
          .where(and(eq(taxTypes.companyId, companyId), inArray(taxTypes.id, duplicateExemptIds)));
      }

      // Find Non-VAT 0% tax for non-VAT companies
      let nonVatTaxId: number | null = null;
      if (explicitlyNotVatRegistered) {
        const nonVatTax = results.find(t =>
          t.rate === "0.00" &&
          t.name.toLowerCase().includes('non-vat')
        );
        if (nonVatTax) {
          nonVatTaxId = nonVatTax.id;
        }
      }

      // Handle tax types that are no longer in ZIMRA response
      // Protect default essential tax types from being deleted/deactivated (even if ZIMRA omits them)
      const protectedCodes = new Set(['NON', 'EXE', 'NON-VAT', 'VAT']);
      const toDelete = existing.filter(t =>
        !claimedIds.has(t.id) && !duplicateExemptIds.includes(t.id) &&
        !zimraTaxIds.has(t.zimraTaxId) && !protectedCodes.has(t.code)
      );
      for (const tax of toDelete) {
        // Check if any product references this tax type
        const [productRefCheck] = await tx.select({ count: sql<number>`count(*)` })
          .from(products)
          .where(eq(products.taxTypeId, tax.id))
          .limit(1);

        // Check if any invoice_items references this tax type (FK constraint)
        const [itemRefCheck] = await tx.select({ count: sql<number>`count(*)` })
          .from(invoiceItems)
          .where(eq(invoiceItems.taxTypeId, tax.id))
          .limit(1);

        const isReferenced = (productRefCheck?.count ?? 0) > 0 || (itemRefCheck?.count ?? 0) > 0;

        if (!isReferenced) {
          // Safe to delete — nothing references this tax type
          await tx.delete(taxTypes).where(eq(taxTypes.id, tax.id));
        } else {
          // Find a replacement tax from the new list (same rate)
          const replacements = results.filter(t =>
            parseFloat(t.rate) === parseFloat(tax.rate) && isExempt(t.name) === isExempt(tax.name)
          );
          const replacement = replacements.length === 1 ? replacements[0] : undefined;
          const newTaxId = replacement?.id || (explicitlyNotVatRegistered && !isExempt(tax.name) ? nonVatTaxId : null);

          if (newTaxId && (productRefCheck?.count ?? 0) > 0) {
            // Migrate products to the replacement tax type
            await tx.update(products)
              .set({ taxTypeId: newTaxId })
              .where(eq(products.taxTypeId, tax.id));
          }

          // If invoice_items still references this tax type we cannot delete it
          // (FK constraint). Re-check after migrating products.
          const [itemRefCheckAfter] = await tx.select({ count: sql<number>`count(*)` })
            .from(invoiceItems)
            .where(eq(invoiceItems.taxTypeId, tax.id))
            .limit(1);

          const [productRefCheckAfter] = await tx.select({ count: sql<number>`count(*)` })
            .from(products)
            .where(eq(products.taxTypeId, tax.id))
            .limit(1);

          if ((itemRefCheckAfter?.count ?? 0) === 0 && (productRefCheckAfter?.count ?? 0) === 0) {
            // Now safe to delete
            await tx.delete(taxTypes).where(eq(taxTypes.id, tax.id));
          } else {
            // Still referenced — soft-delete only
            await tx.update(taxTypes)
              .set({ isActive: false })
              .where(eq(taxTypes.id, tax.id));
          }
        }
      }

      // For non-VAT companies, update all products to use Non-VAT 0% tax
      if (explicitlyNotVatRegistered && nonVatTaxId) {
        await tx.update(products)
          .set({ taxTypeId: nonVatTaxId })
          .where(
            and(
              eq(products.companyId, companyId),
              sql`${products.taxTypeId} IS NOT NULL`
            )
          );
      }

      return results;
    });
  }

  /**
   * LEKUKA authoritative tax sync (spec: Tax object from GetConfig).
   *
   * The gateway is the ONLY source of taxID/rate/type/code/validity — this
   * method copies them verbatim into tax_types, scoped per environment
   * (lekukaEnvironment) because test and production gateways issue DIFFERENT
   * taxIDs. Rows that vanish from the gateway are deactivated, never deleted
   * (invoice_items history references them by FK).
   */
  async syncLekukaTaxes(companyId: number, gatewayTaxes: any[], environment: "test" | "production"): Promise<{ synced: TaxType[]; added: number; updated: number; deactivated: number }> {
    const VALID_TYPES = new Set(["Exempt", "FixedValueLevy", "NonVAT", "PercentageLevy", "VAT", "WithholdingTax"]);
    const today = new Date().toISOString().slice(0, 10);
    return await db.transaction(async (tx) => {
      const existing = await tx.select().from(taxTypes).where(eq(taxTypes.companyId, companyId));
      const existingByKey = new Map(existing.filter(t => t.lekukaTaxId && (t.lekukaEnvironment || "test") === environment).map(t => [String(t.lekukaTaxId), t]));
      const seenIds = new Set<string>();
      const synced: TaxType[] = [];
      let added = 0, updated = 0;

      for (const g of gatewayTaxes || []) {
        if (g.taxID === undefined || g.taxID === null) continue;
        const taxId = String(g.taxID);
        if (seenIds.has(taxId)) continue;
        seenIds.add(taxId);
        const taxType = String(g.taxType || "");
        if (!VALID_TYPES.has(taxType)) continue; // unknown classification — refuse to invent

        // Exempt carries NO taxRate in the gateway payload — always zero.
        const rate = taxType === "Exempt" ? "0.00" : Number(g.taxRate ?? 0).toFixed(2);
        const validFrom = g.taxValidFrom ? String(g.taxValidFrom).slice(0, 10) : today;
        const validTill = g.taxValidTill ? String(g.taxValidTill).slice(0, 10) : null;
        const inWindow = validFrom <= today && (!validTill || validTill >= today);
        const code = `LEKUKA-${taxType}-${taxId}`;
        const name = g.taxName || `${taxType} ${rate}%`;

        const prev = existingByKey.get(taxId);
        if (prev) {
          const [row] = await tx.update(taxTypes).set({
            code, name, rate,
            description: `RSL LEKUKA Tax ${taxId} (${g.taxName || taxType}) [${environment}]`,
            lekukaTaxType: taxType,
            lekukaTaxCode: g.taxCode ? String(g.taxCode) : null,
            lekukaValidFrom: validFrom,
            lekukaValidTill: validTill,
            effectiveFrom: validFrom,
            isActive: inWindow,
          }).where(eq(taxTypes.id, prev.id)).returning();
          synced.push(row); updated++;
        } else {
          const [row] = await tx.insert(taxTypes).values({
            companyId,
            code, name, rate,
            description: `RSL LEKUKA Tax ${taxId} (${g.taxName || taxType}) [${environment}]`,
            isActive: inWindow,
            effectiveFrom: validFrom,
            lekukaTaxId: taxId,
            lekukaTaxType: taxType,
            lekukaTaxCode: g.taxCode ? String(g.taxCode) : null,
            lekukaEnvironment: environment,
            lekukaValidFrom: validFrom,
            lekukaValidTill: validTill,
          }).returning();
          synced.push(row); added++;
          existingByKey.set(taxId, row);
        }
      }

      // Deactivate same-env rows the gateway no longer lists (expired /
      // superseded). Referenced history stays intact via soft-deactivate.
      let deactivated = 0;
      for (const t of existing) {
        if (!t.lekukaTaxId || (t.lekukaEnvironment || "test") !== environment) continue;
        if (seenIds.has(String(t.lekukaTaxId))) continue;
        if (t.isActive === false) continue;
        await tx.update(taxTypes).set({ isActive: false }).where(eq(taxTypes.id, t.id));
        deactivated++;
      }
      return { synced, added, updated, deactivated };
    });
  }

  /**
   * Remap products + product levies to another environment's LEKUKA rows.
   * Called after a test<->production switch (taxIDs differ per gateway).
   * Match rule is strict: same lekukaTaxType AND same rate (AND same code
   * when both sides carry one). Ambiguous or missing targets are reported
   * in `unmapped` for tax-health instead of guessed.
   */
  async remapLekukaTaxesForEnv(companyId: number, environment: "test" | "production"): Promise<{ remappedProducts: number; remappedLevies: number; unmapped: Array<{ kind: string; productId?: number; taxTypeId: number; reason: string }> }> {
    const all = await db.select().from(taxTypes).where(eq(taxTypes.companyId, companyId));
    const targets = all.filter(t => t.lekukaTaxId && (t.lekukaEnvironment || "test") === environment && t.isActive !== false);
    const byTypeRate = new Map<string, typeof targets>();
    for (const t of targets) {
      const key = `${t.lekukaTaxType}|${Number(t.rate).toFixed(2)}|${t.lekukaTaxCode || ""}`;
      if (!byTypeRate.has(key)) byTypeRate.set(key, []);
      byTypeRate.get(key)!.push(t);
    }
    const resolve = (src: any): { id: number } | { missing: string } => {
      if (!src?.lekukaTaxId) return { missing: "source row has no LEKUKA mapping" };
      if ((src.lekukaEnvironment || "test") === environment) return { id: src.id }; // already correct env
      const key = `${src.lekukaTaxType}|${Number(src.rate).toFixed(2)}|${src.lekukaTaxCode || ""}`;
      const cands = byTypeRate.get(key) || [];
      if (cands.length === 1) return { id: cands[0].id };
      if (cands.length === 0) return { missing: `no ${environment} tax for ${src.lekukaTaxType} @ ${src.rate}${src.lekukaTaxCode ? ` code ${src.lekukaTaxCode}` : ""} — re-sync ${environment} config` };
      return { missing: `ambiguous ${environment} target for ${src.lekukaTaxType} @ ${src.rate} (${cands.length} candidates) — fix manually` };
    };

    let remappedProducts = 0, remappedLevies = 0;
    const unmapped: Array<{ kind: string; productId?: number; taxTypeId: number; reason: string }> = [];
    const byId = new Map(all.map(t => [t.id, t]));

    const companyProducts = await db.select({ id: products.id, taxTypeId: products.taxTypeId }).from(products).where(eq(products.companyId, companyId));
    for (const p of companyProducts) {
      if (!p.taxTypeId) continue;
      const src = byId.get(p.taxTypeId);
      if (!src?.lekukaTaxId) continue; // not a LEKUKA-mapped tax — nothing to do
      const r = resolve(src);
      if ("id" in r) {
        if (r.id !== p.taxTypeId) {
          await db.update(products).set({ taxTypeId: r.id }).where(eq(products.id, p.id));
          remappedProducts++;
        }
      } else unmapped.push({ kind: "product", productId: p.id, taxTypeId: p.taxTypeId, reason: r.missing });
    }

    const levyRows = await db.select({ productId: productTaxLevies.productId, taxTypeId: productTaxLevies.taxTypeId })
      .from(productTaxLevies)
      .innerJoin(products, eq(productTaxLevies.productId, products.id))
      .where(eq(products.companyId, companyId));
    for (const l of levyRows) {
      const src = byId.get(l.taxTypeId);
      if (!src?.lekukaTaxId) continue;
      const r = resolve(src);
      if ("id" in r) {
        if (r.id !== l.taxTypeId) {
          await db.update(productTaxLevies).set({ taxTypeId: r.id }).where(and(eq(productTaxLevies.productId, l.productId), eq(productTaxLevies.taxTypeId, l.taxTypeId)));
          remappedLevies++;
        }
      } else unmapped.push({ kind: "levy", productId: l.productId, taxTypeId: l.taxTypeId, reason: r.missing });
    }
    return { remappedProducts, remappedLevies, unmapped };
  }

  // User Management
  async getCompanyUsers(companyId: number): Promise<(User & { role: string; companyRoleId?: number | null; companyRoleName?: string | null })[]> {
    const result = await db
      .select({
        user: users,
        role: companyUsers.role,
        companyRoleId: companyUsers.companyRoleId,
        companyRoleName: companyRoles.name,
      })
      .from(companyUsers)
      .innerJoin(users, eq(companyUsers.userId, users.id))
      .leftJoin(companyRoles, eq(companyUsers.companyRoleId, companyRoles.id))
      .where(eq(companyUsers.companyId, companyId));

    return result.map(({ user, role, companyRoleId, companyRoleName }) => ({
      ...user,
      role: role || "member",
      companyRoleId,
      companyRoleName,
    }));
  }

  async addUserToCompany(userId: string, companyId: number, role: string, companyRoleId?: number): Promise<void> {
    await db.insert(companyUsers).values({
      userId,
      companyId,
      role,
      companyRoleId: companyRoleId ?? null,
    });
  }

  async updateUserRole(userId: string, companyId: number, role: string): Promise<void> {
    await db
      .update(companyUsers)
      .set({ role })
      .where(and(eq(companyUsers.userId, userId), eq(companyUsers.companyId, companyId)));
  }

  async assignUserCompanyRole(userId: string, companyId: number, companyRoleId: number | null): Promise<void> {
    await db
      .update(companyUsers)
      .set({ companyRoleId })
      .where(and(eq(companyUsers.userId, userId), eq(companyUsers.companyId, companyId)));
  }

  async removeUserFromCompany(userId: string, companyId: number): Promise<void> {
    await db
      .delete(companyUsers)
      .where(and(eq(companyUsers.userId, userId), eq(companyUsers.companyId, companyId)));
  }

  async getCompanyUserRole(userId: string, companyId: number): Promise<string | undefined> {
    const [result] = await db
      .select({ role: companyUsers.role })
      .from(companyUsers)
      .where(and(eq(companyUsers.userId, userId), eq(companyUsers.companyId, companyId)));
    return result?.role || undefined;
  }

  async getCompanyMembership(userId: string, companyId: number): Promise<{ legacyRole: string; companyRoleId: number | null } | undefined> {
    const cacheKey = `${userId}:${companyId}`;
    const cached = DatabaseStorage.membershipCache.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) return cached.value;
    if (cached) DatabaseStorage.membershipCache.delete(cacheKey);
    const [result] = await db
      .select({ role: companyUsers.role, companyRoleId: companyUsers.companyRoleId })
      .from(companyUsers)
      .where(and(eq(companyUsers.userId, userId), eq(companyUsers.companyId, companyId)));
    const value = result ? { legacyRole: result.role || "member", companyRoleId: result.companyRoleId ?? null } : undefined;
    if (DatabaseStorage.membershipCache.size > 2000) {
      const now = Date.now();
      for (const [key, entry] of DatabaseStorage.membershipCache) {
        if (now > entry.expiresAt) DatabaseStorage.membershipCache.delete(key);
      }
    }
    DatabaseStorage.membershipCache.set(cacheKey, { value, expiresAt: Date.now() + DatabaseStorage.MEMBERSHIP_CACHE_TTL_MS });
    return value;
  }

  async seedDefaultRolesForCompany(companyId: number): Promise<void> {
    if (companyId === 60) return; // Skip seeding system roles for CLAMP INTEL APACHE as requested
    const existing = await db.select({ id: companyRoles.id, legacyRole: companyRoles.legacyRole, name: companyRoles.name })
      .from(companyRoles)
      .where(eq(companyRoles.companyId, companyId));
      
    const legacyMap = new Map(existing.filter(r => r.legacyRole).map(r => [r.legacyRole, r.id]));
    const nameMap = new Map(existing.map(r => [r.name.toLowerCase(), r.id]));

    const { LEGACY_ROLE_PERMISSIONS } = await import("../shared/permissions.js");
    const templates = [
      { name: "Owner", legacyRole: "owner", description: "Full access to all features" },
      { name: "Administrator", legacyRole: "admin", description: "Manage operations and settings" },
      { name: "Staff Member", legacyRole: "member", description: "Day-to-day operations with approval workflows" },
      { name: "Cashier", legacyRole: "cashier", description: "POS and limited stock operations" },
      { name: "Manufacturing", legacyRole: "manufacturing", description: "Manage production runs and BOMs" },
      { name: "Sales & Marketing", legacyRole: "sales", description: "Manage sales, customers, and POS" },
      { name: "Accountant", legacyRole: "accountant", description: "Manage accounting, invoices, and financial reports" },
      { name: "Logistics", legacyRole: "logistics", description: "Manage inventory, GRNs, and transport" },
      { name: "Manager", legacyRole: "manager", description: "Manage operations, approvals, and reporting" },
      { name: "HR & Payroll Admin", legacyRole: "hr", description: "Manage employees, payroll, and HR reports" },
      { name: "Finance Director", legacyRole: "finance_director", description: "Final approval of postings, reversals and payroll runs" },
      { name: "HR Manager", legacyRole: "hr_manager", description: "Manage employees, payroll preparation and leave approvals" },
      { name: "Payroll Clerk", legacyRole: "payroll_clerk", description: "Prepare payroll runs without approving them" },
      { name: "Tax Officer", legacyRole: "tax_officer", description: "Manage statutory returns, compliance tests and tax logs" },
      { name: "Report Viewer", legacyRole: "report_viewer", description: "Read-only access to cross-module reports" },
      { name: "Procurement Officer", legacyRole: "procurement", description: "Manage purchase orders and incoming stock" },
      { name: "Auditor (Read-Only)", legacyRole: "auditor", description: "View reports, invoices, and financials" },
      { name: "Restaurant Staff", legacyRole: "restaurant", description: "Manage restaurant orders and KDS" },
    ];

    for (const template of templates) {
      const perms = LEGACY_ROLE_PERMISSIONS[template.legacyRole] || [];
      let roleId = legacyMap.get(template.legacyRole);

      if (!roleId) {
        // Check if name already exists to avoid unique constraint error
        roleId = nameMap.get(template.name.toLowerCase());
        
        if (roleId) {
          // Update existing role to be a system role with this legacyRole
          await db.update(companyRoles)
            .set({ legacyRole: template.legacyRole, isSystem: true })
            .where(eq(companyRoles.id, roleId));
        } else {
          // Insert new role
          const [role] = await db.insert(companyRoles).values({
            companyId,
            name: template.name,
            description: template.description,
            isSystem: true,
            legacyRole: template.legacyRole,
          }).returning();
          roleId = role.id;
        }
      }

      // Sync permissions: insert any missing ones (do not remove custom additions)
      if (perms.length > 0) {
        const existingPerms = await db.select({ permission: companyRolePermissions.permission })
          .from(companyRolePermissions)
          .where(eq(companyRolePermissions.roleId, roleId));
        const existingPermSet = new Set(existingPerms.map(p => p.permission));
        const missing = perms.filter(p => !existingPermSet.has(p));
        if (missing.length > 0) {
          await db.insert(companyRolePermissions).values(
            missing.map((permission) => ({ roleId: roleId!, permission }))
          );
        }
      }
    }
  }

  async getCompanyRoles(companyId: number): Promise<(CompanyRole & { permissions: string[] })[]> {
    await this.seedDefaultRolesForCompany(companyId);
    const roles = await db.select().from(companyRoles).where(eq(companyRoles.companyId, companyId)).orderBy(asc(companyRoles.name));
    const result: (CompanyRole & { permissions: string[] })[] = [];
    for (const role of roles) {
      const permissions = await this.getRolePermissions(role.id);
      result.push({ ...role, permissions });
    }
    return result;
  }

  async getCompanyRole(roleId: number, companyId: number): Promise<(CompanyRole & { permissions: string[] }) | undefined> {
    const [role] = await db.select().from(companyRoles).where(and(eq(companyRoles.id, roleId), eq(companyRoles.companyId, companyId))).limit(1);
    if (!role) return undefined;
    const permissions = await this.getRolePermissions(roleId);
    return { ...role, permissions };
  }

  async createCompanyRole(companyId: number, data: { name: string; description?: string; permissions: string[] }): Promise<CompanyRole & { permissions: string[] }> {
    const [role] = await db.insert(companyRoles).values({
      companyId,
      name: data.name.trim(),
      description: data.description || null,
      isSystem: false,
    }).returning();

    if (data.permissions.length > 0) {
      await db.insert(companyRolePermissions).values(
        data.permissions.map((permission) => ({ roleId: role.id, permission }))
      );
    }
    return { ...role, permissions: data.permissions };
  }

  async updateCompanyRole(roleId: number, companyId: number, data: { name?: string; description?: string; permissions?: string[] }): Promise<CompanyRole & { permissions: string[] }> {
    const [existing] = await db.select().from(companyRoles).where(and(eq(companyRoles.id, roleId), eq(companyRoles.companyId, companyId))).limit(1);
    if (!existing) throw new Error("Role not found");

    const updates: Partial<InsertCompanyRole> = {};
    if (data.name) updates.name = data.name.trim();
    if (data.description !== undefined) updates.description = data.description;

    const [role] = Object.keys(updates).length > 0
      ? await db.update(companyRoles).set(updates).where(eq(companyRoles.id, roleId)).returning()
      : [existing];

    if (data.permissions) {
      await db.delete(companyRolePermissions).where(eq(companyRolePermissions.roleId, roleId));
      if (data.permissions.length > 0) {
        await db.insert(companyRolePermissions).values(
          data.permissions.map((permission) => ({ roleId, permission }))
        );
      }
    }

    const permissions = await this.getRolePermissions(roleId);
    return { ...role, permissions };
  }

  async deleteCompanyRole(roleId: number, companyId: number): Promise<void> {
    const [existing] = await db.select().from(companyRoles).where(and(eq(companyRoles.id, roleId), eq(companyRoles.companyId, companyId))).limit(1);
    if (!existing) throw new Error("Role not found");
    if (existing.isSystem) throw new Error("System roles cannot be deleted");

    await db.update(companyUsers).set({ companyRoleId: null }).where(eq(companyUsers.companyRoleId, roleId));
    await db.delete(companyRoles).where(eq(companyRoles.id, roleId));
  }

  async getRolePermissions(roleId: number): Promise<string[]> {
    const rows = await db.select({ permission: companyRolePermissions.permission }).from(companyRolePermissions).where(eq(companyRolePermissions.roleId, roleId));
    return rows.map((r) => r.permission);
  }

  async createApprovalRequest(data: InsertApprovalRequest): Promise<ApprovalRequest> {
    const [row] = await db.insert(approvalRequests).values(data).returning();
    return row;
  }

  async getApprovalRequest(id: number, companyId: number): Promise<ApprovalRequest | undefined> {
    const [row] = await db.select().from(approvalRequests).where(and(eq(approvalRequests.id, id), eq(approvalRequests.companyId, companyId))).limit(1);
    return row;
  }

  async getApprovalRequests(companyId: number, status?: string): Promise<(ApprovalRequest & { requesterName?: string; reviewerName?: string })[]> {
    const conditions = [eq(approvalRequests.companyId, companyId)];
    if (status) conditions.push(eq(approvalRequests.status, status));

    const rows = await db
      .select({
        request: approvalRequests,
        requesterName: users.name,
      })
      .from(approvalRequests)
      .innerJoin(users, eq(approvalRequests.requestedBy, users.id))
      .where(and(...conditions))
      .orderBy(desc(approvalRequests.createdAt));

    const result: (ApprovalRequest & { requesterName?: string; reviewerName?: string })[] = [];
    for (const row of rows) {
      let reviewerName: string | undefined;
      if (row.request.reviewedBy) {
        const [reviewer] = await db.select({ name: users.name }).from(users).where(eq(users.id, row.request.reviewedBy)).limit(1);
        reviewerName = reviewer?.name || undefined;
      }
      result.push({ ...row.request, requesterName: row.requesterName || undefined, reviewerName });
    }
    return result;
  }

  async updateApprovalRequest(id: number, companyId: number, data: Partial<ApprovalRequest>): Promise<ApprovalRequest> {
    const [row] = await db
      .update(approvalRequests)
      .set(data)
      .where(and(eq(approvalRequests.id, id), eq(approvalRequests.companyId, companyId)))
      .returning();
    if (!row) throw new Error("Approval request not found");
    return row;
  }

  async claimApprovalRequest(id: number, companyId: number, reviewerId: string): Promise<ApprovalRequest | undefined> {
    // Conditional UPDATE is the claim: exactly one reviewer can flip a pending
    // row to `processing`. `processing` is deliberately never reclaimed — a
    // stale claim must be resolved by an administrator, not by replaying the
    // underlying side effect.
    const [row] = await db
      .update(approvalRequests)
      .set({ status: "processing", reviewedBy: reviewerId, reviewedAt: new Date() })
      .where(and(
        eq(approvalRequests.id, id),
        eq(approvalRequests.companyId, companyId),
        eq(approvalRequests.status, "pending"),
      ))
      .returning();
    return row;
  }

  async failApprovalRequest(id: number, companyId: number, error: string): Promise<void> {
    // A failed execution may already have produced side effects. Never return
    // the row to `pending`: an administrator must inspect and resolve it.
    await db
      .update(approvalRequests)
      .set({
        status: "failed",
        reviewedAt: new Date(),
        reviewNotes: `Execution failed: ${error}`.slice(0, 4000),
        resultData: null,
      })
      .where(and(
        eq(approvalRequests.id, id),
        eq(approvalRequests.companyId, companyId),
        eq(approvalRequests.status, "processing"),
      ));
  }

  async resolveFailedApprovalRequest(id: number, companyId: number, adminId: string, notes: string): Promise<ApprovalRequest | undefined> {
    const [row] = await db
      .update(approvalRequests)
      .set({
        status: "cancelled",
        reviewedBy: adminId,
        reviewedAt: new Date(),
        reviewNotes: `Administrative resolution: ${notes}`.slice(0, 4000),
      })
      .where(and(
        eq(approvalRequests.id, id),
        eq(approvalRequests.companyId, companyId),
        eq(approvalRequests.status, "failed"),
      ))
      .returning();
    return row;
  }

  async getPendingApprovalCount(companyId: number): Promise<number> {
    const [row] = await db
      .select({ total: count() })
      .from(approvalRequests)
      .where(and(eq(approvalRequests.companyId, companyId), eq(approvalRequests.status, "pending")));
    return Number(row?.total || 0);
  }

  async getCompanyPartners(companyId: number, includeInactive = false): Promise<CompanyPartner[]> {
    const conditions = [eq(companyPartners.companyId, companyId)];
    if (!includeInactive) conditions.push(eq(companyPartners.isActive, true));
    return db.select().from(companyPartners).where(and(...conditions)).orderBy(asc(companyPartners.name));
  }

  async getCompanyPartner(partnerId: number, companyId: number): Promise<CompanyPartner | undefined> {
    const [row] = await db
      .select()
      .from(companyPartners)
      .where(and(eq(companyPartners.id, partnerId), eq(companyPartners.companyId, companyId)))
      .limit(1);
    return row;
  }

  async createCompanyPartner(companyId: number, data: Partial<InsertCompanyPartner>): Promise<CompanyPartner> {
    const [row] = await db.insert(companyPartners).values({
      companyId,
      name: data.name!,
      tradingName: data.tradingName || null,
      logoUrl: data.logoUrl || null,
      tin: data.tin || null,
      vatNumber: data.vatNumber || null,
      displayLabel: data.displayLabel || "In partnership with",
      defaultRevenueSharePercent: String(data.defaultRevenueSharePercent ?? 0),
      ownerGroupMatch: data.ownerGroupMatch || null,
      notes: data.notes || null,
      isActive: true,
    }).returning();
    return row;
  }

  async updateCompanyPartner(partnerId: number, companyId: number, data: Partial<InsertCompanyPartner>): Promise<CompanyPartner> {
    const updates: Record<string, unknown> = {};
    if (data.name) updates.name = data.name;
    if (data.tradingName !== undefined) updates.tradingName = data.tradingName;
    if (data.logoUrl !== undefined) updates.logoUrl = data.logoUrl;
    if (data.tin !== undefined) updates.tin = data.tin;
    if (data.vatNumber !== undefined) updates.vatNumber = data.vatNumber;
    if (data.displayLabel !== undefined) updates.displayLabel = data.displayLabel;
    if (data.defaultRevenueSharePercent !== undefined && data.defaultRevenueSharePercent !== null) {
      updates.defaultRevenueSharePercent = String(data.defaultRevenueSharePercent);
    }
    if (data.ownerGroupMatch !== undefined) updates.ownerGroupMatch = data.ownerGroupMatch;
    if (data.notes !== undefined) updates.notes = data.notes;
    if (data.isActive !== undefined) updates.isActive = data.isActive;

    const [row] = await db
      .update(companyPartners)
      .set(updates)
      .where(and(eq(companyPartners.id, partnerId), eq(companyPartners.companyId, companyId)))
      .returning();
    if (!row) throw new Error("Partner not found");
    return row;
  }

  async deactivateCompanyPartner(partnerId: number, companyId: number): Promise<void> {
    const [row] = await db
      .update(companyPartners)
      .set({ isActive: false })
      .where(and(eq(companyPartners.id, partnerId), eq(companyPartners.companyId, companyId)))
      .returning({ id: companyPartners.id });
    if (!row) throw new Error("Partner not found");
  }

  async getReportPartnershipSales(companyId: number, startDate: Date, endDate: Date, partnerId?: number) {
    const conditions = [
      bookCompany(invoices, companyId),
      gte(invoices.issueDate, startDate),
      lte(invoices.issueDate, endDate),
      ne(invoices.status, "cancelled"),
      ne(invoices.transactionType, "CreditNote"),
    ];
    if (partnerId) conditions.push(eq(invoices.partnerId, partnerId));

    const rows = await db
      .select({
        invoice: invoices,
        customerName: customers.name,
        partnerName: companyPartners.name,
      })
      .from(invoices)
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .leftJoin(companyPartners, eq(invoices.partnerId, companyPartners.id))
      .where(and(...conditions))
      .orderBy(desc(invoices.issueDate));

    const partnershipRows = rows.filter((r) => r.invoice.partnerId != null);
    const summaryMap = new Map<number, { partnerId: number; partnerName: string; invoiceCount: number; grossTotal: number; partnerShare: number; issuerShare: number }>();

    for (const row of partnershipRows) {
      const pid = row.invoice.partnerId!;
      const snapshot = row.invoice.partnerSnapshot as any;
      const name = snapshot?.name || row.partnerName || `Partner #${pid}`;
      const existing = summaryMap.get(pid) || { partnerId: pid, partnerName: name, invoiceCount: 0, grossTotal: 0, partnerShare: 0, issuerShare: 0 };
      existing.invoiceCount += 1;
      existing.grossTotal += Number(row.invoice.total || 0);
      existing.partnerShare += Number(row.invoice.partnerShareAmount || 0);
      existing.issuerShare += Number(row.invoice.issuerShareAmount || 0);
      summaryMap.set(pid, existing);
    }

    return {
      summary: Array.from(summaryMap.values()).sort((a, b) => b.grossTotal - a.grossTotal),
      invoices: partnershipRows.map((r) => ({
        id: r.invoice.id,
        invoiceNumber: r.invoice.invoiceNumber,
        issueDate: r.invoice.issueDate,
        customerName: r.customerName,
        status: r.invoice.status,
        total: Number(r.invoice.total || 0),
        partnerId: r.invoice.partnerId,
        partnerName: (r.invoice.partnerSnapshot as any)?.name || r.partnerName,
        revenueSharePercent: Number(r.invoice.revenueSharePercent || 0),
        partnerShareAmount: Number(r.invoice.partnerShareAmount || 0),
        issuerShareAmount: Number(r.invoice.issuerShareAmount || 0),
      })),
    };
  }

  // Analytics
  async getCompanyStats(companyId: number) {
    // Added up by the database: this runs on every dashboard visit, over every invoice there is.
    const rate = sql`case when ${invoices.exchangeRate} > 0 then ${invoices.exchangeRate} else 1 end`;
    const sign = sql`case when ${invoices.transactionType} = 'CreditNote' then -1 else 1 end`;
    const total = sql`abs(coalesce(${invoices.total}, 0))`;
    const balance = sql`(${total} - least(${total}, greatest(0, coalesce(${invoices.paidAmount}, 0))))`;
    const [[totals], [people]] = await Promise.all([
      db.select({
        revenue: sql<string>`coalesce(sum(${sign} * ${total} / ${rate}), 0)`,
        pending: sql<string>`coalesce(sum(${sign} * ${balance} / ${rate}) filter (where lower(coalesce(${invoices.status}, '')) <> 'paid'), 0)`,
        invoicesCount: sql<number>`(count(*) filter (where ${invoices.transactionType} is distinct from 'CreditNote'))::int`,
      }).from(invoices).where(and(
        bookCompany(invoices, companyId),
        sql`lower(coalesce(${invoices.status}, '')) not in ('cancelled', 'canceled', 'void', 'voided', 'draft', 'quote', 'pending_approval', 'rejected')`,
      )),
      db.select({ count: count(customers.id) }).from(customers).where(eq(customers.companyId, companyId)),
    ]);

    return {
      totalRevenue: Math.round(Number(totals.revenue) * 100) / 100,
      pendingAmount: Math.round(Math.max(0, Number(totals.pending)) * 100) / 100,
      invoicesCount: totals.invoicesCount,
      customersCount: Number(people.count),
    };
  }

  async getRevenueOverTime(companyId: number, days: number = 30) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const companyInvoices = await db.select({
      status: invoices.status, issueDate: invoices.issueDate, total: invoices.total,
      exchangeRate: invoices.exchangeRate, transactionType: invoices.transactionType,
    }).from(invoices).where(and(bookCompany(invoices, companyId), gte(invoices.issueDate, cutoff)));

    const dailyMap = new Map<string, number>();

    const excludedRevStatuses = new Set(['cancelled', 'canceled', 'void', 'voided', 'draft', 'quote', 'pending_approval', 'rejected']);
    companyInvoices.forEach(inv => {
      if (!excludedRevStatuses.has(String(inv.status || '').toLowerCase()) && inv.issueDate && new Date(inv.issueDate) >= cutoff) {
        const dateKey = new Date(inv.issueDate).toISOString().split('T')[0];
        // Normalize to base (USD)
        const rate = Number(inv.exchangeRate);
        const amount = Number(inv.total) / (rate > 0 ? rate : 1);
        const current = dailyMap.get(dateKey) || 0;

        if (inv.transactionType === 'CreditNote') {
          dailyMap.set(dateKey, current - amount);
        } else {
          dailyMap.set(dateKey, current + amount);
        }
      }
    });

    const result = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, amount]) => ({ date, amount: Math.round(amount * 100) / 100 }));
    return result;
  }

  /**
   * Limits invoices to the ones issued on a single fiscal device. Each device numbers its own
   * days, so a branch with its own device can be on the same day number as the company.
   * Pass that branch's id for its device; leave it out for the company device, which also
   * serves every branch without one.
   */
  private async onFiscalDevice(companyId: number, deviceBranchId?: number) {
    if (deviceBranchId) return eq(invoices.branchId, deviceBranchId);
    const companyBranches = await db.select().from(branches).where(eq(branches.companyId, companyId));
    const ownDevice = companyBranches.filter((branch) => hasDedicatedBranchFiscalDevice(branch)).map((branch) => branch.id);
    return ownDevice.length ? or(isNull(invoices.branchId), notInArray(invoices.branchId, ownDevice)) : undefined;
  }

  /** The tax list ZIMRA last sent this device, for when it cannot be fetched again right now. */
  async getLastZimraConfig(companyId: number, deviceSerialNo?: string | null): Promise<any | undefined> {
    if (!deviceSerialNo) return undefined;
    const [log] = await db.select({ config: zimraLogs.responsePayload }).from(zimraLogs)
      .where(and(eq(zimraLogs.companyId, companyId), eq(zimraLogs.endpoint, "Sync Config"), eq(zimraLogs.statusCode, 200),
        sql`${zimraLogs.responsePayload} ->> 'deviceSerialNo' = ${deviceSerialNo}`))
      .orderBy(desc(zimraLogs.id)).limit(1);
    return log?.config ?? undefined;
  }

  /** The lines ZIMRA holds for an invoice, exactly as they were accepted. */
  async getAcceptedReceiptLines(invoiceId: number): Promise<any[]> {
    const [log] = await db.select({ lines: sql<any[]>`${zimraLogs.requestPayload} #> '{receipt,receiptLines}'` }).from(zimraLogs)
      .where(and(eq(zimraLogs.invoiceId, invoiceId), sql`${zimraLogs.responsePayload} ->> 'receiptID' is not null`))
      .orderBy(desc(zimraLogs.id)).limit(1);
    return Array.isArray(log?.lines) ? log.lines : [];
  }

  /** ZIMRA device numbers whose receipts count towards the company's (or the branch's own) fiscal day. */
  private async fiscalDeviceIds(companyId: number, deviceBranchId?: number): Promise<Set<number>> {
    const companyBranches = await db.select().from(branches).where(eq(branches.companyId, companyId));
    const [company] = await db.select({ fdmsDeviceId: companies.fdmsDeviceId }).from(companies).where(eq(companies.id, companyId));
    const carriers = deviceBranchId
      ? companyBranches.filter((branch) => branch.id === deviceBranchId)
      : [company, ...companyBranches.filter((branch) => !hasDedicatedBranchFiscalDevice(branch))];
    return new Set(carriers.map((carrier) => Number(carrier?.fdmsDeviceId)).filter((id) => id > 0));
  }

  async calculateFiscalCounters(companyId: number, fiscalDayNo: number, deviceBranchId?: number): Promise<FiscalDayCounter[]> {
    // ZIMRA builds its fiscal day counters from the submitted receipts (per-taxID
    // sales/tax amounts, per-moneyType payment totals). Replay the exact submitted
    // payloads so our counters and signature match ZIMRA's internal state; the
    // item-derived computation below diverges whenever invoice items are edited,
    // re-rounded or mapped differently and causes FiscalDayCloseFailed.
    const fromReceipts = await this.calculateFiscalCountersFromReceiptLogs(companyId, fiscalDayNo, deviceBranchId);
    if (fromReceipts !== null) return fromReceipts;
    return this.calculateFiscalCountersFromItems(companyId, fiscalDayNo, deviceBranchId);
  }

  private moneyTypeForMethod(method?: string | null): string {
    const m = String(method || '').toUpperCase();
    if (['CARD', 'SWIPE', 'POS'].includes(m)) return 'Card';
    if (['ECOCASH', 'MOBILE', 'MOBILEWALLET', 'ONE_MONEY', 'TELE_CASH', 'INNBUCKS'].includes(m)) return 'MobileWallet';
    if (['EFT', 'RTGS', 'TRANSFER', 'ZIPIT', 'BANKTRANSFER'].includes(m)) return 'BankTransfer';
    if (m === 'CASH') return 'Cash';
    return 'Other';
  }

  /**
   * Rebuild fiscal day counters from the exact receipt payloads that were
   * submitted to ZIMRA (zimra_logs.request_payload), mirroring how ZIMRA's
   * device accumulates counters: SaleByTax/SaleTaxByTax per taxID from the
   * receipt tax rows, BalanceByMoneyType per payment moneyType. Returns null
   * when no receipt submissions were logged for the day. Receipts another device sent,
   * such as the test device used before going live, belong to that device's own day.
   */
  private async calculateFiscalCountersFromReceiptLogs(companyId: number, fiscalDayNo: number, deviceBranchId?: number): Promise<FiscalDayCounter[] | null> {
    const receiptEndpoints = ['Invoice Submission', 'Credit Note Submission', 'Debit Note Submission'];
    const rows = await db
      .select({ endpoint: zimraLogs.endpoint, payload: zimraLogs.requestPayload, createdAt: zimraLogs.createdAt })
      .from(zimraLogs)
      .leftJoin(invoices, eq(zimraLogs.invoiceId, invoices.id))
      .where(and(
        eq(zimraLogs.companyId, companyId),
        inArray(zimraLogs.endpoint, receiptEndpoints),
        sql`coalesce(${zimraLogs.requestPayload} #>> '{receipt,fiscalDayNo}', ${zimraLogs.requestPayload} ->> 'fiscalDayNo') = ${String(fiscalDayNo)}`,
        await this.onFiscalDevice(companyId, deviceBranchId),
      ));

    const deviceIds = await this.fiscalDeviceIds(companyId, deviceBranchId);

    // Dedupe re-submissions of the same receipt (same receiptCounter); keep the latest.
    const latestByCounter = new Map<number, { at: number; receipt: any }>();
    for (const row of rows) {
      if (!receiptEndpoints.includes(row.endpoint || '')) continue;
      const payload = row.payload as any;
      const receipt = payload?.receipt || payload;
      if (!receipt || receipt.fiscalDayNo !== fiscalDayNo || !receipt.receiptCounter) continue;
      if (deviceIds.size && payload.deviceID != null && !deviceIds.has(Number(payload.deviceID))) continue;
      const at = row.createdAt?.getTime() || 0;
      const existing = latestByCounter.get(receipt.receiptCounter);
      if (!existing || at >= existing.at) {
        latestByCounter.set(receipt.receiptCounter, { at, receipt });
      }
    }

    if (latestByCounter.size === 0) return null;

    const countersMap = new Map<string, any>();

    const getCounter = (key: string, type: string, currency: string, taxID: number, taxPercent: number | null, moneyType: string | null = null) => {
      if (!countersMap.has(key)) {
        const isExempt = taxID === 1 || taxPercent === null;
        const isBalanceCounter = type === 'BalanceByMoneyType';
        countersMap.set(key, {
          fiscalCounterType: type,
          fiscalCounterCurrency: currency,
          // Exempt (taxID 1) sends no tax percent in the signature (spec 13.3.1);
          // balance counters send moneyType instead of tax percent
          ...(!isExempt && !isBalanceCounter ? { fiscalCounterTaxPercent: taxPercent } : {}),
          ...(taxID && !isBalanceCounter ? { fiscalCounterTaxID: taxID } : {}),
          ...(moneyType ? { fiscalCounterMoneyType: moneyType } : {}),
          fiscalCounterValue: 0
        });
      }
      return countersMap.get(key);
    };

    const receiptTypeToCounters: Record<string, [string, string]> = {
      FiscalInvoice: ['SaleByTax', 'SaleTaxByTax'],
      CreditNote: ['CreditNoteByTax', 'CreditNoteTaxByTax'],
      DebitNote: ['DebitNoteByTax', 'DebitNoteTaxByTax']
    };

    for (const { receipt } of latestByCounter.values()) {
      const [saleType, taxType] = receiptTypeToCounters[receipt.receiptType] || ['SaleByTax', 'SaleTaxByTax'];
      const currency = receipt.receiptCurrency || 'USD';

      for (const tax of receipt.receiptTaxes || []) {
        const taxID = Number(tax.taxID);
        if (!taxID) continue;
        // Exempt sales are submitted without a percent, whatever ID the device gives them.
        const taxPercent = tax.taxPercent == null ? null : Number(tax.taxPercent);
        getCounter(`${saleType}-${currency}-${taxID}`, saleType, currency, taxID, taxPercent)
          .fiscalCounterValue += Number(tax.salesAmountWithTax ?? 0);
        getCounter(`${taxType}-${currency}-${taxID}`, taxType, currency, taxID, taxPercent)
          .fiscalCounterValue += Number(tax.taxAmount ?? 0);
      }

      for (const payment of receipt.receiptPayments || []) {
        const moneyType = this.moneyTypeForMethod(payment.moneyTypeCode);
        getCounter(`BalanceByMoneyType-${currency}-${moneyType}`, 'BalanceByMoneyType', currency, 0, 0, moneyType)
          .fiscalCounterValue += Number(payment.paymentAmount ?? 0);
      }
    }

    return Array.from(countersMap.values()).map(c => ({
      ...c,
      fiscalCounterValue: Math.round(c.fiscalCounterValue * 100) / 100
    }));
  }

  async calculateFiscalCountersFromItems(companyId: number, fiscalDayNo: number, deviceBranchId?: number): Promise<FiscalDayCounter[]> {
    const dayInvoicesInfo = await db
      .select({
        invoice: invoices,
        item: invoiceItems
      })
      .from(invoices)
      .leftJoin(invoiceItems, eq(invoices.id, invoiceItems.invoiceId))
      .where(and(
        eq(invoices.companyId, companyId),
        eq(invoices.fiscalDayNo, fiscalDayNo),
        eq(invoices.syncedWithFdms, true), // ONLY COUNT SYNCED INVOICES!
        await this.onFiscalDevice(companyId, deviceBranchId),
      ));

    const countersMap = new Map<string, any>();

    const getCounter = (key: string, type: string, currency: string, taxPercent: number, taxID: number, moneyType: string | null = null) => {
      // Determine distinct "Exempt" status via DB lookup or fallback
      const isExempt = taxID === 1;

      if (!countersMap.has(key)) {
        const isBalanceCounter = type === 'BalanceByMoneyType';
        countersMap.set(key, {
          fiscalCounterType: type,
          fiscalCounterCurrency: currency,
          // Only include tax percent/ID for non-balance counters
          //RCPT016: "In case of exempt which does not send tax percent value"
          ...(!isExempt && !isBalanceCounter ? { fiscalCounterTaxPercent: taxPercent } : {}),
          ...(!isBalanceCounter ? { fiscalCounterTaxID: taxID } : {}),
          ...(moneyType ? { fiscalCounterMoneyType: moneyType } : {}),
          fiscalCounterValue: 0
        });
      }
      return countersMap.get(key);
    };

    // Pre-fetch tax types for the company once
    const dbTaxTypes = await this.getTaxTypes(companyId);

    const resolveCounterTaxID = (taxPercent: number, taxTypeId?: number | null, description = '') => {
      let matchingTax: TaxType | undefined;

      if (taxTypeId) {
        matchingTax = dbTaxTypes.find(t => t.id === taxTypeId);
      }

      // Fallback to rate matching if not found by ID
      if (!matchingTax) {
        matchingTax = dbTaxTypes.find(t =>
          Math.abs(Number(t.rate) - taxPercent) < 0.01
        );
      }

      let taxID = 0;

      if (matchingTax?.zimraTaxId) {
        taxID = parseInt(matchingTax.zimraTaxId);

        // Refined check for 0% ambiguity (if matchedTax is not ID 1 but item might be exempt)
        if (taxPercent === 0 && taxID !== 1) {
          const isExemptIntent = description.toLowerCase().includes('exempt');
          if (isExemptIntent) {
            const realExempt = dbTaxTypes.find(t => t.zimraTaxId === "1" || t.name.toLowerCase().includes('exempt'));
            if (realExempt && realExempt.zimraTaxId) {
              taxID = parseInt(realExempt.zimraTaxId);
            }
          }
        }
      } else {
        // Fallback by Name if ID is missing from matchingTax or matchingTax itself is missing
        const name = matchingTax?.name?.toLowerCase() || '';
        const desc = description.toLowerCase();

        if (name.includes('exempt') || desc.includes('exempt')) {
          const exemptTax = dbTaxTypes.find(t => t.name.toLowerCase().includes('exempt') && t.zimraTaxId);
          if (exemptTax) taxID = parseInt(exemptTax.zimraTaxId!);
          else taxID = 1; // Direct fallback to ID 1 for Exempt
        } else if (name.includes('zero') || name.includes('0%') || taxPercent === 0) {
          const zeroTax = dbTaxTypes.find(t => (t.name.toLowerCase().includes('zero') || t.name.includes('0%')) && t.zimraTaxId);
          if (zeroTax) taxID = parseInt(zeroTax.zimraTaxId!);
          else taxID = 2; // Direct fallback to ID 2 for Zero Rated
        } else {
          // Standard matches
          const stdTax = dbTaxTypes.find(t => (t.name.toLowerCase().includes('standard') || t.name.toLowerCase().includes('vat')) && t.zimraTaxId);
          if (stdTax) taxID = parseInt(stdTax.zimraTaxId!);
          else taxID = 3; // Direct fallback to ID 3 for Standard
        }
      }

      // Final safety fallback
      if (taxID === 0) {
        if (taxPercent === 0) taxID = 2;
        else taxID = 3;
      }

      return taxID;
    };

    const inferFallbackTaxPercent = (subtotal: number, taxAmt: number) => {
      if (subtotal <= 0 || taxAmt <= 0) return 0;

      const impliedRate = Math.round((taxAmt / subtotal) * 10000) / 100;
      const closestTaxType = dbTaxTypes
        .map(t => ({ rate: Number(t.rate), diff: Math.abs(Number(t.rate) - impliedRate) }))
        .filter(t => Number.isFinite(t.rate))
        .sort((a, b) => a.diff - b.diff)[0];

      // Small inclusive receipts can round subtotal/tax enough to produce rates like 14.94 for a 15.50% tax.
      return closestTaxType && closestTaxType.diff <= 1 ? closestTaxType.rate : impliedRate;
    };

    const addTaxCounters = (type: string, currency: string, taxPercent: number, taxID: number, amountWithTax: number, taxAmt: number) => {
      let signedAmountWithTax = Math.abs(amountWithTax);
      let signedTaxAmt = Math.abs(taxAmt);

      if (type === 'CreditNote') {
        signedAmountWithTax = -signedAmountWithTax;
        signedTaxAmt = -signedTaxAmt;
      }

      if (type === 'FiscalInvoice' || type === 'Invoice') {
        const keySale = `SaleByTax-${currency}-${taxPercent}-${taxID}`;
        const cSale = getCounter(keySale, 'SaleByTax', currency, taxPercent, taxID);
        cSale.fiscalCounterValue += signedAmountWithTax;

        const keyTax = `SaleTaxByTax-${currency}-${taxPercent}-${taxID}`;
        const cTax = getCounter(keyTax, 'SaleTaxByTax', currency, taxPercent, taxID);
        cTax.fiscalCounterValue += signedTaxAmt;
      } else if (type === 'CreditNote') {
        const keySale = `CreditNoteByTax-${currency}-${taxPercent}-${taxID}`;
        const cSale = getCounter(keySale, 'CreditNoteByTax', currency, taxPercent, taxID);
        cSale.fiscalCounterValue += signedAmountWithTax;

        const keyTax = `CreditNoteTaxByTax-${currency}-${taxPercent}-${taxID}`;
        const cTax = getCounter(keyTax, 'CreditNoteTaxByTax', currency, taxPercent, taxID);
        cTax.fiscalCounterValue += signedTaxAmt;
      } else if (type === 'DebitNote') {
        const keySale = `DebitNoteByTax-${currency}-${taxPercent}-${taxID}`;
        const cSale = getCounter(keySale, 'DebitNoteByTax', currency, taxPercent, taxID);
        cSale.fiscalCounterValue += signedAmountWithTax;

        const keyTax = `DebitNoteTaxByTax-${currency}-${taxPercent}-${taxID}`;
        const cTax = getCounter(keyTax, 'DebitNoteTaxByTax', currency, taxPercent, taxID);
        cTax.fiscalCounterValue += signedTaxAmt;
      }
    };

    const invoicesWithItems = new Set<number>();

    for (const row of dayInvoicesInfo) {
      if (!row.invoice || !row.item) continue;

      const inv = row.invoice;
      const item = row.item;
      invoicesWithItems.add(inv.id);
      const currency = inv.currency || "USD";
      const taxPercent = Number(item.taxRate);
      const taxID = resolveCounterTaxID(taxPercent, item.taxTypeId, item.description || '');

      const type = inv.transactionType || "FiscalInvoice";
      const valLineTotal = Number(item.lineTotal);
      let amountWithTax = valLineTotal;
      let taxAmt = 0;

      if (!inv.taxInclusive) {
        // net + tax
        taxAmt = valLineTotal * (taxPercent / 100);
        amountWithTax = valLineTotal + taxAmt;
      } else {
        // total - net
        taxAmt = valLineTotal - (valLineTotal / (1 + taxPercent / 100));
        amountWithTax = valLineTotal;
      }

      // Round taxAmt and amountWithTax to 2 decimals for accuracy
      taxAmt = Math.round(taxAmt * 100) / 100;
      amountWithTax = Math.round(amountWithTax * 100) / 100;

      addTaxCounters(type, currency, taxPercent, taxID, amountWithTax, taxAmt);
    }

    const uniqueInvoices = new Map();
    dayInvoicesInfo.forEach(r => {
      if (r.invoice) uniqueInvoices.set(r.invoice.id, r.invoice);
    });

    for (const inv of uniqueInvoices.values()) {
      const currency = inv.currency || "USD";
      const type = inv.transactionType || "FiscalInvoice";

      if (!invoicesWithItems.has(inv.id)) {
        const amountWithTax = Number(inv.total);
        const taxAmt = Number(inv.taxAmount || 0);
        const subtotal = Number(inv.subtotal || 0);
        const taxPercent = inferFallbackTaxPercent(subtotal, taxAmt);
        const taxID = resolveCounterTaxID(taxPercent, null, inv.notes || '');

        addTaxCounters(type, currency, taxPercent, taxID, amountWithTax, taxAmt);
      }

      const method = (inv.paymentMethod || "CASH").toUpperCase();
      const moneyType = this.moneyTypeForMethod(method);
      const keyBal = `BalanceByMoneyType-${currency}-${moneyType}`;
      // Fix: Ensure we correctly create the counter for this money type
      const cBal = getCounter(keyBal, 'BalanceByMoneyType', currency, 0, 0, moneyType);

      let amount = Number(inv.total);
      if (inv.transactionType === 'CreditNote') {
        amount = -Math.abs(amount);
      } else {
        amount = Math.abs(amount);
      }
      cBal.fiscalCounterValue += amount;
    }

    return Array.from(countersMap.values()).map(c => ({
      ...c,
      fiscalCounterValue: Math.round(c.fiscalCounterValue * 100) / 100
    }));
  }

  async getZReportData(companyId: number, fiscalDayNo: number) {
    const company = await this.getCompany(companyId);
    if (!company) throw new Error("Company not found");

    const invoicesInDay = await db
      .select()
      .from(invoices)
      .where(and(
        eq(invoices.companyId, companyId),
        eq(invoices.fiscalDayNo, fiscalDayNo),
        await this.onFiscalDevice(companyId),
      ));

    const counters = await this.calculateFiscalCounters(companyId, fiscalDayNo);

    // Group document quantities by currency and type
    const docStatsByCurrency = new Map<string, any>();

    const getDocStat = (currency: string) => {
      if (!docStatsByCurrency.has(currency)) {
        docStatsByCurrency.set(currency, {
          currency,
          invoices: { quantity: 0, total: 0 },
          creditNotes: { quantity: 0, total: 0 },
          debitNotes: { quantity: 0, total: 0 },
          totalDocuments: { quantity: 0, total: 0 }
        });
      }
      return docStatsByCurrency.get(currency);
    };

    // Every currency the tenant trades in shows on the X/Z Report PDF, even on a
    // day with no documents in it — a Lesotho till reports loti, not USD/ZWG.
    const activeCurrencies = (await this.getCurrencies(companyId)).filter((c) => c.isActive !== false);
    activeCurrencies.forEach((c) => getDocStat(c.code));

    invoicesInDay.forEach(inv => {
      const currency = inv.currency || "USD";
      const stats = getDocStat(currency);
      const type = inv.transactionType || "FiscalInvoice";
      const amount = Number(inv.total);

      if (type === 'FiscalInvoice' || type === 'Invoice') {
        stats.invoices.quantity++;
        stats.invoices.total += amount;
      } else if (type === 'CreditNote') {
        stats.creditNotes.quantity++;
        stats.creditNotes.total += amount; // Amount is expected to be negative for CN
      } else if (type === 'DebitNote') {
        stats.debitNotes.quantity++;
        stats.debitNotes.total += amount;
      }

      stats.totalDocuments.quantity++;
      stats.totalDocuments.total += amount;
    });

    // Round stats
    for (const stats of docStatsByCurrency.values()) {
      stats.invoices.total = Math.round(stats.invoices.total * 100) / 100;
      stats.creditNotes.total = Math.round(stats.creditNotes.total * 100) / 100;
      stats.debitNotes.total = Math.round(stats.debitNotes.total * 100) / 100;
      stats.totalDocuments.total = Math.round(stats.totalDocuments.total * 100) / 100;
    }

    return {
      company,
      fiscalDayNo,
      openedAt: company.fiscalDayOpenedAt,
      closedAt: new Date(), // If this is called during close, it's roughly now
      counters,
      docStats: Array.from(docStatsByCurrency.values()).sort((a, b) => a.currency.localeCompare(b.currency))
    };
  }

  async getNextInvoiceNumber(companyId: number, prefix: string = 'INV'): Promise<string> {
    const normalizedPrefix = String(prefix || 'INV').trim().toUpperCase();
    const format = (value: number) => `${normalizedPrefix}-${value.toString().padStart(3, '0')}`;
    await this.ensureDocumentNumberCounters();

    const nextNum = await numberingDb.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${companyId}, hashtext(${normalizedPrefix}))`);

      const claim = async () => {
        const result = await tx.execute(sql`
          UPDATE document_number_counters
          SET last_number = last_number + 1,
              updated_at = now()
          WHERE company_id = ${companyId}
            AND prefix = ${normalizedPrefix}
          RETURNING last_number
        `);
        const row = result.rows[0] as { last_number: number | string } | undefined;
        return row ? Number(row.last_number) : undefined;
      };

      // The counter is normally enough. A number typed or imported by hand can already hold
      // the claimed value, and only then is the full history read again.
      const claimed = await claim();
      if (claimed !== undefined) {
        const [taken] = await tx.select({ id: invoices.id }).from(invoices).where(and(
          eq(invoices.companyId, companyId),
          inArray(invoices.invoiceNumber, [format(claimed), `${normalizedPrefix}-${claimed}`]),
        )).limit(1);
        if (!taken) return claimed;
      }

      await tx.execute(sql`
        WITH historical_numbers AS (
          SELECT invoice_number AS document_number
          FROM invoices
          WHERE company_id = ${companyId}

          UNION ALL

          SELECT coalesce(
            request_payload #>> '{receipt,invoiceNo}',
            request_payload #>> '{receiptData,invoiceNo}',
            request_payload ->> 'invoiceNo',
            response_payload #>> '{receipt,invoiceNo}',
            response_payload #>> '{receiptData,invoiceNo}',
            response_payload ->> 'invoiceNo'
          ) AS document_number
          FROM zimra_logs
          WHERE company_id = ${companyId}
        ),
        seed AS (
          SELECT coalesce(max(substring(document_number from ${`^${normalizedPrefix}-([0-9]+)$`})::bigint), 0) AS last_number
          FROM historical_numbers
          WHERE document_number ~ ${`^${normalizedPrefix}-[0-9]{1,18}$`}
        )
        INSERT INTO document_number_counters (company_id, prefix, last_number)
        SELECT ${companyId}, ${normalizedPrefix}, last_number
        FROM seed
        ON CONFLICT (company_id, prefix) DO UPDATE
        SET last_number = greatest(document_number_counters.last_number, excluded.last_number),
            updated_at = now()
      `);

      return (await claim()) ?? 1;
    });

    return format(nextNum);
  }

  private documentNumberCountersReady?: Promise<void>;

  /** Creates the counter table where the migration has not run, once per process. */
  private ensureDocumentNumberCounters(): Promise<void> {
    this.documentNumberCountersReady ??= (async () => {
      const column = await numberingDb.execute(sql`
        SELECT data_type FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'document_number_counters' AND column_name = 'last_number'
      `);
      const dataType = (column.rows[0] as { data_type?: string } | undefined)?.data_type;
      if (dataType === "bigint") return;
      if (dataType) {
        // Timestamp-based numbers overflow integer.
        await numberingDb.execute(sql`ALTER TABLE document_number_counters ALTER COLUMN last_number TYPE bigint`);
        return;
      }
      await numberingDb.execute(sql`
        CREATE TABLE IF NOT EXISTS document_number_counters (
          company_id integer NOT NULL,
          prefix text NOT NULL,
          last_number bigint NOT NULL DEFAULT 0,
          updated_at timestamp DEFAULT now() NOT NULL,
          PRIMARY KEY (company_id, prefix)
        )
      `);
    })().catch((error) => {
      this.documentNumberCountersReady = undefined;
      throw error;
    });
    return this.documentNumberCountersReady;
  }

  /**
   * Short number called out for a till or table order. It restarts at #001 each day (Harare
   * time) and is counted here because the fiscal receipt counter does not move for sales that
   * are not fiscalized. Claimed outside the sale's transaction so sales never queue behind
   * each other for it.
   */
  async getNextOrderNumber(companyId: number): Promise<string> {
    await this.ensureDocumentNumberCounters();
    const localNow = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const day = localNow.toISOString().slice(0, 10);
    const dayStart = new Date(Date.parse(`${day}T00:00:00Z`) - 2 * 60 * 60 * 1000);
    const prefix = `ORDER-${day}`;

    const increment = await numberingDb.execute(sql`
      UPDATE document_number_counters SET last_number = last_number + 1, updated_at = now()
      WHERE company_id = ${companyId} AND prefix = ${prefix}
      RETURNING last_number
    `);
    let row = increment.rows[0] as { last_number: number | string } | undefined;
    if (!row) {
      // First order of the day, or the first since this counter was introduced.
      const [today] = await numberingDb.select({ count: sql<number>`count(*)::int` }).from(invoices).where(and(
        eq(invoices.companyId, companyId),
        gte(invoices.createdAt, dayStart),
        isNotNull(invoices.orderNumber),
      ));
      const inserted = await numberingDb.execute(sql`
        INSERT INTO document_number_counters (company_id, prefix, last_number)
        VALUES (${companyId}, ${prefix}, ${Number(today?.count || 0) + 1})
        ON CONFLICT (company_id, prefix) DO UPDATE
        SET last_number = document_number_counters.last_number + 1, updated_at = now()
        RETURNING last_number
      `);
      row = inserted.rows[0] as { last_number: number | string };
    }
    return `#${Number(row.last_number).toString().padStart(3, '0')}`;
  }

  // Payments
  async createPayment(payment: InsertPayment & { companyId: number; skipLedger?: boolean }, providedTx?: any): Promise<Payment> {
    const execute = async (tx: any) => {
      const { skipLedger, ...paymentData } = payment;
      if (payment.invoiceId) {
        const [agencyPosting] = await tx.select({ id: journalEntries.id }).from(journalEntries).where(and(
          eq(journalEntries.companyId, payment.companyId),
          eq(journalEntries.referenceType, "INVOICE"),
          eq(journalEntries.referenceId, String(payment.invoiceId)),
          ilike(journalEntries.postingKey, "vehicle-agency-invoice:%"),
        ));
        if (agencyPosting) throw Object.assign(new Error("Record this payment on the vehicle’s Customer Payments tab."), { status: 409 });
      }
      let [newPayment] = await tx.insert(payments).values(paymentData).returning();
      
      const [invoice] = newPayment.invoiceId
        ? await tx.select().from(invoices).where(and(eq(invoices.id, newPayment.invoiceId), eq(invoices.companyId, payment.companyId))).for("no key update")
        : [];
      if (payment.invoiceId && !invoice) throw Object.assign(new Error("Invoice not found"), { statusCode: 404 });
      if (invoice && !skipLedger) {
        assertAllocation(invoice, payment.amount, newPayment.currency);
        if (Number(payment.exchangeRate ?? 1) <= 0 || !Number.isFinite(Number(payment.exchangeRate ?? 1))) throw Object.assign(new Error("Invalid payment exchange rate"), { statusCode: 400 });
      }
      if (invoice) {
        const paymentCurrency = String(newPayment.currency || invoice.currency || "USD").trim().toUpperCase();
        const invoiceCurrency = String(invoice.currency || "USD").trim().toUpperCase();
        if (paymentCurrency !== invoiceCurrency) {
          throw new Error(`Payment currency (${paymentCurrency}) must match invoice currency (${invoiceCurrency}).`);
        }

        if (skipLedger) {
          const newPaidAmount = (Number(invoice.paidAmount) + Number(newPayment.amount)).toFixed(2);
          const isFullyPaid = Number(newPaidAmount) >= Number(invoice.total);

          await tx.update(invoices)
            .set({
              paidAmount: newPaidAmount,
              status: isFullyPaid ? 'paid' : 'partial'
            })
            .where(and(eq(invoices.id, invoice.id), eq(invoices.companyId, invoice.companyId)));

          return newPayment;
        }

        const currentRate = Number(newPayment.exchangeRate);
        let debitCashAccountCode = await this.getSystemAccountCode(invoice.companyId, "cashAccountCode", tx);
        if (newPayment.bankAccountId) {
          const [bankAcc] = await tx.select({ code: accounts.code }).from(accounts)
            .where(and(eq(accounts.id, newPayment.bankAccountId), eq(accounts.companyId, invoice.companyId)))
            .limit(1);
          if (!bankAcc?.code) throw Object.assign(new Error("Bank account not found for this company"), { statusCode: 400 });
          debitCashAccountCode = bankAcc.code;
        }
        const arAccountCode = await this.getSystemAccountCode(invoice.companyId, "accountsReceivableCode", tx);
        const lines = await this.buildSettlement(invoice.companyId, tx, {
          kind: "receipt", amount: Number(newPayment.amount), currency: paymentCurrency, rate: currentRate,
          cash: debitCashAccountCode, control: arAccountCode,
          departmentId: newPayment.departmentId ?? invoice.departmentId,
          costCenterId: newPayment.costCenterId ?? invoice.costCenterId,
          applications: [{ amount: Number(newPayment.amount), rate: invoice.exchangeRate, previouslyPaid: Number(invoice.paidAmount) }],
        });

        const je = await this.postToLedger(invoice.companyId, {
          entryDate: newPayment.paymentDate,
          description: `Payment for Invoice ${invoice.invoiceNumber} (${newPayment.paymentMethod}) - FX Auth`,
          referenceType: "PAYMENT",
          referenceId: newPayment.id.toString(),
          currency: paymentCurrency,
          exchangeRate: currentRate,
          createdBy: newPayment.createdBy || undefined,
          branchId: newPayment.branchId || invoice.branchId || undefined,
          lines
        }, tx);

        // Write the journal entry ID back to the payment record for full audit trail
        await tx.update(payments)
          .set({ journalEntryId: je.id })
          .where(eq(payments.id, newPayment.id));
        newPayment = { ...newPayment, journalEntryId: je.id };

        // Update Invoice Paid Amount and Status
        const newPaidAmount = (Number(invoice.paidAmount) + Number(newPayment.amount)).toFixed(2);
        const isFullyPaid = Number(newPaidAmount) >= Number(invoice.total);
        
        await tx.update(invoices)
          .set({ 
            paidAmount: newPaidAmount,
            status: isFullyPaid ? 'paid' : 'partial'
          })
          .where(and(eq(invoices.id, invoice.id), eq(invoices.companyId, invoice.companyId)));
      }
      
      return newPayment;
    };
    return providedTx ? await execute(providedTx) : await db.transaction(execute);
  }

  async getPayments(invoiceId: number, companyId: number): Promise<Payment[]> {
    // A split receipt points at its first invoice. Only payments with no
    // allocation history at all are legacy direct payments.
    const applied = sql<string>`sum(${paymentAllocations.amount}) filter (
      where ${paymentAllocations.invoiceId} = ${invoiceId} and ${paymentAllocations.reversedAt} is null
    )`;
    return await db.select({
      ...getTableColumns(payments),
      allocatedToThisInvoice: sql<string>`coalesce(${applied}, ${payments.amount})`,
    }).from(payments)
      .leftJoin(paymentAllocations, and(eq(paymentAllocations.paymentId, payments.id), eq(paymentAllocations.companyId, payments.companyId)))
      .where(and(eq(payments.companyId, companyId), or(eq(payments.invoiceId, invoiceId), eq(paymentAllocations.invoiceId, invoiceId))))
      .groupBy(payments.id)
      .having(sql`count(${paymentAllocations.id}) = 0 or ${applied} is not null`)
      .orderBy(desc(payments.paymentDate));
  }

  async getFiscalYearStats(companyId: number, currency: string = 'USD'): Promise<{
    totalSales: number;
    totalReceipts: number;
    totalExpenses: number;
    monthlyData: { month: string; sales: number; expenses: number }[];
  }> {
    const now = new Date();
    const currentYear = now.getFullYear();
    const startOfYear = new Date(currentYear, 0, 1);
    const endOfYear = new Date(currentYear, 11, 31, 23, 59, 59, 999);

    const yearInvoices = await db.select()
      .from(invoices)
      .where(and(
        bookCompany(invoices, companyId),
        eq(invoices.currency, currency),
        gte(invoices.issueDate, startOfYear),
        lte(invoices.issueDate, endOfYear),
        ne(invoices.status, "draft"),
        ne(invoices.status, "cancelled")
      ));

    const yearPayments = await db.select()
      .from(payments)
      .where(and(
        bookCompany(payments, companyId),
        eq(payments.currency, currency),
        gte(payments.paymentDate, startOfYear),
        lte(payments.paymentDate, endOfYear)
      ));

    const yearExpenses = await db.select()
      .from(expenses)
      .where(and(
        bookCompany(expenses, companyId),
        eq(expenses.currency, currency),
        gte(expenses.expenseDate, startOfYear),
        lte(expenses.expenseDate, endOfYear)
      ));

    let totalSales = 0;
    let totalReceipts = 0;
    let totalExpenses = 0;

    const monthlyMap: Record<string, { sales: number; expenses: number }> = {};
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    months.forEach(m => {
      monthlyMap[`${m} ${currentYear}`] = { sales: 0, expenses: 0 };
    });

    for (const inv of yearInvoices) {
      if (["quote", "void", "voided", "canceled", "rejected", "pending_approval"].includes(String(inv.status).toLowerCase())) continue;
      const amount = inv.transactionType === "CreditNote" ? -Math.abs(Number(inv.total)) : Number(inv.total);
      totalSales += amount;
      const monthDate = inv.issueDate ? new Date(inv.issueDate) : now;
      const month = months[monthDate.getMonth()];
      const key = `${month} ${currentYear}`;
      if (monthlyMap[key]) monthlyMap[key].sales += amount;
    }

    for (const pay of yearPayments) {
      totalReceipts += Number(pay.amount);
    }

    for (const exp of yearExpenses) {
      const amount = Number(exp.amount);
      totalExpenses += amount;
      const monthDate = exp.expenseDate ? new Date(exp.expenseDate) : now;
      const month = months[monthDate.getMonth()];
      const key = `${month} ${currentYear}`;
      if (monthlyMap[key]) monthlyMap[key].expenses += amount;
    }

    const monthlyData = Object.entries(monthlyMap).map(([month, data]) => ({
      month,
      sales: this.roundMoney(data.sales),
      expenses: this.roundMoney(data.expenses),
    }));

    // Ensure chronological order
    monthlyData.sort((a, b) => {
      const monthA = months.indexOf(a.month.split(" ")[0]);
      const monthB = months.indexOf(b.month.split(" ")[0]);
      return monthA - monthB;
    });

    return {
      totalSales: this.roundMoney(totalSales),
      totalReceipts: this.roundMoney(totalReceipts),
      totalExpenses: this.roundMoney(totalExpenses),
      monthlyData,
    };
  }

  async getPayment(id: number): Promise<(Payment & { invoice?: Invoice; customer?: Customer; company?: Company }) | undefined> {
    const [result] = await db.select({
      payment: payments,
      invoice: invoices,
      customer: customers,
      company: companies
    })
      .from(payments)
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .leftJoin(companies, eq(payments.companyId, companies.id))
      .where(eq(payments.id, id));

    if (!result) return undefined;

    return {
      ...result.payment,
      invoice: result.invoice || undefined,
      customer: result.customer || undefined,
      company: result.company || undefined
    };
  }

  async deletePayment(id: number): Promise<void> {
    await this.requireDeletablePayment(id);
    await db.delete(payments).where(eq(payments.id, id));
  }

  /** Outstanding credit exposure for a customer, scoped to one company. */
  async getCustomerCreditExposure(companyId: number, customerId: number) {
    const [customer] = await db
      .select({
        id: customers.id,
        creditLimit: customers.creditLimit,
        creditDays: customers.creditDays,
        currency: customers.currency,
      })
      .from(customers)
      .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)))
      .limit(1);
    if (!customer) throw new Error("Customer not found");

    const openInvoices = await db
      .select({ id: invoices.id, currency: invoices.currency, exchangeRate: invoices.exchangeRate, total: invoices.total, paidAmount: invoices.paidAmount, transactionType: invoices.transactionType })
      .from(invoices)
      .where(and(
        bookCompany(invoices, companyId),
        eq(invoices.customerId, customerId),
        inArray(invoices.status, ["issued", "fiscalized", "sent", "pending", "partial", "partially_paid", "overdue"]),
      ));

    const currency = (customer.currency || "USD").toUpperCase();
    const mixed = openInvoices.some(row => (row.currency || "USD").toUpperCase() !== currency);
    const targetRate = mixed ? await documentRate(db, companyId, currency) : 1;
    const exposure = openInvoices.reduce(
      (sum, invoice) => {
        const remaining = Math.max(0, Number(invoice.total || 0) - Number(invoice.paidAmount || 0));
        const same = (invoice.currency || "USD").toUpperCase() === currency;
        const rate = Number(invoice.exchangeRate);
        if (!same && !(rate > 0 && Number.isFinite(rate))) throw new Error("Missing credit exposure rate for invoice " + invoice.id);
        const value = same ? remaining : this.roundMoney(remaining / rate * targetRate);
        return sum + (invoice.transactionType === "CreditNote" ? -value : value);
      },
      0,
    );
    const creditLimit = Number(customer.creditLimit || 0);
    const roundedExposure = this.roundMoney(exposure);

    return {
      customerId, currency,
      creditLimit,
      creditDays: customer.creditDays ?? null,
      exposure: roundedExposure,
      available: creditLimit > 0 ? this.roundMoney(Math.max(0, creditLimit - exposure)) : null,
      exceeded: creditLimit > 0 && exposure > creditLimit,
    };
  }

  async assertCustomerCreditWithinLimit(companyId: number, customerId: number, additionalAmount: number, sourceCurrency?: string | null, sourceRate?: unknown) {
    const credit = await this.getCustomerCreditExposure(companyId, customerId);
    if (credit.creditLimit > 0 && sourceCurrency && sourceCurrency.toUpperCase() !== credit.currency) {
      const rate = await documentRate(db, companyId, sourceCurrency, sourceRate);
      additionalAmount = this.roundMoney(additionalAmount / rate * await documentRate(db, companyId, credit.currency));
    }
    if (credit.creditLimit > 0 && this.roundMoney(credit.exposure + Number(additionalAmount || 0)) > credit.creditLimit) {
      throw new Error(
        `Customer credit limit exceeded: limit ${credit.currency} ${credit.creditLimit.toFixed(2)}, current exposure ${credit.exposure.toFixed(2)}, requested ${Number(additionalAmount || 0).toFixed(2)}. An approved credit-limit override is required.`,
      );
    }
    return credit;
  }

  // Reports - Customer Statement
  async getStatementData(customerId: number, startDate: Date, endDate: Date, currency?: string): Promise<{
    customer: Customer;
    openingBalance: number;
    closingBalance: number;
    transactions: any[];
  }> {
    const customer = (await db.select().from(customers).where(eq(customers.id, customerId)))[0];
    if (!customer) throw new Error("Customer not found");

    currency = (currency || customer.currency || "USD").trim().toUpperCase();
    // Fetch all invoices (and CNs) for this customer
    let userInvoicesQuery = db.select().from(invoices).where(and(eq(invoices.customerId, customerId), bookCompany(invoices, customer.companyId)));
    const userInvoices = await userInvoicesQuery;

    // Fetch all payments for these invoices OR direct customer payments (preorders / lay-bys)
    const invoiceIds = userInvoices.map(inv => inv.id);
    let userPayments: Payment[] = [];
    const paymentConditions = [eq(payments.customerId, customerId)];
    if (invoiceIds.length > 0) {
      paymentConditions.push(inArray(payments.invoiceId, invoiceIds));
    }
    userPayments = await db.select().from(payments).where(and(bookCompany(payments, customer.companyId), or(...paymentConditions)));

    userPayments = userPayments.filter(p => p.currency.toUpperCase() === currency);

    // Fetch active production runs for this customer
    const { productionRuns, products } = await import("@shared/schema.js");
    const activeProductionRuns = await db
      .select({ pr: productionRuns, product: products })
      .from(productionRuns)
      .leftJoin(products, eq(productionRuns.bomId, products.id))
      .where(and(
        eq(productionRuns.customerId, customerId),
        inArray(productionRuns.status, ["PLANNED", "RELEASED", "IN_PROGRESS"])
      ));

    // Filter invoices by currency if provided
    const filteredInvoices = currency
      ? userInvoices.filter(inv => (inv.currency || "USD").toUpperCase() === currency)
      : userInvoices;

    // Sort all transactions by date
    // Normalize dates — end includes the full day
    const start = new Date(startDate);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);

    // Calculate Opening Balance (Transactions < start)
    let openingBalance = (customer.currency || "USD").toUpperCase() === currency ? Number(customer.openingBalance || 0) : 0;

    // Process Invoices/CNs
    for (const inv of filteredInvoices) {
      if (!inv.issueDate) continue; // Skip if no issue date
      const date = new Date(inv.issueDate);
      // Only issued/paid/fiscalized count towards balance? 
      // Draft/Cancelled do not. 
      if (['draft', 'cancelled', 'canceled', 'void', 'voided', 'quote', 'rejected', 'pending_approval'].includes((inv.status || '').toLowerCase())) continue;

      const amount = Number(inv.total);

      if (date < start) {
        if (inv.transactionType === 'CreditNote') {
          openingBalance -= Math.abs(amount);
        } else {
          openingBalance += amount;
        }
      }
    }

    // Process Payments
    for (const pay of userPayments) {
      const date = new Date(pay.paymentDate);
      if (date < start) {
        openingBalance -= Number(pay.amount);
      }
    }

    // Build Transaction List (start <= date <= end)
    const transactions: any[] = [];

    // 1. Invoices & CNs
    for (const inv of filteredInvoices) {
      if (!inv.issueDate) continue; // Skip if no issue date
      const date = new Date(inv.issueDate);
      if (['draft', 'cancelled', 'canceled', 'void', 'voided', 'quote', 'rejected', 'pending_approval'].includes((inv.status || '').toLowerCase())) continue;

      if (date >= start && date <= end) {
        transactions.push({
          date: date,
          type: inv.transactionType === 'CreditNote' ? 'Credit Note' : 'Invoice',
          reference: inv.invoiceNumber,
          description: inv.transactionType === 'CreditNote' ? 'Credit Note Issued' : 'Invoice Issued',
          debit: inv.transactionType !== 'CreditNote' ? Number(inv.total) : 0,
          credit: inv.transactionType === 'CreditNote' ? Math.abs(Number(inv.total)) : 0,
          id: inv.id
        });
      }
    }

    // 2. Payments
    for (const pay of userPayments) {
      const date = new Date(pay.paymentDate);
      if (date >= start && date <= end) {
        transactions.push({
          date: date,
          type: 'Payment',
          reference: pay.reference || 'PAYMENT',
          description: pay.notes || (pay.invoiceId ? `Payment for Invoice ${userInvoices.find(i => i.id === pay.invoiceId)?.invoiceNumber || ''}` : 'Sales Order Deposit Payment'),
          debit: 0,
          credit: Number(pay.amount),
          id: pay.id
        });
      }
    }

    // 3. Production in Progress (informational, no balance impact)
    for (const { pr, product } of activeProductionRuns) {
      const date = new Date(pr.createdAt);
      if (date >= start && date <= end) {
        transactions.push({
          date: date,
          type: 'Production',
          reference: `PR-${pr.id}`,
          description: `Production in Progress: ${product?.name || 'Product'} (${pr.status}) - Qty: ${pr.plannedQuantity}`,
          debit: 0,
          credit: 0,
          id: pr.id,
          isInformational: true
        });
      }
    }

    // Sort by date
    transactions.sort((a, b) => a.date.getTime() - b.date.getTime());

    // Calculate Running Balance
    let runningBalance = openingBalance;
    const finalTransactions = transactions.map(t => {
      if (!t.isInformational) {
        runningBalance += (t.debit - t.credit);
      }
      return { ...t, balance: runningBalance };
    });

    return {
      customer,
      openingBalance,
      closingBalance: runningBalance,
      transactions: finalTransactions
    };
  }

  async getPaymentsReport(companyId: number, startDate: Date, endDate: Date): Promise<any[]> {
    const results = await db
      .select({
        id: payments.id,
        amount: payments.amount,
        currency: payments.currency,
        paymentDate: payments.paymentDate,
        paymentMethod: payments.paymentMethod,
        reference: payments.reference,
        notes: payments.notes,
        invoiceId: payments.invoiceId,
        invoiceNumber: invoices.invoiceNumber,
        invoiceTotal: invoices.total,
        invoicePaidAmount: invoices.paidAmount,
        customerId: customers.id,
        customerName: customers.name,
        customerEmail: customers.email,
      })
      .from(payments)
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .where(bookCompany(payments, companyId))
      .orderBy(desc(payments.paymentDate));

    // Filter by date range in JS to avoid timezone/type casting issues
    const filtered = results.filter(r => {
      if (!r.paymentDate) return true;
      const d = new Date(r.paymentDate);
      return d >= startDate && d <= endDate;
    });

    console.log(`[getPaymentsReport] companyId=${companyId} → ${results.length} total, ${filtered.length} in range (${startDate.toISOString()} – ${endDate.toISOString()})`);
    return filtered;
  }

  async createAuditLog(log: InsertAuditLog): Promise<AuditLog> {
    const [auditLog] = await db.insert(auditLogs).values(log).returning();
    return auditLog;
  }

  async getAuditLogs(companyId: number, limit: number = 50): Promise<AuditLog[]> {
    return await db.select()
      .from(auditLogs)
      .where(eq(auditLogs.companyId, companyId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
  }

  // Recurring Invoices
  async getRecurringInvoices(companyId: number): Promise<RecurringInvoice[]> {
    return await db.select().from(recurringInvoices).where(eq(recurringInvoices.companyId, companyId));
  }

  async getDueRecurringInvoices(): Promise<RecurringInvoice[]> {
    const now = new Date();
    return await db.select().from(recurringInvoices).where(
      and(
        eq(recurringInvoices.status, "active"),
        lte(recurringInvoices.nextRunDate, now)
      )
    );
  }

  async createRecurringInvoice(data: InsertRecurringInvoice): Promise<RecurringInvoice> {
    const [recurring] = await db.insert(recurringInvoices).values(data).returning();
    return recurring;
  }

  async updateRecurringInvoice(id: number, data: Partial<InsertRecurringInvoice>): Promise<RecurringInvoice> {
    const [updated] = await db.update(recurringInvoices).set(data).where(eq(recurringInvoices.id, id)).returning();
    return updated;
  }

  async deleteRecurringInvoice(id: number): Promise<void> {
    await db.delete(recurringInvoices).where(eq(recurringInvoices.id, id));
  }

  // Quotations
  private async recomputeQuotationAmounts(
    tx: any,
    companyId: number,
    rawItems: InsertQuotationItem[],
    taxInclusive: boolean,
  ) {
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      throw new Error("At least one quotation line is required");
    }

    const [company] = await tx.select({ vatRegistered: companies.vatRegistered })
      .from(companies).where(eq(companies.id, companyId));
    const chargesVat = !company || Boolean(company.vatRegistered);

    const productIds = Array.from(new Set(rawItems
      .map((item) => Number(item.productId))
      .filter((id) => Number.isInteger(id) && id > 0)));
    const explicitTaxIds = Array.from(new Set(rawItems
      .map((item) => Number(item.taxTypeId))
      .filter((id) => Number.isInteger(id) && id > 0)));

    const productRows = productIds.length
      ? await tx.select({ id: products.id, taxRate: products.taxRate, taxTypeId: products.taxTypeId })
          .from(products)
          .where(and(eq(products.companyId, companyId), inArray(products.id, productIds)))
      : [];
    const productById = new Map<number, { taxTypeId?: number | null; taxRate?: string | number | null }>(
      productRows.map((row: any) => [Number(row.id), row] as const),
    );
    for (const id of productIds) {
      if (!productById.has(id)) throw new Error(`Product ${id} does not belong to this company`);
    }

    const taxIds = Array.from(new Set([
      ...explicitTaxIds,
      ...productRows.map((row: any) => Number(row.taxTypeId)).filter((id: number) => Number.isInteger(id) && id > 0),
    ]));
    const taxRateById = new Map<number, number>();
    if (taxIds.length) {
      const taxRows = await tx.select({ id: taxTypes.id, rate: taxTypes.rate })
        .from(taxTypes)
        .where(and(or(eq(taxTypes.companyId, companyId), isNull(taxTypes.companyId)), inArray(taxTypes.id, taxIds)));
      for (const row of taxRows) taxRateById.set(Number(row.id), Number(row.rate || 0));
    }

    const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    let subtotal = 0;
    let taxAmount = 0;
    const items: InsertQuotationItem[] = [];

    for (const raw of rawItems) {
      const quantity = Number(raw.quantity);
      const unitPrice = Number(raw.unitPrice);
      if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice)) {
        throw new Error("Quotation lines must have a valid quantity and unit price");
      }
      const product = productById.get(Number(raw.productId));
      let taxTypeId = raw.taxTypeId != null ? Number(raw.taxTypeId) : product?.taxTypeId ?? null;
      let taxRate = taxTypeId != null && taxRateById.has(taxTypeId)
        ? taxRateById.get(taxTypeId)!
        : product ? Number(product.taxRate ?? 0) : Number(raw.taxRate ?? 0);
      // As on invoices: a company without VAT registration never charges VAT,
      // whatever rate its products still carry.
      if (!chargesVat && taxRate > 0) {
        taxRate = 0;
        taxTypeId = null;
      }
      if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
        throw new Error("Quotation line tax rate must be between 0 and 100");
      }

      const netLine = quantity * unitPrice;
      if (taxInclusive) {
        const net = netLine / (1 + taxRate / 100);
        subtotal += net;
        taxAmount += netLine - net;
      } else {
        subtotal += netLine;
        taxAmount += netLine * (taxRate / 100);
      }
      items.push({
        ...raw,
        quantity: String(quantity),
        unitPrice: round(unitPrice).toFixed(2),
        taxRate: taxRate.toFixed(2),
        taxTypeId: taxTypeId ?? null,
        lineTotal: round(netLine).toFixed(2),
      });
    }

    return {
      subtotal: round(subtotal).toFixed(2),
      taxAmount: round(taxAmount).toFixed(2),
      total: round(subtotal + taxAmount).toFixed(2),
      items,
    };
  }

  async getQuotations(companyId: number): Promise<Quotation[]> {
    return await db.select().from(quotations).where(eq(quotations.companyId, companyId)).orderBy(desc(quotations.createdAt));
  }

  async getQuotation(id: number): Promise<(Quotation & { items: QuotationItem[]; customer?: Customer }) | undefined> {
    const [quotation] = await db.select().from(quotations).where(eq(quotations.id, id));
    if (!quotation) return undefined;

    const [customer] = await db.select().from(customers).where(eq(customers.id, quotation.customerId));
    const items = await db.select().from(quotationItems).where(eq(quotationItems.quotationId, id));

    return { ...quotation, items, customer };
  }

  async createQuotation(data: InsertQuotation & { items: InsertQuotationItem[] }): Promise<Quotation> {
    return await db.transaction(async (tx) => {
      const { items, ...quotationData } = data;
      const computed = await this.recomputeQuotationAmounts(tx, quotationData.companyId, items, Boolean(quotationData.taxInclusive));
      const [quotation] = await tx.insert(quotations).values({
        ...quotationData,
        subtotal: computed.subtotal,
        taxAmount: computed.taxAmount,
        total: computed.total,
        quotationNumber: await this.getNextQuotationNumber(quotationData.companyId),
      }).returning();

      if (computed.items.length > 0) {
        await tx.insert(quotationItems).values(
          computed.items.map(item => ({ ...item, quotationId: quotation.id }))
        );
      }

      return quotation;
    });
  }

  async updateQuotation(id: number, data: Partial<InsertQuotation> & { items?: InsertQuotationItem[] }, reviseIssued = false): Promise<Quotation> {
    return await db.transaction(async (tx) => {
      const { items, ...quotationData } = data;
      const [existing] = await tx.select().from(quotations).where(eq(quotations.id, id)).for("update");
      if (!existing) throw new Error("Quotation not found");

      const terminal = new Set(["approved", "accepted", "invoiced"]);
      const canRevise = reviseIssued && ["approved", "issued", "sent"].includes(existing.status ?? "") &&
        !existing.salesOrderId && !existing.convertedAt;
      if (reviseIssued && !canRevise) {
        throw Object.assign(new Error("This quotation is no longer available for revision."), { statusCode: 409 });
      }
      const commercialFields = ["items", "subtotal", "taxAmount", "total", "taxInclusive", "customerId", "quantity", "unitPrice"];
      if (!canRevise && terminal.has(String(existing.status || "").toLowerCase())
          && commercialFields.some((field) => (data as any)[field] !== undefined)) {
        throw new Error(`Quotation is ${existing.status} and can no longer be edited`);
      }

      let nextQuotationData: Partial<InsertQuotation> = quotationData;
      let nextItems: InsertQuotationItem[] | undefined = items;
      const touchesAmounts = commercialFields.some((field) => (data as any)[field] !== undefined);
      if (touchesAmounts) {
        const storedItems = items && items.length > 0
          ? items
          : await tx.select().from(quotationItems).where(eq(quotationItems.quotationId, id)) as InsertQuotationItem[];
        const computed = await this.recomputeQuotationAmounts(
          tx,
          existing.companyId,
          storedItems as InsertQuotationItem[],
          Boolean(quotationData.taxInclusive ?? existing.taxInclusive),
        );
        nextQuotationData = {
          ...quotationData,
          subtotal: computed.subtotal,
          taxAmount: computed.taxAmount,
          total: computed.total,
        };
        nextItems = computed.items;
      }

      const [updated] = await tx
        .update(quotations)
        .set(canRevise ? { ...nextQuotationData, status: "draft" } : nextQuotationData)
        .where(and(eq(quotations.id, id), eq(quotations.companyId, existing.companyId)))
        .returning();

      if (!updated) throw new Error("Quotation not found");

      if (nextItems) {
        await tx.delete(quotationItems).where(eq(quotationItems.quotationId, id));
        if (nextItems.length > 0) {
          await tx.insert(quotationItems).values(
            nextItems.map(item => ({ ...item, quotationId: id }))
          );
        }
      }

      return updated;
    });
  }

  async deleteQuotation(id: number): Promise<void> {
    await db.transaction(async (tx) => {
      await tx.delete(quotationItems).where(eq(quotationItems.quotationId, id));
      await tx.delete(quotations).where(eq(quotations.id, id));
    });
  }

  async getNextQuotationNumber(companyId: number): Promise<string> {
    const prefix = "QT";
    const format = (value: number) => `${prefix}-${value.toString().padStart(3, "0")}`;
    await this.ensureDocumentNumberCounters();

    const nextNum = await numberingDb.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${companyId}, hashtext(${prefix}))`);

      const claim = async () => {
        const result = await tx.execute(sql`
          UPDATE document_number_counters
          SET last_number = last_number + 1,
              updated_at = now()
          WHERE company_id = ${companyId}
            AND prefix = ${prefix}
          RETURNING last_number
        `);
        const row = result.rows[0] as { last_number: number | string } | undefined;
        return row ? Number(row.last_number) : undefined;
      };

      const claimed = await claim();
      if (claimed !== undefined) {
        const [taken] = await tx.select({ id: quotations.id }).from(quotations).where(and(
          eq(quotations.companyId, companyId),
          inArray(quotations.quotationNumber, [format(claimed), `${prefix}-${claimed}`]),
        )).limit(1);
        if (!taken) return claimed;
      }

      await tx.execute(sql`
        WITH seed AS (
          SELECT coalesce(max(substring(quotation_number from '^QT-([0-9]+)$')::bigint), 0) AS last_number
          FROM quotations
          WHERE company_id = ${companyId}
            AND quotation_number ~ '^QT-[0-9]{1,18}$'
        )
        INSERT INTO document_number_counters (company_id, prefix, last_number)
        SELECT ${companyId}, ${prefix}, last_number
        FROM seed
        ON CONFLICT (company_id, prefix) DO UPDATE
        SET last_number = greatest(document_number_counters.last_number, excluded.last_number),
            updated_at = now()
      `);

      return (await claim()) ?? 1;
    });

    return format(nextNum);
  }

  async createZimraLog(log: InsertZimraLog): Promise<ZimraLog> {
    const [newL] = await db.insert(zimraLogs).values(log).returning();
    return newL;
  }

  async getZimraLogs(invoiceId: number): Promise<ZimraLog[]> {
    return await db.select().from(zimraLogs).where(eq(zimraLogs.invoiceId, invoiceId)).orderBy(desc(zimraLogs.createdAt));
  }

  async getCompanyZimraLogs(companyId: number, limit: number = 100): Promise<ZimraLog[]> {
    return await db.select()
      .from(zimraLogs)
      .where(eq(zimraLogs.companyId, companyId))
      .orderBy(desc(zimraLogs.createdAt))
      .limit(limit);
  }

  async createApiLog(log: typeof apiLogs.$inferInsert): Promise<ApiLog> {
    const [newL] = await db.insert(apiLogs).values(log).returning();
    return newL;
  }

  async getApiLogs(companyId: number, limit: number = 100): Promise<ApiLog[]> {
    return await db.select()
      .from(apiLogs)
      .where(
        and(
          eq(apiLogs.companyId, companyId),
          inArray(apiLogs.endpoint, [
            '/api/v1/fiscalize',
            '/api/v1/fiscalise',
            '/api/v1/fiscal/open-day',
            '/api/v1/fiscal/close-day'
          ])
        )
      )
      .orderBy(desc(apiLogs.createdAt))
      .limit(limit);
  }

  async resolveGreyErrors(companyId: number, fiscalDayNo: number, skipInvoiceId?: number): Promise<void> {
    const dayInvoices = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.companyId, companyId), eq(invoices.fiscalDayNo, fiscalDayNo)))
      .orderBy(invoices.receiptCounter);

    // Find the end of the continuous synced chain (starting from 1)
    let chainCompleteUntil = 0;
    let expectedCounter = 1;
    for (const inv of dayInvoices) {
      if (inv.syncedWithFdms && inv.receiptCounter === expectedCounter) {
        chainCompleteUntil = inv.receiptCounter;
        expectedCounter++;
      } else {
        break; // Gap found (not synced or skip in sequence)
      }
    }

    if (chainCompleteUntil === 0) return;

    // "Heal" invoices that were "Grey" but are now preceding the broken part of the chain
    // Per ZIMRA Spec: "With each of the next received receipt, such 'Grey' receipt will be revalidated"
    for (const inv of dayInvoices) {
      // SKIP the invoice that was just submitted - we want to keep ZIMRA's explicit feedback for it
      if (skipInvoiceId && inv.id === skipInvoiceId) continue;

      // If it's within the completed part of the chain and has a validation status that needs re-checking
      if (inv.receiptCounter && inv.receiptCounter <= chainCompleteUntil &&
        (inv.validationStatus === 'grey' || inv.validationStatus === 'invalid' || inv.validationStatus === 'red')) {

        // Fetch current validation errors
        const errors = await db.select().from(validationErrors).where(eq(validationErrors.invoiceId, inv.id));
        const hasChainError = errors.some(e => e.requiresPreviousReceipt);

        if (hasChainError) {
          // Remove the chain-related errors locally (they are now resolved by the complete chain)
          await db.delete(validationErrors).where(and(
            eq(validationErrors.invoiceId, inv.id),
            eq(validationErrors.requiresPreviousReceipt, true)
          ));

          // Recalculate overall status from remaining errors (if any)
          const remainingErrors = await db.select().from(validationErrors)
            .where(eq(validationErrors.invoiceId, inv.id));

          let newStatus = 'valid';
          if (remainingErrors.length > 0) {
            // Priority: Red > Grey > Yellow
            if (remainingErrors.some(e => e.errorColor === 'Red')) newStatus = 'red';
            else if (remainingErrors.some(e => e.errorColor === 'Grey')) newStatus = 'grey';
            else if (remainingErrors.some(e => e.errorColor === 'Yellow')) newStatus = 'yellow';
          }

          await db.update(invoices).set({ validationStatus: newStatus }).where(eq(invoices.id, inv.id));
          console.log(`[ZIMRA] Auto-resolved Grey errors for Invoice #${inv.id} (${inv.invoiceNumber})`);
        }
      }
    }
  }

  async getInvoicesByFiscalDay(companyId: number, fiscalDayNo: number, deviceBranchId?: number): Promise<Invoice[]> {
    return await db.select().from(invoices).where(and(
      eq(invoices.companyId, companyId),
      eq(invoices.fiscalDayNo, fiscalDayNo),
      await this.onFiscalDevice(companyId, deviceBranchId),
    ));
  }

  // Subscriptions implementation
  async createSubscription(data: InsertSubscription): Promise<Subscription> {
    const [subscription] = await db.insert(subscriptions).values(data).returning();
    return subscription;
  }

  async getSubscription(id: number): Promise<Subscription | undefined> {
    const [subscription] = await db.select().from(subscriptions).where(eq(subscriptions.id, id));
    return subscription;
  }

  async getSubscriptionByReference(reference: string): Promise<Subscription | undefined> {
    const [subscription] = await db.select().from(subscriptions).where(eq(subscriptions.paynowReference, reference));
    return subscription;
  }

  async updateSubscription(id: number, data: Partial<Subscription>): Promise<Subscription> {
    const [updated] = await db.update(subscriptions).set({ ...data, updatedAt: new Date() }).where(eq(subscriptions.id, id)).returning();
    return updated;
  }

  async getActiveSubscriptionByDevice(companyId: number, deviceSerialNo: string, macAddress: string): Promise<Subscription | undefined> {
    const now = new Date();
    const [subscription] = await db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.companyId, companyId),
          eq(subscriptions.deviceSerialNo, deviceSerialNo),
          eq(subscriptions.deviceMacAddress, macAddress),
          eq(subscriptions.status, "paid"),
          lte(subscriptions.startDate, now),
          sql`${subscriptions.endDate} >= ${now}`
        )
      )
      .limit(1);
    return subscription;
  }

  async getSubscriptionsByCompany(companyId: number): Promise<Subscription[]> {
    return await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.companyId, companyId))
      .orderBy(sql`${subscriptions.createdAt} desc`);
  }

  async hasActiveSubscriptionByMac(companyId: number, macAddress: string): Promise<boolean> {
    const now = new Date();
    const [subscription] = await db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.companyId, companyId),
          eq(subscriptions.deviceMacAddress, macAddress),
          eq(subscriptions.status, "paid"),
          lte(subscriptions.startDate, now),
          sql`${subscriptions.endDate} >= ${now}`
        )
      )
      .limit(1);
    return !!subscription;
  }

  // POS Shifting & Parking
  async getPosHolds(companyId: number, userId: string, branchId?: number): Promise<PosHold[]> {
    const filters = [eq(posHolds.companyId, companyId), eq(posHolds.userId, userId)];
    if (branchId) filters.push(eq(posHolds.branchId, branchId));

    return await db
      .select()
      .from(posHolds)
      .where(and(...filters))
      .orderBy(desc(posHolds.createdAt));
  }

  async createPosHold(data: InsertPosHold): Promise<PosHold> {
    const [hold] = await db.insert(posHolds).values(data).returning();
    return hold;
  }

  async deletePosHold(id: number, userId: string): Promise<void> {
    await db.delete(posHolds).where(and(eq(posHolds.id, id), eq(posHolds.userId, userId)));
  }

  async getPosShifts(companyId: number, userId: string, branchId?: number): Promise<PosShift[]> {
    const filters = [eq(posShifts.companyId, companyId), eq(posShifts.userId, userId)];
    if (branchId) filters.push(eq(posShifts.branchId, branchId));

    return await db
      .select()
      .from(posShifts)
      .where(and(...filters))
      .orderBy(desc(posShifts.startTime));
  }

  async getActivePosShift(companyId: number, userId: string, branchId?: number): Promise<PosShift | undefined> {
    const filters = [
      eq(posShifts.companyId, companyId),
      eq(posShifts.userId, userId),
      eq(posShifts.status, "open")
    ];
    if (branchId) filters.push(eq(posShifts.branchId, branchId));

    const [shift] = await db
      .select()
      .from(posShifts)
      .where(and(...filters))
      .limit(1);
    return shift;
  }

  async createPosShift(data: InsertPosShift): Promise<PosShift> {
    return db.transaction(async (tx) => {
      // Two taps on "Open shift", or two first sales, must end up on one shift.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`pos-shift:${data.companyId}:${data.userId}`}, 0))`);
      if ((data.status ?? "open") === "open") {
        const [open] = await tx.select().from(posShifts).where(and(
          eq(posShifts.companyId, data.companyId), eq(posShifts.userId, data.userId), eq(posShifts.status, "open"),
          data.branchId ? eq(posShifts.branchId, data.branchId) : undefined,
        )).limit(1);
        if (open) return open;
      }
      const [shift] = await tx.insert(posShifts).values(data).returning();
      return shift;
    });
  }

  async updatePosShift(id: number, userId: string, data: Partial<PosShift>): Promise<PosShift> {
    const [updated] = await db
      .update(posShifts)
      .set(data)
      .where(and(eq(posShifts.id, id), eq(posShifts.userId, userId)))
      .returning();
    return updated;
  }

  /**
   * One document saved with an unusable exchange rate must not take every report down.
   * Such a document is converted at the rate set up for its currency, as a new one would be.
   */
  private async reportRates(companyId: number): Promise<(rate: unknown, currency?: string | null) => number> {
    const configured = await db.select({ code: currencies.code, rate: currencies.exchangeRate })
      .from(currencies).where(eq(currencies.companyId, companyId));
    const byCode = new Map(configured.map((row) => [row.code.toUpperCase(), Number(row.rate)]));
    return (rate, currency) => {
      const own = Number(rate);
      if (Number.isFinite(own) && own > 0) return own;
      const fallback = Number(byCode.get((currency || "USD").toUpperCase()));
      return Number.isFinite(fallback) && fallback > 0 ? fallback : 1;
    };
  }

  async getARAgingReport(companyId: number, asOfDate: Date = new Date(), originalCurrency?: string): Promise<any[]> {
    const cutoff = throughEndOfDay(new Date(asOfDate));
    const rows = await db.select({
      paidAt:paidAtCutoff("AR",cutoff),
      invoice: invoices,
      customer: customers
    }).from(invoices)
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .where(and(
        bookCompany(invoices, companyId),
        sql`lower(coalesce(${invoices.status}, '')) not in ('cancelled', 'canceled', 'void', 'voided', 'pending_approval', 'rejected', 'draft', 'quote')`,
        lte(invoices.issueDate, cutoff),
        inArray(invoices.transactionType, ['FiscalInvoice', ...(companyId === 18 ? ['Invoice'] : []), 'OpeningBalance', 'DebitNote', 'CreditNote'])
      ));
    
    const rateOf = await this.reportRates(companyId);
    const byCustomer = new Map<number, { customerName: string; amounts: AgingAmounts; total: number }>();

    rows.forEach(r => {
      if (originalCurrency && (r.invoice.currency || "USD").toUpperCase() !== originalCurrency) return;
      const custId = r.customer?.id || 0;
      const existing = byCustomer.get(custId) ?? {
        customerName: r.customer?.name || "No Customer",
        amounts: emptyAgingAmounts(),
        total: 0,
      };

      const dueDate = resolveDueDate(r.invoice.dueDate, r.invoice.issueDate, asOfDate);
      const rate = originalCurrency ? 1 : rateOf(r.invoice.exchangeRate, r.invoice.currency);
      const sign = r.invoice.transactionType === 'CreditNote' ? -1 : 1;
      const balance = sign * (Math.round(Math.abs(Number(r.invoice.total)) * 100 / rate) - Math.round(Number(r.paidAt) * 100 / rate)) / 100;

      if (balance===0) return;
      addToBucket(existing.amounts, daysOverdue(dueDate, asOfDate), balance);
      existing.total = this.roundMoney(existing.total + balance);
      byCustomer.set(custId, existing);
    });

    return Array.from(byCustomer.entries()).map(([customerId, v]) => ({
      customerId,
      customerName: v.customerName,
      ...legacyAgingFields(v.amounts),
      total: v.total,
    }));
  }

  async getDebtorAnalysis(companyId: number, customerId: number, requestedCurrency?: string): Promise<any> {
    const [customer] = await db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)));
    if (!customer) throw new Error("Customer not found");

    const documents = await db.select().from(invoices).where(and(
      bookCompany(invoices, companyId), eq(invoices.customerId, customerId),
      inArray(invoices.status, ["issued", "paid", "sent", "partial", "partially_paid", "overdue", "fiscalized"])
    )).orderBy(asc(invoices.dueDate));
    const currency = (requestedCurrency || customer.currency || "USD").toUpperCase();
    const availableCurrencies = Array.from(new Set([customer.currency || "USD", ...documents.map(d => d.currency || "USD")]));
    const selected = documents.filter(d => (d.currency || "USD").toUpperCase() === currency);
    const unpaidInvoices = selected.filter(d => d.transactionType !== "CreditNote" && Number(d.total) > Number(d.paidAmount));
    const pastPayments = await db.select().from(payments)
      .innerJoin(invoices, eq(payments.invoiceId, invoices.id))
      .where(and(bookCompany(payments, companyId), bookCompany(invoices, companyId),
        eq(invoices.customerId, customerId), eq(payments.currency, currency)))
      .orderBy(desc(payments.paymentDate));
    const totalSales = this.roundMoney(selected.reduce((sum, inv) =>
      sum + (inv.transactionType === "CreditNote" ? -Math.abs(Number(inv.total)) : Number(inv.total)), 0));
    const actualPaid = this.roundMoney(selected.reduce((sum, inv) =>
      sum + (inv.transactionType === "CreditNote" ? 0 : Number(inv.paidAmount)), 0));
    const lastPayment = pastPayments.length > 0 ? pastPayments[0].payments.paymentDate : null;
    
    // Average pay lag
    let totalLag = 0;
    let lagCount = 0;
    pastPayments.forEach(p => {
      if (p.invoices.issueDate) {
        const lag = p.payments.paymentDate.getTime() - p.invoices.issueDate.getTime();
        totalLag += Math.max(0, lag);
        lagCount++;
      }
    });
    const avgPayLagDays = lagCount > 0 ? Math.floor(totalLag / (lagCount * 1000 * 60 * 60 * 24)) : 0;

    return {
      customer, currency, availableCurrencies,
      metrics: {
        totalOutstanding: unpaidInvoices.reduce((sum, inv) => sum + (Number(inv.total) - Number(inv.paidAmount)), 0),
        totalSales,
        actualPaid,
        lastPayment,
        avgPayLagDays,
        invoiceCount: unpaidInvoices.length
      },
      invoices: unpaidInvoices.map(inv => ({
        ...inv,
        daysOverdue: Math.max(0, Math.floor((new Date().getTime() - new Date(inv.dueDate || inv.issueDate || new Date()).getTime()) / (1000 * 60 * 60 * 24)))
      }))
    };
  }

  async getCostCenterReport(companyId: number, startDate?: Date, endDate?: Date, costCenterId?: number): Promise<any[]> {
    // Cost-centre profitability is a GL report: it groups POSTED ledger lines by
    // ledger_entries.cost_center_id. The old branch/subledger aggregation could
    // not see manually tagged lines (or lines posted from other modules).
    const centers = await db.select().from(costCenters).where(
      costCenterId
        ? and(eq(costCenters.companyId, companyId), eq(costCenters.id, costCenterId))
        : eq(costCenters.companyId, companyId)
    );
    const cogsCode = await this.getSystemAccountCode(companyId, "cogsAccountCode");

    const conditions = [
      bookCompany(journalEntries, companyId),
      inArray(journalEntries.status, ["POSTED", "REVERSED"]),
    ];
    if (startDate) conditions.push(gte(journalEntries.entryDate, startDate));
    if (endDate) conditions.push(lte(journalEntries.entryDate, throughEndOfDay(new Date(endDate))));
    if (costCenterId) conditions.push(eq(ledgerEntries.costCenterId, costCenterId));

    const lines = await db
      .select({
        costCenterId: ledgerEntries.costCenterId,
        type: ledgerEntries.type,
        amount: sql<string>`coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount})`,
        journalId: journalEntries.id,
        accountType: accounts.type,
        accountCode: accounts.code,
      })
      .from(ledgerEntries)
      .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
      .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
      .where(and(...conditions));

    type Bucket = { revenue: number; cogs: number; expenses: number; journals: Set<number> };
    const buckets = new Map<number, Bucket>();
    const bucketFor = (id: number) => {
      let bucket = buckets.get(id);
      if (!bucket) {
        bucket = { revenue: 0, cogs: 0, expenses: 0, journals: new Set() };
        buckets.set(id, bucket);
      }
      return bucket;
    };

    for (const line of lines) {
      const amount = Number(line.amount || 0);
      const signed = line.type === "CREDIT" ? -amount : amount;
      const bucket = bucketFor(line.costCenterId ?? 0);
      bucket.journals.add(line.journalId);

      if (line.accountType === "REVENUE") {
        bucket.revenue -= signed; // credits increase revenue
      } else if (line.accountCode === cogsCode) {
        bucket.cogs += signed;
      } else if (line.accountType === "EXPENSE") {
        bucket.expenses += signed;
      }
    }

    const rows = centers.map((center) => {
      const bucket = buckets.get(center.id) ?? { revenue: 0, cogs: 0, expenses: 0, journals: new Set<number>() };
      const revenue = this.roundMoney(bucket.revenue);
      const cogs = this.roundMoney(bucket.cogs);
      const expenses = this.roundMoney(bucket.expenses);
      return {
        id: center.id,
        name: center.name,
        revenue,
        cogs,
        grossProfit: this.roundMoney(revenue - cogs),
        expenses,
        netProfit: this.roundMoney(revenue - cogs - expenses),
        transactionCount: bucket.journals.size,
      };
    });

    const unassigned = buckets.get(0);
    if (!costCenterId && unassigned && unassigned.journals.size > 0) {
      const revenue = this.roundMoney(unassigned.revenue);
      const cogs = this.roundMoney(unassigned.cogs);
      const expenses = this.roundMoney(unassigned.expenses);
      rows.push({
        id: 0,
        name: "Unassigned",
        revenue,
        cogs,
        grossProfit: this.roundMoney(revenue - cogs),
        expenses,
        netProfit: this.roundMoney(revenue - cogs - expenses),
        transactionCount: unassigned.journals.size,
      });
    }
    return rows;
  }

  async getAPAgingReport(companyId: number, asOfDate: Date = new Date(), originalCurrency?: string): Promise<any[]> {
    const cutoff = throughEndOfDay(new Date(asOfDate));
    const rows = await db.select({
      paidAt:paidAtCutoff("AP",cutoff),
      invoice: supplierInvoices,
      supplier: suppliers
    }).from(supplierInvoices)
      .leftJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .where(and(
        eq(supplierInvoices.companyId, companyId),
        sql`lower(coalesce(${supplierInvoices.status}, '')) not in ('cancelled', 'canceled', 'void', 'voided', 'pending_approval', 'rejected', 'draft')`,
        lte(supplierInvoices.date, cutoff),
      ));
      
    const rateOf = await this.reportRates(companyId);
    const bySupplier = new Map<number, { supplierName: string; amounts: AgingAmounts; total: number }>();

    rows.forEach(r => {
      if (originalCurrency && (r.invoice.currency || "USD").toUpperCase() !== originalCurrency) return;
      const suppId = r.supplier?.id || 0;
      const existing = bySupplier.get(suppId) ?? {
        supplierName: r.supplier?.name || "Unknown Supplier",
        amounts: emptyAgingAmounts(),
        total: 0,
      };

      const dueDate = resolveDueDate(r.invoice.dueDate, r.invoice.date, asOfDate);
      const rate = originalCurrency ? 1 : rateOf(r.invoice.exchangeRate, r.invoice.currency);
      const sign = r.invoice.transactionType === "CreditNote" ? -1 : 1;
      const balance = sign * (Math.round(Math.abs(Number(r.invoice.totalAmount)) * 100 / rate) - Math.round(Number(r.paidAt) * 100 / rate)) / 100;
      if (balance===0) return;
      addToBucket(existing.amounts, daysOverdue(dueDate, asOfDate), balance);
      existing.total = this.roundMoney(existing.total + balance);

      bySupplier.set(suppId, existing);
    });

    return Array.from(bySupplier.entries()).map(([supplierId, v]) => ({
      supplierId,
      supplierName: v.supplierName,
      ...legacyAgingFields(v.amounts),
      total: v.total,
    }));
  }

  async getCreditorAnalysis(companyId: number, supplierId: number, requestedCurrency?: string): Promise<any> {
    const [supplier] = await db.select().from(suppliers).where(and(eq(suppliers.id, supplierId), eq(suppliers.companyId, companyId)));
    if (!supplier) throw new Error("Supplier not found");

    const bills = await db.select().from(supplierInvoices).where(and(
      eq(supplierInvoices.companyId, companyId),
      eq(supplierInvoices.supplierId, supplierId),
      sql`lower(coalesce(${supplierInvoices.status}, '')) not in ('cancelled','canceled','void','voided','draft','pending_approval','rejected')`,
    )).orderBy(asc(supplierInvoices.dueDate));

    const allPayments = await db.select().from(supplierPayments).where(and(
      eq(supplierPayments.supplierId, supplierId),
      eq(supplierPayments.companyId, companyId)
    )).orderBy(desc(supplierPayments.paymentDate));

    const base = baseCurrencyOf(await this.getCompany(companyId));
    const currency = (requestedCurrency || base).toUpperCase();
    const availableCurrencies = Array.from(new Set([base, ...bills.map(b => b.currency || "USD"), ...allPayments.map(p => p.currency || "USD")]));
    const selected = bills.filter(b => (b.currency || "USD").toUpperCase() === currency);
    const unpaidInvoices = selected.filter(b => b.status !== "paid" && Number(b.totalAmount) !== Number(b.paidAmount));
    const pastPayments = allPayments.filter(p => (p.currency || "USD").toUpperCase() === currency);
    const signedVal = (inv: any, raw: number) => (inv.transactionType === "CreditNote" ? -raw : raw);
    const totalPurchases = selected.reduce((sum, inv) => sum + signedVal(inv, Number(inv.totalAmount)), 0);
    const actualPaid = pastPayments.reduce((sum, p) => sum + Number(p.amount), 0);
    const lastPayment = pastPayments.length > 0 ? pastPayments[0].paymentDate : null;

    return {
      supplier, currency, base, availableCurrencies,
      metrics: {
        totalOutstanding: this.roundMoney(unpaidInvoices.reduce((sum, inv) => sum + signedVal(inv, Number(inv.totalAmount) - Number(inv.paidAmount)), 0)),
        totalPurchases: this.roundMoney(totalPurchases),
        actualPaid: this.roundMoney(actualPaid),
        lastPayment,
        invoiceCount: unpaidInvoices.length
      },
      invoices: unpaidInvoices.map(inv => ({
        ...inv,
        daysOverdue: Math.max(0, Math.floor((new Date().getTime() - new Date(inv.dueDate || inv.date).getTime()) / (1000 * 60 * 60 * 24)))
      }))
    };
  }

  // ==========================================
  // FINANCIAL PERIODS
  // ==========================================
  async getFinancialPeriods(companyId: number): Promise<FinancialPeriod[]> {
    return db.select().from(financialPeriods).where(eq(financialPeriods.companyId, companyId)).orderBy(financialPeriods.startDate);
  }

  async createFinancialPeriod(data: InsertFinancialPeriod): Promise<FinancialPeriod> {
    const startDate = new Date(data.startDate);
    const endDate = new Date(data.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      throw new Error("Start date and end date must be valid dates");
    }
    if (startDate > endDate) {
      throw new Error("Start date cannot be after end date");
    }

    const existing = await db
      .select()
      .from(financialPeriods)
      .where(eq(financialPeriods.companyId, data.companyId));

    const overlaps = existing.some((period) => {
      const existingStart = new Date(period.startDate);
      const existingEnd = new Date(period.endDate);
      return startDate <= existingEnd && endDate >= existingStart;
    });
    if (overlaps) {
      throw new Error("Financial period dates overlap an existing period");
    }

    const [period] = await db.insert(financialPeriods).values({
      ...data,
      startDate,
      endDate,
      status: data.status || "OPEN",
    }).returning();
    return period;
  }

  async toggleFinancialPeriod(id: number, status: string, companyId?: number): Promise<FinancialPeriod> {
    const normalizedStatus = String(status || "").toUpperCase();
    if (!["OPEN", "CLOSED", "LOCKED"].includes(normalizedStatus)) {
      throw new Error(`Invalid financial period status: ${status}`);
    }
    const whereClause = companyId != null
      ? and(eq(financialPeriods.id, id), eq(financialPeriods.companyId, companyId))
      : eq(financialPeriods.id, id);
    const [period] = await db.update(financialPeriods).set({ status: normalizedStatus }).where(whereClause).returning();
    return period;
  }

  async runYearEndClose(companyId: number, asOfDate: Date, currentYearEarningsCode: string = "3100", retainedEarningsCode: string = "3110"): Promise<void> {
    if (Number.isNaN(new Date(asOfDate).getTime())) {
      throw new Error("A valid year-end as-of date is required");
    }
    const cutoffDate = throughEndOfDay(new Date(asOfDate));
    return await db.transaction(async (tx) => {
      const periods = await tx.select().from(financialPeriods).where(eq(financialPeriods.companyId, companyId));
      const targetPeriod = periods.find((p: any) =>
        new Date(asOfDate) >= new Date(p.startDate) &&
        new Date(asOfDate) <= throughEndOfDay(new Date(p.endDate))
      );
      if (targetPeriod && (targetPeriod.glLocked || targetPeriod.status === "CLOSED" || targetPeriod.status === "LOCKED")) {
        throw new Error("Cannot run year-end close in a locked or closed period");
      }
      const dateKey = new Date(asOfDate).toISOString().slice(0, 10);

      // 1. Calculate prior balance of Current Year Earnings (3100) before close (in base currency)
      const [currentEarningsBalance] = await tx.select({
        netDebit: sql<number>`sum(case when ${ledgerEntries.type} = 'DEBIT' then coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) else 0 end)`,
        netCredit: sql<number>`sum(case when ${ledgerEntries.type} = 'CREDIT' then coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) else 0 end)`,
      })
      .from(ledgerEntries)
      .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
      .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
      .where(and(
        bookCompany(journalEntries, companyId),
        inArray(journalEntries.status, ["POSTED", "REVERSED"]),
        eq(accounts.code, currentYearEarningsCode),
        lte(journalEntries.entryDate, cutoffDate)
      ));

      const debitVal = Number(currentEarningsBalance?.netDebit || 0);
      const creditVal = Number(currentEarningsBalance?.netCredit || 0);
      const netCYE = this.roundMoney(creditVal - debitVal);

      if (Math.abs(netCYE) >= 0.01) {
        const transferLines: { accountCode: string, type: 'DEBIT' | 'CREDIT', amount: number }[] = [];
        if (netCYE > 0) {
          transferLines.push({ accountCode: currentYearEarningsCode, type: 'DEBIT', amount: netCYE });
          transferLines.push({ accountCode: retainedEarningsCode, type: 'CREDIT', amount: netCYE });
        } else {
          transferLines.push({ accountCode: currentYearEarningsCode, type: 'CREDIT', amount: Math.abs(netCYE) });
          transferLines.push({ accountCode: retainedEarningsCode, type: 'DEBIT', amount: Math.abs(netCYE) });
        }

        await this.postToLedger(companyId, {
          entryDate: asOfDate,
          description: "Prior Year Earnings Transfer to Retained Earnings",
          referenceType: "SYSTEM",
          referenceId: "YEC-TRANSFER",
          postingKey: `year-end-close:${companyId}:${dateKey}:transfer`,
          lines: transferLines
        }, tx);
      }

      // 2. Sweep P&L accounts -> Current Year Earnings (3100) (in base currency, through end of closing day)
      const balances = await tx.select({
        accountId: ledgerEntries.accountId,
        type: accounts.type,
        accountCode: accounts.code,
        accountName: accounts.name,
        netDebit: sql<number>`sum(case when ${ledgerEntries.type} = 'DEBIT' then coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) else 0 end)`,
        netCredit: sql<number>`sum(case when ${ledgerEntries.type} = 'CREDIT' then coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) else 0 end)`,
      })
      .from(ledgerEntries)
      .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
      .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
      .where(and(
        bookCompany(journalEntries, companyId),
        inArray(journalEntries.status, ["POSTED", "REVERSED"]),
        lte(journalEntries.entryDate, cutoffDate),
        inArray(accounts.type, ['REVENUE', 'EXPENSE'])
      ))
      .groupBy(ledgerEntries.accountId, accounts.type, accounts.code, accounts.name);

      const sweepLines: { accountCode: string, type: 'DEBIT' | 'CREDIT', amount: number }[] = [];
      let totalNetProfit = 0; 
      
      for (const bal of balances) {
        const debit = Number(bal.netDebit || 0);
        const credit = Number(bal.netCredit || 0);
        
        if (bal.type === 'REVENUE') {
            const netBalance = this.roundMoney(credit - debit);
            if (netBalance >= 0.01) {
               sweepLines.push({ accountCode: bal.accountCode as string, type: 'DEBIT', amount: netBalance });
               totalNetProfit = this.roundMoney(totalNetProfit + netBalance);
            } else if (netBalance <= -0.01) {
               sweepLines.push({ accountCode: bal.accountCode as string, type: 'CREDIT', amount: Math.abs(netBalance) });
               totalNetProfit = this.roundMoney(totalNetProfit + netBalance);
            }
        } else if (bal.type === 'EXPENSE') {
            const netBalance = this.roundMoney(debit - credit);
            if (netBalance >= 0.01) {
               sweepLines.push({ accountCode: bal.accountCode as string, type: 'CREDIT', amount: netBalance });
               totalNetProfit = this.roundMoney(totalNetProfit - netBalance);
            } else if (netBalance <= -0.01) {
               sweepLines.push({ accountCode: bal.accountCode as string, type: 'DEBIT', amount: Math.abs(netBalance) });
               totalNetProfit = this.roundMoney(totalNetProfit - netBalance);
            }
        }
      }

      if (sweepLines.length > 0) {
        totalNetProfit = this.roundMoney(totalNetProfit);
        if (totalNetProfit >= 0.01) {
            sweepLines.push({ accountCode: currentYearEarningsCode, type: 'CREDIT', amount: totalNetProfit });
        } else if (totalNetProfit <= -0.01) {
            sweepLines.push({ accountCode: currentYearEarningsCode, type: 'DEBIT', amount: Math.abs(totalNetProfit) });
        }

        if (sweepLines.length >= 2) {
          await this.postToLedger(companyId, {
            entryDate: asOfDate,
            description: "Automated Year-End P&L Closing Sweep",
            referenceType: "SYSTEM",
            referenceId: "YEC-SWEEP",
            postingKey: `year-end-close:${companyId}:${dateKey}:sweep`,
            lines: sweepLines
          }, tx);
        }
      }
    });
  }

  // ==========================================
  // BANK RECONCILIATION
  // ==========================================
  async uploadBankStatement(data: InsertBankStatement, lines: InsertBankStatementLine[]): Promise<BankStatement> {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"statement:"+data.companyId+":"+data.accountId},0))`);
      const previous = await tx.select().from(bankStatements).where(and(
        eq(bankStatements.companyId,data.companyId),eq(bankStatements.accountId,data.accountId),
        eq(bankStatements.statementDate,data.statementDate),eq(bankStatements.closingBalance,data.closingBalance)
      ));
      const signature = (rows:any[]) => JSON.stringify(rows.map(row=>JSON.stringify([
        new Date(row.date).toISOString(),Number(row.amount),row.description.trim()
      ])).sort());
      for (const old of previous) {
        if (old.currency !== data.currency) continue;
        const saved = await tx.select().from(bankStatementLines).where(eq(bankStatementLines.statementId,old.id));
        if (signature(saved) === signature(lines)) throw Object.assign(new Error("Statement already imported as #" + old.id),{statusCode:409});
      }
      const [statement] = await tx.insert(bankStatements).values(data).returning();
      if (lines.length > 0) {
        const stmtLines = lines.map(l => ({ ...l, statementId: statement.id }));
        await tx.insert(bankStatementLines).values(stmtLines);
      }
      return statement;
    });
  }

  async getBankStatements(companyId: number, accountId?: number): Promise<BankStatement[]> {
    const filters = [eq(bankStatements.companyId, companyId)];
    if (accountId) filters.push(eq(bankStatements.accountId, accountId));
    return db.select().from(bankStatements).where(and(...filters)).orderBy(desc(bankStatements.statementDate));
  }

  async getBankStatementLines(companyId: number, statementId: number): Promise<BankStatementLine[]> {
    // A statement line has no company column of its own — it belongs to the
    // company that owns the statement. Reading lines by statementId alone hands
    // one tenant another tenant's bank traffic.
    const [statement] = await db.select({ id: bankStatements.id }).from(bankStatements)
      .where(and(eq(bankStatements.id, statementId), eq(bankStatements.companyId, companyId)));
    if (!statement) return [];
    return db.select().from(bankStatementLines).where(eq(bankStatementLines.statementId, statementId)).orderBy(bankStatementLines.date);
  }

  async getUnreconciledLedger(companyId: number, accountId: number): Promise<any[]> {
    return db.select({
      id: ledgerEntries.id,
      date: journalEntries.entryDate,
      description: journalEntries.description,
      amount: ledgerEntries.amount,
      currency: ledgerEntries.currency,
      type: ledgerEntries.type,
      referenceId: journalEntries.referenceId
    })
    .from(ledgerEntries)
    .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
    .where(and(
      bookCompany(journalEntries, companyId),
      eq(journalEntries.status, "POSTED"),
      eq(ledgerEntries.accountId, accountId),
      eq(ledgerEntries.isReconciled, false)
    ))
    .orderBy(journalEntries.entryDate);
  }

  async reconcileBankLine(companyId: number, lineId: number, ledgerEntryId: number, providedTx?: any): Promise<void> {
    const run = async (tx: any) => {
      const lines = await tx
        .select({
          id: bankStatementLines.id,
          accountId: bankStatements.accountId,
          currency: bankStatements.currency,
          amount: bankStatementLines.amount,
          isReconciled: bankStatementLines.isReconciled,
        })
        .from(bankStatementLines)
        .innerJoin(bankStatements, eq(bankStatementLines.statementId, bankStatements.id))
        .where(and(eq(bankStatementLines.id, lineId), eq(bankStatements.companyId, companyId)))
        .limit(1);
      const line = lines[0];
      if (!line) throw new Error("Bank statement line not found for this company");
      if (line.isReconciled) throw new Error("Bank statement line is already reconciled");

      const entries = await tx
        .select({
          id: ledgerEntries.id,
          accountId: ledgerEntries.accountId,
          amount: ledgerEntries.amount,
        currency: ledgerEntries.currency,
          type: ledgerEntries.type,
          isReconciled: ledgerEntries.isReconciled,
          journalStatus: journalEntries.status,
        })
        .from(ledgerEntries)
        .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
        .where(and(eq(ledgerEntries.id, ledgerEntryId), bookCompany(journalEntries, companyId)))
        .limit(1);
      const ledgerEntry = entries[0];
      if (!ledgerEntry) throw new Error("Ledger entry not found for this company");
      // Matching into a ledger line held by a different bank account would mark
      // money as cleared that never passed through the account being reconciled.
      if (Number(line.accountId) !== Number(ledgerEntry.accountId)) {
        throw new Error("That ledger entry belongs to a different bank account than this statement.");
      }

      if (ledgerEntry.isReconciled) throw new Error("Ledger entry is already reconciled");
      if (ledgerEntry.journalStatus !== "POSTED") {
        throw new Error(`Cannot reconcile a ledger entry with journal status '${ledgerEntry.journalStatus}'.`);
      }

      if (!line.currency || line.currency !== ledgerEntry.currency) throw new Error("Confirm the statement currency and match a ledger line in the same currency");
      const lineAmount = Number(line.amount);
      const expectedType = lineAmount >= 0 ? "DEBIT" : "CREDIT";
      if (ledgerEntry.type !== expectedType) {
        throw new Error(`Direction mismatch: bank line expects a ${expectedType} ledger entry, got ${ledgerEntry.type}.`);
      }
      if (Math.round(Math.abs(lineAmount) * 100) !== Math.round(Number(ledgerEntry.amount) * 100)) {
        throw new Error(`Amount mismatch: bank line (${Math.abs(lineAmount).toFixed(2)}) does not match ledger entry (${Number(ledgerEntry.amount).toFixed(2)}).`);
      }

      // 1. Mark line as reconciled atomically (guards against concurrent double-match)
      const updatedLine = await tx.update(bankStatementLines)
        .set({ isReconciled: true, matchedLedgerEntryId: ledgerEntryId })
        .where(and(eq(bankStatementLines.id, lineId), eq(bankStatementLines.isReconciled, false)))
        .returning({ id: bankStatementLines.id });
      if (!updatedLine.length) {
        throw new Error("Bank statement line was already reconciled concurrently");
      }

      // 2. Mark ledger entry as reconciled (scoped through journal_entries.company_id)
      const updatedLedger = await tx.update(ledgerEntries)
        .set({ isReconciled: true })
        .from(journalEntries)
        .where(and(
          eq(ledgerEntries.journalEntryId, journalEntries.id),
          eq(ledgerEntries.id, ledgerEntryId),
          bookCompany(journalEntries, companyId),
          eq(ledgerEntries.isReconciled, false),
        ))
        .returning({ id: ledgerEntries.id });
      if (!updatedLedger.length) {
        throw new Error("Ledger entry was already reconciled concurrently");
      }
    };
    if (providedTx) return await run(providedTx);
    await db.transaction(run);
  }

  async autoReconcile(companyId: number, statementId: number): Promise<number> {
    return await db.transaction(async (tx) => {
      const [statement] = await tx.select().from(bankStatements)
        .where(and(eq(bankStatements.id, statementId), eq(bankStatements.companyId, companyId)))
        .for("update");
      if (!statement) throw new Error("Bank statement not found for this company");

      if (!statement.currency) throw new Error("Confirm the legacy statement currency before auto-matching");
      const lines = await tx.select().from(bankStatementLines)
        .where(eq(bankStatementLines.statementId, statementId))
        .orderBy(bankStatementLines.date);
      if (!lines.length) return 0;

      const unreconciledLedger = await tx.select({
        id: ledgerEntries.id,
        date: journalEntries.entryDate,
        description: journalEntries.description,
        amount: ledgerEntries.amount,
        currency: ledgerEntries.currency,
        type: ledgerEntries.type,
        referenceId: journalEntries.referenceId,
      })
        .from(ledgerEntries)
        .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
        .where(and(
          bookCompany(journalEntries, statement.companyId),
          eq(journalEntries.status, "POSTED"),
          eq(ledgerEntries.accountId, statement.accountId),
          eq(ledgerEntries.currency, statement.currency),
          eq(ledgerEntries.isReconciled, false),
        ))
        .orderBy(journalEntries.entryDate);

      let matchedCount = 0;
      const availableLedger = new Set(unreconciledLedger.map((l) => l.id));
      const msInDay = 24 * 60 * 60 * 1000;

      for (const line of lines) {
        if (line.isReconciled) continue;

        const lineDate = new Date(line.date);
        const lineAmt = Number(line.amount);
        const expectedType = lineAmt >= 0 ? "DEBIT" : "CREDIT";
        const absAmt = Math.abs(lineAmt);

        const match = unreconciledLedger.find((le) => {
          if (!availableLedger.has(le.id)) return false;
          const leDate = new Date(le.date);
          const dayDiff = Math.abs(lineDate.getTime() - leDate.getTime()) / msInDay;
          return Math.abs(Number(le.amount) - absAmt) <= 0.005 && le.type === expectedType && dayDiff <= 2;
        });

        if (match) {
          await this.reconcileBankLine(companyId, line.id, match.id, tx);
          availableLedger.delete(match.id);
          matchedCount++;
        }
      }

      return matchedCount;
    });
  }

  // ==========================================
  // FIXED ASSETS & DEPRECIATION
  // ==========================================
  async getFixedAssets(companyId: number): Promise<FixedAsset[]> {
    return db.select().from(fixedAssets).where(eq(fixedAssets.companyId, companyId)).orderBy(fixedAssets.name);
  }

  async getDepreciationRuns(companyId: number): Promise<any[]> {
    return db.select({
      id: depreciationRuns.id,
      companyId: depreciationRuns.companyId,
      assetId: depreciationRuns.assetId,
      journalEntryId: depreciationRuns.journalEntryId,
      date: depreciationRuns.date,
      amount: depreciationRuns.amount,
      notes: depreciationRuns.notes,
      createdAt: depreciationRuns.createdAt,
      assetName: fixedAssets.name,
      assetSerialNumber: fixedAssets.serialNumber
    })
    .from(depreciationRuns)
    .innerJoin(fixedAssets, eq(depreciationRuns.assetId, fixedAssets.id))
    .where(eq(depreciationRuns.companyId, companyId))
    .orderBy(desc(depreciationRuns.date));
  }

  async createFixedAsset(data: InsertFixedAsset, fundingId: number, userId: string, requestId: string): Promise<FixedAsset> {
    return db.transaction(async tx => {
      const companyId = data.companyId;
      const postingKey = "ASSET_ACQUISITION:" + requestId;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${companyId + ":" + postingKey}))`);
      const [prior] = await tx.select({ id: journalEntries.id }).from(journalEntries)
        .where(and(eq(journalEntries.companyId, companyId), eq(journalEntries.postingKey, postingKey)));
      if (prior) throw new Error("Acquisition already posted. Refresh the asset register.");
      const mappings = await tx.select().from(accounts).where(and(eq(accounts.companyId, companyId),
        inArray(accounts.id, [data.assetAccountId, data.depreciationExpenseAccountId,
          data.accumulatedDepreciationAccountId, fundingId]))).for("share");
      const lines = acquisitionLines(data, fundingId, mappings);
      const [owner] = await tx.select({ currency: companies.currency, country: companies.country, fiscalProvider: companies.fiscalProvider })
        .from(companies).where(eq(companies.id, companyId));
      const [asset] = await tx.insert(fixedAssets).values({
        ...data, netBookValue: data.purchasePrice, accumulatedDepreciation: "0.00",
      }).returning();
      await this.postToLedger(companyId, {
        entryDate: asset.purchaseDate, branchId: asset.branchId, createdBy: userId,
        currency: baseCurrencyOf(owner), description: "Fixed asset acquisition: " + asset.name, postingKey,
        referenceType: "ASSET_ACQUISITION", referenceId: String(asset.id), lines,
      }, tx);
      return asset;
    });
  }

  async runDepreciation(companyId: number, asOfDate: Date, userId: string): Promise<{ success: boolean; depreciatedCount: number; amount: number }> {
    // 1. Fetch active assets
    const activeAssets = await db.select().from(fixedAssets)
      .where(and(
        eq(fixedAssets.companyId, companyId),
        eq(fixedAssets.status, 'ACTIVE')
      ));
      
    let depreciatedCount = 0;
    let totalDepreciation = 0;
    
    for (const asset of activeAssets) {
      if (Number(asset.netBookValue) <= Number(asset.salvageValue)) {
        continue; // Fully depreciated
      }

      // Calculate days to depreciate
      const lastDepDateStr = asset.lastDepreciationDate || asset.purchaseDate;
      const lastDepDate = new Date(lastDepDateStr);
      
      // If last dep date is after or equal to asOfDate, skip
      if (lastDepDate >= asOfDate) continue;

      const msInDay = 1000 * 60 * 60 * 24;
      const daysElapsed = Math.floor((asOfDate.getTime() - lastDepDate.getTime()) / msInDay);
      if (daysElapsed <= 0) continue;

      let deprAmount = 0;
      const usefulLife = Number(asset.usefulLifeYears);
      if (!Number.isFinite(usefulLife) || usefulLife <= 0) {
        continue;
      }
      const dateKey = asOfDate.toISOString().slice(0, 10);

      // Lock the asset row inside a transaction and compute/post atomically so
      // concurrent depreciation runs cannot double-depreciate the same asset.
      const postedAmount = await db.transaction(async (tx) => {
        const [lockedAsset] = await tx.select().from(fixedAssets)
          .where(and(eq(fixedAssets.id, asset.id), eq(fixedAssets.companyId, companyId)))
          .for("update");
        if (!lockedAsset || lockedAsset.status !== "ACTIVE") return 0;

        const lockedLastDate = lockedAsset.lastDepreciationDate
          ? new Date(lockedAsset.lastDepreciationDate)
          : new Date(lockedAsset.purchaseDate);
        if (lockedLastDate >= asOfDate) return 0;

        const lockedDays = Math.floor((asOfDate.getTime() - lockedLastDate.getTime()) / (1000 * 60 * 60 * 24));
        if (lockedDays <= 0) return 0;

        const currentNbv = Number(lockedAsset.netBookValue);
        const salvage = Number(lockedAsset.salvageValue);
        if (currentNbv <= salvage) return 0;

        if (lockedAsset.depreciationMethod === "STRAIGHT_LINE") {
          const depreciableBase = Number(lockedAsset.purchasePrice) - salvage;
          const annualDepr = depreciableBase / usefulLife;
          const dailyDepr = annualDepr / 365.25;
          deprAmount = dailyDepr * lockedDays;
        } else if (lockedAsset.depreciationMethod === "DECLINING_BALANCE") {
          const rate = (1 / usefulLife) * 2;
          const annualDepr = currentNbv * rate;
          const dailyDepr = annualDepr / 365.25;
          deprAmount = dailyDepr * lockedDays;
        }

        if (currentNbv - deprAmount < salvage) {
          deprAmount = currentNbv - salvage;
        }
        deprAmount = this.roundMoney(deprAmount);
        if (deprAmount < 0.01) return 0;

        const postingKey = `depreciation:${companyId}:${lockedAsset.id}:${dateKey}`;
        const existingRun = await tx.select({ id: journalEntries.id })
          .from(journalEntries)
          .where(and(eq(journalEntries.companyId, companyId), eq(journalEntries.postingKey, postingKey)))
          .limit(1);
        if (existingRun.length > 0) return 0;

        // Post Journal Entry with explicit DEPRECIATION referenceType so Accumulated
        // Depreciation control account (1506) accepts the system posting.
        const entry = await this.postToLedger(companyId, {
          referenceType: "DEPRECIATION",
          referenceId: String(lockedAsset.id),
          reference: `DEPR-${lockedAsset.id}-${dateKey}`,
          postingKey,
          date: asOfDate.toISOString(),
          description: `Depreciation for ${lockedAsset.name}`,
          branchId: lockedAsset.branchId ?? undefined,
          lines: [
            { accountId: lockedAsset.depreciationExpenseAccountId, debit: deprAmount, credit: 0 },
            { accountId: lockedAsset.accumulatedDepreciationAccountId, debit: 0, credit: deprAmount },
          ],
          createdBy: userId,
        }, tx);

        const nextAccum = this.roundMoney(Number(lockedAsset.accumulatedDepreciation) + deprAmount);
        const nextNbv = this.roundMoney(currentNbv - deprAmount);

        await tx.update(fixedAssets)
          .set({
            accumulatedDepreciation: nextAccum.toFixed(2),
            netBookValue: nextNbv.toFixed(2),
            lastDepreciationDate: asOfDate,
          })
          .where(and(eq(fixedAssets.id, lockedAsset.id), eq(fixedAssets.companyId, companyId)));

        await tx.insert(depreciationRuns).values({
          companyId,
          assetId: lockedAsset.id,
          journalEntryId: entry.id,
          date: asOfDate,
          amount: deprAmount.toFixed(2),
          notes: `System generated depreciation for ${lockedDays} days.`,
        });

        return deprAmount;
      });

      if (postedAmount > 0) {
        totalDepreciation = this.roundMoney(totalDepreciation + postedAmount);
        depreciatedCount++;
      }
    }

    return {
      success: true,
      depreciatedCount,
      amount: totalDepreciation
    };
  }

  async addCompanyUser(userId: string, companyId: number, role: string): Promise<void> {
    await db.insert(companyUsers).values({
      userId,
      companyId,
      role
    });
  }

  async removeCompanyUser(userId: string, companyId: number): Promise<void> {
    await db.delete(companyUsers)
      .where(and(
        eq(companyUsers.userId, userId),
        eq(companyUsers.companyId, companyId)
      ));
  }

  // Reporting Implementations
  async getReportSummary(companyId: number, startDate: Date, endDate: Date): Promise<any> {
    const revenueResult = await db
      .select({
        total: sql<number>`sum(round((case when ${invoices.transactionType} = 'CreditNote' then -abs(${invoices.total}) else ${invoices.total} end) / nullif(${invoices.exchangeRate}, 0), 2))`,
        count: count(invoices.id)
      })
      .from(invoices)
      .where(and(
        bookCompany(invoices, companyId),
        gte(invoices.issueDate, startDate),
        lte(invoices.issueDate, endDate),
        ne(invoices.status, 'cancelled'),
        sql`lower(${invoices.status}) not in ('draft','void','voided','quote','rejected','pending_approval','canceled')`
      ));

    const pendingResult = await db
      .select({
        total: sql<number>`sum(round((case when ${invoices.transactionType} = 'CreditNote' then -abs(${invoices.total}) else ${invoices.total} end) / nullif(${invoices.exchangeRate}, 0), 2))`
      })
      .from(invoices)
      .where(and(
        bookCompany(invoices, companyId),
        eq(invoices.status, 'pending'),
        gte(invoices.issueDate, startDate),
        lte(invoices.issueDate, endDate)
      ));

    const customersResult = await db
      .select({
        count: count(customers.id)
      })
      .from(customers)
      .where(eq(customers.companyId, companyId));

    return {
      currency: baseCurrencyOf(await this.getCompany(companyId)),
      totalRevenue: Number(revenueResult[0]?.total || 0),
      invoicesCount: Number(revenueResult[0]?.count || 0),
      pendingAmount: Number(pendingResult[0]?.total || 0),
      customersCount: Number(customersResult[0]?.count || 0)
    };
  }

  async getRevenueChart(companyId: number, startDate: Date, endDate: Date, branchId?: number): Promise<{ name: string; total: number; byCurrency: Record<string, number> }[]> {
    const result = await db
      .select({
        date: sql`date_trunc('day', ${invoices.issueDate})`,
        total: invoices.total,
        exchangeRate: invoices.exchangeRate,
        currency: invoices.currency,
        transactionType: invoices.transactionType,
      })
      .from(invoices)
      .where(and(
        bookCompany(invoices, companyId),
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, startDate),
        lte(invoices.issueDate, endDate),
        ne(invoices.status, 'cancelled'),
        sql`lower(${invoices.status}) not in ('draft','void','voided','quote','rejected','pending_approval','canceled')`
      ))
      .orderBy(sql`date_trunc('day', ${invoices.issueDate})`);

    const rateOf = await this.reportRates(companyId);
    const baseTotals = new Map<string, number>();
    const dailyTotals = new Map<string, Record<string, number>>();
    for (const row of result) {
      const key = format(new Date(row.date as string), startDate.getFullYear() === endDate.getFullYear() ? 'MMM dd' : 'MMM dd yyyy');
      const currency = row.currency || "USD";
      const totals = dailyTotals.get(key) || {};
      const sign = row.transactionType === "CreditNote" ? -1 : 1;
      totals[currency] = (totals[currency] || 0) + sign * Math.abs(Number(row.total || 0));
      const rate = rateOf(row.exchangeRate, row.currency);
      baseTotals.set(key, (baseTotals.get(key) || 0) + sign * Math.round(Math.abs(Number(row.total)) * 100 / rate));
      dailyTotals.set(key, totals);
    }

    return Array.from(dailyTotals.entries()).map(([name, byCurrency]) => ({
      name,
      total: (baseTotals.get(name) || 0) / 100,
      byCurrency: Object.fromEntries(
        Object.entries(byCurrency).map(([currency, amount]) => [currency, Math.round(amount * 100) / 100])
      )
    }));
  }

  async getSalesByPaymentMethod(companyId: number, startDate: Date, endDate: Date, branchId?: number): Promise<{ method: string; total: number; count: number; byCurrency: Record<string, number> }[]> {
    const result = await db
      .select({
        method: invoices.paymentMethod,
        total: invoices.total,
        exchangeRate: invoices.exchangeRate,
        currency: invoices.currency,
        transactionType: invoices.transactionType,
      })
      .from(invoices)
      .where(and(
        bookCompany(invoices, companyId),
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, startDate),
        lte(invoices.issueDate, endDate),
        ne(invoices.status, 'cancelled'),
        sql`lower(${invoices.status}) not in ('draft','void','voided','quote','rejected','pending_approval','canceled')`
      ));

    const rateOf = await this.reportRates(companyId);
    const byMethod = new Map<string, { method: string; total: number; count: number; byCurrency: Record<string, number> }>();
    for (const row of result) {
      const method = row.method || "CASH";
      const currency = row.currency || "USD";
      const existing = byMethod.get(method) || { method, total: 0, count: 0, byCurrency: {} };
      const sign = row.transactionType === "CreditNote" ? -1 : 1;
      const amount = sign * Math.abs(Number(row.total || 0));
      const rate = rateOf(row.exchangeRate, row.currency);
      existing.total += sign * Math.round(Math.abs(amount) * 100 / rate) / 100;
      existing.byCurrency[currency] = (existing.byCurrency[currency] || 0) + amount;
      existing.count += 1;
      byMethod.set(method, existing);
    }

    return Array.from(byMethod.values()).map(row => ({
      ...row,
      total: Math.round(row.total * 100) / 100,
      byCurrency: Object.fromEntries(
        Object.entries(row.byCurrency).map(([currency, amount]) => [currency, Math.round(amount * 100) / 100])
      )
    }));
  }

  async getSalesReport(companyId: number, startDate: Date, endDate: Date, cashierId?: string, ownerGroup?: string): Promise<any[]> {
    const filters = [
      bookCompany(invoices, companyId),
      gte(invoices.issueDate, startDate),
      lte(invoices.issueDate, endDate),
      ne(invoices.status, 'cancelled'),
      ne(invoices.status, 'draft'),
      ne(invoices.status, 'quote')
    ];

    if (cashierId && cashierId !== 'all') {
      filters.push(eq(invoices.createdBy, cashierId));
    }

    const ownerGroups = parseOwnerGroups(ownerGroup).map((group) => group.toLowerCase());

    // One row per invoice. Repeating the whole invoice for every one of its lines made this
    // report use many times the memory for a busy company.
    const [invoiceRows, segmentRows] = await Promise.all([
      db.select({
        invoice: invoices,
        customerName: customers.name,
        cashierName: users.name,
        cashierUsername: users.username,
        cashierEmail: users.email,
      })
        .from(invoices)
        .leftJoin(customers, eq(invoices.customerId, customers.id))
        .leftJoin(users, eq(invoices.createdBy, users.id))
        .where(and(...filters))
        .orderBy(desc(invoices.createdAt)),
      db.select({
        invoiceId: invoiceItems.invoiceId,
        ownerGroup: products.ownerGroup,
        lineTotal: sql<string>`sum(${invoiceItems.lineTotal})`,
      })
        .from(invoiceItems)
        .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
        .leftJoin(products, eq(invoiceItems.productId, products.id))
        .where(and(...filters))
        .groupBy(invoiceItems.invoiceId, products.ownerGroup)
        .orderBy(sql`min(${invoiceItems.id})`),
    ]);

    const byInvoice = new Map(invoiceRows.map((row) => [row.invoice.id, {
      ...row,
      segments: new Map<string, { costCenter: string; lineTotal: number }>(),
      invoiceLineTotal: 0,
    }]));
    for (const row of segmentRows) {
      const entry = byInvoice.get(row.invoiceId);
      if (!entry) continue;
      const costCenter = (row.ownerGroup || "Unassigned").trim() || "Unassigned";
      const key = costCenter.toLowerCase();
      const segment = entry.segments.get(key) ?? { costCenter, lineTotal: 0 };
      segment.lineTotal += Number(row.lineTotal || 0);
      entry.segments.set(key, segment);
      entry.invoiceLineTotal += Number(row.lineTotal || 0);
    }

    const reportRows: any[] = [];
    for (const entry of byInvoice.values()) {
      const segments = entry.segments.size > 0
        ? Array.from(entry.segments.values())
        : [{ costCenter: "Unassigned", lineTotal: Number(entry.invoice.total || 0) }];

      const allocated = segments.map((segment) => {
        const allocationBase = entry.invoiceLineTotal > 0 ? entry.invoiceLineTotal : Number(entry.invoice.total || 0);
        const share = allocationBase > 0 ? segment.lineTotal / allocationBase : 1 / segments.length;
        return {
          segment,
          total: Number(entry.invoice.total || 0) * share,
          subtotal: Number(entry.invoice.subtotal || 0) * share,
          taxAmount: Number(entry.invoice.taxAmount || 0) * share,
          discountAmount: Number(entry.invoice.discountAmount || 0) * share,
        };
      });

      if (allocated.length > 1) {
        const last = allocated[allocated.length - 1];
        const sumBeforeLast = allocated.slice(0, -1).reduce((sum, row) => ({
          total: sum.total + Number(row.total.toFixed(2)),
          subtotal: sum.subtotal + Number(row.subtotal.toFixed(2)),
          taxAmount: sum.taxAmount + Number(row.taxAmount.toFixed(2)),
          discountAmount: sum.discountAmount + Number(row.discountAmount.toFixed(2)),
        }), { total: 0, subtotal: 0, taxAmount: 0, discountAmount: 0 });
        last.total = Number(entry.invoice.total || 0) - sumBeforeLast.total;
        last.subtotal = Number(entry.invoice.subtotal || 0) - sumBeforeLast.subtotal;
        last.taxAmount = Number(entry.invoice.taxAmount || 0) - sumBeforeLast.taxAmount;
        last.discountAmount = Number(entry.invoice.discountAmount || 0) - sumBeforeLast.discountAmount;
      }

      for (const allocation of allocated) {
        const segment = allocation.segment;
        const costCenterKey = segment.costCenter.toLowerCase();
        if (ownerGroups.length > 0 && !ownerGroups.includes(costCenterKey)) continue;

        reportRows.push({
          ...entry.invoice,
          id: `${entry.invoice.id}:${costCenterKey}`,
          invoiceId: entry.invoice.id,
          costCenter: segment.costCenter,
          costCenterLineTotal: segment.lineTotal.toFixed(2),
          total: (entry.invoice.transactionType === "CreditNote" ? -Math.abs(allocation.total) : allocation.total).toFixed(2),
          subtotal: (entry.invoice.transactionType === "CreditNote" ? -Math.abs(allocation.subtotal) : allocation.subtotal).toFixed(2),
          taxAmount: (entry.invoice.transactionType === "CreditNote" ? -Math.abs(allocation.taxAmount) : allocation.taxAmount).toFixed(2),
          discountAmount: allocation.discountAmount.toFixed(2),
          customerName: entry.customerName,
          cashierName: entry.cashierName || entry.cashierUsername || entry.cashierEmail?.split("@")[0] || "System"
        });
      }
    }

    return reportRows.sort((a, b) => new Date(b.createdAt || b.issueDate).getTime() - new Date(a.createdAt || a.issueDate).getTime());
  }


  // Reporting Implementations
  async getSalesByCategory(companyId: number, startDate: Date, endDate: Date): Promise<{ category: string; totalSales: number; count: number; byCurrency: Record<string, number> }[]> {
    const result = await db
      .select({
        category: products.category,
        lineTotal: invoiceItems.lineTotal,
        currency: invoices.currency,
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .innerJoin(products, eq(invoiceItems.productId, products.id))
      .where(and(
        bookCompany(invoices, companyId),
        gte(invoices.issueDate, startDate),
        lte(invoices.issueDate, endDate),
        ne(invoices.status, 'cancelled'),
        ne(invoices.status, 'draft')
      ));

    const byCategory = new Map<string, { category: string; totalSales: number; count: number; byCurrency: Record<string, number> }>();
    for (const row of result) {
      const category = row.category || "Uncategorized";
      const currency = row.currency || "USD";
      const existing = byCategory.get(category) || { category, totalSales: 0, count: 0, byCurrency: {} };
      const amount = Number(row.lineTotal || 0);
      existing.totalSales += amount;
      existing.byCurrency[currency] = (existing.byCurrency[currency] || 0) + amount;
      existing.count += 1;
      byCategory.set(category, existing);
    }

    return Array.from(byCategory.values())
      .map(row => ({
        ...row,
        totalSales: Math.round(row.totalSales * 100) / 100,
        byCurrency: Object.fromEntries(
          Object.entries(row.byCurrency).map(([currency, amount]) => [currency, Math.round(amount * 100) / 100])
        )
      }))
      .sort((a, b) => b.totalSales - a.totalSales);
  }

  async getSalesByUser(companyId: number, startDate: Date, endDate: Date): Promise<{ userId: string; userName: string; totalSales: number; count: number; byCurrency: Record<string, number> }[]> {
    const rows = await db
      .select({
        createdBy: invoices.createdBy,
        shiftId: invoices.shiftId,
        total: invoices.total,
        currency: invoices.currency,
        directName: users.name,
        directUsername: users.username,
        directEmail: users.email
      })
      .from(invoices)
      .leftJoin(users, eq(invoices.createdBy, users.id))
      .where(and(
        bookCompany(invoices, companyId),
        gte(invoices.issueDate, startDate),
        lte(invoices.issueDate, endDate),
        ne(invoices.status, 'cancelled'),
        ne(invoices.status, 'draft')
      ));

    const unresolvedShiftIds = Array.from(
      new Set(
        rows
          .filter((r) => !r.directName && !r.directUsername && !r.directEmail && r.shiftId)
          .map((r) => Number(r.shiftId))
      )
    );

    const shiftCashierMap = new Map<number, { userId: string | null; name: string | null; username: string | null; email: string | null }>();
    if (unresolvedShiftIds.length > 0) {
      const shiftRows = await db
        .select({
          shiftId: posShifts.id,
          userId: posShifts.userId,
          name: users.name,
          username: users.username,
          email: users.email
        })
        .from(posShifts)
        .leftJoin(users, eq(posShifts.userId, users.id))
        .where(inArray(posShifts.id, unresolvedShiftIds));

      shiftRows.forEach((r) => {
        shiftCashierMap.set(r.shiftId, {
          userId: r.userId ?? null,
          name: r.name ?? null,
          username: r.username ?? null,
          email: r.email ?? null
        });
      });
    }

    const byCashier = new Map<string, { userId: string; userName: string; totalSales: number; count: number; byCurrency: Record<string, number> }>();
    for (const row of rows) {
      const shiftCashier = row.shiftId ? shiftCashierMap.get(Number(row.shiftId)) : undefined;
      const resolvedUserId = row.createdBy || shiftCashier?.userId || "system";
      const resolvedUserName =
        row.directName ||
        row.directUsername ||
        row.directEmail?.split("@")[0] ||
        shiftCashier?.name ||
        shiftCashier?.username ||
        shiftCashier?.email?.split("@")[0] ||
        "System";

      const existing = byCashier.get(resolvedUserId) || {
        userId: resolvedUserId,
        userName: resolvedUserName,
        totalSales: 0,
        count: 0,
        byCurrency: {}
      };
      const currency = row.currency || "USD";
      const amount = Number(row.total || 0);
      existing.totalSales += amount;
      existing.byCurrency[currency] = (existing.byCurrency[currency] || 0) + amount;
      existing.count += 1;
      byCashier.set(resolvedUserId, existing);
    }

    return Array.from(byCashier.values())
      .map(row => ({
        ...row,
        totalSales: Math.round(row.totalSales * 100) / 100,
        byCurrency: Object.fromEntries(
          Object.entries(row.byCurrency).map(([currency, amount]) => [currency, Math.round(amount * 100) / 100])
        )
      }))
      .sort((a, b) => b.totalSales - a.totalSales);
  }

  async getProductPerformance(companyId: number, startDate: Date, endDate: Date, isPosOnly?: boolean): Promise<{ productId: number; productName: string; quantity: number; revenue: number }[]> {
    const conditions = [
      bookCompany(invoices, companyId),
      gte(invoices.issueDate, startDate),
      lte(invoices.issueDate, endDate),
      ne(invoices.status, 'cancelled'),
      ne(invoices.status, 'draft')
    ];

    if (isPosOnly) {
      // isPosOnly is ignored now as requested to show all sales
    }

    const result = await db
      .select({
        productId: products.id,
        productName: products.name,
        quantity: sql<number>`sum(${invoiceItems.quantity})`,
        revenue: sql<number>`sum(${invoiceItems.lineTotal})`
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .innerJoin(products, eq(invoiceItems.productId, products.id))
      .where(and(...conditions))
      .groupBy(products.id, products.name)
      .orderBy(desc(sql`sum(${invoiceItems.lineTotal})`));

    return result.map(r => ({
      productId: r.productId,
      productName: r.productName,
      quantity: Number(r.quantity || 0),
      revenue: Number(r.revenue || 0)
    }));
  }

  async getPosSales(
    companyId: number,
    startDate: Date,
    endDate: Date,
    cashierId?: string,
    paymentMethod?: string,
    status?: string,
    search?: string,
    branchId?: number,
    ownerGroup?: string
  ): Promise<any[]> {
    const conditions = [
      bookCompany(invoices, companyId),
      eq(invoices.isPos, true),
      ne(invoices.status, "draft"), // open table tickets are not sales yet
      gte(invoices.issueDate, startDate),
      lte(invoices.issueDate, endDate)
    ] as any[];

    if (branchId) {
      conditions.push(eq(invoices.branchId, branchId));
    }

    if (cashierId && cashierId !== 'all') {
      conditions.push(eq(invoices.createdBy, cashierId));
    }

    if (status && status !== 'all') {
      if (status === 'fiscalized') {
        conditions.push(eq(invoices.syncedWithFdms, true));
      } else if (status === 'pending') {
        conditions.push(eq(invoices.syncedWithFdms, false));
      } else {
        conditions.push(eq(invoices.status, status));
      }
    }

    if (search) {
      conditions.push(or(
        ilike(invoices.invoiceNumber, `%${search}%`),
        ilike(customers.name, `%${search}%`)
      ) as any);
    }

    const ownerGroups = parseOwnerGroups(ownerGroup);
    if (ownerGroups.length > 0) {
      const normalizedOwnerGroups = ownerGroups.map((g) => g.toLowerCase());
      const ownerGroupPredicate = ownerGroups.length === 1
        ? sql`lower(coalesce(p.owner_group, '')) = ${normalizedOwnerGroups[0]}`
        : sql`lower(coalesce(p.owner_group, '')) in (${sql.join(normalizedOwnerGroups.map((g) => sql`${g}`), sql`, `)})`;
      conditions.push(
        sql`exists (
          select 1
          from ${invoiceItems} ii
          inner join ${products} p on p.id = ii.product_id
          where ii.invoice_id = ${invoices.id}
            and ${ownerGroupPredicate}
        )`
      );
    }

    const query = db
      .select({
        invoice: invoices,
        cashierName: users.name,
        cashierUsername: users.username,
        cashierEmail: users.email,
        customerName: customers.name
      })
      .from(invoices)
      .leftJoin(users, eq(invoices.createdBy, users.id))
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .where(and(...conditions))
      .orderBy(desc(invoices.createdAt));

    const results = await query;
    const unresolvedShiftIds = Array.from(
      new Set(
        results
          .filter((r) => !r.cashierName && !r.cashierUsername && !r.cashierEmail && r.invoice.shiftId)
          .map((r) => Number(r.invoice.shiftId))
      )
    );

    const shiftCashierMap = new Map<number, { name: string | null; username: string | null; email: string | null }>();
    if (unresolvedShiftIds.length > 0) {
      const shiftRows = await db
        .select({
          shiftId: posShifts.id,
          name: users.name,
          username: users.username,
          email: users.email
        })
        .from(posShifts)
        .leftJoin(users, eq(posShifts.userId, users.id))
        .where(inArray(posShifts.id, unresolvedShiftIds));

      shiftRows.forEach((r) => {
        shiftCashierMap.set(r.shiftId, {
          name: r.name ?? null,
          username: r.username ?? null,
          email: r.email ?? null
        });
      });
    }

    return results.map(r => ({
      ...r.invoice,
      cashierName:
        r.cashierName ||
        r.cashierUsername ||
        r.cashierEmail?.split("@")[0] ||
        shiftCashierMap.get(Number(r.invoice.shiftId || 0))?.name ||
        shiftCashierMap.get(Number(r.invoice.shiftId || 0))?.username ||
        shiftCashierMap.get(Number(r.invoice.shiftId || 0))?.email?.split("@")[0] ||
        "System",
      customerName: r.customerName
    }));
  }

  // Product Categories Implementation
  async getProductCategories(companyId: number): Promise<ProductCategory[]> {
    return await db.select().from(productCategories).where(
      and(
        eq(productCategories.companyId, companyId),
        eq(productCategories.isActive, true)
      )
    ).orderBy(productCategories.name);
  }

  async createProductCategory(data: InsertProductCategory & { companyId: number }): Promise<ProductCategory> {
    const [category] = await db.insert(productCategories).values(data).returning();
    return category;
  }

  async deleteProductCategory(id: number, companyId: number): Promise<void> {
    await db.delete(productCategories).where(and(eq(productCategories.id, id), eq(productCategories.companyId, companyId)));
  }

  async clearTestInvoices(companyId: number): Promise<number> {
    return await db.transaction(async (tx) => {
      // 1. Identify IDs of invoices to be deleted
      // We look for qrCodeData containing 'fdmstest.zimra.co.zw'
      const invoicesToDelete = await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(
          and(
            eq(invoices.companyId, companyId),
            ilike(invoices.qrCodeData, '%fdmstest.zimra.co.zw%')
          )
        );

      if (invoicesToDelete.length === 0) return 0;

      const ids = invoicesToDelete.map(inv => inv.id);

      // 2. Delete from related tables
      await tx.delete(invoiceItems).where(sql`${invoiceItems.invoiceId} IN (${sql.join(ids, sql`, `)})`);
      await tx.delete(validationErrors).where(sql`${validationErrors.invoiceId} IN (${sql.join(ids, sql`, `)})`);
      await tx.delete(payments).where(sql`${payments.invoiceId} IN (${sql.join(ids, sql`, `)})`);
      await tx.delete(zimraLogs).where(sql`${zimraLogs.invoiceId} IN (${sql.join(ids, sql`, `)})`);

      // 3. Nullify self-references (related_invoice_id)
      await tx
        .update(invoices)
        .set({ relatedInvoiceId: null })
        .where(sql`${invoices.relatedInvoiceId} IN (${sql.join(ids, sql`, `)})`);

      // 4. Delete the invoices
      const result = await tx
        .delete(invoices)
        .where(sql`${invoices.id} IN (${sql.join(ids, sql`, `)})`)
        .returning({ id: invoices.id });

      return result.length;
    });
  }

  // Suppliers
  async getSuppliers(companyId: number): Promise<(Supplier & { balance?: number })[]> {
    const results = await db.select({
      supplier: suppliers,
      balance: sql<number>`COALESCE(SUM(
        CASE 
          WHEN lower(coalesce(${supplierInvoices.status}, '')) NOT IN ('cancelled', 'void', 'draft')
          THEN (
            CASE WHEN ${supplierInvoices.transactionType} = 'CreditNote' THEN -1 ELSE 1 END
          ) * (${supplierInvoices.totalAmount} - ${supplierInvoices.paidAmount}) / NULLIF(COALESCE(${supplierInvoices.exchangeRate}, 1), 0)
          ELSE 0 
        END
      ), 0)`
    })
    .from(suppliers)
    .leftJoin(supplierInvoices, eq(suppliers.id, supplierInvoices.supplierId))
    .where(
      and(
        eq(suppliers.companyId, companyId),
        eq(suppliers.isActive, true)
      )
    )
    .groupBy(
      suppliers.id,
      suppliers.companyId,
      suppliers.name,
      suppliers.contactPerson,
      suppliers.email,
      suppliers.phone,
      suppliers.address,
      suppliers.tin,
      suppliers.vatNumber,
      suppliers.withholdingTaxType,
      suppliers.withholdingTaxRate,
      suppliers.creditLimit,
      suppliers.creditDays,
      suppliers.isActive,
      suppliers.openingBalance,
      suppliers.createdAt
    )
    .orderBy(suppliers.name);

    return results.map(r => ({
      ...r.supplier,
      balance: Number(r.balance)
    }));
  }

  async getSupplier(id: number): Promise<Supplier | undefined> {
    const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, id));
    return supplier;
  }

  async createSupplier(data: InsertSupplier & { companyId: number }, actor?:string): Promise<Supplier> {
    if (!data.name?.trim()) throw new Error("Supplier name is required");
    data.name = data.name.trim();
    return db.transaction(async tx=>{
      const [supplier] = await tx.insert(suppliers).values(data).returning();
      if(actor) await tx.insert(auditLogs).values({companyId:supplier.companyId,userId:actor,action:"SUPPLIER_CREATED",
        entityType:"supplier",entityId:String(supplier.id),details:{name:supplier.name}});
      return supplier;
    });
  }

  async updateSupplier(id: number, data: Partial<InsertSupplier>, actor?:string): Promise<Supplier | undefined> {
    return db.transaction(async tx=>{
      const [before]=await tx.select().from(suppliers).where(eq(suppliers.id,id)).for("update");
      if(!before) throw new Error("Supplier no longer exists");
      const [updated] = await tx.update(suppliers).set(data).where(eq(suppliers.id, id)).returning();
      if(actor) await tx.insert(auditLogs).values({companyId:updated.companyId,userId:actor,action:"SUPPLIER_CHANGED",
        entityType:"supplier",entityId:String(id),details:{before,after:updated}});
      return updated;
    });
  }

  async getSupplierInvoices(companyId: number): Promise<any[]> {
    const rows = await db
      .select({
        invoice: supplierInvoices,
        supplier: suppliers
      })
      .from(supplierInvoices)
      .leftJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .where(eq(supplierInvoices.companyId, companyId))
      .orderBy(desc(supplierInvoices.createdAt));

    return rows.map(r => ({
      ...r.invoice,
      supplier: r.supplier
    }));
  }

  async getSupplierInvoice(id: number, companyId: number): Promise<any | null> {
    const [row] = await db
      .select({ invoice: supplierInvoices, supplier: suppliers })
      .from(supplierInvoices)
      .leftJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .where(and(eq(supplierInvoices.id, id), eq(supplierInvoices.companyId, companyId)));

    if (!row) return null;

    const itemRows = await db
      .select({ item: supplierInvoiceItems, product: products })
      .from(supplierInvoiceItems)
      .leftJoin(products, eq(supplierInvoiceItems.productId, products.id))
      .where(eq(supplierInvoiceItems.supplierInvoiceId, id));

    // Load linked GDN if present. Company scope is mandatory even for legacy rows.
    let gdn = null;
    if (row.invoice.referenceGdnId) {
      const [gdnRow] = await db
        .select()
        .from(goodsDeliveryNotes)
        .where(and(
          eq(goodsDeliveryNotes.id, row.invoice.referenceGdnId!),
          eq(goodsDeliveryNotes.companyId, companyId),
        ));
      gdn = gdnRow || null;
    }

    const [matchRow] = await db
      .select()
      .from(supplierBillMatches)
      .where(and(
        eq(supplierBillMatches.companyId, companyId),
        eq(supplierBillMatches.supplierInvoiceId, id),
      ))
      .limit(1);

    return {
      ...row.invoice,
      supplier: row.supplier,
      gdn,
      match: matchRow || null,
      items: itemRows.map(i => ({ ...i.item, product: i.product })),
    };
  }

  async getSupplierPayments(companyId: number): Promise<any[]> {
    const rows = await db
      .select({
        payment: supplierPayments,
        supplier: suppliers
      })
      .from(supplierPayments)
      .leftJoin(suppliers, eq(supplierPayments.supplierId, suppliers.id))
      .where(eq(supplierPayments.companyId, companyId))
      .orderBy(desc(supplierPayments.paymentDate));

    return rows.map(r => ({
      ...r.payment,
      supplier: r.supplier
    }));
  }

  async createSupplierInvoice(data: InsertSupplierInvoice & { items: Array<Omit<InsertSupplierInvoiceItem, "supplierInvoiceId">>, createdBy?: string, onAfterInsert?: (tx: any, invoiceId: number) => Promise<void> }): Promise<SupplierInvoice> {
    return await db.transaction(async (tx) => {
      const { items, createdBy, onAfterInsert, ...invoiceData } = data;
      const invoiceTotal = Number(invoiceData.totalAmount || 0);
      const invoiceTax = Number(invoiceData.taxAmount || 0);
      const transactionType = (invoiceData as any).transactionType || "Invoice";
      const referenceInvoiceId = (invoiceData as any).referenceInvoiceId
        ? Number((invoiceData as any).referenceInvoiceId)
        : null;
      if (invoiceTotal <= 0) {
        throw new Error("Supplier invoice total must be greater than zero");
      }
      if (invoiceTax < 0 || invoiceTax > invoiceTotal) {
        throw new Error("Supplier invoice VAT cannot exceed the total amount");
      }

      // Validate linked original bill for Debit/Credit notes and enforce remaining balance
      if (referenceInvoiceId) {
        const [original] = await tx
          .select()
          .from(supplierInvoices)
          .where(and(eq(supplierInvoices.id, referenceInvoiceId), eq(supplierInvoices.companyId, invoiceData.companyId)));
        if (!original) {
          throw new Error("Linked supplier bill not found for this company");
        }
        if ((original as any).transactionType === "CreditNote") {
          throw new Error("Cannot link a note to a credit note. Link notes to the original supplier bill.");
        }
        if ((original as any).status === "void" || (original as any).status === "cancelled") {
          throw new Error("Cannot create a note against a voided or cancelled bill");
        }
        if ((original.currency || "USD").toUpperCase() !== (invoiceData.currency || "USD").toUpperCase()) throw new Error("Note currency must match the original bill");
        if (Number((original as any).supplierId) !== Number((invoiceData as any).supplierId)) {
          throw new Error("Note supplier must match the original bill supplier");
        }
        if (transactionType === "CreditNote" || transactionType === "DebitNote") {
          const linked = await tx
            .select({ id: supplierInvoices.id, totalAmount: supplierInvoices.totalAmount, transactionType: supplierInvoices.transactionType })
            .from(supplierInvoices)
            .where(and(
              eq(supplierInvoices.companyId, invoiceData.companyId),
              eq(supplierInvoices.referenceInvoiceId, referenceInvoiceId),
              sql`lower(coalesce(${supplierInvoices.status}, '')) not in ('cancelled', 'void')`,
            ));
          let totalCredited = 0;
          let totalDebited = 0;
          for (const row of linked) {
            if (row.transactionType === "CreditNote") totalCredited += Number(row.totalAmount || 0);
            else if (row.transactionType === "DebitNote") totalDebited += Number(row.totalAmount || 0);
          }
          const originalTotal = Number((original as any).totalAmount || 0);
          if (transactionType === "CreditNote") {
            const remaining = originalTotal + totalDebited - totalCredited;
            if (invoiceTotal - remaining > 0.005) {
              throw new Error(
                `Credit note total (${invoiceTotal.toFixed(2)}) exceeds the remaining bill balance (${remaining.toFixed(2)}). Adjust quantities or prices.`
              );
            }
          }
        }
      } else if (transactionType === "CreditNote" || transactionType === "DebitNote") {
        // Standalone notes without a linked bill are allowed (e.g. opening adjustments),
        // but they must still post correct ledger entries below.
      }

      const billCurrency = (invoiceData.currency || "USD").trim().toUpperCase();
      const billExchangeRate = await documentRate(tx, invoiceData.companyId, billCurrency, invoiceData.exchangeRate);
      invoiceData.exchangeRate = billExchangeRate.toFixed(6);
      invoiceData.currency = billCurrency;
      const [invoice] = await tx.insert(supplierInvoices).values(invoiceData).returning();

      if (items && items.length > 0) {
        const itemsToInsert = items.map(item => ({
          ...item,
          supplierInvoiceId: invoice.id
        }));
        await tx.insert(supplierInvoiceItems).values(itemsToInsert);
      }

      if (onAfterInsert) {
        await onAfterInsert(tx, invoice.id);
      }

      const vatInputAccountCode = await this.getSystemAccountCode(invoiceData.companyId, "vatInputAccountCode", tx);
      const apAccountCode = await this.getSystemAccountCode(invoiceData.companyId, "accountsPayableCode", tx);
      const defaultInventoryCode = await this.getSystemAccountCode(invoiceData.companyId, "inventoryAccountCode", tx);
      const grniAccountCode = await this.getSystemAccountCode(invoiceData.companyId, "grniAccountCode", tx);
      const whtPayableAccountCode = await this.getSystemAccountCode(invoiceData.companyId, "withholdingTaxPayableCode", tx);

      const billAnalytics = {
        branchId: (invoiceData as any).branchId ?? null,
        departmentId: (invoiceData as any).departmentId ?? null,
        costCenterId: (invoiceData as any).costCenterId ?? null,
        currency: billCurrency,
        exchangeRate: billExchangeRate,
      };

      const lines: Array<{
        accountCode: string;
        type: 'DEBIT' | 'CREDIT';
        amount: number;
        branchId?: number | null;
        departmentId?: number | null;
        costCenterId?: number | null;
        currency?: string;
        exchangeRate?: number;
      }> = [];
      let totalRecoverableTax = 0;
      const isCreditNote = transactionType === "CreditNote";
      // Debit notes increase the payable (same direction as a standard bill).
      // Credit notes reduce AP and reverse inventory/expense + VAT.

      if (items && items.length > 0) {
        for (const item of items) {
          const itemTotal = Number(item.totalPrice || 0);
          const itemTax = Number(item.taxAmount || 0);
          const itemBase = invoiceData.taxInclusive ? itemTotal - itemTax : itemTotal;

          let lineAccountCode = defaultInventoryCode;
          if (invoiceData.referenceGdnId) {
            lineAccountCode = grniAccountCode;
          } else if (item.accountCode) {
            lineAccountCode = item.accountCode;
          } else if (invoiceData.debitAccountId) {
            const [acc] = await tx.select().from(accounts)
              .where(and(eq(accounts.id, invoiceData.debitAccountId), eq(accounts.companyId, invoiceData.companyId)));
            if (acc) lineAccountCode = acc.code;
          }

          let amountToCapitalize = itemBase;
          if (itemTax > 0) {
            if (item.isRecoverable !== false) {
              totalRecoverableTax += itemTax;
            } else {
              amountToCapitalize += itemTax;
            }
          }

          lines.push({
            accountCode: lineAccountCode,
            type: isCreditNote ? 'CREDIT' : 'DEBIT',
            amount: this.roundMoney(amountToCapitalize),
            ...billAnalytics,
          });
        }
      } else {
        const subtotal = invoiceTotal - invoiceTax;
        let debitAccountCode = defaultInventoryCode;
        if (invoiceData.referenceGdnId) {
          debitAccountCode = grniAccountCode;
        } else if (invoiceData.debitAccountId) {
          const [acc] = await tx.select().from(accounts)
            .where(and(eq(accounts.id, invoiceData.debitAccountId), eq(accounts.companyId, invoiceData.companyId)));
          if (acc) debitAccountCode = acc.code;
        }
        lines.push({
          accountCode: debitAccountCode,
          type: isCreditNote ? 'CREDIT' : 'DEBIT',
          amount: this.roundMoney(subtotal),
          ...billAnalytics,
        });
        if (invoiceTax > 0) {
          totalRecoverableTax += invoiceTax;
        }
      }

      totalRecoverableTax = this.roundMoney(totalRecoverableTax);
      if (totalRecoverableTax > 0) {
        lines.push({
          accountCode: vatInputAccountCode,
          type: isCreditNote ? 'CREDIT' : 'DEBIT',
          amount: totalRecoverableTax,
          ...billAnalytics,
        });
      }

      const whtAmount = this.roundMoney(Number((invoiceData as any).withholdingTaxAmount || 0));
      const apCreditAmount = whtAmount > 0 && whtAmount < invoiceTotal
        ? this.roundMoney(invoiceTotal - whtAmount)
        : this.roundMoney(invoiceTotal);

      lines.push({
        accountCode: apAccountCode,
        type: isCreditNote ? 'DEBIT' : 'CREDIT',
        amount: apCreditAmount,
        ...billAnalytics,
      });

      if (whtAmount > 0 && whtAmount < invoiceTotal) {
        lines.push({
          accountCode: whtPayableAccountCode,
          type: isCreditNote ? 'DEBIT' : 'CREDIT',
          amount: whtAmount,
          ...billAnalytics,
        });
      }

      const converted = documentLines(lines, billExchangeRate);
      if (invoiceData.referenceGdnId) {
        const [receipt] = await tx.select({ rate: goodsDeliveryNotes.exchangeRate, currency: goodsDeliveryNotes.currency })
          .from(goodsDeliveryNotes).where(and(eq(goodsDeliveryNotes.companyId, invoiceData.companyId),
            eq(goodsDeliveryNotes.id, invoiceData.referenceGdnId)));
        if (!receipt || receipt.currency.toUpperCase() !== billCurrency) throw new Error("Receiving document currency mismatch");
        // Older receipts posted nominal amounts as base. Preserve their actual carrying value.
        const receiptRate = Number(receipt.rate ?? 1);
        const clearing = converted.filter(line => line.accountCode === grniAccountCode);
        const released = documentLines(clearing, receiptRate);
        let difference = 0;
        clearing.forEach((line, index) => {
          difference += (line.type === "DEBIT" ? 1 : -1) * (released[index].baseAmount - line.baseAmount);
          line.baseAmount = released[index].baseAmount;
          line.exchangeRate = receiptRate;
        });
        const variance = this.roundMoney(difference);
        if (variance) {
          const [owner] = await tx.select({ currency: companies.currency, country: companies.country })
            .from(companies).where(eq(companies.id, invoiceData.companyId));
          converted.push({
            ...billAnalytics, currency: baseCurrencyOf(owner), exchangeRate: 1,
            accountCode: await this.getSystemAccountCode(invoiceData.companyId, variance > 0 ? "fxGainAccountCode" : "fxLossAccountCode", tx),
            type: variance > 0 ? "CREDIT" : "DEBIT", amount: Math.abs(variance), baseAmount: Math.abs(variance),
          });
        }
      }
      const ledgerLabel = isCreditNote ? "Supplier Credit Note" : transactionType === "DebitNote" ? "Supplier Debit Note" : "Supplier Invoice";
      await this.postToLedger(invoiceData.companyId, {
        entryDate: invoiceData.date || new Date(),
        description: `${ledgerLabel}: ${invoiceData.invoiceNumber}${referenceInvoiceId ? ` (linked to bill #${referenceInvoiceId})` : ""}`,
        referenceType: 'SupplierInvoice',
        referenceId: invoice.id.toString(),
        branchId: (invoiceData as any).branchId ?? undefined,
        currency: billCurrency,
        exchangeRate: billExchangeRate,
        createdBy: createdBy,
        lines: converted
      }, tx);

      return invoice;
    });
  }

  async createSupplierPayment(data: InsertSupplierPayment, options?: {
    supplierVersion?:number;
    skipInvoiceUpdate?: boolean;
    onAfterInsert?: (tx: any, paymentId: number) => Promise<AppliedAmount[]>;
  }): Promise<SupplierPayment> {
    return await db.transaction(async (tx) => {
      if (!isMoney(data.amount) || Number(data.amount) <= 0) throw new Error("Invalid supplier payment amount");
      if(data.createdBy) {
        const { assertSupplierRelease } = await import("./lib/supplier-release.js");
        await assertSupplierRelease(tx,data.companyId,data.supplierId,data.createdBy,options?.supplierVersion);
      }
      const payCurrency = (data.currency || "USD").trim().toUpperCase();
      const payRate = await documentRate(tx, data.companyId, payCurrency, data.exchangeRate);
      const [payment] = await tx.insert(supplierPayments).values({ ...data, currency: payCurrency, exchangeRate: payRate.toFixed(6) }).returning();

      let linkedInvoice: SupplierInvoice | undefined;
      if (data.supplierInvoiceId) {
        const [inv] = await tx.select().from(supplierInvoices)
          .where(and(eq(supplierInvoices.id, data.supplierInvoiceId), eq(supplierInvoices.companyId, data.companyId))).for("no key update");
        if (!inv || inv.supplierId !== data.supplierId) {
          throw new Error("Supplier invoice not found for this company");
        }
        if (!options?.skipInvoiceUpdate) assertAllocation(inv, data.amount, payment.currency);
        linkedInvoice = inv;
      }

      const apAccountCode = await this.getSystemAccountCode(data.companyId, "accountsPayableCode", tx);
      const cashAccountCode = await this.getSystemAccountCode(data.companyId, "cashAccountCode", tx);

      const applications = options?.onAfterInsert
        ? await options.onAfterInsert(tx, payment.id)
        : linkedInvoice ? [{ amount: Number(data.amount), rate: linkedInvoice.exchangeRate,
            previouslyPaid: Number(linkedInvoice.paidAmount) }] : [];
      const lines = await this.buildSettlement(data.companyId, tx, {
        kind: "payment", amount: Number(data.amount), currency: payCurrency, rate: payRate,
        cash: cashAccountCode, control: apAccountCode, applications,
        departmentId: data.departmentId, costCenterId: data.costCenterId,
      });

      await this.postToLedger(data.companyId, {
        description: `Supplier Payment: ${data.reference || 'N/A'}`,
        entryDate: data.paymentDate || new Date(),
        referenceType: 'SupplierPayment',
        referenceId: payment.id.toString(),
        currency: payCurrency,
        exchangeRate: payRate,
        createdBy: data.createdBy || undefined,
        lines
      }, tx);

      // Legacy single-invoice payments update the bill here (strictly company-scoped).
      if (linkedInvoice && !options?.skipInvoiceUpdate) {
        const newPaidAmount = (Number(linkedInvoice.paidAmount) + Number(data.amount)).toFixed(2);
        const isFullyPaid = Number(newPaidAmount) >= Number(linkedInvoice.totalAmount);
        
        await tx.update(supplierInvoices)
          .set({ 
            paidAmount: newPaidAmount,
            status: isFullyPaid ? 'paid' : 'partial'
          })
          .where(and(eq(supplierInvoices.id, linkedInvoice.id), eq(supplierInvoices.companyId, data.companyId)));
      }



      return payment;
    });
  }

  async createInventoryValuationSnapshot(companyId: number, asOfDate: Date, userId?: string, branchId?: number): Promise<any> {
    const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
    const method = company?.inventoryValuationMethod || "WAC";

    let productsList: any[] = [];
    if (branchId) {
      const rows = await db
        .select({
          id: products.id,
          name: products.name,
          sku: products.sku,
          costPrice: products.costPrice,
          stockLevel: branchStocks.stockLevel,
        })
        .from(products)
        .leftJoin(branchStocks, and(eq(branchStocks.productId, products.id), eq(branchStocks.branchId, branchId)))
        .where(eq(products.companyId, companyId));
      productsList = rows;
    } else {
      productsList = await db
        .select({
          id: products.id,
          name: products.name,
          sku: products.sku,
          costPrice: products.costPrice,
          stockLevel: products.stockLevel,
        })
        .from(products)
        .where(eq(products.companyId, companyId));
    }

    const lines = productsList.map((p) => {
      const quantity = Number(p.stockLevel || 0);
      const unitCost = Number(p.costPrice || 0);
      return {
        productId: p.id,
        productName: p.name,
        sku: p.sku || null,
        branchId: branchId || null,
        quantity,
        unitCost,
        totalValue: quantity * unitCost,
        valuationMethod: method,
        // The source tables hold only current stock/cost. Do not present this
        // as a reconstructed historical valuation.
        captureType: "CURRENT_STATE",
      } as const;
    });

    const totalQuantity = lines.reduce((sum: any, l: any) => sum + l.quantity, 0);
    const totalValue = lines.reduce((sum: any, l: any) => sum + l.totalValue, 0);

    const [snapshot] = await db
      .insert(inventoryValuationSnapshots)
      .values({
        companyId,
        branchId: branchId || null,
        asOfDate,
        valuationMethod: method,
        totalQuantity: totalQuantity.toFixed(2),
        totalValue: totalValue.toFixed(2),
        lines,
        captureType: "CURRENT_STATE",
        capturedAt: new Date(),
        createdBy: userId || null,
      })
      .returning();

    return snapshot;
  }

  // Inventory Transactions
  async getInventoryTransactions(companyId: number, productId?: number, ownerGroup?: string, branchId?: number): Promise<any[]> {
    const filters = [eq(inventoryTransactions.companyId, companyId)];
    if (productId) filters.push(eq(inventoryTransactions.productId, productId));
    if (branchId) filters.push(eq(inventoryTransactions.branchId, branchId));
    const ownerGroups = parseOwnerGroups(ownerGroup);
    if (ownerGroups.length === 1) {
      filters.push(eq(products.ownerGroup, ownerGroups[0]));
    } else if (ownerGroups.length > 1) {
      filters.push(inArray(products.ownerGroup, ownerGroups));
    }

    return await db
      .select({
        id: inventoryTransactions.id,
        companyId: inventoryTransactions.companyId,
        branchId: inventoryTransactions.branchId,
        productId: inventoryTransactions.productId,
        variationId: inventoryTransactions.variationId,
        supplierId: inventoryTransactions.supplierId,
        type: inventoryTransactions.type,
        quantity: inventoryTransactions.quantity,
        unitCost: inventoryTransactions.unitCost,
        totalCost: inventoryTransactions.totalCost,
        referenceId: inventoryTransactions.referenceId,
        referenceType: inventoryTransactions.referenceType,
        notes: inventoryTransactions.notes,
        remainingQuantity: inventoryTransactions.remainingQuantity,
        batchNumber: inventoryTransactions.batchNumber,
        expiryDate: inventoryTransactions.expiryDate,
        createdBy: inventoryTransactions.createdBy,
        createdAt: inventoryTransactions.createdAt,
        userName: users.username,
        variationName: productVariations.name
      })
      .from(inventoryTransactions)
      .leftJoin(products, eq(products.id, inventoryTransactions.productId))
      .leftJoin(users, eq(users.id, inventoryTransactions.createdBy))
      .leftJoin(productVariations, eq(productVariations.id, inventoryTransactions.variationId))
      .where(and(...filters))
      .orderBy(desc(inventoryTransactions.createdAt));
  }

  async createInventoryTransaction(data: InsertInventoryTransaction & { companyId: number }): Promise<InventoryTransaction> {
    const [transaction] = await db.insert(inventoryTransactions).values(data).returning();
    return transaction;
  }

  // Price Adjustments
  async recordPriceAdjustment(data: InsertPriceAdjustment): Promise<PriceAdjustment> {
    const [adjustment] = await db.insert(priceAdjustments).values(data).returning();
    return adjustment;
  }

  async getPriceHistory(productId: number, variationId?: number): Promise<(PriceAdjustment & { user?: { username: string } })[]> {
    const filters = [eq(priceAdjustments.productId, productId)];
    if (variationId) filters.push(eq(priceAdjustments.variationId, variationId));

    const result = await db
      .select({
        adjustment: priceAdjustments,
        username: users.username
      })
      .from(priceAdjustments)
      .leftJoin(users, eq(priceAdjustments.createdBy, users.id))
      .where(and(...filters))
      .orderBy(desc(priceAdjustments.createdAt));

    return result.map(r => ({
      ...r.adjustment,
      user: r.username ? { username: r.username } : undefined
    }));
  }

  async adjustInventory(companyId: number, data: { productId: number, variationId?: number, branchId?: number, quantity: string | number, type: string, notes?: string, userId: string }): Promise<void> {
    const { recordAdjustment } = await import("./lib/inventory.js");
    await recordAdjustment(companyId, {
      ...data,
      quantity: Number(data.quantity)
    });
  }

  // Expenses
  async getExpenses(companyId: number): Promise<Expense[]> {
    return await db.select().from(expenses).where(bookCompany(expenses, companyId)).orderBy(desc(expenses.expenseDate));
  }

  async createExpense(data: InsertExpense & { companyId: number }, actor?: string): Promise<Expense> {
    return db.transaction(async tx => {
      const [expense] = await tx.insert(expenses).values(data).returning();
      await this.postPaidExpense(expense, tx, actor);
      return expense;
    });
  }

  async postPaidExpense(expense: Expense, tx: any, actor?: string) {
    const { companyId, paymentMethod, expenseDate, branchId } = expense;
    if (expense.status !== "paid") throw new Error("Use a supplier bill for unpaid expenses.");
    const method = String(paymentMethod || "Cash").trim().toUpperCase().replace(/[ -]+/g, "_");
    const key = getPaymentAccountKey(method);
    if (key === "cashAccountCode" && method !== "CASH" && !expense.creditAccountId)
      throw new Error("Choose a payment method with a configured settlement account.");
    const debitCode = await this.getSystemAccountCode(companyId, "generalExpenseAccountCode", tx);
    const creditCode = await this.getSystemAccountCode(companyId, key, tx);
    const lookup = async (id: number | null, code: string) => {
      const [account] = await tx.select().from(accounts).where(and(eq(accounts.companyId, companyId),
        id == null ? eq(accounts.code, code) : eq(accounts.id, id), eq(accounts.isActive, true))).for("share");
      if (!account) throw new Error("Missing active expense or settlement account " + (id ?? code));
      return account;
    };
    const debit = await lookup(expense.debitAccountId, debitCode);
    const credit = await lookup(expense.creditAccountId, creditCode);
    if (debit.type !== "EXPENSE" || debit.isControlAccount || debit.normalBalance !== "DEBIT")
      throw new Error("Select an active debit expense account.");
    if (credit.type !== "ASSET" || credit.normalBalance !== "DEBIT" || credit.subType !== "Current" ||
        (credit.code !== creditCode && (credit.isControlAccount || !/\b(cash|bank)\b/i.test(credit.name))) ||
        (credit.isControlAccount && !/\b(cash|bank|card|mobile|clearing|ecocash|onemoney)\b/i.test(credit.name)))
      throw new Error("Select the configured payment account or a cash or bank account.");
    const currency = expense.currency.trim().toUpperCase();
    const [company] = await tx.select({currency: companies.currency, country: companies.country, fiscalProvider: companies.fiscalProvider})
      .from(companies).where(eq(companies.id, companyId));
    let exchangeRate = 1;
    if (currency !== baseCurrencyOf(company)) {
      const [fx] = await tx.select().from(currencies).where(and(eq(currencies.companyId, companyId),
        eq(currencies.code, currency), eq(currencies.isActive, true)));
      exchangeRate = Number(fx?.exchangeRate);
      if (!(exchangeRate > 0 && Number.isFinite(exchangeRate))) throw new Error("Configure a valid exchange rate for " + currency);
    }
    const line = { amount: Number(expense.amount), branchId, departmentId: expense.departmentId,
      costCenterId: expense.costCenterId, segmentId: expense.segmentId };
    return this.postToLedger(companyId, {
      [verifiedExpense]: true, entryDate: expenseDate, description: "Expense: " + expense.category + " - " + expense.description,
      referenceType: "EXPENSE", referenceId: String(expense.id), branchId, currency, exchangeRate, createdBy: actor,
      lines: [{ ...line, accountId: debit.id, type: "DEBIT" }, { ...line, accountId: credit.id, type: "CREDIT" }]
    }, tx);
  }

  async updateExpense(id: number, data: Partial<InsertExpense>, companyId?: number): Promise<Expense | undefined> {
    const whereClause = companyId != null
      ? and(eq(expenses.id, id), eq(expenses.companyId, companyId))
      : eq(expenses.id, id);
    const [updated] = await db.update(expenses).set(data).where(whereClause).returning();
    return updated;
  }

  // Reports
  async getStockValuationReport(companyId: number, ownerGroup?: string) {
    const [company] = await db
      .select({ method: companies.inventoryValuationMethod, currency: companies.currency, country: companies.country })
      .from(companies)
      .where(eq(companies.id, companyId))
      .limit(1);
    const valuationMethod = (company?.method === "FIFO" || company?.method === "LIFO" || company?.method === "WAC")
      ? company.method
      : "WAC";

    const filters: any[] = [eq(products.companyId, companyId), eq(products.isTracked, true), ne(products.isActive, false)];
    const ownerGroupFilter = buildOwnerGroupSql(products.ownerGroup, ownerGroup);
    if (ownerGroupFilter) {
      filters.push(ownerGroupFilter);
    }
    const trackedProducts = await db
      .select()
      .from(products)
      .where(and(...filters));

    if (trackedProducts.length === 0) return [];

    const productIds = trackedProducts.map((p) => p.id);
    const ledgerRows = await db
      .select({
        productId: inventoryTransactions.productId,
        type: inventoryTransactions.type,
        quantity: inventoryTransactions.quantity,
        unitCost: inventoryTransactions.unitCost,
        totalCost: inventoryTransactions.totalCost,
        createdAt: inventoryTransactions.createdAt,
        id: inventoryTransactions.id,
      })
      .from(inventoryTransactions)
      .where(and(
        eq(inventoryTransactions.companyId, companyId),
        inArray(inventoryTransactions.productId, productIds)
      ))
      .orderBy(asc(inventoryTransactions.createdAt), asc(inventoryTransactions.id));

    const ledgerByProduct = new Map<number, typeof ledgerRows>();
    for (const row of ledgerRows) {
      const rows = ledgerByProduct.get(row.productId) || [];
      rows.push(row);
      ledgerByProduct.set(row.productId, rows);
    }

    const consumeLayers = (
      layers: Array<{ quantity: number; unitCost: number }>,
      quantity: number,
      method: "FIFO" | "LIFO"
    ) => {
      let remaining = quantity;
      while (remaining > 0.000001 && layers.length > 0) {
        const index = method === "FIFO" ? 0 : layers.length - 1;
        const layer = layers[index];
        const consumed = Math.min(layer.quantity, remaining);
        layer.quantity -= consumed;
        remaining -= consumed;
        if (layer.quantity <= 0.000001) layers.splice(index, 1);
      }
    };

    return trackedProducts.map((product) => {
      const fallbackUnitCost = Number(product.costPrice || 0);
      const rows = ledgerByProduct.get(product.id) || [];
      // Match the quantity source used by the Products inventory list for
      // tracked items (sum of stock ledger movements).
      const currentStock = rows.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
      let totalValuation = 0;

      if (valuationMethod === "WAC") {
        // products.costPrice is the canonical current WAC. Receipts and
        // approved cost initializations update it; use the same value surfaced
        // by the product list instead of independently averaging legacy rows
        // that may have missing or stale costs.
        totalValuation = currentStock * fallbackUnitCost;
      } else {
        const layers: Array<{ quantity: number; unitCost: number }> = [];

        for (const row of rows) {
          const quantity = Number(row.quantity || 0);
          if (!Number.isFinite(quantity) || quantity === 0) continue;
          const unitCost = Number(row.unitCost ?? (quantity !== 0 ? Number(row.totalCost || 0) / Math.abs(quantity) : fallbackUnitCost)) || fallbackUnitCost;

          if (quantity > 0) {
            layers.push({ quantity, unitCost });
          } else {
            consumeLayers(layers, Math.abs(quantity), valuationMethod);
          }
        }

        const layerQuantity = layers.reduce((sum, layer) => sum + layer.quantity, 0);
        if (currentStock < layerQuantity) {
          consumeLayers(layers, layerQuantity - currentStock, valuationMethod);
        } else if (currentStock > layerQuantity) {
          layers.push({ quantity: currentStock - layerQuantity, unitCost: fallbackUnitCost });
        }

        totalValuation = layers.reduce((sum, layer) => sum + (layer.quantity * layer.unitCost), 0);
      }

      // FIFO/LIFO layers need explicit value-only cost adjustment rows. WAC
      // already uses the canonical current product cost above.
      if (valuationMethod !== "WAC") {
        const costRevaluations = rows
          .filter((row) => row.type === "COST_ADJUSTMENT")
          .reduce((sum, row) => sum + Number(row.totalCost || 0), 0);
        totalValuation += costRevaluations;
      }

      const unitCost = valuationMethod === "WAC"
        ? fallbackUnitCost
        : currentStock !== 0 ? totalValuation / currentStock : fallbackUnitCost;

      return {
        productId: product.id,
        name: product.name,
        sku: product.sku,
        category: product.category,
        stockLevel: currentStock.toString(),
        lowStockThreshold: Number(product.lowStockThreshold ?? 10),
        currency: baseCurrencyOf(company),
        unitCost: unitCost.toFixed(4),
        valuationMethod,
        totalValuation: Number(totalValuation.toFixed(2)),
        totalValue: totalValuation.toFixed(2),
      };
    });
  }

  async getFiscalReportData(companyId: number, date: Date, cashierId?: string) {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(date);
    end.setHours(23, 59, 59, 999);

    const filters = [
      eq(invoices.companyId, companyId),
      gte(invoices.issueDate, start),
      lte(invoices.issueDate, end),
      ne(invoices.transactionType, 'CreditNote')
    ];
    if (cashierId) filters.push(eq(invoices.createdBy, cashierId));

    const dayInvoices = await db
      .select()
      .from(invoices)
      .leftJoin(users, eq(invoices.createdBy, users.id))
      .where(and(...filters));

    const invoiceIds = dayInvoices.map(r => r.invoices.id);
    let allItems: any[] = [];
    if (invoiceIds.length > 0) {
      allItems = await db
        .select({
          item: invoiceItems,
          currency: invoices.currency
        })
        .from(invoiceItems)
        .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
        .where(inArray(invoiceItems.invoiceId, invoiceIds));
    }

    const companyCurrencies = await this.getCurrencies(companyId);
    const taxTypesList = await this.getTaxTypes(companyId);

    // Grouping
    const currencyMap = new Map();
    const cashierMap = new Map();
    const itemMap = new Map();
    const taxMap = new Map();
    const paymentMethodMap = new Map();

    let totalRevenue = 0;
    let totalTax = 0;

    dayInvoices.forEach(({ invoices: inv, users: user }) => {
      totalRevenue += Number(inv.total);
      totalTax += Number(inv.taxAmount);

      // Currency
      const curr = currencyMap.get(inv.currency) || {
        code: inv.currency,
        name: companyCurrencies.find(c => c.code === inv.currency)?.name || inv.currency,
        subtotal: 0,
        taxAmount: 0,
        total: 0,
        count: 0
      };
      curr.subtotal += Number(inv.subtotal);
      curr.taxAmount += Number(inv.taxAmount);
      curr.total += Number(inv.total);
      curr.count += 1;
      currencyMap.set(inv.currency, curr);

      // Cashier
      const cashierName = user?.username || 'System';
      const cshKey = `${user?.id || 'system'}_${inv.currency}`;
      const csh = cashierMap.get(cshKey) || {
        id: user?.id || 'system',
        name: cashierName,
        currency: inv.currency || "USD",
        total: 0,
        count: 0
      };
      csh.total += Number(inv.total);
      csh.count += 1;
      cashierMap.set(cshKey, csh);

      const addPaymentMethod = (rawMethod: unknown, rawAmount: unknown, currency: string) => {
        const method = String(rawMethod || "UNKNOWN").trim().toUpperCase();
        const amount = Number(rawAmount || 0);
        if (!Number.isFinite(amount) || amount <= 0) return;
        const key = `${method}_${currency}`;
        const current = paymentMethodMap.get(key) || {
          method,
          currency,
          total: 0,
          count: 0
        };
        current.total += amount;
        current.count += 1;
        paymentMethodMap.set(key, current);
      };

      const split = inv.splitPayments as any;
      if (Array.isArray(split) && split.length > 0) {
        split.forEach((entry: any) => addPaymentMethod(entry?.method, entry?.amount, inv.currency || "USD"));
      } else {
        addPaymentMethod(inv.paymentMethod, inv.total, inv.currency || "USD");
      }
    });

    allItems.forEach(({ item, currency }) => {
      const itemCurrency = currency || "USD";
      // Item Sales
      const itemKey = `${item.productId || item.description}_${itemCurrency}`;
      const itm = itemMap.get(itemKey) || {
        id: item.productId,
        name: item.description,
        sku: '',
        currency: itemCurrency,
        quantity: 0,
        total: 0
      };
      itm.quantity += Number(item.quantity);
      itm.total += Number(item.lineTotal);
      itemMap.set(itemKey, itm);

      // Tax Breakdown
      const taxTypeId = item.taxTypeId;
      if (taxTypeId) {
        const taxInfo = taxTypesList.find((t: any) => t.id === taxTypeId);
        if (taxInfo) {
          const tKey = `${taxInfo.id}_${itemCurrency}`;
          const tx = taxMap.get(tKey) || {
            taxID: taxInfo.id,
            taxCode: taxInfo.code,
            taxName: taxInfo.name,
            taxPercent: Number(taxInfo.rate),
            currency: itemCurrency,
            taxableAmount: 0,
            taxAmount: 0
          };

          // Calculate tax from lineTotal if not explicit
          // Assuming lineTotal is inclusive for some, exclusive for others?
          // Actually shared/schema says lineTotal is the final line item amount.
          const lineTax = (Number(item.lineTotal) * Number(item.taxRate)) / (100 + Number(item.taxRate));
          tx.taxableAmount += Number(item.lineTotal) - lineTax;
          tx.taxAmount += lineTax;
          taxMap.set(tKey, tx);
        }
      }
    });

    const [comp] = await db.select().from(companies).where(eq(companies.id, companyId));

    return {
      summary: {
        totalRevenue,
        revenue: totalRevenue,
        totalTax,
        tax: totalTax,
        receiptsCount: dayInvoices.length,
        invoiceCount: dayInvoices.length,
        productsSold: Array.from(itemMap.values()).reduce((acc, i) => acc + i.quantity, 0),
        fiscalDayNo: comp?.currentFiscalDayNo || null,
        date: date.toISOString()
      },
      currencies: Array.from(currencyMap.values()).map(c => ({
        ...c,
        tax: c.taxAmount
      })),
      cashiers: Array.from(cashierMap.values()).map(c => ({
        ...c,
        cashierId: c.id
      })),
      paymentMethods: Array.from(paymentMethodMap.values())
        .sort((a, b) => Number(b.total) - Number(a.total)),
      items: Array.from(itemMap.values()).map(i => ({
        ...i,
        productId: i.id
      })),
      taxes: Array.from(taxMap.values()).map(t => ({
        ...t,
        taxRate: t.taxPercent,
        net: t.taxableAmount,
        tax: t.taxAmount
      }))
    };
  }

  async getFinancialSummary(companyId: number, dateFrom?: Date, dateTo?: Date, cashierId?: string, drillDown?: boolean) {
    // 1. Revenue (VAT-exclusive net sales: Invoices minus Credit Notes, converted to base currency)
    const invoiceFilters: any[] = [
      bookCompany(invoices, companyId),
      sql`lower(${invoices.status}) not in ('cancelled', 'void', 'draft', 'quote')`,
    ];
    if (dateFrom) invoiceFilters.push(gte(invoices.issueDate, dateFrom));
    if (dateTo) invoiceFilters.push(lte(invoices.issueDate, throughEndOfDay(dateTo)));
    if (cashierId) invoiceFilters.push(eq(invoices.createdBy, cashierId));

    // Whole rows only when the reader asked to see the documents behind the figure.
    const companyInvoices: any[] = drillDown
      ? await db.select().from(invoices).where(and(...invoiceFilters))
      : await db.select({
          exchangeRate: invoices.exchangeRate, subtotal: invoices.subtotal, total: invoices.total,
          taxAmount: invoices.taxAmount, transactionType: invoices.transactionType,
        }).from(invoices).where(and(...invoiceFilters));

    let revenue = 0;
    const revenueItems: any[] = [];

    companyInvoices.forEach(inv => {
      const rate = Number(inv.exchangeRate || 1);
      const validRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      const netSale = Number(inv.subtotal ?? (Number(inv.total || 0) - Number(inv.taxAmount || 0))) / validRate;
      if (inv.transactionType === 'CreditNote') {
        revenue -= netSale;
        if (drillDown) revenueItems.push({ ...inv, total: -netSale });
      } else {
        revenue += netSale;
        if (drillDown) revenueItems.push({ ...inv, total: netSale });
      }
    });
    revenue = this.roundMoney(revenue);

    // 2. COGS (Sum of totalCost in inventory_transactions for 'STOCK_OUT')
    let txFilters = [
      eq(inventoryTransactions.companyId, companyId),
      eq(inventoryTransactions.type, 'STOCK_OUT')
    ];
    if (dateFrom) txFilters.push(gte(inventoryTransactions.createdAt, dateFrom));
    if (dateTo) txFilters.push(lte(inventoryTransactions.createdAt, throughEndOfDay(dateTo)));

    let salesTransactions: any[];
    if (cashierId) {
      salesTransactions = await db
        .select({ tx: inventoryTransactions })
        .from(inventoryTransactions)
        .innerJoin(invoices, eq(inventoryTransactions.referenceId, invoices.id.toString()))
        .where(and(
          ...txFilters,
          eq(invoices.createdBy, cashierId),
          eq(inventoryTransactions.referenceType, 'INVOICE')
        ));
      salesTransactions = salesTransactions.map(r => r.tx);
    } else {
      salesTransactions = drillDown
        ? await db.select().from(inventoryTransactions).where(and(...txFilters))
        : await db.select({ totalCost: sql<string>`sum(${inventoryTransactions.totalCost})` })
            .from(inventoryTransactions).where(and(...txFilters));
    }

    const cogs = this.roundMoney(salesTransactions.reduce((acc, curr) => acc + Number(curr.totalCost || 0), 0));

    // 3. Expenses
    const expenseFilters = [bookCompany(expenses, companyId)];
    if (dateFrom) expenseFilters.push(gte(expenses.expenseDate, dateFrom));
    if (dateTo) expenseFilters.push(lte(expenses.expenseDate, throughEndOfDay(dateTo)));

    const companyExpenses = await db
      .select()
      .from(expenses)
      .where(and(...expenseFilters));

    const totalExpenses = this.roundMoney(companyExpenses.reduce((acc, curr) => {
      const rate = Number((curr as any).exchangeRate || 1);
      const validRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      return acc + Number(curr.amount) / validRate;
    }, 0));

    // 4. Expense Breakdown
    const breakdownMap = new Map<string, number>();
    companyExpenses.forEach(e => {
      const rate = Number((e as any).exchangeRate || 1);
      const validRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      const current = breakdownMap.get(e.category) || 0;
      breakdownMap.set(e.category, this.roundMoney(current + Number(e.amount) / validRate));
    });

    const expenseBreakdown = Array.from(breakdownMap.entries()).map(([category, amount]) => ({
      category,
      amount
    })).sort((a, b) => b.amount - a.amount);

    const grossProfit = revenue - cogs;
    const netProfit = grossProfit - totalExpenses;

    return {
      revenue,
      cogs,
      grossProfit,
      expenses: totalExpenses,
      netProfit,
      grossMarginPercent: revenue > 0 ? (grossProfit / revenue) * 100 : 0,
      netProfitPercent: revenue > 0 ? (netProfit / revenue) * 100 : 0,
      pnl: {
        revenue: {
          grossSales: revenue,
          discounts: 0,
          returns: 0,
          netSales: revenue,
        },
        costOfGoodsSold: {
          openingStock: 0,
          purchases: 0,
          landedCosts: 0,
          closingStock: 0,
          totalCogs: cogs,
        },
        grossProfit,
        expenses: expenseBreakdown,
        netProfit,
      },
      expenseBreakdown,
      drillDown: drillDown ? {
        revenueItems,
        cogsItems: salesTransactions,
        expenseItems: companyExpenses
      } : undefined
    };
  }
  // ── Report Module Methods ──────────────────────────────────────────────────

  async getReportSalesSummary(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(invoices)
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .where(and(
        bookCompany(invoices, companyId),
        sql`lower(${invoices.status}) not in ('cancelled', 'void', 'draft', 'quote')`,
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, 'CreditNote')
      ));

    const byDate = new Map<string, { invoiceCount: number; subtotal: number; taxAmount: number; total: number; currency: string }>();
    for (const { invoices: inv } of rows) {
      const dateKey = inv.issueDate ? inv.issueDate.toISOString().slice(0, 10) : 'unknown';
      const currencyKey = inv.currency || 'USD';
      const mapKey = `${dateKey}_${currencyKey}`;
      const existing = byDate.get(mapKey) ?? { invoiceCount: 0, subtotal: 0, taxAmount: 0, total: 0, currency: currencyKey };
      existing.invoiceCount += 1;
      existing.subtotal += Number(inv.subtotal || 0);
      existing.taxAmount += Number(inv.taxAmount || 0);
      existing.total += Number(inv.total || 0);
      byDate.set(mapKey, existing);
    }

    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, v]) => ({
        date: key.split("_")[0],
        invoiceCount: v.invoiceCount,
        subtotal: v.subtotal.toFixed(2),
        taxAmount: v.taxAmount.toFixed(2),
        total: v.total.toFixed(2),
        currency: v.currency,
      }));
  }

  async getReportSalesByCustomer(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(invoices)
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .where(and(
        bookCompany(invoices, companyId),
        sql`lower(${invoices.status}) not in ('cancelled', 'void', 'draft', 'quote')`,
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, 'CreditNote')
      ));

    const byCustomer = new Map<string, { customerId: number; customerName: string; invoiceCount: number; total: number; currency: string }>();
    for (const { invoices: inv, customers: cust } of rows) {
      const custId = inv.customerId;
      const currencyKey = inv.currency || 'USD';
      const mapKey = `${custId}_${currencyKey}`;
      const existing = byCustomer.get(mapKey) ?? { customerId: custId, customerName: cust?.name ?? 'Unknown', invoiceCount: 0, total: 0, currency: currencyKey };
      existing.invoiceCount += 1;
      existing.total += Number(inv.total || 0);
      byCustomer.set(mapKey, existing);
    }

    return Array.from(byCustomer.values()).map((v) => ({
      customerId: v.customerId,
      customerName: v.customerName,
      invoiceCount: v.invoiceCount,
      total: v.total.toFixed(2),
      currency: v.currency,
    }));
  }

  async getReportSalesByItem(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .where(and(
        bookCompany(invoices, companyId),
        sql`lower(${invoices.status}) not in ('cancelled', 'void', 'draft', 'quote')`,
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, 'CreditNote')
      ));

    const byItem = new Map<string, { productId: number | null; description: string; quantitySold: number; revenue: number; currency: string }>();
    for (const { invoice_items: item, invoices: inv } of rows) {
      const desc = item.description;
      const currencyKey = inv.currency || 'USD';
      const mapKey = JSON.stringify([item.productId, desc, currencyKey]);
      const existing = byItem.get(mapKey) ?? { productId: item.productId ?? null, description: desc, quantitySold: 0, revenue: 0, currency: currencyKey };
      existing.quantitySold += Number(item.quantity);
      existing.revenue += Number(item.lineTotal || 0);
      byItem.set(mapKey, existing);
    }

    return Array.from(byItem.values()).map((v) => ({
      productId: v.productId,
      description: v.description,
      quantitySold: v.quantitySold.toFixed(2),
      revenue: v.revenue.toFixed(2),
      currency: v.currency,
    }));
  }


  // paidAmount is maintained per invoice. A receipt header can span several invoices.
  async getReportArAgingSummary(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(invoices)
      .leftJoin(customers, and(eq(invoices.customerId, customers.id), eq(customers.companyId, companyId)))
      .where(and(
        bookCompany(invoices, companyId),
        sql`lower(coalesce(${invoices.status}, '')) not in ('draft', 'quote', 'cancelled', 'void', 'voided', 'canceled', 'rejected', 'pending_approval')`,
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, 'CreditNote')
      ));

    const today = new Date();
    const byCustomer = new Map<string, { customerId: number; currency: string; customerName: string; amounts: AgingAmounts }>();
    for (const { invoices: inv, customers: cust } of rows) {
      const paid = Number(inv.paidAmount || 0);
      const balance = Number(inv.total) - paid;
      if (balance <= 0) continue;

      const dueDate = resolveDueDate(inv.dueDate, inv.issueDate, today);
      const currency = inv.currency || "USD";
      const custId = inv.customerId + ":" + currency;
      const existing = byCustomer.get(custId) ?? { customerId: inv.customerId, currency, customerName: cust?.name ?? 'Unknown', amounts: emptyAgingAmounts() };
      addToBucket(existing.amounts, daysOverdue(dueDate, today), balance);

      byCustomer.set(custId, existing);
    }

    return Array.from(byCustomer.values()).map((v) => ({
      customerId: v.customerId,
      currency: v.currency,
      customerName: v.customerName,
      current: v.amounts.current.toFixed(2),
      days1_30: v.amounts.days1_30.toFixed(2),
      days31_60: v.amounts.days31_60.toFixed(2),
      days61_90: v.amounts.days61_90.toFixed(2),
      days90plus: v.amounts.days90plus.toFixed(2),
      total: Object.values(v.amounts).reduce((sum, n) => sum + n, 0).toFixed(2),
    }));
  }


  async getReportInvoiceDetails(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(invoices)
      .leftJoin(customers, and(eq(invoices.customerId, customers.id), eq(customers.companyId, companyId)))
      .where(and(
        bookCompany(invoices, companyId),
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end)
      ));

    const result: any[] = [];
    for (const { invoices: inv, customers: cust } of rows) {
      const paid = Number(inv.paidAmount || 0);
      const balance = Math.max(0, Number(inv.total) - paid);
      result.push({
        invoiceId: inv.id,
        currency: inv.currency || "USD",
        invoiceNumber: inv.invoiceNumber,
        customerName: cust?.name ?? 'Unknown',
        issueDate: inv.issueDate ? inv.issueDate.toISOString().slice(0, 10) : '',
        dueDate: inv.dueDate ? new Date(inv.dueDate).toISOString().slice(0, 10) : '',
        status: inv.status ?? 'draft',
        total: Number(inv.total).toFixed(2),
        paidAmount: paid.toFixed(2),
        balanceDue: balance.toFixed(2),
      });
    }
    return result;
  }


  async getReportCustomerBalanceSummary(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(invoices)
      .leftJoin(customers, and(eq(invoices.customerId, customers.id), eq(customers.companyId, companyId)))
      .where(and(
        bookCompany(invoices, companyId),
        sql`lower(coalesce(${invoices.status}, '')) not in ('draft', 'quote', 'cancelled', 'void', 'voided', 'canceled', 'rejected', 'pending_approval')`,
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, 'CreditNote')
      ));

    const byCustomer = new Map<string, { customerId: number; currency: string; customerName: string; totalInvoiced: number; totalPaid: number }>();
    for (const { invoices: inv, customers: cust } of rows) {
      const currency = inv.currency || "USD";
      const custId = inv.customerId + ":" + currency;
      const paid = Number(inv.paidAmount || 0);
      const existing = byCustomer.get(custId) ?? { customerId: inv.customerId, currency, customerName: cust?.name ?? 'Unknown', totalInvoiced: 0, totalPaid: 0 };
      existing.totalInvoiced += Number(inv.total);
      existing.totalPaid += paid;
      byCustomer.set(custId, existing);
    }

    return Array.from(byCustomer.values()).map((v) => ({
      customerId: v.customerId,
      currency: v.currency,
      customerName: v.customerName,
      totalInvoiced: v.totalInvoiced.toFixed(2),
      totalPaid: v.totalPaid.toFixed(2),
      balance: (v.totalInvoiced - v.totalPaid).toFixed(2),
    }));
  }


  async getReportReceivableDetails(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(invoices)
      .leftJoin(customers, and(eq(invoices.customerId, customers.id), eq(customers.companyId, companyId)))
      .where(and(
        bookCompany(invoices, companyId),
        sql`lower(coalesce(${invoices.status}, '')) not in ('draft', 'quote', 'cancelled', 'void', 'voided', 'canceled', 'rejected', 'pending_approval')`,
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, 'CreditNote')
      ));

    const result: any[] = [];
    for (const { invoices: inv, customers: cust } of rows) {
      const paid = Number(inv.paidAmount || 0);
      const balance = Math.max(0, Number(inv.total) - paid);
      result.push({
        invoiceId: inv.id,
        currency: inv.currency || "USD",
        invoiceNumber: inv.invoiceNumber,
        customerName: cust?.name ?? 'Unknown',
        issueDate: inv.issueDate ? inv.issueDate.toISOString().slice(0, 10) : '',
        total: Number(inv.total).toFixed(2),
        paidAmount: paid.toFixed(2),
        balanceDue: balance.toFixed(2),
        status: inv.status ?? 'draft',
      });
    }
    return result;
  }

  async getReportBadDebts(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(invoices)
      .leftJoin(customers, and(eq(invoices.customerId, customers.id), eq(customers.companyId, companyId)))
      .where(and(
        bookCompany(invoices, companyId),
        sql`lower(coalesce(${invoices.status}, '')) not in ('draft', 'quote', 'cancelled', 'void', 'voided', 'canceled', 'rejected', 'pending_approval')`,
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, 'CreditNote')
      ));

    const today = new Date();
    const result: any[] = [];
    for (const { invoices: inv, customers: cust } of rows) {
      const paid = Number(inv.paidAmount || 0);
      const balance = Number(inv.total) - paid;
      if (balance <= 0) continue;
      const dueDate = inv.dueDate ? new Date(inv.dueDate) : new Date();
      const daysOverdue = Math.floor((today.getTime() - dueDate.getTime()) / 86400000);
      if (daysOverdue <= 90) continue;
      result.push({
        invoiceId: inv.id,
        currency: inv.currency || "USD",
        invoiceNumber: inv.invoiceNumber,
        customerName: cust?.name ?? 'Unknown',
        dueDate: dueDate.toISOString().slice(0, 10),
        daysOverdue,
        balanceDue: balance.toFixed(2),
      });
    }
    return result;
  }


  async getReportTimeToGetPaid(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(payments)
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .where(and(
        bookCompany(payments, companyId),
        ...(branchId ? [eq(payments.branchId, branchId)] : []),
        gte(payments.paymentDate, start),
        lte(payments.paymentDate, end)
      ));

    return rows.map(({ payments: pmt, invoices: inv, customers: cust }) => {
      const issueDate = inv?.issueDate ? new Date(inv.issueDate) : new Date();
      const paymentDate = new Date(pmt.paymentDate);
      const daysToPayment = Math.max(0, Math.floor((paymentDate.getTime() - issueDate.getTime()) / 86400000));
      return {
        invoiceId: inv?.id ?? 0,
        invoiceNumber: inv?.invoiceNumber ?? '',
        customerName: cust?.name ?? 'Unknown',
        issueDate: issueDate.toISOString().slice(0, 10),
        paymentDate: paymentDate.toISOString().slice(0, 10),
        daysToPayment,
        currency: pmt.currency,
        amount: Number(pmt.amount).toFixed(2),
      };
    });
  }


  async getReportWithholdingTax(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(invoices)
      .leftJoin(customers, eq(invoices.customerId, customers.id))
      .innerJoin(invoiceItems, eq(invoiceItems.invoiceId, invoices.id))
      .where(and(
        bookCompany(invoices, companyId),
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, 'CreditNote')
      ));

    // Group by invoice, sum withheld amounts from items with negative tax (withholding)
    const byInvoice = new Map<number, { invoiceNumber: string; customerName: string; issueDate: string; currency: string; withheldAmount: number; total: number }>();
    for (const { invoices: inv, customers: cust, invoice_items: item } of rows) {
      const taxRate = Number(item.taxRate);
      if (taxRate >= 0) continue; // Only negative tax rates represent withholding
      const withheld = Math.abs(Number(item.lineTotal));
      const existing = byInvoice.get(inv.id) ?? {
        invoiceNumber: inv.invoiceNumber,
        customerName: cust?.name ?? 'Unknown',
        issueDate: inv.issueDate ? inv.issueDate.toISOString().slice(0, 10) : '',
        currency: inv.currency || "USD",
        withheldAmount: 0,
        total: Number(inv.total),
      };
      existing.withheldAmount += withheld;
      byInvoice.set(inv.id, existing);
    }

    return Array.from(byInvoice.entries()).map(([invoiceId, v]) => ({
      invoiceId,
      invoiceNumber: v.invoiceNumber,
      customerName: v.customerName,
      issueDate: v.issueDate,
      currency: v.currency,
      withheldAmount: v.withheldAmount.toFixed(2),
      total: v.total.toFixed(2),
    }));
  }

  async getReportExpenseDetails(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(expenses)
      .leftJoin(suppliers, eq(expenses.supplierId, suppliers.id))
      .where(and(
        bookCompany(expenses, companyId),
        ...(branchId ? [eq(expenses.branchId, branchId)] : []),
        gte(expenses.expenseDate, start),
        lte(expenses.expenseDate, end)
      ));

    return rows.map(({ expenses: exp, suppliers: sup }) => ({
      expenseId: exp.id,
      expenseDate: exp.expenseDate.toISOString().slice(0, 10),
      category: exp.category,
      description: exp.description,
      supplierName: sup?.name ?? null,
      paymentMethod: exp.paymentMethod ?? null,
      reference: exp.reference ?? null,
      amount: Number(exp.amount).toFixed(2),
      currency: exp.currency,
    }));
  }

  async getReportExpensesByCategory(companyId: number, start: Date, end: Date, branchId?: number) {
    const rows = await db
      .select()
      .from(expenses)
      .where(and(
        bookCompany(expenses, companyId),
        ...(branchId ? [eq(expenses.branchId, branchId)] : []),
        gte(expenses.expenseDate, start),
        lte(expenses.expenseDate, end)
      ));

    const categories = new Map<string, { category: string; currency: string; cents: number; count: number }>();
    const totals = new Map<string, number>();
    for (const exp of rows) {
      const currency = exp.currency?.trim().toUpperCase() || "USD";
      const key = JSON.stringify([currency, exp.category]);
      const group = categories.get(key) ?? { category: exp.category, currency, cents: 0, count: 0 };
      const cents = Math.round(Number(exp.amount) * 100);
      group.cents += cents;
      group.count++;
      categories.set(key, group);
      totals.set(currency, (totals.get(currency) ?? 0) + cents);
    }
    return Array.from(categories.values(), ({ category, currency, cents, count }) => {
      const denominator = totals.get(currency) || 0;
      return { category, currency, count, total: (cents / 100).toFixed(2),
        percentage: denominator > 0 ? (100 * cents / denominator).toFixed(2) : "0.00" };
    });
  }




  async getReportTaxSummary(companyId: number, start: Date, end: Date, branchId?: number) {
    // Output tax from active sales invoices (Credit Notes reduce Output VAT)
    const invoiceRows = await db
      .select()
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .leftJoin(taxTypes, eq(invoiceItems.taxTypeId, taxTypes.id))
      .where(and(
        eq(invoices.companyId, companyId),
        sql`lower(${invoices.status}) not in ('cancelled', 'void', 'draft', 'quote')`,
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, throughEndOfDay(end)),
      ));

    // Input tax from actual supplier bills (Credit Notes reduce Input VAT)
    const supplierBillItems = await db
      .select({
        taxRate: supplierInvoiceItems.taxRate,
        taxAmount: supplierInvoiceItems.taxAmount,
        isRecoverable: supplierInvoiceItems.isRecoverable,
        transactionType: supplierInvoices.transactionType,
        exchangeRate: supplierInvoices.exchangeRate,
        taxCode: taxTypes.code,
        taxName: taxTypes.name,
      })
      .from(supplierInvoiceItems)
      .innerJoin(supplierInvoices, eq(supplierInvoiceItems.supplierInvoiceId, supplierInvoices.id))
      .leftJoin(taxTypes, eq(supplierInvoiceItems.taxTypeId, taxTypes.id))
      .where(and(
        eq(supplierInvoices.companyId, companyId),
        sql`lower(${supplierInvoices.status}) not in ('cancelled', 'void', 'draft')`,
        gte(supplierInvoices.date, start),
        lte(supplierInvoices.date, throughEndOfDay(end)),
      ));

    type TaxEntry = { taxName: string; taxRate: string; taxableAmount: number; outputTax: number; inputTax: number };
    const taxMap = new Map<string, TaxEntry>();

    for (const { invoice_items: item, invoices: inv, tax_types: tt } of invoiceRows) {
      const sign = inv.transactionType === 'CreditNote' ? -1 : 1;
      const rate = Number(inv.exchangeRate || 1);
      const validRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      const taxCode = tt?.code ?? (Number(item.taxRate) > 0 ? `VAT-${Number(item.taxRate)}` : 'EXEMPT');
      const taxRate = Number(item.taxRate || 0);
      const lineTotal = Number(item.lineTotal || 0) / validRate;
      const isInclusive = inv.taxInclusive !== false;
      const taxAmt = taxRate > 0
        ? (isInclusive ? lineTotal * (taxRate / (100 + taxRate)) : lineTotal * (taxRate / 100))
        : 0;
      const taxable = isInclusive ? lineTotal - taxAmt : lineTotal;

      const existing = taxMap.get(taxCode) ?? {
        taxName: tt?.name ?? taxCode,
        taxRate: Number(tt?.rate ?? item.taxRate ?? 0).toFixed(2),
        taxableAmount: 0,
        outputTax: 0,
        inputTax: 0,
      };
      existing.taxableAmount += sign * taxable;
      existing.outputTax += sign * taxAmt;
      taxMap.set(taxCode, existing);
    }

    for (const billItem of supplierBillItems) {
      if (billItem.isRecoverable === false) continue;
      const sign = billItem.transactionType === 'CreditNote' ? -1 : 1;
      const fxRate = Number(billItem.exchangeRate || 1);
      const validFxRate = Number.isFinite(fxRate) && fxRate > 0 ? fxRate : 1;
      const inputTax = (Number(billItem.taxAmount || 0) / validFxRate) * sign;
      if (Math.abs(inputTax) < 0.0001) continue;
      const taxCode = billItem.taxCode ?? (Number(billItem.taxRate) > 0 ? `VAT-${Number(billItem.taxRate)}` : 'VAT-INPUT');
      const existing = taxMap.get(taxCode) ?? {
        taxName: billItem.taxName ?? taxCode,
        taxRate: Number(billItem.taxRate || 0).toFixed(2),
        taxableAmount: 0,
        outputTax: 0,
        inputTax: 0,
      };
      existing.inputTax += inputTax;
      taxMap.set(taxCode, existing);
    }

    return Array.from(taxMap.entries()).map(([taxCode, v]) => ({
      taxCode,
      taxName: v.taxName,
      taxRate: v.taxRate,
      taxableAmount: v.taxableAmount.toFixed(2),
      outputTax: v.outputTax.toFixed(2),
      inputTax: v.inputTax.toFixed(2),
      netVat: (v.outputTax - v.inputTax).toFixed(2),
    }));
  }


  async getOperationalMetrics(companyId: number, startDate: Date, endDate: Date, branchId?: number): Promise<{ atv: number; profitMargin: number; itemsPerReceipt: number; totalRevenue: number; totalCogs: number; totalRevenueByCurrency: Record<string, number> }> {
    const periodInvoices = await db.select()
      .from(invoices)
      .where(and(
        bookCompany(invoices, companyId),
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        gte(invoices.issueDate, startDate),
        lte(invoices.issueDate, endDate),
        ne(invoices.status, "draft"),
        ne(invoices.status, "cancelled")
      ));

    if (periodInvoices.length === 0) {
      return { atv: 0, profitMargin: 0, itemsPerReceipt: 0, totalRevenue: 0, totalCogs: 0, totalRevenueByCurrency: {} };
    }

    const invoiceIds = periodInvoices.map(inv => inv.id);
    const items = await db.select()
      .from(invoiceItems)
      .where(inArray(invoiceItems.invoiceId, invoiceIds));

    const totalRevenueByCurrency = periodInvoices.reduce((totals: Record<string, number>, inv) => {
      const currency = inv.currency || "USD";
      const sign = inv.transactionType === "CreditNote" ? -1 : 1;
      const rate = Number(inv.exchangeRate || 1);
      const validRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      // Invoice totals are stored in base-currency units; report each invoice in its recorded currency.
      totals[currency] = (totals[currency] || 0) + sign * Number(inv.total || 0) * validRate;
      return totals;
    }, {});
    const roundedRevenueByCurrency = Object.fromEntries(
      Object.entries(totalRevenueByCurrency).map(([currency, amount]) => [currency, Math.round(amount * 100) / 100])
    );
    const totalRevenue = Object.values(totalRevenueByCurrency).reduce((sum, amount) => sum + amount, 0);
    const totalCogs = items.reduce((sum, item) => sum + Number(item.cogsAmount || 0), 0);
    const totalItems = items.reduce((sum, item) => sum + Number(item.quantity), 0);

    const atv = totalRevenue / periodInvoices.length;
    const itemsPerReceipt = totalItems / periodInvoices.length;
    const profitMargin = totalRevenue > 0 ? ((totalRevenue - totalCogs) / totalRevenue) * 100 : 0;

    return {
      atv,
      profitMargin,
      itemsPerReceipt,
      totalRevenue,
      totalCogs,
      totalRevenueByCurrency: roundedRevenueByCurrency
    };
  }

  async getLowStockItems(companyId: number, branchId?: number): Promise<(Product & { categoryName?: string })[]> {
    if (branchId) {
      const results = await db
        .select({
          product: products,
          categoryName: productCategories.name,
          branchStockLevel: sql<string>`COALESCE(${branchStocks.stockLevel}, 0)`,
        })
        .from(products)
        .leftJoin(productCategories, eq(products.category, productCategories.name))
        .leftJoin(branchStocks, and(
          eq(branchStocks.productId, products.id),
          eq(branchStocks.branchId, branchId),
        ))
        .where(and(
          eq(products.companyId, companyId),
          eq(products.isTracked, true),
          sql`COALESCE(${branchStocks.stockLevel}, 0) <= ${products.lowStockThreshold}`,
        ))
        .orderBy(sql`COALESCE(${branchStocks.stockLevel}, 0)`);

      return results.map(({ product, categoryName, branchStockLevel }) => ({
        ...product,
        stockLevel: branchStockLevel,
        categoryName: categoryName || undefined,
      }));
    }

    const results = await db
      .select({
        product: products,
        categoryName: productCategories.name
      })
      .from(products)
      .leftJoin(productCategories, eq(products.category, productCategories.name))
      .where(and(
        eq(products.companyId, companyId),
        eq(products.isTracked, true),
        sql`${products.stockLevel} <= ${products.lowStockThreshold}`
      ))
      .orderBy(products.stockLevel);

    return results.map(r => ({
      ...r.product,
      categoryName: r.categoryName || undefined
    }));
  }

  async getReportStockOnHand(companyId: number, ownerGroup?: string): Promise<{ currency: string; productId: number; name: string; sku: string | null; category: string | null; stockLevel: string; unitCost: string; totalValue: string }[]> {
    const valuationRows = await this.getStockValuationReport(companyId, ownerGroup);
    return valuationRows
      .map((row) => ({
        productId: row.productId,
        name: row.name,
        sku: row.sku,
        category: row.category ?? null,
        stockLevel: String(row.stockLevel || "0"),
        unitCost: String(row.unitCost || "0"),
        currency: row.currency,
        valuationMethod: row.valuationMethod,
        totalValue: String(row.totalValue ?? row.totalValuation ?? "0"),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getAbcAnalysis(
    companyId: number,
    ownerGroup?: string,
    branchId?: number,
    startDate?: Date,
    endDate?: Date,
  ): Promise<{
    productId: number;
    name: string;
    sku: string | null;
    quantity: number;
    revenue: number;
    share: number;
    cumulativeShare: number;
    category: "A" | "B" | "C";
  }[]> {
    const defaultStart = new Date();
    defaultStart.setDate(defaultStart.getDate() - 30);
    const effectiveStart = startDate && !Number.isNaN(startDate.getTime()) ? startDate : defaultStart;

    // 1. Get revenue by product
    const filters: any[] = [
      eq(invoices.companyId, companyId),
      gte(invoices.issueDate, effectiveStart),
      ne(invoices.status, 'cancelled'),
      ne(invoices.status, 'draft')
    ];
    if (endDate && !Number.isNaN(endDate.getTime())) {
      filters.push(lte(invoices.issueDate, endDate));
    }
    if (branchId) {
      filters.push(eq(invoices.branchId, branchId));
    }
    const ownerGroupFilter = buildOwnerGroupSql(products.ownerGroup, ownerGroup);
    if (ownerGroupFilter) {
      filters.push(ownerGroupFilter);
    }

    const productRevenue = await db
      .select({
        productId: products.id,
        name: products.name,
        sku: products.sku,
        quantity: invoiceItems.quantity,
        lineTotal: invoiceItems.lineTotal,
        exchangeRate: invoices.exchangeRate,
        transactionType: invoices.transactionType,
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .innerJoin(products, eq(invoiceItems.productId, products.id))
      .where(and(...filters));

    const byProduct = new Map<number, { productId: number; name: string; sku: string | null; quantity: number; revenue: number }>();
    for (const row of productRevenue) {
      const rate = Number(row.exchangeRate || 1) || 1;
      const existing = byProduct.get(row.productId) || {
        productId: row.productId,
        name: row.name,
        sku: row.sku,
        quantity: 0,
        revenue: 0,
      };
      const sign = row.transactionType === "CreditNote" ? -1 : 1;
      existing.quantity += sign * Number(row.quantity || 0);
      existing.revenue += sign * Number(row.lineTotal || 0) / rate;
      byProduct.set(row.productId, existing);
    }

    const productRevenueUsd = Array.from(byProduct.values())
      .map(row => ({
        ...row,
        quantity: Math.round(row.quantity * 100) / 100,
        revenue: Math.round(row.revenue * 100) / 100,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const totalRevenue = productRevenueUsd.reduce((sum, p) => sum + Number(p.revenue), 0);

    if (totalRevenue === 0) return [];

    let currentCumulative = 0;
    return productRevenueUsd.map((p, index) => {
      const revenue = Number(p.revenue);
      const share = (revenue / totalRevenue) * 100;
      currentCumulative += share;

      let category: "A" | "B" | "C" = "C";
      if (index === 0 || currentCumulative <= 70) category = "A";
      else if (currentCumulative <= 90) category = "B";

      return {
        productId: p.productId,
        name: p.name,
        sku: p.sku,
        quantity: p.quantity,
        revenue,
        share,
        cumulativeShare: currentCumulative,
        category
      };
    });
  }

  async getReportInventoryMovements(companyId: number, start: Date, end: Date, ownerGroup?: string): Promise<{ currency: string; transactionId: number; date: string; productName: string; type: string; quantity: string; unitCost: string | null; reference: string | null; notes: string | null }[]> {
    const filters: any[] = [
      eq(inventoryTransactions.companyId, companyId),
      gte(inventoryTransactions.createdAt, start),
      lte(inventoryTransactions.createdAt, end)
    ];
    const ownerGroupFilter = buildOwnerGroupSql(products.ownerGroup, ownerGroup);
    if (ownerGroupFilter) {
      filters.push(ownerGroupFilter);
    }
    const results = await db.select({
      transactionId: inventoryTransactions.id,
      date: inventoryTransactions.createdAt,
      productName: products.name,
      type: inventoryTransactions.type,
      quantity: inventoryTransactions.quantity,
      unitCost: inventoryTransactions.unitCost,
      reference: inventoryTransactions.referenceId,
      notes: inventoryTransactions.notes
    })
      .from(inventoryTransactions)
      .innerJoin(products, eq(inventoryTransactions.productId, products.id))
      .where(and(...filters))
      .orderBy(desc(inventoryTransactions.createdAt));

    const currency = baseCurrencyOf(await this.getCompany(companyId));
    return results.map(r => ({
      currency,
      ...r,
      date: r.date?.toISOString() || "",
      quantity: String(r.quantity),
      unitCost: r.unitCost ? String(r.unitCost) : null
    }));
  }

  async getReportStockAdjustments(companyId: number, start: Date, end: Date, ownerGroup?: string): Promise<{ currency: string; transactionId: number; date: string; productName: string; sku: string | null; type: string; quantity: string; unitCost: string | null; totalCost: string | null; referenceType: string | null; reference: string | null; notes: string | null; userName: string | null }[]> {
    const filters: any[] = [
      eq(inventoryTransactions.companyId, companyId),
      gte(inventoryTransactions.createdAt, start),
      lte(inventoryTransactions.createdAt, end),
      inArray(inventoryTransactions.type, ["ADJUSTMENT", "SHRINKAGE", "CORRECTION", "DAMAGE", "EXPIRY"])
    ];
    const ownerGroupFilter = buildOwnerGroupSql(products.ownerGroup, ownerGroup);
    if (ownerGroupFilter) {
      filters.push(ownerGroupFilter);
    }

    const results = await db.select({
      transactionId: inventoryTransactions.id,
      date: inventoryTransactions.createdAt,
      productName: products.name,
      sku: products.sku,
      type: inventoryTransactions.type,
      quantity: inventoryTransactions.quantity,
      unitCost: inventoryTransactions.unitCost,
      totalCost: inventoryTransactions.totalCost,
      referenceType: inventoryTransactions.referenceType,
      reference: inventoryTransactions.referenceId,
      notes: inventoryTransactions.notes,
      userName: users.username
    })
      .from(inventoryTransactions)
      .innerJoin(products, eq(inventoryTransactions.productId, products.id))
      .leftJoin(users, eq(inventoryTransactions.createdBy, users.id))
      .where(and(...filters))
      .orderBy(desc(inventoryTransactions.createdAt));

    const currency = baseCurrencyOf(await this.getCompany(companyId));
    return results.map(r => ({
      currency,
      transactionId: r.transactionId,
      date: r.date?.toISOString() || "",
      productName: r.productName,
      sku: r.sku,
      type: r.type,
      quantity: String(r.quantity),
      unitCost: r.unitCost ? String(r.unitCost) : null,
      totalCost: r.totalCost ? String(r.totalCost) : null,
      referenceType: r.referenceType,
      reference: r.reference,
      notes: r.notes,
      userName: r.userName
    }));
  }

  async getReportPurchaseHistory(companyId: number, start: Date, end: Date, ownerGroup?: string): Promise<{ currency: string; transactionId: number; date: string; productName: string; supplierName: string | null; quantity: string; unitCost: string; totalCost: string; reference: string | null }[]> {
    const filters: any[] = [
      eq(inventoryTransactions.companyId, companyId),
      eq(inventoryTransactions.type, 'STOCK_IN'),
      gte(inventoryTransactions.createdAt, start),
      lte(inventoryTransactions.createdAt, end)
    ];
    const ownerGroupFilter = buildOwnerGroupSql(products.ownerGroup, ownerGroup);
    if (ownerGroupFilter) {
      filters.push(ownerGroupFilter);
    }
    const results = await db.select({
      transactionId: inventoryTransactions.id,
      date: inventoryTransactions.createdAt,
      productName: products.name,
      supplierName: suppliers.name,
      quantity: inventoryTransactions.quantity,
      unitCost: inventoryTransactions.unitCost,
      totalCost: inventoryTransactions.totalCost,
      reference: inventoryTransactions.referenceId
    })
      .from(inventoryTransactions)
      .innerJoin(products, eq(inventoryTransactions.productId, products.id))
      .leftJoin(suppliers, eq(inventoryTransactions.supplierId, suppliers.id))
      .where(and(...filters))
      .orderBy(desc(inventoryTransactions.createdAt));

    const currency = baseCurrencyOf(await this.getCompany(companyId));
    return results.map(r => ({
      currency,
      ...r,
      date: r.date?.toISOString() || "",
      quantity: String(r.quantity),
      unitCost: String(r.unitCost || "0"),
      totalCost: String(r.totalCost || "0")
    }));
  }

  async getReportDeadStock(companyId: number, start: Date, end: Date, branchId?: number): Promise<any[]> {
    const productRows = await db.select().from(products).where(eq(products.companyId, companyId));
    const salesRows = await db.select({
      productId: invoiceItems.productId,
      issueDate: invoices.issueDate,
      quantity: invoiceItems.quantity,
    })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .where(and(
        eq(invoices.companyId, companyId),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, "CreditNote"),
        ne(invoices.status, "cancelled"),
        ne(invoices.status, "draft")
      ));

    const salesByProduct = new Map<number, { lastSoldAt: Date; quantitySold: number }>();
    for (const row of salesRows) {
      if (!row.productId || !row.issueDate) continue;
      const existing = salesByProduct.get(row.productId);
      const issueDate = new Date(row.issueDate);
      if (!existing || issueDate > existing.lastSoldAt) {
        salesByProduct.set(row.productId, {
          lastSoldAt: issueDate,
          quantitySold: (existing?.quantitySold || 0) + Number(row.quantity || 0),
        });
      } else {
        existing.quantitySold += Number(row.quantity || 0);
      }
    }

    const asOf = end || new Date();
    return productRows
      .map(product => {
        const sale = salesByProduct.get(product.id);
        const daysSinceLastSale = sale
          ? Math.floor((asOf.getTime() - sale.lastSoldAt.getTime()) / 86400000)
          : 9999;
        const stockLevel = Number(product.stockLevel || 0);
        return {
          productId: product.id,
          part: product.name,
          sku: product.sku,
          category: product.category || "Uncategorized",
          brand: product.brandName,
          stockLevel: stockLevel.toFixed(2),
          stockValue: (stockLevel * Number(product.costPrice || 0)).toFixed(2),
          lastSoldAt: sale?.lastSoldAt.toISOString().slice(0, 10) || "Never",
          daysSinceLastSale,
          ageingBucket: daysSinceLastSale >= 90 ? "90+ days" : daysSinceLastSale >= 60 ? "60-89 days" : daysSinceLastSale >= 30 ? "30-59 days" : "Active",
        };
      })
      .filter(row => Number(row.stockLevel) > 0 && row.daysSinceLastSale >= 30)
      .sort((a, b) => b.daysSinceLastSale - a.daysSinceLastSale);
  }

  async getReportProfitMargins(companyId: number, start: Date, end: Date, branchId?: number): Promise<any[]> {
    const rows = await db.select({
      item: {
        productId: invoiceItems.productId, description: invoiceItems.description, quantity: invoiceItems.quantity,
        lineTotal: invoiceItems.lineTotal, cogsAmount: invoiceItems.cogsAmount,
      },
      invoice: { exchangeRate: invoices.exchangeRate, currency: invoices.currency },
      product: { name: products.name, category: products.category, brandName: products.brandName, costPrice: products.costPrice },
      userName: users.name,
      username: users.username,
      userEmail: users.email,
    })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .leftJoin(products, eq(invoiceItems.productId, products.id))
      .leftJoin(users, eq(invoices.createdBy, users.id))
      .where(and(
        bookCompany(invoices, companyId),
        gte(invoices.issueDate, start),
        lte(invoices.issueDate, end),
        ne(invoices.transactionType, "CreditNote"),
        ...(branchId ? [eq(invoices.branchId, branchId)] : []),
        ne(invoices.status, "cancelled"),
        ne(invoices.status, "draft")
      ));

    const latestSuppliers = await db.selectDistinctOn([inventoryTransactions.productId], {
      productId: inventoryTransactions.productId,
      supplierName: suppliers.name,
    })
      .from(inventoryTransactions)
      .innerJoin(suppliers, eq(inventoryTransactions.supplierId, suppliers.id))
      .where(and(eq(inventoryTransactions.companyId, companyId), eq(inventoryTransactions.type, "STOCK_IN")))
      .orderBy(inventoryTransactions.productId, desc(inventoryTransactions.createdAt));

    const supplierByProduct = new Map<number, string>();
    for (const row of latestSuppliers) {
      if (!supplierByProduct.has(row.productId) && row.supplierName) {
        supplierByProduct.set(row.productId, row.supplierName);
      }
    }

    const rateOf = await this.reportRates(companyId);
    const buckets = new Map<string, any>();
    const addBucket = (dimensionType: string, dimension: string, revenue: number, cogs: number, quantity: number) => {
      const key = `${dimensionType}:${dimension}`;
      const existing = buckets.get(key) || { dimensionType, dimension, quantitySold: 0, revenue: 0, cogs: 0, grossProfit: 0, marginPercent: 0 };
      existing.quantitySold += quantity;
      existing.revenue += revenue;
      existing.cogs += cogs;
      existing.grossProfit = existing.revenue - existing.cogs;
      existing.marginPercent = existing.revenue > 0 ? (existing.grossProfit / existing.revenue) * 100 : 0;
      buckets.set(key, existing);
    };

    for (const row of rows) {
      const quantity = Number(row.item.quantity || 0);
      const rate = rateOf(row.invoice.exchangeRate, row.invoice.currency);
      const revenue = this.roundMoney(Number(row.item.lineTotal || 0) / rate);
      const cogs = Number(row.item.cogsAmount ?? (Number(row.product?.costPrice || 0) * quantity));
      const salesperson = row.userName || row.username || row.userEmail || "System";
      const supplier = row.item.productId ? supplierByProduct.get(row.item.productId) || "No Supplier" : "No Supplier";

      addBucket("Item", row.product?.name || row.item.description, revenue, cogs, quantity);
      addBucket("Category", row.product?.category || "Uncategorized", revenue, cogs, quantity);
      addBucket("Brand", row.product?.brandName || "No Brand", revenue, cogs, quantity);
      addBucket("Supplier", supplier, revenue, cogs, quantity);
      addBucket("Salesperson", salesperson, revenue, cogs, quantity);
    }

    const currency = baseCurrencyOf(await this.getCompany(companyId));
    return Array.from(buckets.values())
      .sort((a, b) => b.grossProfit - a.grossProfit)
      .map(row => ({
        ...row, currency,
        quantitySold: row.quantitySold.toFixed(2),
        revenue: row.revenue.toFixed(2),
        cogs: row.cogs.toFixed(2),
        grossProfit: row.grossProfit.toFixed(2),
        marginPercent: row.marginPercent.toFixed(2),
      }));
  }

  // Stock Takes Implementation
  async getStockTakes(companyId: number): Promise<StockTake[]> {
    return await db.select().from(stockTakes).where(eq(stockTakes.companyId, companyId)).orderBy(desc(stockTakes.createdAt));
  }

  async getStockTake(id: number, companyId?: number): Promise<(StockTake & { items: (StockTakeItem & { product: Product })[] }) | undefined> {
    const [stockTake] = await db.select().from(stockTakes)
      .where(companyId ? and(eq(stockTakes.id, id), eq(stockTakes.companyId, companyId)) : eq(stockTakes.id, id));
    if (!stockTake) return undefined;

    const itemsWithProducts = await db
      .select({
        item: stockTakeItems,
        product: products
      })
      .from(stockTakeItems)
      .innerJoin(products, eq(stockTakeItems.productId, products.id))
      .where(and(eq(stockTakeItems.stockTakeId, id), eq(products.companyId, stockTake.companyId)));

    return {
      ...stockTake,
      items: itemsWithProducts.map(r => ({
        ...r.item,
        product: r.product
      }))
    };
  }

  async createStockTake(data: InsertStockTake): Promise<StockTake> {
    const [stockTake] = await db.insert(stockTakes).values(data).returning();
    return stockTake;
  }

  async updateStockTake(id: number, data: Partial<StockTake>, companyId?: number): Promise<StockTake> {
    const [updated] = await db.update(stockTakes)
      .set(data)
      .where(companyId ? and(eq(stockTakes.id, id), eq(stockTakes.companyId, companyId)) : eq(stockTakes.id, id))
      .returning();
    if (!updated) throw new Error("Stock take not found");
    return updated;
  }

  async createStockTakeItems(items: InsertStockTakeItem[], companyId?: number): Promise<void> {
    if (items.length === 0) return;
    if (companyId) {
      const stockTakeIds = Array.from(new Set(items.map(item => Number(item.stockTakeId))));
      const owned = await db.select({ id: stockTakes.id }).from(stockTakes)
        .where(and(eq(stockTakes.companyId, companyId), inArray(stockTakes.id, stockTakeIds)));
      if (owned.length !== stockTakeIds.length) throw new Error("Stock take not found for this company");
      const productIds = Array.from(new Set(items.map(item => Number(item.productId)).filter(id => Number.isInteger(id) && id > 0)));
      if (productIds.length) {
        const ownedProducts = await db.select({ id: products.id }).from(products)
          .where(and(eq(products.companyId, companyId), inArray(products.id, productIds)));
        if (ownedProducts.length !== productIds.length) throw new Error("Product not found for this company");
      }
    }
    await db.insert(stockTakeItems).values(items);
  }

  async updateStockTakeItem(id: number, data: Partial<StockTakeItem>, companyId?: number): Promise<void> {
    await db.update(stockTakeItems)
      .set(data)
      .where(companyId
        ? and(
            eq(stockTakeItems.id, id),
            inArray(stockTakeItems.stockTakeId, db.select({ id: stockTakes.id }).from(stockTakes).where(eq(stockTakes.companyId, companyId))),
          )
        : eq(stockTakeItems.id, id));
  }

  async deleteStockTakeItem(id: number): Promise<void> {
    await db.delete(stockTakeItems).where(eq(stockTakeItems.id, id));
  }
  // --- PHARMACY / BATCHES / VARIATIONS CRUD ---
  async getProductVariations(productId: number): Promise<ProductVariation[]> {
    return await db.select().from(productVariations).where(eq(productVariations.productId, productId)).orderBy(productVariations.id);
  }

  async createProductVariation(variation: InsertProductVariation): Promise<ProductVariation> {
    const [newVariation] = await db.insert(productVariations).values(variation).returning();
    return newVariation;
  }

  async getProductBatches(productId: number): Promise<ProductBatch[]> {
    return await db.select().from(productBatches).where(eq(productBatches.productId, productId)).orderBy(productBatches.expiryDate);
  }

  async getExpiringBatches(companyId: number, days: number): Promise<any[]> {
    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() + days);

    const rows = await db.select({
      batch: productBatches,
      product: products
    })
    .from(productBatches)
    .innerJoin(products, eq(productBatches.productId, products.id))
    .where(and(
      eq(products.companyId, companyId),
      eq(products.batchTrackingEnabled, true),
      sql`${productBatches.expiryDate} <= ${thresholdDate.toISOString()}`,
      sql`${productBatches.stockLevel}::numeric > 0`
    ))
    .orderBy(productBatches.expiryDate);

    return rows.map(r => ({
      ...r.batch,
      productName: r.product.name,
      productSku: r.product.sku
    }));
  }

  async createProductBatch(batch: InsertProductBatch): Promise<ProductBatch> {
    const [newBatch] = await db.insert(productBatches).values(batch).returning();
    return newBatch;
  }

  async getActiveBatches(productId: number): Promise<ProductBatch[]> {
    return await db.select().from(productBatches).where(
      and(
        eq(productBatches.productId, productId),
        eq(productBatches.isExpired, false),
        gt(productBatches.stockLevel, "0")
      )
    ).orderBy(productBatches.expiryDate); // FEFO: First Expiry, First Out
  }

  // --- RESTAURANT & BOM CRUD ---

  async getRestaurantSections(companyId: number): Promise<RestaurantSection[]> {
    return await db.select().from(restaurantSections).where(eq(restaurantSections.companyId, companyId)).orderBy(restaurantSections.id);
  }

  async createRestaurantSection(section: InsertRestaurantSection): Promise<RestaurantSection> {
    const [newSection] = await db.insert(restaurantSections).values(section).returning();
    return newSection;
  }

  async getRestaurantTables(sectionId: number): Promise<RestaurantTable[]> {
    return await db.select().from(restaurantTables).where(eq(restaurantTables.sectionId, sectionId)).orderBy(restaurantTables.id);
  }

  async updateRestaurantTable(id: number, table: Partial<RestaurantTable>): Promise<RestaurantTable> {
    const [updated] = await db.update(restaurantTables).set(table).where(eq(restaurantTables.id, id)).returning();
    return updated;
  }

  async createRestaurantTable(table: InsertRestaurantTable): Promise<RestaurantTable> {
    const [newTable] = await db.insert(restaurantTables).values(table).returning();
    return newTable;
  }

  async getRecipeItems(productId: number): Promise<any[]> {
    return await db
      .select({
        id: recipeItems.id,
        ingredientId: recipeItems.ingredientProductId,
        ingredientName: products.name,
        quantity: recipeItems.quantity,
        unit: recipeItems.unit,
        unitCost: products.costPrice
      })
      .from(recipeItems)
      .innerJoin(products, eq(recipeItems.ingredientProductId, products.id))
      .where(eq(recipeItems.parentProductId, productId));
  }

    async setRecipeItems(productId: number, items: InsertRecipeItem[]): Promise<void> {
    await db.transaction(async (tx) => {
      const { recipeItems, products, billOfMaterials, bomItems } = await import("@shared/schema.js");
      const { eq, and } = await import("drizzle-orm");

      await tx.delete(recipeItems).where(eq(recipeItems.parentProductId, productId));
      
      const [prod] = await tx.select().from(products).where(eq(products.id, productId));
      if (!prod) return;

      if (items.length > 0) {
        await tx.insert(recipeItems).values(items);
        await tx.update(products).set({ hasRecipe: true }).where(eq(products.id, productId));
        
        // Sync with Bill of Materials system
        const bomName = `${prod.name} Recipe`;
        let [bom] = await tx.select().from(billOfMaterials).where(and(eq(billOfMaterials.productId, productId), eq(billOfMaterials.name, bomName)));
        
        if (!bom) {
           [bom] = await tx.insert(billOfMaterials).values({
               companyId: prod.companyId,
               productId: prod.id,
               name: bomName,
               version: "1.0",
               isActive: true
           }).returning();
        } else {
           await tx.update(billOfMaterials).set({ isActive: true }).where(eq(billOfMaterials.id, bom.id));
        }
        
        await tx.delete(bomItems).where(eq(bomItems.bomId, bom.id));
        
        const linesToInsert = items.map(item => ({
            bomId: bom.id,
            componentProductId: item.ingredientProductId,
            quantity: String(item.quantity),
            unitOfMeasure: item.unit
        }));
        await tx.insert(bomItems).values(linesToInsert);

      } else {
        await tx.update(products).set({ hasRecipe: false }).where(eq(products.id, productId));
        const bomName = `${prod.name} Recipe`;
        const [bom] = await tx.select().from(billOfMaterials).where(and(eq(billOfMaterials.productId, productId), eq(billOfMaterials.name, bomName)));
        if (bom) {
           await tx.update(billOfMaterials).set({ isActive: false }).where(eq(billOfMaterials.id, bom.id));
        }
      }
    });
  }

  async getActiveOrders(companyId: number): Promise<any[]> {
    const orders = await db.select()
      .from(invoices)
      .where(
        and(
          eq(invoices.companyId, companyId),
          inArray(invoices.orderStatus, ['pending', 'preparing', 'ready']),
          gte(invoices.issueDate, new Date(new Date().setHours(0, 0, 0, 0)))
        )
      )
      .orderBy(desc(invoices.createdAt));

    if (orders.length === 0) return [];

    const orderIds = orders.map(o => o.id);
    const items = await db.select({
      item: invoiceItems,
      product: products
    })
      .from(invoiceItems)
      .leftJoin(products, eq(invoiceItems.productId, products.id))
      .where(inArray(invoiceItems.invoiceId, orderIds));

    return orders.map(o => ({
      ...o,
      items: items.filter(i => i.item.invoiceId === o.id).map(i => ({
        ...i.item,
        productName: i.product?.name
      }))
    }));
  }

  // Branches Implementation
  async getBranches(companyId: number): Promise<Branch[]> {
    return await db.select().from(branches).where(eq(branches.companyId, companyId));
  }

  async getBranch(id: number): Promise<Branch | undefined> {
    const [branch] = await db.select().from(branches).where(eq(branches.id, id));
    return branch;
  }

  async createBranch(data: InsertBranch): Promise<Branch> {
    const [branch] = await db.insert(branches).values(data).returning();
    return branch;
  }

  async updateBranch(id: number, data: Partial<Branch>): Promise<Branch> {
    const [branch] = await db
      .update(branches)
      .set(data)
      .where(eq(branches.id, id))
      .returning();
    return branch;
  }

  async deleteBranch(id: number): Promise<void> {
    await db.delete(branches).where(eq(branches.id, id));
  }

  // Cost Centers Implementation
  async getCostCenters(companyId: number): Promise<CostCenter[]> {
    return await db.select().from(costCenters).where(eq(costCenters.companyId, companyId));
  }

  async getCostCenter(id: number): Promise<CostCenter | undefined> {
    const [costCenter] = await db.select().from(costCenters).where(eq(costCenters.id, id));
    return costCenter;
  }

  async createCostCenter(data: InsertCostCenter): Promise<CostCenter> {
    const [costCenter] = await db.insert(costCenters).values(data).returning();
    return costCenter;
  }

  async updateCostCenter(id: number, data: Partial<CostCenter>): Promise<CostCenter> {
    const [costCenter] = await db
      .update(costCenters)
      .set(data)
      .where(eq(costCenters.id, id))
      .returning();
    return costCenter;
  }

  async deleteCostCenter(id: number): Promise<void> {
    await db.delete(costCenters).where(eq(costCenters.id, id));
  }

  async getUserBranches(userId: string): Promise<Branch[]> {
    const result = await db
      .select({
        branch: branches
      })
      .from(branchUsers)
      .innerJoin(branches, eq(branchUsers.branchId, branches.id))
      .where(eq(branchUsers.userId, userId));

    return result.map(r => r.branch);
  }

  async addUserToBranch(userId: string, branchId: number, role: string = "staff"): Promise<void> {
    await db.insert(branchUsers).values({
      userId,
      branchId,
      role
    }).onConflictDoNothing();
  }

  // Branch Stock Implementation
  async getBranchStock(branchId: number, productId: number): Promise<BranchStock | undefined> {
    const [stock] = await db
      .select()
      .from(branchStocks)
      .where(
        and(
          eq(branchStocks.branchId, branchId),
          eq(branchStocks.productId, productId)
        )
      );
    return stock;
  }

  async updateBranchStock(branchId: number, productId: number, stockLevel: string): Promise<void> {
    await db
      .insert(branchStocks)
      .values({
        branchId,
        productId,
        stockLevel
      })
      .onConflictDoUpdate({
        target: [branchStocks.branchId, branchStocks.productId],
        set: { stockLevel }
      });
  }

  async getBranchStocks(branchId: number): Promise<(BranchStock & { product: Product })[]> {
    const result = await db
      .select({
        stock: branchStocks,
        product: products
      })
      .from(branchStocks)
      .innerJoin(products, eq(branchStocks.productId, products.id))
      .where(eq(branchStocks.branchId, branchId));

    return result.map(r => ({
      ...r.stock,
      product: r.product
    }));
  }

  // Branch product catalog implementation
  async getBranchProductIds(branchId: number): Promise<number[]> {
    const rows = await db
      .select({ productId: branchProducts.productId })
      .from(branchProducts)
      .where(and(
        eq(branchProducts.branchId, branchId),
        eq(branchProducts.isAvailable, true),
      ));
    return rows.map((row) => row.productId);
  }

  async addBranchProduct(branchId: number, productId: number): Promise<void> {
    await db.transaction(async (tx) => {
      await tx
        .insert(branchProducts)
        .values({ branchId, productId })
        .onConflictDoNothing();
      await tx
        .update(branches)
        .set({ productCatalogEnabled: true })
        .where(eq(branches.id, branchId));
    });
  }

  async setBranchProductIds(branchId: number, productIds: number[], catalogEnabled = true): Promise<void> {
    const uniqueIds = Array.from(new Set(productIds.map(Number).filter((id) => Number.isFinite(id))));

    await db.transaction(async (tx) => {
      await tx.delete(branchProducts).where(eq(branchProducts.branchId, branchId));

      if (uniqueIds.length > 0) {
        await tx
          .insert(branchProducts)
          .values(uniqueIds.map((productId) => ({ branchId, productId })))
          .onConflictDoNothing();
      }

      await tx
        .update(branches)
        .set({ productCatalogEnabled: catalogEnabled })
        .where(eq(branches.id, branchId));
    });
  }

  // --- ACCOUNTING IMPLEMENTATION ---

  async getAccounts(companyId: number): Promise<Account[]> {
    let companyAccounts = await db.select().from(accounts).where(eq(accounts.companyId, companyId)).orderBy(accounts.code);
    if (companyAccounts.length === 0) {
      await this.initializeCompanyAccounts(companyId);
      companyAccounts = await db.select().from(accounts).where(eq(accounts.companyId, companyId)).orderBy(accounts.code);
    }
    return companyAccounts;
  }

  async getAccountByCode(companyId: number, code: string): Promise<Account | undefined> {
    const [account] = await db.select().from(accounts).where(and(eq(accounts.companyId, companyId), eq(accounts.code, code)));
    return account;
  }

  async getAccountById(companyId: number, id: number): Promise<Account | undefined> {
    const [account] = await db.select().from(accounts)
      .where(and(eq(accounts.id, id), eq(accounts.companyId, companyId)));
    return account;
  }

  async generateAccountCode(companyId: number, type?: string, category?: string, tx?: any): Promise<string> {
    const executor = tx || db;
    const range = getAccountCodeRange(type, category);
    const companyAccounts = await executor
      .select({ code: accounts.code })
      .from(accounts)
      .where(eq(accounts.companyId, companyId));

    const usedCodes = new Set(companyAccounts.map((account: { code: string }) => account.code));
    const numericCodes = companyAccounts
      .map((account: { code: string }) => Number(account.code))
      .filter((code: number) => Number.isFinite(code) && code >= range.start && code <= range.end);

    let nextCode = numericCodes.length > 0 ? Math.max(...numericCodes) + 10 : range.start;
    while (usedCodes.has(String(nextCode)) && nextCode <= range.end) {
      nextCode += 10;
    }
    if (nextCode > range.end) {
      throw new Error(`No available account codes remain in the ${range.start}-${range.end} range`);
    }
    return String(nextCode);
  }

  async createAccount(data: InsertAccount): Promise<Account> {
    return await db.transaction(async (tx) => {
      const code = data.code?.trim() || await this.generateAccountCode(data.companyId, data.type, data.category || undefined, tx);
      const [account] = await tx.insert(accounts).values({ ...data, code }).returning();
      return account;
    });
  }

  async initializeCompanyAccounts(companyId: number, tx?: any): Promise<void> {
    const executeInTx = async (t: any) => {
      const defaultAccounts = [
        ...SUPPLEMENTAL_SYSTEM_ACCOUNTS,
        // --- ASSETS ---
        // Current Assets
        { code: "1000", name: "Cash & Cash Equivalents", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-7", category: "Current Assets", cashFlowCategory: "Operating", isControlAccount: true, isSystem: true },
        { code: "1001", name: "Petty Cash", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-7", category: "Current Assets", cashFlowCategory: "Operating", isControlAccount: false, isSystem: true },
        { code: "1002", name: "Short-term Investments", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-9", category: "Current Assets", cashFlowCategory: "Investing", isControlAccount: false, isSystem: true },
        { code: "1005", name: "Work-in-Progress Inventory", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-2", category: "Current Assets", isControlAccount: true, isSystem: true },
        { code: "1008", name: "Inter-Branch Receivables", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: true, isSystem: true },
        { code: "1009", name: "Allowance for Doubtful Accounts", type: "ASSET", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Current Assets", isControlAccount: true, isSystem: true },
        { code: "1013", name: "VAT Receivable", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        { code: "1014", name: "Tax Refund Receivable", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        { code: "1015", name: "Supplier Prepayments", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        { code: "1006", name: "Prepaid Expenses", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        { code: "1007", name: "Other Current Assets", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        { code: "1010", name: "Sales Tax Receivable", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        { code: "1011", name: "Purchase Tax Receivable", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        { code: "1012", name: "Input Tax Receivable", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        { code: "1200", name: "Trade Receivables", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-9", category: "Current Assets", isControlAccount: true, isSystem: true },
        { code: "1300", name: "Inventory", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-2", category: "Current Assets", isControlAccount: true, isSystem: true },
        { code: "1400", name: "Prepayments", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        { code: "1420", name: "VAT Input Recoverable", type: "ASSET", subType: "Current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Current Assets", isControlAccount: false, isSystem: true },
        
        // Non-Current Assets
        { code: "1500", name: "Property, Plant and Equipment", type: "ASSET", subType: "Non-current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-16", category: "Non-current Assets", cashFlowCategory: "Investing", isControlAccount: true, isSystem: true },
        { code: "1501", name: "Buildings", type: "ASSET", subType: "Non-current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-16", category: "Non-current Assets", cashFlowCategory: "Investing", isControlAccount: false, isSystem: true },
        { code: "1502", name: "Machinery & Equipment", type: "ASSET", subType: "Non-current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-16", category: "Non-current Assets", cashFlowCategory: "Investing", isControlAccount: false, isSystem: true },
        { code: "1503", name: "Vehicles", type: "ASSET", subType: "Non-current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-16", category: "Non-current Assets", cashFlowCategory: "Investing", isControlAccount: false, isSystem: true },
        { code: "1504", name: "Furniture & Fixtures", type: "ASSET", subType: "Non-current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-16", category: "Non-current Assets", cashFlowCategory: "Investing", isControlAccount: false, isSystem: true },
        { code: "1505", name: "Computer Equipment", type: "ASSET", subType: "Non-current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-16", category: "Non-current Assets", cashFlowCategory: "Investing", isControlAccount: false, isSystem: true },
        { code: "1506", name: "Accumulated Depreciation", type: "ASSET", subType: "Non-current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-16", category: "Non-current Assets", isControlAccount: true, isSystem: true },
        { code: "1600", name: "Right-of-Use Assets", type: "ASSET", subType: "Non-current", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-16", category: "Non-current Assets", isControlAccount: false, isSystem: true },
        { code: "1700", name: "Intangibles", type: "ASSET", subType: "Non-current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-38", category: "Non-current Assets", cashFlowCategory: "Investing", isControlAccount: false, isSystem: true },
        { code: "1800", name: "Deferred Tax Assets", type: "ASSET", subType: "Non-current", normalBalance: "DEBIT", ifrsMappingTag: "IAS-12", category: "Non-current Assets", isControlAccount: false, isSystem: true },

        // --- LIABILITIES ---
        // Current Liabilities
        { code: "2000", name: "Trade Payables", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Current Liabilities", isControlAccount: true, isSystem: true },
        { code: "2006", name: "Inter-Branch Payables", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Current Liabilities", isControlAccount: true, isSystem: true },
        { code: "2009", name: "Customer Prepayments", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-15", category: "Current Liabilities", isControlAccount: true, isSystem: true },
        { code: "2012", name: "Withholding Tax Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-37", category: "Current Liabilities", isControlAccount: true, isSystem: true },
        { code: "2013", name: "Payroll Tax Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-37", category: "Current Liabilities", isControlAccount: true, isSystem: true },
        { code: "2014", name: "Inter-Branch Clearing", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Current Liabilities", isControlAccount: true, isSystem: true },
        { code: "2001", name: "Short-term Loans", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Current Liabilities", isControlAccount: false, isSystem: true },
        { code: "2003", name: "Taxes Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-37", category: "Current Liabilities", isControlAccount: false, isSystem: true },
        { code: "2004", name: "Wages Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-19", category: "Current Liabilities", isControlAccount: false, isSystem: true },
        { code: "2005", name: "Unearned Revenue", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-15", category: "Current Liabilities", isControlAccount: false, isSystem: true },
        { code: "2007", name: "Sales Tax Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-37", category: "Current Liabilities", isControlAccount: false, isSystem: true },
        { code: "2008", name: "Purchase Tax Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-37", category: "Current Liabilities", isControlAccount: false, isSystem: true },
        { code: "2011", name: "VAT Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-37", category: "Current Liabilities", isControlAccount: false, isSystem: true },
        { code: "2100", name: "Accrued Expenses", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-37", category: "Current Liabilities", isControlAccount: false, isSystem: true },
        { code: "2200", name: "VAT Output Payable", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Current Liabilities", isControlAccount: false, isSystem: true },
        { code: "2250", name: "Contract Liabilities", type: "LIABILITY", subType: "Current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-15", category: "Current Liabilities", isControlAccount: false, isSystem: true },

        // Non-Current Liabilities
        { code: "2300", name: "Loans", type: "LIABILITY", subType: "Non-current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Non-current Liabilities", cashFlowCategory: "Financing", isControlAccount: false, isSystem: true },
        { code: "2400", name: "Lease Liabilities", type: "LIABILITY", subType: "Non-current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-16", category: "Non-current Liabilities", cashFlowCategory: "Financing", isControlAccount: false, isSystem: true },
        { code: "2500", name: "Deferred Tax Liabilities", type: "LIABILITY", subType: "Non-current", normalBalance: "CREDIT", ifrsMappingTag: "IAS-12", category: "Non-current Liabilities", isControlAccount: false, isSystem: true },

        { code: "2501", name: "Mortgages", type: "LIABILITY", subType: "Non-current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Non-current Liabilities", cashFlowCategory: "Financing", isControlAccount: false, isSystem: true },
        { code: "2502", name: "Bonds Payable", type: "LIABILITY", subType: "Non-current", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Non-current Liabilities", cashFlowCategory: "Financing", isControlAccount: false, isSystem: true },
        // --- EQUITY ---
        { code: "3000", name: "Share Capital", type: "EQUITY", subType: "Finance", normalBalance: "CREDIT", ifrsMappingTag: "IAS-32", category: "Equity", cashFlowCategory: "Financing", isControlAccount: false, isSystem: true },
        { code: "3100", name: "Current Year Earnings", type: "EQUITY", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Equity", isControlAccount: false, isSystem: true },
        { code: "3110", name: "Retained Earnings", type: "EQUITY", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Equity", isControlAccount: false, isSystem: true },
        { code: "3200", name: "Reserves", type: "EQUITY", subType: "Finance", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Equity", isControlAccount: false, isSystem: true },
        { code: "9999", name: "Suspense Account", type: "EQUITY", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Equity", isControlAccount: false, isSystem: true },

        { code: "3002", name: "Additional Paid-in Capital", type: "EQUITY", subType: "Finance", normalBalance: "CREDIT", ifrsMappingTag: "IAS-32", category: "Equity", cashFlowCategory: "Financing", isControlAccount: false, isSystem: true },
        { code: "3003", name: "Treasury Stock", type: "EQUITY", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IAS-32", category: "Equity", cashFlowCategory: "Financing", isControlAccount: false, isSystem: true },
        { code: "3105", name: "Opening Balance Equity", type: "EQUITY", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Equity", isControlAccount: false, isSystem: true },
        // --- REVENUE ---
        { code: "4000", name: "Revenue", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-15", category: "Revenue", isControlAccount: true, isSystem: true },
        { code: "4003", name: "Discount Income", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-15", category: "Revenue", isControlAccount: false, isSystem: true },
        { code: "4006", name: "Sales Returns & Allowances", type: "REVENUE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-15", category: "Revenue", isControlAccount: false, isSystem: true },
        { code: "4007", name: "Sales Discounts", type: "REVENUE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-15", category: "Revenue", isControlAccount: false, isSystem: true },
        { code: "4001", name: "Service Revenue", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-15", category: "Revenue", isControlAccount: false, isSystem: true },
        { code: "4002", name: "Commission Income", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-15", category: "Revenue", isControlAccount: false, isSystem: true },
        { code: "4004", name: "Product Sales", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-15", category: "Revenue", isControlAccount: false, isSystem: true },
        { code: "4005", name: "Freight Revenue", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-15", category: "Revenue", isControlAccount: false, isSystem: true },
        { code: "4500", name: "Interest Income", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Other Income", isControlAccount: false, isSystem: true },
        { code: "4501", name: "Dividend Income", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Other Income", isControlAccount: false, isSystem: true },
        { code: "4503", name: "Investment Income", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Other Income", isControlAccount: false, isSystem: true },
        { code: "4100", name: "Other Income", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Other Income", isControlAccount: false, isSystem: true },
        { code: "4504", name: "Rounding Gain", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-1", category: "Other Income", isControlAccount: false, isSystem: true },
        { code: "4505", name: "Foreign Exchange Gain", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-21", category: "Other Income", isControlAccount: false, isSystem: true },
        { code: "4506", name: "Bad Debt Recovery", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IFRS-9", category: "Other Income", isControlAccount: false, isSystem: true },
        { code: "4507", name: "Unrealized Exchange Gain", type: "REVENUE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-21", category: "Other Income", isControlAccount: false, isSystem: true },

        // --- EXPENSES ---
        { code: "5000", name: "Cost of Sales", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-2", category: "Cost of Sales", isControlAccount: false, isSystem: true },
        { code: "5001", name: "Inventory Adjustments", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-2", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5004", name: "Payroll Expenses", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-19", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5005", name: "Rent Expense", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-16", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5006", name: "Utilities", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5016", name: "Purchase Discounts", type: "EXPENSE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-2", category: "Cost of Sales", isControlAccount: false, isSystem: true },
        { code: "5017", name: "Purchase Returns", type: "EXPENSE", subType: "Operating", normalBalance: "CREDIT", ifrsMappingTag: "IAS-2", category: "Cost of Sales", isControlAccount: false, isSystem: true },
        { code: "5018", name: "Bad Debt Expense", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-9", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5019", name: "Depreciation Expense", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-16", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5002", name: "Purchase Price Variance", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-2", category: "Cost of Sales", isControlAccount: false, isSystem: true },
        { code: "5003", name: "Administrative Expenses", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5007", name: "Insurance", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5008", name: "Marketing & Advertising", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5009", name: "Professional Services", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5010", name: "Freight & Shipping", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-2", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5011", name: "Office Supplies", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5012", name: "Travel & Entertainment", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5013", name: "Repairs & Maintenance", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-16", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5014", name: "Training & Development", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5015", name: "Research & Development", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-38", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5501", name: "Investment Losses", type: "EXPENSE", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-9", category: "Finance Costs", isControlAccount: false, isSystem: true },
        { code: "5503", name: "Interest Expense", type: "EXPENSE", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-9", category: "Finance Costs", isControlAccount: false, isSystem: true },
        { code: "5505", name: "Professional Fees", type: "EXPENSE", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Finance Costs", isControlAccount: false, isSystem: true },
        { code: "5100", name: "Operating Expenses", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5200", name: "Finance Costs", type: "EXPENSE", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-9", category: "Finance Costs", isControlAccount: false, isSystem: true },
        { code: "5300", name: "Other Expenses", type: "EXPENSE", subType: "Operating", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Operating Expenses", isControlAccount: false, isSystem: true },
        { code: "5504", name: "Bank Charges", type: "EXPENSE", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IFRS-9", category: "Finance Costs", isControlAccount: false, isSystem: true },
        { code: "5506", name: "Rounding Loss", type: "EXPENSE", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IAS-1", category: "Finance Costs", isControlAccount: false, isSystem: true },
        { code: "5507", name: "Foreign Exchange Loss", type: "EXPENSE", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IAS-21", category: "Finance Costs", isControlAccount: false, isSystem: true },
        { code: "5508", name: "Unrealized Exchange Loss", type: "EXPENSE", subType: "Finance", normalBalance: "DEBIT", ifrsMappingTag: "IAS-21", category: "Finance Costs", isControlAccount: false, isSystem: true },
      ];

      for (const acc of defaultAccounts) {
        await t.insert(accounts).values({
          companyId,
          ...acc,
          isActive: true
        }).onConflictDoUpdate({
          target: [accounts.companyId, accounts.code],
          set: { 
            name: acc.name, 
            type: acc.type, 
            subType: acc.subType,
            category: acc.category, 
            normalBalance: acc.normalBalance,
            ifrsMappingTag: acc.ifrsMappingTag,
            isControlAccount: acc.isControlAccount,
            isSystem: acc.isSystem 
          }
        });
      }

      // Cleanup obsolete/orphan accounts that are not in defaultAccounts
      const defaultCodes = new Set(defaultAccounts.map(acc => acc.code));
      const allCompanyAccounts = await t.select().from(accounts).where(eq(accounts.companyId, companyId));
      for (const acc of allCompanyAccounts) {
        if (!defaultCodes.has(acc.code)) {
          try {
            // Nested transaction / savepoint to catch FK constraint errors safely without aborting the outer transaction
            await t.transaction(async (tx2: any) => {
              await tx2.delete(accounts).where(eq(accounts.id, acc.id));
            });
          } catch (e) {
            // If there's a constraint violation or any error, deactivate it and mark as not system
            await t.update(accounts).set({ isActive: false, isSystem: false }).where(eq(accounts.id, acc.id));
          }
        }
      }
    };
    
    if (tx) return await executeInTx(tx);
    return await db.transaction(executeInTx);
  }

  async createCashTransaction(data: { companyId: number, type: 'RECEIPT' | 'PAYMENT', bankAccountId: number, counterpartyAccountId: number, amount: number, date: Date, description: string, reference?: string, currency?: string, exchangeRate?: number, branchId?: number, method?: string, counterpartyName?: string, createdBy?: string }): Promise<JournalEntry> {
    return await db.transaction(async (tx) => {
      const [bankAcc] = await tx.select().from(accounts)
        .where(and(eq(accounts.id, data.bankAccountId), eq(accounts.companyId, data.companyId)));
      const [cpAcc] = await tx.select().from(accounts)
        .where(and(eq(accounts.id, data.counterpartyAccountId), eq(accounts.companyId, data.companyId)));

      if (!bankAcc || !cpAcc) throw new Error("Bank or Counterparty account not found for this company");
      if (bankAcc.id === cpAcc.id) throw new Error("Bank and Counterparty accounts must be different");
      if (!Number.isFinite(Number(data.amount)) || Number(data.amount) <= 0) {
        throw new Error("Cash transaction amount must be a positive finite number");
      }

      const txCurrency = String(data.currency || "USD").trim().toUpperCase() || "USD";
      const rawRate = Number(data.exchangeRate || 1);
      const txRate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 1;
      const amt = this.roundMoney(Number(data.amount));

      const lines = [
        {
          accountCode: bankAcc.code,
          type: (data.type === 'RECEIPT' ? 'DEBIT' : 'CREDIT') as 'DEBIT' | 'CREDIT',
          amount: amt,
          currency: txCurrency,
          exchangeRate: txRate,
          branchId: data.branchId ?? null,
        },
        {
          accountCode: cpAcc.code,
          type: (data.type === 'RECEIPT' ? 'CREDIT' : 'DEBIT') as 'DEBIT' | 'CREDIT',
          amount: amt,
          currency: txCurrency,
          exchangeRate: txRate,
          branchId: data.branchId ?? null,
        }
      ];

      const je = await this.postToLedger(data.companyId, {
        entryDate: data.date,
        description: data.description,
        referenceType: "CASHBOOK",
        referenceId: data.reference,
        branchId: data.branchId ?? undefined,
        currency: txCurrency,
        exchangeRate: txRate,
        createdBy: data.createdBy,
        lines
      }, tx);

      const [cbEntry] = await tx.insert(cashbookEntries).values({
        companyId: data.companyId,
        branchId: data.branchId ?? null,
        bankAccountId: bankAcc.id,
        journalEntryId: je.id,
        entryDate: data.date,
        type: data.type,
        method: data.method || "CASH",
        reference: data.reference ?? null,
        counterpartyName: data.counterpartyName ?? cpAcc.name,
        description: data.description,
        totalAmount: amt.toFixed(2),
        currency: txCurrency,
        status: "POSTED",
        createdBy: data.createdBy ?? null,
      }).returning();

      if (cbEntry) {
        await tx.insert(cashbookEntryLines).values({
          cashbookEntryId: cbEntry.id,
          accountId: cpAcc.id,
          description: data.description,
          amount: amt.toFixed(2),
        });
      }

      return je;
    });
  }

  async getJournalEntries(companyId: number, dateFrom?: Date, dateTo?: Date, branchId?: number): Promise<any[]> {
    const filters: any[] = [bookCompany(journalEntries, companyId)];
    if (dateFrom) filters.push(gte(journalEntries.entryDate, dateFrom));
    if (dateTo) filters.push(lte(journalEntries.entryDate, throughEndOfDay(dateTo)));
    if (branchId) {
      filters.push(or(
        eq(journalEntries.branchId, branchId),
        sql`exists (select 1 from ledger_entries le where le.journal_entry_id = ${journalEntries.id} and le.branch_id = ${branchId})`
      ));
    }

    const entries = await db.select({
        entry: journalEntries,
        createdByName: users.name,
      })
      .from(journalEntries)
      .leftJoin(users, eq(journalEntries.createdBy, users.id))
      .where(and(...filters))
      .orderBy(desc(journalEntries.entryDate));

    const result = [];
    for (const row of entries) {
      const entry = row.entry;
      const lines = await db.select({
        id: ledgerEntries.id,
        accountId: ledgerEntries.accountId,
        accountName: accounts.name,
        accountCode: accounts.code,
        type: ledgerEntries.type,
        amount: ledgerEntries.amount
      })
      .from(ledgerEntries)
      .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
      .where(eq(ledgerEntries.journalEntryId, entry.id));
      
      result.push({ ...entry, createdByName: row.createdByName || "System", lines });
    }
    return result;
  }

  async getJournalEntryDrafts(companyId: number): Promise<any[]> {
    const drafts = await db.select()
      .from(journalEntryDrafts)
      .where(eq(journalEntryDrafts.companyId, companyId))
      .orderBy(desc(journalEntryDrafts.createdAt));

    const result = [];
    for (const draft of drafts) {
      const lines = await db.select({
        id: journalEntryDraftLines.id,
        accountId: journalEntryDraftLines.accountId,
        accountName: accounts.name,
        accountCode: accounts.code,
        type: journalEntryDraftLines.type,
        amount: journalEntryDraftLines.amount,
        currency: journalEntryDraftLines.currency,
        exchangeRate: journalEntryDraftLines.exchangeRate,
        memo: journalEntryDraftLines.memo,
        branchId: journalEntryDraftLines.branchId,
        departmentId: journalEntryDraftLines.departmentId,
        costCenterId: journalEntryDraftLines.costCenterId,
        segmentId: journalEntryDraftLines.segmentId,
      })
      .from(journalEntryDraftLines)
      .innerJoin(accounts, eq(journalEntryDraftLines.accountId, accounts.id))
      .where(eq(journalEntryDraftLines.draftId, draft.id));

      result.push({ ...draft, lines });
    }
    return result;
  }

  async createJournalEntryDraft(
    companyId: number,
    data: InsertJournalEntryDraft & { lines: LedgerPostLine[] },
    externalTx?: any
  ): Promise<any> {
    // Callers that are already inside a transaction (payroll lock, POS posting)
    // pass their tx so the draft and their own writes commit or roll back as one.
    const run = async (tx: any) => {
      if (data.postingKey) {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${
          `accounting-draft:${companyId}:${data.postingKey}`
        }))`);
        const [existing] = await tx.select()
          .from(journalEntryDrafts)
          .where(and(
            eq(journalEntryDrafts.companyId, companyId),
            eq(journalEntryDrafts.postingKey, data.postingKey),
          ))
          .limit(1);
        if (existing) {
          const existingLines = await tx.select({
            accountId: journalEntryDraftLines.accountId,
            accountCode: accounts.code,
            accountName: accounts.name,
            type: journalEntryDraftLines.type,
            amount: journalEntryDraftLines.amount,
            memo: journalEntryDraftLines.memo,
            branchId: journalEntryDraftLines.branchId,
            costCenterId: journalEntryDraftLines.costCenterId,
            segmentId: journalEntryDraftLines.segmentId,
          })
          .from(journalEntryDraftLines)
          .innerJoin(accounts, eq(journalEntryDraftLines.accountId, accounts.id))
          .where(eq(journalEntryDraftLines.draftId, existing.id));
          return { ...existing, lines: existingLines };
        }
      }

      const normalizedLines = await this.normalizeLedgerLines(companyId, data.lines, tx);
      this.assertBalancedLedgerLines(normalizedLines);
      await this.checkControlAccounts(companyId, normalizedLines, data.referenceType || "JOURNAL", tx);

      const [draft] = await tx.insert(journalEntryDrafts).values({
        companyId,
        entryDate: data.entryDate ? new Date(data.entryDate) : new Date(),
        description: data.description,
        referenceType: data.referenceType || "JOURNAL",
        referenceId: data.referenceId,
        postingKey: data.postingKey ?? null,
        status: "DRAFT",
        createdBy: data.createdBy,
        updatedAt: new Date(),
      }).returning();

      for (const line of normalizedLines) {
        await tx.insert(journalEntryDraftLines).values({
          draftId: draft.id,
          accountId: line.accountId,
          currency: line.currency,
          exchangeRate: line.exchangeRate.toFixed(6),
          type: line.type,
          amount: line.amount.toFixed(2),
          memo: line.memo,
          branchId: line.branchId ?? null,
          departmentId: line.departmentId ?? null,
          costCenterId: line.costCenterId ?? null,
          segmentId: line.segmentId ?? null,
        });
      }

      return {
        ...draft,
        lines: normalizedLines.map((line) => ({
          accountId: line.accountId,
          accountCode: line.accountCode,
          accountName: line.accountName,
          type: line.type,
          amount: line.amount.toFixed(2),
          memo: line.memo,
          branchId: line.branchId ?? null,
          departmentId: line.departmentId ?? null,
          costCenterId: line.costCenterId ?? null,
          segmentId: line.segmentId ?? null,
        })),
      };
    };

    if (externalTx) return run(externalTx);
    return db.transaction(run);
  }

  async postJournalEntryDraft(companyId: number, draftId: number, userId?: string): Promise<JournalEntry> {
    return await db.transaction(async (tx) => {
      // Atomic claim: two approvers clicking Post at once must not both post.
      const [draft] = await tx.update(journalEntryDrafts)
        .set({ status: "POSTING", updatedAt: new Date() })
        .where(and(
          eq(journalEntryDrafts.id, draftId),
          eq(journalEntryDrafts.companyId, companyId),
          eq(journalEntryDrafts.status, "DRAFT"),
        ))
        .returning();

      if (!draft) {
        const [existing] = await tx.select()
          .from(journalEntryDrafts)
          .where(and(eq(journalEntryDrafts.id, draftId), eq(journalEntryDrafts.companyId, companyId)));
        if (!existing) throw new Error("Journal draft not found");
        throw new Error("Only draft journal entries can be posted");
      }

      const lines = await tx.select({
        accountId: journalEntryDraftLines.accountId,
        accountCode: accounts.code,
        accountName: accounts.name,
        type: journalEntryDraftLines.type,
        amount: journalEntryDraftLines.amount,
        currency: journalEntryDraftLines.currency,
        exchangeRate: journalEntryDraftLines.exchangeRate,
        memo: journalEntryDraftLines.memo,
        branchId: journalEntryDraftLines.branchId,
        departmentId: journalEntryDraftLines.departmentId,
        costCenterId: journalEntryDraftLines.costCenterId,
        segmentId: journalEntryDraftLines.segmentId,
      })
      .from(journalEntryDraftLines)
      .innerJoin(accounts, eq(journalEntryDraftLines.accountId, accounts.id))
      .where(eq(journalEntryDraftLines.draftId, draftId));

      const headerFx = lines.find((line) => line.currency)?.currency || undefined;
      const headerRate = lines.find((line) => line.exchangeRate != null)?.exchangeRate;
      const normalizedLines = lines.map((line) => {
        const rate = line.exchangeRate != null && Number(line.exchangeRate) > 0 ? Number(line.exchangeRate) : 1;
        const amt = Number(line.amount);
        return {
          accountId: line.accountId,
          accountCode: line.accountCode,
          accountName: line.accountName,
          type: line.type as "DEBIT" | "CREDIT",
          amount: amt,
          baseAmount: this.roundMoney(amt / rate),
          currency: line.currency ?? undefined,
          exchangeRate: rate,
          memo: line.memo ?? undefined,
          branchId: line.branchId ?? undefined,
          departmentId: line.departmentId ?? undefined,
          costCenterId: line.costCenterId ?? undefined,
          segmentId: line.segmentId ?? undefined,
        };
      });
      this.assertBalancedLedgerLines(normalizedLines);

      const posted = await this.postToLedger(companyId, {
        entryDate: draft.entryDate,
        description: draft.description,
        referenceType: draft.referenceType || "JOURNAL",
        referenceId: draft.referenceId || `JD-${draft.id}`,
        postingKey: `journal-draft:${draft.id}`,
        currency: headerFx,
        exchangeRate: headerRate != null ? Number(headerRate) : undefined,
        createdBy: userId || draft.createdBy || undefined,
        lines: normalizedLines,
      }, tx);

      await tx.update(journalEntryDrafts)
        .set({
          status: "POSTED",
          postedJournalEntryId: posted.id,
          postedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(
          eq(journalEntryDrafts.id, draftId),
          eq(journalEntryDrafts.companyId, companyId),
        ));

      // Payroll stays in its pending-GL state until the draft actually posts.
      // Move it to the terminal state now so the run is no longer stuck waiting.
      const payrollRunId = Number(draft.referenceId);
      if (Number.isInteger(payrollRunId) && payrollRunId > 0 && (
        draft.referenceType === "PAYROLL" || draft.referenceType === "PAYROLL_REVERSAL"
      )) {
        if (draft.referenceType === "PAYROLL") {
          await tx.update(payrollRuns)
            .set({ status: "LOCKED", journalEntryId: posted.id, updatedAt: new Date() })
            .where(and(
              eq(payrollRuns.id, payrollRunId),
              eq(payrollRuns.companyId, companyId),
              eq(payrollRuns.status, "PENDING_GL"),
            ));
        } else {
          await tx.update(payrollRuns)
            .set({ status: "REVERSED", journalEntryId: posted.id, updatedAt: new Date() })
            .where(and(
              eq(payrollRuns.id, payrollRunId),
              eq(payrollRuns.companyId, companyId),
              eq(payrollRuns.status, "PENDING_GL_REVERSAL"),
            ));
        }
      }

      return posted;
    });
  }

  async getLedgerEntries(companyId: number, accountId?: number, dateFrom?: Date, dateTo?: Date, branchId?: number, costCenterId?: number, scope?: "cashbook" | "credit-sales"): Promise<any[]> {
    const filters: any[] = [
      eq(accounts.companyId, companyId),
      bookCompany(journalEntries, companyId),
      inArray(journalEntries.status, ["POSTED", "REVERSED"]),
    ];
    if (branchId) {
      filters.push(or(eq(ledgerEntries.branchId, branchId), eq(journalEntries.branchId, branchId)));
    }
    if (costCenterId) filters.push(eq(ledgerEntries.costCenterId, costCenterId));
    if (accountId) filters.push(eq(ledgerEntries.accountId, accountId));
    if (dateFrom) filters.push(gte(journalEntries.entryDate, dateFrom));
    if (dateTo) filters.push(lte(journalEntries.entryDate, throughEndOfDay(dateTo)));

    if (scope) {
      const company = await this.getCompany(companyId);
      const settings = company?.accountingSettings;
      if (scope === "cashbook") {
        const companyAccounts = await db.select().from(accounts).where(eq(accounts.companyId, companyId));
        const cashAccounts = companyAccounts.filter((account) => isCashbookAccount(account, settings));
        if (!cashAccounts.length) return [];
        filters.push(inArray(ledgerEntries.accountId, cashAccounts.map((account) => account.id)));
      } else {
        const { accountsReceivableCode } = mergeAccountingSystemAccounts(settings);
        filters.push(eq(accounts.code, accountsReceivableCode), eq(journalEntries.referenceType, "INVOICE"));
      }
    }

    return await db.select({
      id: ledgerEntries.id,
      date: journalEntries.entryDate,
      description: journalEntries.description,
      type: ledgerEntries.type,
      amount: ledgerEntries.amount,
      baseAmount: ledgerEntries.baseAmount,
      currency: ledgerEntries.currency,
      exchangeRate: ledgerEntries.exchangeRate,
      referenceType: journalEntries.referenceType,
      referenceId: journalEntries.referenceId,
      account: accounts
    })
    .from(ledgerEntries)
    .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
    .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
    .where(and(...filters))
    .orderBy(journalEntries.entryDate, journalEntries.id, ledgerEntries.lineOrdinal, ledgerEntries.id);
  }

  async getTrialBalance(companyId: number, date?: Date, branchId?: number, costCenterId?: number): Promise<any[]> {
    const filters: any[] = [eq(accounts.companyId, companyId)];
    const entriesFilters: any[] = [
      bookCompany(journalEntries, companyId),
      inArray(journalEntries.status, ["POSTED", "REVERSED"]),
    ];
    if (branchId) {
      entriesFilters.push(or(eq(ledgerEntries.branchId, branchId), eq(journalEntries.branchId, branchId)));
    }
    if (costCenterId) entriesFilters.push(eq(ledgerEntries.costCenterId, costCenterId));
    if (date) entriesFilters.push(lte(journalEntries.entryDate, throughEndOfDay(date)));

    const allAccounts = await db.select().from(accounts).where(and(...filters));
    const totalsRows = await db
      .select({
        accountId: ledgerEntries.accountId,
        debitMovement: sql<string>`coalesce(sum(CASE WHEN ${ledgerEntries.type} = 'DEBIT' THEN coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) ELSE 0 END), 0)`,
        creditMovement: sql<string>`coalesce(sum(CASE WHEN ${ledgerEntries.type} = 'CREDIT' THEN coalesce(${ledgerEntries.baseAmount}, ${ledgerEntries.amount}) ELSE 0 END), 0)`,
      })
      .from(ledgerEntries)
      .innerJoin(journalEntries, eq(ledgerEntries.journalEntryId, journalEntries.id))
      .where(and(...entriesFilters))
      .groupBy(ledgerEntries.accountId);

    const totalsByAccount = new Map<number, { debitMovement: number; creditMovement: number }>();
    for (const row of totalsRows) {
      totalsByAccount.set(Number(row.accountId), {
        debitMovement: this.roundMoney(Number(row.debitMovement || 0)),
        creditMovement: this.roundMoney(Number(row.creditMovement || 0)),
      });
    }

    const result = [];
    for (const acc of allAccounts) {
      const totals = totalsByAccount.get(Number(acc.id));
      if (!totals) continue;
      const { debitMovement, creditMovement } = totals;
      if (debitMovement === 0 && creditMovement === 0) continue;

      const signedBalance = this.roundMoney(debitMovement - creditMovement);
      const debit = signedBalance > 0 ? signedBalance : 0;
      const credit = signedBalance < 0 ? Math.abs(signedBalance) : 0;

      result.push({
        accountId: acc.id,
        accountCode: acc.code,
        accountName: acc.name,
        accountType: acc.type,
        accountCategory: acc.category,
        debit,
        credit,
        balance: signedBalance,
        debitMovement,
        creditMovement
      });
    }
    return result;
  }

  async postToLedger(companyId: number, data: LedgerPostData, tx?: any): Promise<JournalEntry> {
    const executeInTx = async (t: any) => {
      const entryDate = data.entryDate ?? (data.date ? new Date(data.date) : new Date());
      if (Number.isNaN(new Date(entryDate).getTime())) {
        throw new Error("A valid journal entry date is required");
      }
      const postingDate = new Date(entryDate);

      // PERIOD GUARD: locked and closed periods are terminal; honour glLocked too.
      const periods = await t.select().from(financialPeriods).where(eq(financialPeriods.companyId, companyId));
      const applicablePeriod = periods.find((p: any) => {
        const pStart = new Date(p.startDate);
        const pEnd = throughEndOfDay(new Date(p.endDate));
        return postingDate >= pStart && postingDate <= pEnd;
      });
      if (applicablePeriod) {
        const ref = String(data.referenceType || "").toUpperCase();
        const isArRef = ["INVOICE", "PAYMENT", "CUSTOMER_RECEIPT", "CREDIT_NOTE", "DEBIT_NOTE", "RECEIPT", "FX_REVALUATION"].includes(ref);
        const isApRef = ["SUPPLIERINVOICE", "SUPPLIER_INVOICE", "SUPPLIERPAYMENT", "SUPPLIER_PAYMENT", "PURCHASERETURN", "PURCHASE_RETURN", "PURCHASE_RETURN_REVERSAL", "FX_REVALUATION", "EXPENSE"].includes(ref);
        const isInvRef = ["GRV", "INVENTORY", "STOCK_TAKE", "STOCK_ADJUSTMENT", "MANUFACTURING", "PURCHASERETURN", "PURCHASE_RETURN_REVERSAL", "TRANSFER_DISPATCH", "TRANSFER_RECEIPT", "TRANSFER_REVERSAL"].includes(ref);

        if (applicablePeriod.status === "CLOSED" || applicablePeriod.status === "LOCKED" || applicablePeriod.glLocked) {
          throw new Error(`Cannot post journal entry: The financial period '${applicablePeriod.name}' is locked or closed.`);
        }
        if (isArRef && applicablePeriod.arLocked) {
          throw new Error(`Cannot post journal entry: Accounts Receivable is locked for financial period '${applicablePeriod.name}'.`);
        }
        if (isApRef && applicablePeriod.apLocked) {
          throw new Error(`Cannot post journal entry: Accounts Payable is locked for financial period '${applicablePeriod.name}'.`);
        }
        if (isInvRef && applicablePeriod.inventoryLocked) {
          throw new Error(`Cannot post journal entry: Inventory is locked for financial period '${applicablePeriod.name}'.`);
        }
      }

      const legacyDedupeKey = data.referenceId ?? data.reference;
      const postingKey = data.postingKey || (
        data.deduplicate && data.referenceType && legacyDedupeKey
          ? `${data.referenceType}:${legacyDedupeKey}`
          : undefined
      );

      if (postingKey) {
        // Serialise same-key retries before the select so two concurrent callers
        // cannot both pass the existence check. The unique index is the backstop.
        await t.execute(sql`select pg_advisory_xact_lock(hashtext(${
          `accounting-posting:${companyId}:${postingKey}`
        }))`);
        const existing = await t.select()
          .from(journalEntries)
          .where(and(
            eq(journalEntries.companyId, companyId),
            eq(journalEntries.postingKey, postingKey),
          ))
          .limit(1);
        if (existing.length > 0) {
          if (data.postingKey) return existing[0] as JournalEntry;
          throw new Error(`Already posted: a journal entry (${existing[0].id}) exists for ${data.referenceType} ${legacyDedupeKey}.`);
        }
      }

      // Validate everything BEFORE creating the journal header. An external
      // caller must never be able to commit a header-only or unbalanced journal.
      const normalizedLines = await this.normalizeLedgerLines(
        companyId,
        data.lines,
        t,
        { currency: data.currency, exchangeRate: data.exchangeRate }
      );
      this.assertBalancedLedgerLines(normalizedLines);
      if (!(data.referenceType === "EXPENSE" && data[verifiedExpense]))
        await this.checkControlAccounts(companyId, normalizedLines, data.referenceType, t);

      const [je] = await t.insert(journalEntries).values({
        companyId,
        branchId: data.branchId ?? null,
        entryDate,
        description: data.description,
        referenceType: data.referenceType,
        referenceId: data.referenceId ?? data.reference,
        postingKey: postingKey ?? null,
        createdBy: data.createdBy,
        status: "POSTED",
        approvalStatus: "APPROVED",
      }).returning();

      for (const line of normalizedLines) {
        await t.insert(ledgerEntries).values({
          journalEntryId: je.id,
          accountId: line.accountId,
          branchId: line.branchId ?? data.branchId ?? null,
          type: line.type,
          amount: line.amount.toFixed(2),
          baseAmount: line.baseAmount.toFixed(2),
          lineOrdinal: line.lineOrdinal,
          currency: line.currency,
          exchangeRate: line.exchangeRate.toFixed(6),
          memo: line.memo ?? null,
          costCenterId: line.costCenterId ?? null,
          departmentId: line.departmentId ?? null,
          segmentId: line.segmentId ?? null,
          vatTypeId: line.vatTypeId ?? null,
          vatAmount: line.vatAmount != null ? Number(line.vatAmount).toFixed(2) : null,
          withholdingTaxAmount: line.withholdingTaxAmount != null ? Number(line.withholdingTaxAmount).toFixed(2) : null,
        });
      }

      return je;
    };

    if (tx) return await executeInTx(tx);
    return await db.transaction(async (t) => await executeInTx(t));
  }

  async getVatReturn(companyId: number, fromDate?: Date, toDate?: Date): Promise<{ outputVat: number; inputVat: number; netVat: number; outputVatByCurrency: Record<string, number>; inputVatByCurrency: Record<string, number>; netVatByCurrency: Record<string, number>; dailyBreakdown: any[]; inputVatBreakdown?: any[]; outputVatBreakdown?: any[]; includedInvoiceCount: number; availableCurrencies: string[]; }> {
    const compCurrencies = await db.select({ code: currencies.code }).from(currencies).where(eq(currencies.companyId, companyId));
    const availableCurrencies = Array.from(new Set(compCurrencies.map(c => c.code.toUpperCase())));

    const endCutoff = toDate ? throughEndOfDay(toDate) : undefined;

    // Output VAT: Sum of tax amount from sales invoices (Credit Notes reduce Output VAT)
    const salesInvoices = await db.select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      customerName: invoices.customerName,
      date: invoices.issueDate,
      total: invoices.total,
      tax: invoices.taxAmount,
      currency: invoices.currency,
      exchangeRate: invoices.exchangeRate,
      transactionType: invoices.transactionType,
    })
      .from(invoices)
      .where(and(
        eq(invoices.companyId, companyId),
        // Statuses are stored lowercase; a draft or quote is not yet a taxable supply.
        sql`lower(${invoices.status}) not in ('cancelled', 'void', 'draft', 'quote')`,
        eq(invoices.syncedWithFdms, true),
        or(
          isNull(invoices.validationStatus),
          not(inArray(invoices.validationStatus, ['red', 'invalid', 'grey']))
        ),
        ...(fromDate ? [gte(invoices.issueDate, fromDate)] : []),
        ...(endCutoff ? [lte(invoices.issueDate, endCutoff)] : [])
      ));

    // Input VAT: Sum of tax amount from supplier invoices
    const purchases = await db.select({
      id: supplierInvoices.id,
      invoiceNumber: supplierInvoices.invoiceNumber,
      date: supplierInvoices.date,
      total: supplierInvoices.totalAmount,
      tax: supplierInvoices.taxAmount,
      currency: supplierInvoices.currency,
      exchangeRate: supplierInvoices.exchangeRate,
      transactionType: supplierInvoices.transactionType,
      supplierName: suppliers.name,
      supplierVat: suppliers.vatNumber
    })
      .from(supplierInvoices)
      .leftJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .where(and(
        eq(supplierInvoices.companyId, companyId),
        sql`lower(${supplierInvoices.status}) not in ('cancelled', 'void', 'draft')`,
        ...(fromDate ? [gte(supplierInvoices.date, fromDate)] : []),
        ...(endCutoff ? [lte(supplierInvoices.date, endCutoff)] : [])
      ));
    
    let outputVat = 0;
    let inputVat = 0;
    const outputVatByCurrency: Record<string, number> = {};
    const inputVatByCurrency: Record<string, number> = {};
    const netVatByCurrency: Record<string, number> = {};
    const daysMap = new Map<string, any>();

    const getDayKey = (d: Date | string | null) => {
      if (!d) return "1970-01-01";
      if (typeof d === "string") return d.split("T")[0];
      return d.toISOString().split("T")[0];
    };
    
    const initDay = (dayKey: string) => {
      if (!daysMap.has(dayKey)) {
        daysMap.set(dayKey, { date: dayKey, outputVatByCurrency: {}, inputVatByCurrency: {}, netVatByCurrency: {}, totalSalesByCurrency: {} });
      }
      return daysMap.get(dayKey);
    };

    const addCurr = (obj: Record<string, number>, curr: string, val: number) => {
      const code = (curr || "USD").toUpperCase();
      obj[code] = (obj[code] || 0) + val;
    };

    for (const inv of salesInvoices) {
      const sign = inv.transactionType === "CreditNote" ? -1 : 1;
      const tax = sign * Math.abs(Number(inv.tax || 0));
      const total = sign * Math.abs(Number(inv.total || 0));
      const curr = inv.currency || "USD";
      const rate = Number(inv.exchangeRate || 1);
      const validRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      outputVat += tax / validRate;
      addCurr(outputVatByCurrency, curr, tax);
      addCurr(netVatByCurrency, curr, tax);

      const day = initDay(getDayKey(inv.date));
      addCurr(day.outputVatByCurrency, curr, tax);
      addCurr(day.netVatByCurrency, curr, tax);
      addCurr(day.totalSalesByCurrency, curr, total);
    }

    for (const inv of purchases) {
      const amount = Number(inv.tax || 0);
      const tax = inv.transactionType === "CreditNote" ? -amount : amount;
      const curr = inv.currency || "USD";
      const rate = Number(inv.exchangeRate || 1);
      const validRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
      inputVat += tax / validRate;
      addCurr(inputVatByCurrency, curr, tax);
      addCurr(netVatByCurrency, curr, -tax);

      const day = initDay(getDayKey(inv.date));
      addCurr(day.inputVatByCurrency, curr, tax);
      addCurr(day.netVatByCurrency, curr, -tax);
    }

    outputVat = this.roundMoney(outputVat);
    inputVat = this.roundMoney(inputVat);

    const dailyBreakdown = Array.from(daysMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    return {
      outputVat,
      inputVat,
      netVat: outputVat - inputVat,
      outputVatByCurrency,
      inputVatByCurrency,
      netVatByCurrency,
      dailyBreakdown,
      inputVatBreakdown: purchases,
      outputVatBreakdown: salesInvoices,
      includedInvoiceCount: salesInvoices.length,
      availableCurrencies
    };
  }

  // ==============================================================================
  // RECOVERED METHODS (DUMMY/MINIMAL IMPLEMENTATION)
  // ==============================================================================

  async getBudgets(companyId: number): Promise<any[]> { return []; }
  async createBudget(data: any): Promise<any> { return data; }
  
  async createBillOfMaterial(data: any): Promise<any> {
    return await db.transaction(async (tx) => {
      const { billOfMaterials, bomItems } = await import("@shared/schema.js");
      const { lines, ...bomData } = data;
      const [bom] = await tx.insert(billOfMaterials).values(bomData).returning();
      if (lines && lines.length > 0) {
        const linesToInsert = lines.map((line: any) => ({ ...line, bomId: bom.id }));
        await tx.insert(bomItems).values(linesToInsert);
      }
      return bom;
    });
  }

  async createWorkOrder(data: any): Promise<any> {
    const { productionRuns } = await import("@shared/schema.js");
    const [wo] = await db.insert(productionRuns).values(data).returning();
    return wo;
  }

  async completeWorkOrder(id: number, goodQty: number, rejectedQty: number, userId: string): Promise<any> {
    const totalQty = goodQty + rejectedQty;
    const {
      productionRuns, billOfMaterials, bomItems, productionRunConsumptions,
      manufacturingMaterialTransactions, products, inventoryLocations,
      inventoryLocationStocks, branchStocks, accounts, journalEntries, ledgerEntries,
      financialPeriods, customerStock, goodsIssues, goodsReceipts
    } = await import("@shared/schema.js");
    const { eq, and, inArray, sql } = await import("drizzle-orm");

    return await db.transaction(async (tx) => {
      // 1. Fetch production run
      const [wo] = await tx.select().from(productionRuns).where(eq(productionRuns.id, id)).for("update");
      if (!wo) throw new Error("Production run not found");
      if (wo.status === "COMPLETED") throw new Error("Production run already completed");

      if (wo.status !== "IN_PROGRESS" || !(goodQty > 0) || rejectedQty < 0 ||
          !Number.isFinite(totalQty) || totalQty > Number(wo.plannedQuantity)) {
        throw new Error("Start the run and enter positive output within the planned quantity");
      }
      if (!wo.bomId) throw new Error("Select a bill of materials before completion");
      // 2. For RECIPE type: Fetch BOM + lines (components)
      // Manual runs use the BOM only to identify the output.
      let bom: typeof billOfMaterials.$inferSelect | null = null;
      let lines: { line: typeof bomItems.$inferSelect; product: typeof products.$inferSelect | null }[] = [];
      if (wo.bomId != null) {
        const bomId = wo.bomId;
        [bom] = await tx.select().from(billOfMaterials).where(eq(billOfMaterials.id, bomId as number));
        if (!bom || bom.companyId !== wo.companyId || !bom.isActive) throw new Error("Active BOM required for this production run");

        lines = await tx.select({
          line: bomItems,
          product: products,
        })
          .from(bomItems)
          .leftJoin(products, eq(bomItems.componentProductId, products.id))
          .where(eq(bomItems.bomId, bomId as number));
        if (!lines.length || lines.some(({product,line}) => !product || product.companyId !== wo.companyId ||
          line.componentProductId === bom?.productId || !(Number(line.quantity)>0))) throw new Error("A recipe requires valid component lines");
      }

      // 3. Find a default inventory location for this company
      const [defaultLocation] = await tx
        .select()
        .from(inventoryLocations)
        .where(and(eq(inventoryLocations.companyId, wo.companyId),eq(inventoryLocations.isActive,true),
          sql`${inventoryLocations.code} IS DISTINCT FROM 'IN-TRANSIT'`))
        .orderBy(desc(inventoryLocations.isDefaultReceiving),asc(inventoryLocations.id))
        .limit(1);

      const { lockProducts } = await import("./lib/location-stock.js");
      await lockProducts(tx, wo.companyId, [bom?.productId, ...lines.map(({ line }) => line.componentProductId)]);

      const adjustProductStock = async (productId: number, qtyDelta: number) => {
        if (!defaultLocation) {
          throw new Error("Configure an active production warehouse before completion");
        }

        // Update inventory_location_stocks
        const [locStock] = await tx
          .select()
          .from(inventoryLocationStocks)
          .where(and(eq(inventoryLocationStocks.locationId, defaultLocation.id), eq(inventoryLocationStocks.productId, productId)))
          .limit(1).for("update");

        const current = Number(locStock?.stockLevel || 0);
        if (current + qtyDelta < Number(locStock?.reservedQuantity || 0)) throw new Error("Insufficient component stock");
        const next = (current + qtyDelta).toString();

        if (locStock) {
          await tx.update(inventoryLocationStocks)
            .set({ stockLevel: next, availableQuantity: String(Number(next) - Number(locStock.reservedQuantity)), updatedAt: new Date() })
            .where(eq(inventoryLocationStocks.id, locStock.id));
        } else {
          await tx.insert(inventoryLocationStocks).values({
            locationId: defaultLocation.id,
            productId,
            stockLevel: next,
            reservedQuantity: "0",
            availableQuantity: next,
          });
        }

        // Sync branch stock if location has a branch
        if (defaultLocation.branchId) {
          const branchLocs = await tx.select({ id: inventoryLocations.id })
            .from(inventoryLocations)
            .where(eq(inventoryLocations.branchId, defaultLocation.branchId));
          const locIds = branchLocs.map((l: any) => l.id);
          let branchTotal = 0;
          if (locIds.length > 0) {
            const [sumRow] = await tx.select({ total: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric), 0)` })
              .from(inventoryLocationStocks)
              .where(and(inArray(inventoryLocationStocks.locationId, locIds), eq(inventoryLocationStocks.productId, productId)));
            branchTotal = Number(sumRow?.total || 0);
          }
          const [bs] = await tx.select().from(branchStocks)
            .where(and(eq(branchStocks.branchId, defaultLocation.branchId), eq(branchStocks.productId, productId))).limit(1);
          if (bs) {
            await tx.update(branchStocks).set({ stockLevel: branchTotal.toString() }).where(eq(branchStocks.id, bs.id));
          } else {
            await tx.insert(branchStocks).values({ branchId: defaultLocation.branchId, productId, stockLevel: branchTotal.toString() });
          }
        }

        // Sync global product stock
        const companyLocs = await tx.select({ id: inventoryLocations.id })
          .from(inventoryLocations)
          .where(and(eq(inventoryLocations.companyId, wo.companyId),sql`${inventoryLocations.code} IS DISTINCT FROM 'IN-TRANSIT'`));
        const compLocIds = companyLocs.map((l: any) => l.id);
        let globalTotal = 0;
        if (compLocIds.length > 0) {
          const [gSum] = await tx.select({ total: sql<string>`coalesce(sum(${inventoryLocationStocks.stockLevel}::numeric), 0)` })
            .from(inventoryLocationStocks)
            .where(and(inArray(inventoryLocationStocks.locationId, compLocIds), eq(inventoryLocationStocks.productId, productId)));
          globalTotal = Number(gSum?.total || 0);
        }
        await tx.update(products).set({ stockLevel: globalTotal.toString() }).where(eq(products.id, productId));
      };

      // 4. Deduct raw materials (Goods Issue) & log consumptions based on total quantity attempted
      // For recipe and manual runs - SIMPLE type relies on direct material transactions
      // NOTE: If materials were already pulled via POST /goods-issues during the run,
      // skip auto-deduction to avoid double-charging stock.
      let totalMaterialCost = 0;
      const mapping = await stockAccounts(tx,wo.companyId,
        Number(wo.actualLaborCost)>0 || Number(wo.actualOverheadCost)>0 ? "conversion" : "production");
      let alreadyIssued = false;
      if (bom) {
        const existingIssues = await tx.select({ id: goodsIssues.id })
          .from(goodsIssues)
          .where(and(eq(goodsIssues.productionRunId, id), eq(goodsIssues.type, "ISSUE")))
          .limit(1);

        alreadyIssued = existingIssues.length > 0;
        if (!alreadyIssued) {
          if (wo.type === "SIMPLE") throw new Error("Issue materials before completing manual output");
          for (const { line, product } of lines) {
            const neededQty = Number(line.quantity) * totalQty;
            const scrapFactor = 1 + (Number(line.scrapPercentage || 0) / 100);
            const actualQty = neededQty * scrapFactor;

            // Deduct from stock (negative delta)
            await adjustProductStock(line.componentProductId, -actualQty);

            const { calculateCOGS } = await import("./lib/inventory.js");
            const issuedCost = await calculateCOGS(line.componentProductId,actualQty,wo.companyId,defaultLocation?.branchId ?? null,tx);
            await tx.insert(inventoryTransactions).values({
              companyId:wo.companyId,productId:line.componentProductId,locationId:defaultLocation?.id,branchId:defaultLocation?.branchId,
              type:"STOCK_OUT",quantity:String(-actualQty),unitCost:String(issuedCost/actualQty),totalCost:String(issuedCost),
              referenceType:"MANUFACTURING",referenceId:String(id),remainingQuantity:"0",createdBy:userId
            });
            await tx.insert(goodsIssues).values({
              productionRunId: id,
              productId: line.componentProductId,
              locationId: defaultLocation ? defaultLocation.id : null,
              quantity: actualQty.toString(),
              unitCost: String(issuedCost/actualQty),
              totalCost: String(issuedCost),
              type: "ISSUE",
              postedAt: new Date(),
              createdBy: userId || null,
            });

            // Log consumption
            await tx.insert(productionRunConsumptions).values({
              productionRunId: id,
              productId: line.componentProductId,
              quantityConsumed: actualQty.toString(),
              date: new Date(),
            });

            // Log material transaction via manufacturingMaterialTransactions (legacy compat)
            await tx.insert(manufacturingMaterialTransactions).values({
              productionRunId: id,
              productId: line.componentProductId,
              type: "ISSUE",
              quantity: actualQty.toString(),
              date: new Date(),
            });

            totalMaterialCost += issuedCost;
          }
        } else {
          // Ensure every manual movement has its WIP journal before clearing it.
          const movements = await tx.select().from(goodsIssues).where(eq(goodsIssues.productionRunId,id));
          const posted = await tx.select({id:journalEntries.id}).from(journalEntries).where(and(
            eq(journalEntries.companyId,wo.companyId),eq(journalEntries.status,"POSTED"),
            inArray(journalEntries.postingKey,movements.map(m=>"material-"+m.id))));
          if (posted.length !== movements.length) throw new Error("Reconcile unposted material movements before completion");
          const legs = await tx.select({code:accounts.code}).from(ledgerEntries)
            .innerJoin(accounts,eq(accounts.id,ledgerEntries.accountId))
            .where(inArray(ledgerEntries.journalEntryId,posted.map(j=>j.id)));
          if (legs.length !== movements.length*2 || legs.some(l=>l.code!==mapping.wip && l.code!==mapping.inventory)) {
            throw new Error("Stock account mappings changed. Reconcile issued material before closing this run.");
          }
          if (wo.type === "RECIPE") {
            const remaining = new Map<number,number>();
            for(const m of movements) remaining.set(m.productId,(remaining.get(m.productId)||0)+(m.type==="RETURN"?-1:1)*Number(m.quantity));
            for(const {line} of lines) {
              const left = (remaining.get(line.componentProductId)||0)-Number(line.quantity)*totalQty;
              if (left < -1e-8) throw new Error("Issue all required recipe components before completion");
              remaining.set(line.componentProductId,left);
            }
          }
          const [issueSum] = await tx.select({
            total: sql<string>`COALESCE(SUM(${goodsIssues.totalCost}::numeric), 0)`,
          }).from(goodsIssues).where(and(
            eq(goodsIssues.productionRunId, id),
            eq(goodsIssues.type, "ISSUE")
          ));
          const [returnSum] = await tx.select({
            total: sql<string>`COALESCE(SUM(${goodsIssues.totalCost}::numeric), 0)`,
          }).from(goodsIssues).where(and(
            eq(goodsIssues.productionRunId, id),
            eq(goodsIssues.type, "RETURN")
          ));
          totalMaterialCost = Number(issueSum?.total || 0) - Number(returnSum?.total || 0);
        }
      }

      // 5. Credit finished good stock (Goods Receipt) using ONLY goodQty
      // For RECIPE type: Use bom.productId as finished good
      
      let finishedGoodProductId = null;
      if (bom) {
        finishedGoodProductId = bom.productId;
        
        if (wo.customerId) {
          // Customer specific stock allocation
          const locationId = defaultLocation ? defaultLocation.id : 1; 
          
          const [cStock] = await tx.select().from(customerStock)
            .where(and(
              eq(customerStock.customerId, wo.customerId), 
              eq(customerStock.productId, bom.productId)
            )).limit(1);

          if (cStock) {
             await tx.update(customerStock)
               .set({ quantity: (Number(cStock.quantity) + goodQty).toString() })
               .where(eq(customerStock.id, cStock.id));
          } else {
             await tx.insert(customerStock).values({
               companyId: wo.companyId,
               locationId: locationId,
               productId: bom.productId,
               customerId: wo.customerId,
               quantity: goodQty.toString(),
             });
          }
        } else {
          // General inventory
          await adjustProductStock(bom.productId, goodQty);
        }

        // Log finished good material transaction via manufacturingMaterialTransactions
        await tx.insert(manufacturingMaterialTransactions).values({
          productionRunId: id,
          productId: bom.productId,
          type: "FINISHED_GOOD",
          quantity: goodQty.toString(),
          date: new Date(),
        });

        // Log goods receipt (audit trail; returned by GET /production-runs/:id)
        const runTotalCost = totalMaterialCost + Number(wo.actualLaborCost || 0) + Number(wo.actualOverheadCost || 0);
        const receiptUnitCost = goodQty > 0 ? (runTotalCost / goodQty) : 0;
        if (!wo.customerId) await tx.insert(inventoryTransactions).values({
          companyId:wo.companyId,productId:bom.productId,locationId:defaultLocation?.id,branchId:defaultLocation?.branchId,
          type:"STOCK_IN",quantity:String(goodQty),unitCost:String(receiptUnitCost),totalCost:String(runTotalCost),
          referenceType:"MANUFACTURING",referenceId:String(id),remainingQuantity:String(goodQty),createdBy:userId
        });
        await tx.insert(goodsReceipts).values({
          productionRunId: id,
          productId: bom.productId,
          locationId: defaultLocation ? defaultLocation.id : null,
          customerId: wo.customerId || null,
          quantity: goodQty.toString(),
          unitCost: receiptUnitCost.toFixed(4),
          totalCost: (goodQty * receiptUnitCost).toFixed(2),
          postedAt: new Date(),
          createdBy: userId || null,
        });
      }

      const totalProductionCost = totalMaterialCost + Number(wo.actualLaborCost || 0) + Number(wo.actualOverheadCost || 0);

      // 6. Update finished good cost price (weighted average with total production cost)
      // For recipe and manual runs where we have a known finished good product
      if (bom && totalProductionCost > 0 && goodQty > 0) {
        const unitCost = totalProductionCost / goodQty;
        const [fg] = await tx.select().from(products).where(eq(products.id, bom.productId));
        if (fg) {
          const existingStock = Math.max(0, Number(fg.stockLevel || 0) - (wo.customerId ? 0 : goodQty));
          const existingCost = Number(fg.costPrice || 0);
          // Weighted average cost
          const totalStock = existingStock + goodQty;
          const newCost = totalStock > 0
            ? ((existingStock * existingCost) + (goodQty * unitCost)) / totalStock
            : unitCost;
          await tx.update(products).set({ costPrice: newCost.toFixed(4) } as any).where(eq(products.id, bom.productId));
        }
      }

      // 7. Post GL Journal via postToLedger so CLOSED/LOCKED/glLocked/inventoryLocked periods are strictly enforced
      const [invAccount] = await tx.select().from(accounts)
        .where(and(eq(accounts.companyId, wo.companyId), eq(accounts.code, mapping.inventory)));
      const [wipAccount] = await tx.select().from(accounts)
        .where(and(eq(accounts.companyId, wo.companyId), eq(accounts.code, mapping.wip)));

      if (!invAccount?.isActive || !wipAccount?.isActive || !(totalProductionCost > 0) || !(totalMaterialCost > 0)) {
        throw new Error("Completion requires priced materials and active inventory and WIP accounts");
      }
      if (invAccount && wipAccount && totalProductionCost > 0) {
        const roundedCost = this.roundMoney(totalProductionCost);
        if (roundedCost < 0.01) throw new Error("Output value rounds to zero");
        {
          const material = this.roundMoney(totalMaterialCost);
          const conversion = this.roundMoney(roundedCost - material);
          if (conversion < 0) throw new Error("Negative conversion cost");
          if (!alreadyIssued || conversion > 0) await this.postToLedger(wo.companyId, {
            entryDate: new Date(), description: "Production costs for WO #" + id,
            referenceType:"MANUFACTURING", referenceId:"WO-" + id + "-issue",
            postingKey:"manufacturing-wo:" + id + ":issue", createdBy:userId,
            lines:[
              {accountCode:wipAccount.code,type:"DEBIT",amount:alreadyIssued ? conversion : roundedCost},
              ...(!alreadyIssued && material ? [{accountCode:invAccount.code,type:"CREDIT" as const,amount:material}] : []),
              ...(conversion ? [{accountCode:mapping.absorption,type:"CREDIT" as const,amount:conversion}] : []),
            ],
          },tx);
          await this.postToLedger(wo.companyId, {
            entryDate: new Date(),
            description: `Manufacturing WO #${id} Completion${bom ? ` — ${bom.name}` : ''}`,
            referenceType: "MANUFACTURING",
            referenceId: `WO-${id}`,
            postingKey: `manufacturing-wo:${id}:completion`,
            createdBy: userId || undefined,
            lines: [
              { accountCode: invAccount.code, type: "DEBIT", amount: roundedCost },
              { accountCode: wipAccount.code, type: "CREDIT", amount: roundedCost },
            ],
          }, tx);
        }
      }

      // 8. Mark production run as completed with quantities
      const [updated] = await tx.update(productionRuns)
        .set({ 
          status: "COMPLETED", 
          actualCompletion: new Date(), 
          updatedAt: new Date(),
          completedQuantity: goodQty.toString(),
          goodQuantity: goodQty.toString(),
          rejectedQuantity: rejectedQty.toString(),
        } as any)
        .where(eq(productionRuns.id, id))
        .returning();

      return updated;
    });
  }


  // Payroll Elements & Audits
  async createPayrollElement(data: InsertPayrollElement): Promise<PayrollElement> {
    const [element] = await db.insert(payrollElements).values(data as any).returning();
    return element;
  }

  async updatePayrollElement(id: number, data: Partial<InsertPayrollElement>): Promise<PayrollElement> {
    const [updated] = await db.update(payrollElements).set(data as any).where(eq(payrollElements.id, id)).returning();
    if (!updated) throw new Error("Payroll element not found");
    return updated;
  }

  async deletePayrollElement(id: number): Promise<void> {
    await db.delete(payrollElements).where(eq(payrollElements.id, id));
  }

  async listPayrollElements(companyId: number): Promise<PayrollElement[]> {
    return await db.select().from(payrollElements).where(eq(payrollElements.companyId, companyId)).orderBy(asc(payrollElements.priorityOrder));
  }

  async createPayrollAudit(data: InsertPayrollCalculationAudit): Promise<PayrollCalculationAudit> {
    const [audit] = await db.insert(payrollCalculationAudits).values(data as any).returning();
    return audit;
  }

  async listPayrollAudits(runEmployeeId: number): Promise<PayrollCalculationAudit[]> {
    return await db.select().from(payrollCalculationAudits).where(eq(payrollCalculationAudits.payrollRunEmployeeId, runEmployeeId)).orderBy(desc(payrollCalculationAudits.createdAt));
  }

  // Job Logs
  async createJobLog(log: InsertJobLog): Promise<JobLog> {
    const [jobLog] = await db.insert(jobLogs).values(log).returning();
    return jobLog;
  }

  async updateJobLog(id: number, data: Partial<InsertJobLog>): Promise<JobLog> {
    const [updated] = await db.update(jobLogs).set(data).where(eq(jobLogs.id, id)).returning();
    if (!updated) throw new Error("Job log not found");
    return updated;
  }

  async getJobLogs(filters?: { jobName?: string; status?: string; companyId?: number; limit?: number }): Promise<JobLog[]> {
    let query: any = db.select().from(jobLogs);
    
    if (filters?.jobName) {
      query = query.where(eq(jobLogs.jobName, filters.jobName));
    }
    if (filters?.status) {
      query = query.where(eq(jobLogs.status, filters.status));
    }
    if (filters?.companyId) {
      query = query.where(eq(jobLogs.companyId, filters.companyId));
    }
    
    query = query.orderBy(desc(jobLogs.startedAt));
    
    if (filters?.limit) {
      query = query.limit(filters.limit);
    }
    
    return await query;
  }

  async getJobLogById(id: number): Promise<JobLog | null> {
    const [log] = await db.select().from(jobLogs).where(eq(jobLogs.id, id));
    return log || null;
  }

  async getJobReport(jobName?: string, startDate?: Date, endDate?: Date): Promise<any> {
    const conditions = [];
    if (jobName) conditions.push(eq(jobLogs.jobName, jobName));
    if (startDate) conditions.push(gte(jobLogs.startedAt, startDate));
    if (endDate) conditions.push(lte(jobLogs.startedAt, endDate));

    const query = conditions.length > 0
      ? db.select().from(jobLogs).where(and(...conditions))
      : db.select().from(jobLogs);

    const logs = await query.orderBy(desc(jobLogs.startedAt));
    
    // Calculate statistics
    const total = logs.length;
    const completed = logs.filter((l: any) => l.status === 'completed').length;
    const failed = logs.filter((l: any) => l.status === 'failed').length;
    const started = logs.filter((l: any) => l.status === 'started').length;
    
    const avgDuration = logs
      .filter((l: any) => l.duration !== null)
      .reduce((sum: any, l: any) => sum + (l.duration || 0), 0) / (logs.filter((l: any) => l.duration !== null).length || 1);
    
    return {
      total,
      completed,
      failed,
      started,
      successRate: total > 0 ? (completed / total) * 100 : 0,
      avgDuration: Math.round(avgDuration),
      logs
    };
  }

  async getOperationalDailyReport(companyId: number, start: Date, end: Date) {
    const { getOperationalDailyReport } = await import("./services/operationalReports.js");
    return getOperationalDailyReport(companyId, start, end);
  }

  async getOperationalWeeklyReport(companyId: number, start: Date, end: Date) {
    const { getOperationalWeeklyReport } = await import("./services/operationalReports.js");
    return getOperationalWeeklyReport(companyId, start, end);
  }

  async getOperationalMonthlyReport(companyId: number, start: Date, end: Date) {
    const { getOperationalMonthlyReport } = await import("./services/operationalReports.js");
    return getOperationalMonthlyReport(companyId, start, end);
  }

  async getStockMovementReport(companyId: number, start: Date, end: Date) {
    const { getStockMovementReport } = await import("./services/operationalReports.js");
    return getStockMovementReport(companyId, start, end);
  }
}

export const storage = new DatabaseStorage();
