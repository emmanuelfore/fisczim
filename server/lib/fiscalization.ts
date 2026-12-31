import { getAdjustmentNoteReasonError } from "../../shared/adjustment-note.js";
import { storage } from "../storage.js";
import { ZimraDevice, ReceiptData, ZimraConfigResponse, ZimraApiError, ZimraLogger } from "../zimra.js";
import { LekukaDevice, LekukaConfig, LekukaReceipt, LekukaReceiptLine, LekukaReceiptPayment, LekukaTaxType, prepareLekukaReceipt, getLekukaReceiptSignatureInput, calculateLekukaVerificationCode } from "../lekuka.js";
import { Invoice, journalEntries, products, productTaxLevies, taxTypes } from "../../shared/schema.js";
import { LEKUKA_DEFAULT_GATEWAY, getLekukaGatewayUrl } from "../../shared/lekuka.js";
import { isQuotationDocument } from "../../shared/quotation-document.js";
import { linesWithOrderDiscount } from "../../shared/order-discount.js";
import fs from "fs";
import path from "path";
import { logAction } from "../audit.js";
import { assertReceiptPreflight, ZimraPreflightError, expectedReceiptTotal } from "./zimra-preflight.js";
import { buildCompanyTaxMapping, isExemptTax, resolveLineTaxID, standardTax, adjustedReceiptLine } from "./tax-mapping.js";
import { exactRound2, exactMul2, exactAdd2 } from "./fiscal-money.js";
import { db, pool } from "../db.js";
import { eq, and, isNotNull, ne, inArray } from "drizzle-orm";
import { isNotVatRegistered } from "./vat-status.js";
import { getFiscalStateCarrier, getFiscalStateOwnerKey, hasDedicatedBranchFiscalDevice } from "./fiscal-state.js";

const POS_VERBOSE_LOGS = process.env.POS_VERBOSE_LOGS === "1";
const vLog = (...args: any[]) => { if (POS_VERBOSE_LOGS) console.log(...args); };
const vTime = (label: string) => { if (POS_VERBOSE_LOGS) console.time(label); };
const vTimeEnd = (label: string) => { if (POS_VERBOSE_LOGS) console.timeEnd(label); };
const FISCAL_DEVICE_LOCK_NAMESPACE = 34001;
// Bounded wait for the per-company fiscal device lock. pg_advisory_lock blocks
// forever: if the holder wedges mid-fiscalization every other receipt for that
// company queues up behind it, each pinning a pool connection until the pool
// (max 5) is exhausted and the whole API stalls. Poll a non-blocking acquire
// until this deadline, then hand the connection back and let the caller retry.
const FISCAL_DEVICE_LOCK_TIMEOUT_MS = Number(process.env.FISCAL_DEVICE_LOCK_TIMEOUT_MS || 20000);
const FISCAL_DEVICE_LOCK_POLL_MS = 250;
const getZimraConfigCacheKey = (companyId: number, activeBranch?: any) =>
    getFiscalStateOwnerKey(companyId, activeBranch);

export class FiscalDeviceBusyError extends Error {
    readonly lockKey: number;
    constructor(lockKey: number) {
        super(`Fiscal device for scope ${lockKey} is busy — another fiscalization is still running. Will retry.`);
        this.name = "FiscalDeviceBusyError";
        this.lockKey = lockKey;
    }
}

async function acquireFiscalDeviceLock(companyId: number, activeBranch: any) {
    const lockKey = getFiscalStateOwnerKey(companyId, activeBranch);
    const deadline = Date.now() + FISCAL_DEVICE_LOCK_TIMEOUT_MS;
    for (;;) {
        let locked = false;
        let client: any;
        try {
            client = await pool.connect();
            const res = await client.query("SELECT pg_try_advisory_lock($1, $2) AS locked", [FISCAL_DEVICE_LOCK_NAMESPACE, lockKey]);
            locked = res.rows?.[0]?.locked === true;
        } catch (err) {
            if (client) client.release();
            throw err;
        }
        if (locked) return { client, lockKey };
        
        // Never hold the connection while waiting — the pool is tiny and
        // every pinned connection starves the rest of the API.
        client.release();
        
        if (Date.now() >= deadline) {
            throw new FiscalDeviceBusyError(lockKey);
        }
        await new Promise((r) => setTimeout(r, FISCAL_DEVICE_LOCK_POLL_MS));
    }
}

async function releaseFiscalDeviceLock(lock: { client: any; lockKey: number } | null) {
    if (!lock) return;
    try {
        await lock.client.query("SELECT pg_advisory_unlock($1, $2)", [FISCAL_DEVICE_LOCK_NAMESPACE, lock.lockKey]);
    } finally {
        lock.client.release();
    }
}

// In-memory cache for ZIMRA configuration to reduce redundant network calls
const zimraConfigCache = new Map<number, { config: ZimraConfigResponse, expiresAt: number }>();
const CONFIG_CACHE_TTL = 60 * 60 * 1000; // 1 hour

// Exported to be shared across the server
export const getZimraLogger = (companyId: number) => ({
    log: async (invoiceId: number | null, endpoint: string, request: any, response: any, statusCode?: number, errorMessage?: string) => {
        try {
            await storage.createZimraLog({
                companyId,
                invoiceId: invoiceId || undefined,
                endpoint,
                requestPayload: request,
                responsePayload: response,
                statusCode,
                errorMessage
            });

            // Also log to general audit for major events
            if (['OpenDay', 'CloseDay', 'SubmitReceipt'].includes(endpoint)) {
                await logAction(
                    companyId,
                    "system",
                    `ZIMRA_${endpoint.toUpperCase()}`,
                    "ZimraAPI",
                    invoiceId?.toString(),
                    { statusCode, errorMessage, endpoint }
                );
            }
        } catch (error) {
            console.error("Failed to create ZIMRA log:", error);
        }
    }
});

export const getCompanyZimraConfig = async (companyId: number, company: any, activeBranch?: any): Promise<ZimraConfigResponse | undefined> => {
    const cacheKey = getZimraConfigCacheKey(companyId, activeBranch);
    // Check cache first
    const cached = zimraConfigCache.get(cacheKey);
    const now = Date.now();
    if (cached && cached.expiresAt > now) {
        return cached.config;
    }

    let fiscalConfig = { ...company };
    if (activeBranch) {
        fiscalConfig = {
            ...fiscalConfig,
            fdmsDeviceId: activeBranch.fdmsDeviceId || fiscalConfig.fdmsDeviceId,
            fdmsDeviceSerialNo: activeBranch.fdmsDeviceSerialNo || fiscalConfig.fdmsDeviceSerialNo,
            fdmsApiKey: activeBranch.fdmsApiKey || fiscalConfig.fdmsApiKey,
            zimraPrivateKey: activeBranch.zimraPrivateKey || fiscalConfig.zimraPrivateKey,
            zimraCertificate: activeBranch.zimraCertificate || fiscalConfig.zimraCertificate,
            zimraEnvironment: activeBranch.zimraEnvironment || fiscalConfig.zimraEnvironment
        };
    }

    if (!fiscalConfig.zimraPrivateKey || !fiscalConfig.zimraCertificate || !fiscalConfig.fdmsDeviceId) {
        return undefined;
    }

    const device = new ZimraDevice({
        deviceId: fiscalConfig.fdmsDeviceId,
        deviceSerialNo: fiscalConfig.fdmsDeviceSerialNo || "UNKNOWN",
        activationKey: fiscalConfig.fdmsApiKey || "",
        privateKey: fiscalConfig.zimraPrivateKey,
        certificate: fiscalConfig.zimraCertificate,
        baseUrl: fiscalConfig.zimraEnvironment === 'production' ? 'https://fdmsapi.zimra.co.zw' : 'https://fdmsapitest.zimra.co.zw'
    }, getZimraLogger(companyId));

    try {
        const zimraConfig = await device.getConfig();
        if (zimraConfig) {
            zimraConfigCache.set(cacheKey, {
                config: zimraConfig,
                expiresAt: now + CONFIG_CACHE_TTL
            });
            // Auto-update QR URL if needed
            if (zimraConfig.qrUrl && (!fiscalConfig.qrUrl || fiscalConfig.qrUrl !== zimraConfig.qrUrl)) {
                if (hasDedicatedBranchFiscalDevice(activeBranch)) {
                    await storage.updateBranch(activeBranch.id, { qrUrl: zimraConfig.qrUrl });
                    activeBranch.qrUrl = zimraConfig.qrUrl;
                } else {
                    await storage.updateCompany(companyId, { qrUrl: zimraConfig.qrUrl });
                    company.qrUrl = zimraConfig.qrUrl;
                }
            }
        }
        return zimraConfig;
    } catch (e) {
        console.warn(`[getCompanyZimraConfig] Failed to fetch ZIMRA config for company ${companyId}`);
        return undefined;
    }
};

const LESOTHO_TIMEZONE = "Africa/Maseru";
const LESOTHO_UTC_OFFSET = 2 * 60 * 60 * 1000; // UTC+2, no DST

function formatLesothoDate(date: Date): string {
    const local = new Date(date.getTime() + LESOTHO_UTC_OFFSET);
    return local.toISOString().slice(0, 19); // "YYYY-MM-DDTHH:mm:ss"
}

export interface LekukaLevyEntry {
    taxTypeId: number;
    lekukaTaxId: string;
    lekukaTaxType: string;
    rate: string;
    appliedForQuantity: string | null;
    validFrom?: string | null;
    validTill?: string | null;
}

async function fetchProductLevies(companyId: number, productIds: number[]): Promise<Map<number, LekukaLevyEntry[]>> {
    if (productIds.length === 0) return new Map();
    const levies = await db
        .select({
            productId: productTaxLevies.productId,
            taxTypeId: taxTypes.id,
            lekukaTaxId: taxTypes.lekukaTaxId,
            lekukaTaxType: taxTypes.lekukaTaxType,
            rate: taxTypes.rate,
            appliedForQuantity: productTaxLevies.appliedForQuantity,
            validFrom: taxTypes.lekukaValidFrom,
            validTill: taxTypes.lekukaValidTill,
        })
        .from(productTaxLevies)
        .innerJoin(taxTypes, eq(productTaxLevies.taxTypeId, taxTypes.id))
        .where(and(eq(taxTypes.companyId, companyId), inArray(productTaxLevies.productId, productIds)));

    const map = new Map<number, LekukaLevyEntry[]>();
    for (const levy of levies) {
        if (!map.has(levy.productId)) map.set(levy.productId, []);
        map.get(levy.productId)!.push(levy as LekukaLevyEntry);
    }
    return map;
}

export interface LekukaMappedTax {
    taxID: number;
    taxType: LekukaTaxType;
    /** Authoritative gateway rate — the ONLY rate ever sent (RCPT025). */
    taxRate: number;
    taxCode?: string;
    validFrom?: string | null;
    validTill?: string | null;
}

/**
 * LEKUKA preflight: validates every line against the synced gateway
 * reference data BEFORE anything is signed or submitted, so failures are
 * local, readable errors — never gateway rejections.
 */
export function assertLekukaTaxPreflight(
    items: any[],
    taxMapping: Map<number, LekukaMappedTax>,
    leviesMap: Map<number, LekukaLevyEntry[]>,
    receiptDate: string,
): void {
    const day = String(receiptDate || "").slice(0, 10);
    for (let index = 0; index < items.length; index++) {
        const item = items[index];
        const label = item.description || `line ${index + 1}`;
        const itemTaxTypeId = item.product?.taxTypeId || item.taxTypeId;
        const mapped = itemTaxTypeId ? taxMapping.get(itemTaxTypeId) : undefined;
        if (!mapped) {
            throw new Error(`LEKUKA tax error on "${label}": product tax is not mapped to a current RSL tax — run "Sync Tax Config" for this environment, then remap the product.`);
        }
        if (!["VAT", "NonVAT", "Exempt"].includes(mapped.taxType)) {
            throw new Error(`LEKUKA tax error on "${label}": ${mapped.taxType} cannot be a receipt line's main tax (only VAT, NonVAT, Exempt) — use it as a product levy instead.`);
        }
        if (mapped.validFrom && day && day < mapped.validFrom) {
            throw new Error(`LEKUKA tax error on "${label}": tax ${mapped.taxID} is not yet valid (valid from ${mapped.validFrom}) — re-sync RSL config.`);
        }
        if (mapped.validTill && day && day > mapped.validTill) {
            throw new Error(`LEKUKA tax error on "${label}": tax ${mapped.taxID} expired on ${mapped.validTill} — re-sync RSL config.`);
        }
        const productId = item.product?.id || item.productId;
        for (const levy of (productId ? leviesMap.get(productId) || [] : [])) {
            if (!levy.lekukaTaxId || !levy.lekukaTaxType) {
                throw new Error(`LEKUKA tax error on "${label}": a product levy is not mapped to an RSL tax — remap levies in product settings.`);
            }
            if (!["PercentageLevy", "FixedValueLevy", "WithholdingTax"].includes(levy.lekukaTaxType)) {
                throw new Error(`LEKUKA tax error on "${label}": ${levy.lekukaTaxType} cannot be a levy (only PercentageLevy, FixedValueLevy, WithholdingTax).`);
            }
            if (levy.validTill && day && day > levy.validTill) {
                throw new Error(`LEKUKA tax error on "${label}": levy tax ${levy.lekukaTaxId} expired on ${levy.validTill} — re-sync RSL config.`);
            }
            if (levy.lekukaTaxType === "FixedValueLevy" && !(levy.appliedForQuantity && Number(levy.appliedForQuantity) > 0)) {
                throw new Error(`LEKUKA tax error on "${label}": fixed levy ${levy.lekukaTaxId} requires appliedForQuantity.`);
            }
        }

        const inlineAdditional = item.additionalTaxes || item.modifiers?.additionalTaxes || [];
        for (const at of inlineAdditional) {
            if (!at.taxID || !at.taxType) {
                throw new Error(`LEKUKA tax error on "${label}": an inline additional tax is missing taxID or taxType.`);
            }
            if (!["PercentageLevy", "FixedValueLevy", "WithholdingTax"].includes(at.taxType)) {
                throw new Error(`LEKUKA tax error on "${label}": ${at.taxType} cannot be an inline additional tax.`);
            }
            if (at.taxType === "FixedValueLevy" && !(at.appliedForQuantity && Number(at.appliedForQuantity) > 0)) {
                throw new Error(`LEKUKA tax error on "${label}": inline fixed levy ${at.taxID} requires appliedForQuantity.`);
            }
        }
    }
}

function buildLekukaReceiptLines(
    items: any[],
    leviesMap: Map<number, LekukaLevyEntry[]>,
    taxMapping: Map<number, LekukaMappedTax>,
    taxInclusive: boolean = false
): LekukaReceiptLine[] {
    const receiptLines: LekukaReceiptLine[] = [];

    for (let index = 0; index < items.length; index++) {
        const item = items[index];
        const unitPrice = Number(item.unitPrice || item.price || 0);
        const quantity = Number(item.quantity || 1);
        // RCPT024: the gateway checks total == price*qty with arithmetical
        // rounding, so every sent money value is derived with exact-decimal
        // math — float math (0.09*571.5=51.434999999999995) flips cent rounding
        // and goes Red. Totals are always derived from the SENT price/quantity.
        const sentQuantity = exactRound2(quantity);
        // When taxInclusive, the POS sends pre-tax unitPrice but the receipt
        // engine expects receiptLineTotal to INCLUDE tax. The tax-inclusive
        // price below uses the gateway-authoritative rate (mainTaxRate).

        // Main tax comes ONLY from the synced gateway mapping (RCPT025:
        // taxRate/taxID/taxType must exactly match the gateway record).
        // Preflight guarantees the entry exists.
        const itemTaxTypeId = item.product?.taxTypeId || item.taxTypeId;
        const taxMapEntry = taxMapping.get(itemTaxTypeId);
        const mainTaxID = taxMapEntry?.taxID ?? 1;
        const mainTaxType = (taxMapEntry?.taxType ?? "VAT") as LekukaReceiptLine["taxType"];
        const mainTaxRate = taxMapEntry ? taxMapEntry.taxRate : Number(item.taxRate || 0);

        // RCPT024: derive the total from the SENT price so price * qty == total
        // under the gateway's arithmetical rounding, for both tax modes.
        const rateFactor = 1 + mainTaxRate / 100;
        const sentPrice = taxInclusive
            ? exactMul2(unitPrice, rateFactor)
            : exactRound2(Math.abs(unitPrice));
        const effectiveTotal = exactMul2(sentPrice, sentQuantity);

        // Get levies for this product
        const productId = item.product?.id || item.productId;
        const productLevies = productId ? leviesMap.get(productId) || [] : [];

        const additionalTaxes: LekukaReceiptLine["additionalTaxes"] = [];
        for (const levy of productLevies) {
            if (!levy.lekukaTaxId || !levy.lekukaTaxType) continue;
            if (!["PercentageLevy", "FixedValueLevy", "WithholdingTax"].includes(levy.lekukaTaxType)) continue;
            const levyType = levy.lekukaTaxType as "PercentageLevy" | "FixedValueLevy" | "WithholdingTax";

            additionalTaxes.push({
                taxID: parseInt(levy.lekukaTaxId),
                receiptLineId: index + 1,
                taxType: levyType,
                taxRate: parseFloat(levy.rate),
                appliedForQuantity: levy.appliedForQuantity ? parseFloat(levy.appliedForQuantity) : undefined,
            });
        }

        // Pass-through additional taxes (Lekuka levies supplied inline)
        const inlineAdditional = item.additionalTaxes || item.modifiers?.additionalTaxes || [];
        for (const at of inlineAdditional) {
            if (!at.taxID || !at.taxType) continue;
            if (!["PercentageLevy", "FixedValueLevy", "WithholdingTax"].includes(at.taxType)) continue;
            additionalTaxes.push({
                taxID: Number(at.taxID),
                receiptLineId: index + 1,
                taxType: at.taxType as "PercentageLevy" | "FixedValueLevy" | "WithholdingTax",
                taxRate: Number(at.taxRate),
                appliedForQuantity: at.appliedForQuantity ? Number(at.appliedForQuantity) : undefined,
            });
        }

        // HS code - optional for Lesotho, use default if not provided
        const hsCode = item.product?.hsCode ? String(item.product.hsCode).replace(/\D/g, "").slice(0, 8) : "99999999";

        const isDiscount = effectiveTotal < 0;
        const receiptLine: LekukaReceiptLine = {
            receiptLineType: isDiscount ? "Discount" : "Sale",
            receiptLineNo: index + 1,
            receiptLineName: (item.description || "").trim() || "Item",
            receiptLineQuantity: sentQuantity,
            receiptLineTotal: isDiscount ? -Math.abs(effectiveTotal) : effectiveTotal,
            receiptLinePrice: sentPrice,
            receiptLineHSCode: hsCode || undefined,
            taxID: mainTaxID,
            taxType: mainTaxType,
            // Spec: Exempt carries NO taxRate at all; every other line sends
            // the gateway-authoritative rate (never the invoice's stored rate).
            taxRate: mainTaxType !== "Exempt" ? mainTaxRate : undefined,
            additionalTaxes: additionalTaxes.length > 0 ? additionalTaxes : undefined,
        };

        receiptLines.push(receiptLine);
    }

    // Spec taxCode rule: optional but all-or-nothing across lines. Send codes
    // only when EVERY line's mapped tax carries one; otherwise omit everywhere.
    const codes = receiptLines.map((line, i) => {
        const entry = taxMapping.get(items[i]?.product?.taxTypeId || items[i]?.taxTypeId);
        return entry?.taxCode || undefined;
    });
    if (codes.every(Boolean)) {
        receiptLines.forEach((line, i) => { line.taxCode = codes[i]; });
    }

    return receiptLines;
}

const roundMoney = (v: number) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

export const processInvoiceFiscalization = async (invoiceId: number, companyId: number, userId?: number | string, isSuperAdmin: boolean = false, zimraSync?: any, isPos: boolean = false, options?: { zimraTestOnly: boolean }) => {
    // Retrieve full invoice with line items
    let invoice = await storage.getInvoice(invoiceId);
    if (!invoice) throw new Error("Invoice not found");
    if (isQuotationDocument(invoice)) throw new Error("Convert the quotation to an invoice before fiscalising.");
    if (invoice.fiscalCode) {
        throw new Error(`Invoice ${invoice.invoiceNumber} is already fiscalized and cannot be submitted again.`);
    }
    if ((invoice.transactionType === "CreditNote" || invoice.transactionType === "DebitNote") && !String(invoice.notes || "").trim()) {
        invoice.notes = invoice.transactionType === "CreditNote"
            ? "Correction of mistake"
            : "Correction of mistake";
    }
    const reasonError = getAdjustmentNoteReasonError(invoice.transactionType, invoice.notes);
    if (reasonError) throw Object.assign(new Error(reasonError), { statusCode: 422, code: "RCPT034" });
    if (invoice.status === "draft" && (invoice.transactionType === "CreditNote" || invoice.transactionType === "DebitNote")) {
        const [posted] = await db.select({ id: journalEntries.id }).from(journalEntries).where(and(
            eq(journalEntries.companyId, invoice.companyId),
            eq(journalEntries.referenceType, "INVOICE"),
            eq(journalEntries.referenceId, String(invoiceId)),
            eq(journalEntries.status, "POSTED"),
        )).limit(1);
        if (!posted) {
            throw new Error("Issue this draft note before fiscalizing it.");
        }
    }

    // Check permissions
    if (userId) {
        // If string, likely UUID from Supabase. Convert to number? No, schema says userId is uuid (string).
        // But getCompanyUsers returns users with string IDs.
        // Wait, companyUsers relationship uses string IDs?
        // Let's assume userId is string (UUID).
        const users = await storage.getCompanyUsers(companyId);
        const isMember = users.some(u => u.id === userId);
        if (!isMember && !isSuperAdmin) throw new Error("You do not have permission to fiscalize for this company");
    }

    let company: any = await storage.getCompany(companyId);
    if (!company) throw new Error("Company not found");

    // Route to LEKUKA if company is configured for Lesotho
    const isLekuka = company.fiscalProvider === "LEKUKA" || company.country === "Lesotho";
    if (isLekuka) {
        if (options?.zimraTestOnly) throw new Error("Sample documents require the ZIMRA test environment.");
        return processInvoiceFiscalizationLEKUKA(invoiceId, companyId, userId, isSuperAdmin, isPos);
    }

    // Branch Support: Load branch config if specified on invoice
    let fiscalConfig = { ...company };
    let activeBranch: any = null;

    if (invoice.branchId) {
        activeBranch = await storage.getBranch(invoice.branchId);
        if (activeBranch) {
            // Override company settings with branch-specific fiscal settings
            fiscalConfig = {
                ...fiscalConfig,
                fdmsDeviceId: activeBranch.fdmsDeviceId || fiscalConfig.fdmsDeviceId,
                fdmsDeviceSerialNo: activeBranch.fdmsDeviceSerialNo || fiscalConfig.fdmsDeviceSerialNo,
                fdmsApiKey: activeBranch.fdmsApiKey || fiscalConfig.fdmsApiKey,
                zimraPrivateKey: activeBranch.zimraPrivateKey || fiscalConfig.zimraPrivateKey,
                zimraCertificate: activeBranch.zimraCertificate || fiscalConfig.zimraCertificate,
                zimraEnvironment: activeBranch.zimraEnvironment || fiscalConfig.zimraEnvironment,
                fiscalDayOpen: activeBranch.fiscalDayOpen ?? fiscalConfig.fiscalDayOpen,
                currentFiscalDayNo: activeBranch.currentFiscalDayNo ?? fiscalConfig.currentFiscalDayNo,
                fiscalDayOpenedAt: activeBranch.fiscalDayOpenedAt || fiscalConfig.fiscalDayOpenedAt,
                lastFiscalDayStatus: activeBranch.lastFiscalDayStatus || fiscalConfig.lastFiscalDayStatus,
                lastReceiptGlobalNo: activeBranch.lastReceiptGlobalNo ?? fiscalConfig.lastReceiptGlobalNo,
                dailyReceiptCount: activeBranch.dailyReceiptCount ?? fiscalConfig.dailyReceiptCount,
                lastFiscalHash: activeBranch.lastFiscalHash || fiscalConfig.lastFiscalHash,
                lastReceiptAt: activeBranch.lastReceiptAt || fiscalConfig.lastReceiptAt,
                qrUrl: activeBranch.qrUrl || fiscalConfig.qrUrl,
            };
        }
    }

    const usesBranchFiscalState = () => hasDedicatedBranchFiscalDevice(activeBranch);
    const getFiscalState = () => getFiscalStateCarrier(company, activeBranch);
    let fiscalState = getFiscalState();
    const refreshFiscalState = () => {
        fiscalState = getFiscalState();
        return fiscalState;
    };
    const persistFiscalState = async (updateData: any) => {
        if (usesBranchFiscalState()) {
            activeBranch = await storage.updateBranch(activeBranch.id, updateData);
        } else {
            company = await storage.updateCompany(company.id, updateData);
        }
        refreshFiscalState();
    };

    let fiscalLock: { client: any; lockKey: number } | null = null;
    fiscalLock = await acquireFiscalDeviceLock(companyId, activeBranch);

    try {
        invoice = await storage.getInvoice(invoiceId);
        if (!invoice) throw new Error("Invoice not found");
        if (isQuotationDocument(invoice)) throw new Error("Convert the quotation to an invoice before fiscalising.");
        if (invoice.fiscalCode) {
            throw new Error(`Invoice ${invoice.invoiceNumber} is already fiscalized and cannot be submitted again.`);
        }

        company = await storage.getCompany(companyId);
        if (!company) throw new Error("Company not found");

        fiscalConfig = { ...company };
        activeBranch = null;
        if (invoice.branchId) {
            activeBranch = await storage.getBranch(invoice.branchId);
            if (activeBranch) {
                fiscalConfig = {
                    ...fiscalConfig,
                    fdmsDeviceId: activeBranch.fdmsDeviceId || fiscalConfig.fdmsDeviceId,
                    fdmsDeviceSerialNo: activeBranch.fdmsDeviceSerialNo || fiscalConfig.fdmsDeviceSerialNo,
                    fdmsApiKey: activeBranch.fdmsApiKey || fiscalConfig.fdmsApiKey,
                    zimraPrivateKey: activeBranch.zimraPrivateKey || fiscalConfig.zimraPrivateKey,
                    zimraCertificate: activeBranch.zimraCertificate || fiscalConfig.zimraCertificate,
                    zimraEnvironment: activeBranch.zimraEnvironment || fiscalConfig.zimraEnvironment,
                    qrUrl: activeBranch.qrUrl || fiscalConfig.qrUrl,
                };
            }
        }
        refreshFiscalState();

        if (options?.zimraTestOnly && (
            company.fiscalProvider === "LEKUKA" || company.country === "Lesotho" ||
            (fiscalConfig.zimraEnvironment || "test") !== "test"
        )) {
            throw new Error("Sample documents require the ZIMRA test environment.");
        }
        if (!fiscalConfig.zimraPrivateKey || !fiscalConfig.zimraCertificate || !fiscalConfig.fdmsDeviceId) {
            throw new Error(activeBranch ? `Branch ${activeBranch.name} has no registered fiscal device` : "Company has no registered fiscal device");
        }

        // Initialize Device with Logger
        const device = new ZimraDevice({
            deviceId: fiscalConfig.fdmsDeviceId,
            deviceSerialNo: fiscalConfig.fdmsDeviceSerialNo || "UNKNOWN",
            activationKey: fiscalConfig.fdmsApiKey || "",
            privateKey: fiscalConfig.zimraPrivateKey,
            certificate: fiscalConfig.zimraCertificate,
            baseUrl: fiscalConfig.zimraEnvironment === 'production' ? 'https://fdmsapi.zimra.co.zw' : 'https://fdmsapitest.zimra.co.zw'
        }, getZimraLogger(company.id));

        device.setInvoiceId(invoiceId);

        let justOpened = false;
        let status: any = null;

        // RCPT041 fix: receipts submitted after the fiscal day's max hours are
        // flagged "Invoice is issued after fiscal day end" (yellow). When a day
        // is stale, close it (replay counters make this safe) and open a fresh
        // one so submissions always land inside the valid window.
        const formatHarareDayDate = (date: Date) => {
            const parts = new Intl.DateTimeFormat('en-GB', {
                timeZone: 'Africa/Harare',
                year: 'numeric', month: '2-digit', day: '2-digit'
            }).formatToParts(date);
            const p = (t: string) => parts.find(x => x.type === t)?.value;
            return `${p('year')}-${p('month')}-${p('day')}`;
        };
        const autoCloseAndReopenDay = async (reason: string) => {
            const staleDayNo = fiscalState.currentFiscalDayNo || 0;
            if (!staleDayNo) return false;
            const openAt = fiscalState.fiscalDayOpenedAt ? new Date(fiscalState.fiscalDayOpenedAt) : null;
            const dayDate = openAt && !Number.isNaN(openAt.getTime()) ? formatHarareDayDate(openAt) : formatHarareDayDate(new Date());
            const closeCounter = fiscalState.dailyReceiptCount || 0;
            if (closeCounter < 1) {
                vLog(`[Fiscalize] Stale day ${staleDayNo} has no receipts; not closing.`);
                return false;
            }
            vLog(`[Fiscalize] Stale day auto-close (${reason}): closing day ${staleDayNo}...`);
            try {
                const counters = await storage.calculateFiscalCounters(company.id, staleDayNo, usesBranchFiscalState() ? activeBranch.id : undefined);
                await device.closeDay(staleDayNo, dayDate, closeCounter, counters);

                // ZIMRA closes days asynchronously: a 200 response only means
                // the request was accepted. Poll getStatus until the closure
                // is confirmed before opening the next day — otherwise the
                // OpenDay call fails (FISC01) and we keep the stale day.
                let closeConfirmed = false;
                const verifyStart = Date.now();
                while (Date.now() - verifyStart < 20_000) {
                    await new Promise(resolve => setTimeout(resolve, 2500));
                    const st = await device.getStatus() as any;
                    if (st.fiscalDayStatus === 'FiscalDayClosed') { closeConfirmed = true; break; }
                    if (st.fiscalDayStatus === 'FiscalDayCloseFailed') break;
                }

                if (!closeConfirmed) {
                    console.warn(`[Fiscalize] Stale-day auto-close not confirmed (${reason}); continuing on stale day.`);
                    return false;
                }

                const nextDay = staleDayNo + 1;
                const openResult = await device.openDay(nextDay) as any;
                const openedAt = new Date();
                const updateData = {
                    currentFiscalDayNo: openResult.fiscalDayNo || nextDay,
                    fiscalDayOpen: true,
                    fiscalDayOpenedAt: openedAt,
                    lastFiscalDayStatus: 'FiscalDayOpened',
                    dailyReceiptCount: 0,
                    lastFiscalHash: null
                };
                await persistFiscalState(updateData);
                fiscalConfig = { ...fiscalConfig, ...updateData };
                vLog(`[Fiscalize] Stale day ${staleDayNo} closed; opened new fiscal day ${updateData.currentFiscalDayNo}.`);
                return true;
            } catch (closeErr: any) {
                console.warn(`[Fiscalize] Stale-day auto-close failed (${reason}): ${closeErr.message}; continuing on stale day.`);
                return false;
            }
        };

        // 🚀 OPTIMIZATION: Skip getStatus if the day is already open locally.
        // "Open locally" is only trustworthy when the day is recent and ZIMRA
        // never reported a failed close. A day left flagged open for days (or
        // after FiscalDayCloseFailed) is usually already closed on ZIMRA's
        // side: every submission then fails with "Fiscal Day Closed", and the
        // recovery path cannot open a new day while ZIMRA still considers the
        // old one open. So an unreliable local state always triggers a real
        // status sync instead of being trusted blindly.
        const fiscalDayStalenessHours = activeBranch?.fiscalDayStalenessHours || company.fiscalDayStalenessHours || 24;
        const localOpenedAt = fiscalState.fiscalDayOpenedAt ? new Date(fiscalState.fiscalDayOpenedAt).getTime() : NaN;
        const localDayIsStale = Number.isFinite(localOpenedAt)
            && Date.now() - localOpenedAt > fiscalDayStalenessHours * 60 * 60 * 1000;
        const localDayStateUnreliable = fiscalState.lastFiscalDayStatus === 'FiscalDayCloseFailed' || localDayIsStale;
        const needsStatusSync = !fiscalState.fiscalDayOpen
            || !fiscalState.currentFiscalDayNo
            || localDayStateUnreliable;

        if (needsStatusSync) {
            vTime(`[ZIMRA] getStatus-${companyId}`);
            status = await device.getStatus() as any;
            vTimeEnd(`[ZIMRA] getStatus-${companyId}`);
            vLog(`[ZIMRA] Check Status: ${status.fiscalDayStatus}, LastDay: ${status.lastFiscalDayNo}`);

            const now = new Date();
            const fiscalDayOpenedAt = fiscalState.fiscalDayOpenedAt ? new Date(fiscalState.fiscalDayOpenedAt) : null;
            const stalenessThresholdMs = fiscalDayStalenessHours * 60 * 60 * 1000;
            const isStale = fiscalDayOpenedAt && (now.getTime() - fiscalDayOpenedAt.getTime() > stalenessThresholdMs);

            if (isStale) vLog(`[ZIMRA] Day is Stale (>${fiscalDayStalenessHours}h). OpenedAt: ${fiscalDayOpenedAt?.toISOString()}, but continuing to fiscalize on it.`);

            // ZIMRA Day Management:
            const statusStr = (status.fiscalDayStatus || "").toLowerCase();

            if (statusStr === 'fiscaldayclosed') {
                // Day is closed on ZIMRA's side — we must open a new day to fiscalize
                try {
                    const nextDayNo = (status.lastFiscalDayNo || 0) + 1;
                    vLog(`[ZIMRA] Day is Closed. Opening new fiscal day ${nextDayNo}...`);
                    const openResult = await device.openDay(nextDayNo) as any;

                    const openedAt = new Date();
                    const updateData = {
                        currentFiscalDayNo: openResult.fiscalDayNo || nextDayNo,
                        fiscalDayOpen: true,
                        fiscalDayOpenedAt: openedAt,
                        lastFiscalDayStatus: 'FiscalDayOpened',
                        dailyReceiptCount: 0,
                        lastFiscalHash: null
                    };

                    await persistFiscalState(updateData);
                    fiscalConfig = { ...fiscalConfig, ...updateData };
                    vLog(`[ZIMRA] Fiscal Day Opened: ${openResult.fiscalDayNo} at ${openedAt.toISOString()}`);

                    status.fiscalDayStatus = 'FiscalDayOpened';
                    status.lastFiscalDayNo = openResult.fiscalDayNo || nextDayNo;
                    justOpened = true;
                } catch (openErr: any) {
                    console.error(`[ZIMRA] Failed to open new fiscal day: ${openErr.message}`);
                    // ZIMRA says the day is closed and we could not open the
                    // next one. Persist that truth: leaving fiscalDayOpen=true
                    // makes every later receipt submit into a closed day and
                    // fail the same way, and the next attempt would then skip
                    // the status sync that could recover the day.
                    try {
                        const closedState = {
                            fiscalDayOpen: false,
                            lastFiscalDayStatus: status.fiscalDayStatus || 'FiscalDayClosed',
                        };
                        await persistFiscalState(closedState);
                        fiscalConfig = { ...fiscalConfig, ...closedState };
                    } catch (persistErr: any) {
                        console.warn(`[ZIMRA] Could not reconcile closed fiscal day state: ${persistErr.message}`);
                    }
                    throw new Error(`Fiscal Day Closed. Automatic opening failed: ${openErr.message}`);
                }
            } else if (statusStr === 'fiscaldaycloseinitiated') {
                // ZIMRA is actively closing this day — keep fiscalDayOpen = true so nothing
                // prematurely calls OpenDay (422 FISC01), and let the worker retry cleanly.
                if (!fiscalState.fiscalDayOpen || fiscalState.lastFiscalDayStatus !== status.fiscalDayStatus) {
                    const updateData = {
                        fiscalDayOpen: true,
                        currentFiscalDayNo: status.lastFiscalDayNo,
                        lastFiscalDayStatus: status.fiscalDayStatus,
                    };
                    await persistFiscalState(updateData);
                    fiscalConfig = { ...fiscalConfig, ...updateData };
                }
                throw new Error("Fiscal day close is still in progress on ZIMRA. Will retry once closed.");
            } else if (statusStr === 'fiscaldayopened' || statusStr === 'fiscaldayclosefailed') {
                // Day is open (or close failed) — continue fiscalizing on it. Do NOT mark it closed.
                vLog(`[ZIMRA] Day status: ${status.fiscalDayStatus}. Continuing to fiscalize on current day.`);
                if (!fiscalState.fiscalDayOpen || fiscalState.lastFiscalDayStatus !== status.fiscalDayStatus) {
                    const updateData = {
                        fiscalDayOpen: true,
                        currentFiscalDayNo: status.lastFiscalDayNo,
                        lastFiscalDayStatus: status.fiscalDayStatus
                    };
                    await persistFiscalState(updateData);
                    fiscalConfig = { ...fiscalConfig, ...updateData };
                }
            } else {
                console.warn(`[ZIMRA] Unknown day status: ${status.fiscalDayStatus}. Proceeding with caution.`);
            }

            // RCPT041: if ZIMRA still has the (stale) day open, close it and
            // reopen a fresh one before submitting.
            if (isStale && (statusStr === 'fiscaldayopened' || statusStr === 'fiscaldayclosefailed')) {
                if (await autoCloseAndReopenDay('status sync staleness')) justOpened = true;
            }

            // 2. SYNC COUNTERS FROM ZIMRA
            const zimraGlobalNo = status.lastReceiptGlobalNo || 0;
            // A day opened just now has no receipts yet. `status` was read before that and still
            // describes the previous day: after a manual closure it carries that day's receipt
            // quantities, which must not become the new day's starting number.
            let zimraDailyCount = justOpened ? 0 : (status.lastReceiptCounter || 0);

            if (!justOpened && zimraDailyCount === 0 && status.fiscalDayDocumentQuantities) {
                zimraDailyCount = status.fiscalDayDocumentQuantities.reduce((sum: number, dq: any) => sum + (dq.receiptQuantity || 0), 0);
            }

            const activeStatusDayNo = fiscalState.currentFiscalDayNo || status.lastFiscalDayNo || 0;
            if (!justOpened && zimraDailyCount === 0 && activeStatusDayNo && (statusStr === 'fiscaldayopened' || statusStr === 'fiscaldayclosefailed')) {
                const localDayInvoices = await storage.getInvoicesByFiscalDay(company.id, activeStatusDayNo, usesBranchFiscalState() ? activeBranch.id : undefined);
                const localMaxReceiptCounter = localDayInvoices
                    .filter((inv: any) => inv.syncedWithFdms)
                    .reduce((max: number, inv: any) => Math.max(max, inv.receiptCounter || 0), 0);
                if (localMaxReceiptCounter > 0) {
                    zimraDailyCount = localMaxReceiptCounter;
                    vLog(`[ZIMRA] Status returned dailyCount=0 for ${statusStr}; using local day max counter ${localMaxReceiptCounter}`);
                }
            }

            vLog(`[Fiscalize] ZIMRA Status Sync - GlobalNo: ${zimraGlobalNo}, DailyCount: ${zimraDailyCount}`);

            if (status.lastReceiptGlobalNo !== undefined || status.lastReceiptCounter !== undefined) {
                const updateData: any = {};
                const localGlobal = fiscalState.lastReceiptGlobalNo ?? 0;
                const localDaily = fiscalState.dailyReceiptCount ?? 0;

                if (zimraGlobalNo > localGlobal) {
                    updateData.lastReceiptGlobalNo = zimraGlobalNo;
                    vLog(`[ZIMRA] Advancing globalNo from ${localGlobal} → ${zimraGlobalNo} (ZIMRA is ahead)`);
                } else {
                    vLog(`[ZIMRA] Skipping globalNo sync: local ${localGlobal} >= ZIMRA ${zimraGlobalNo} (keeping local)`);
                }

                if (zimraDailyCount > localDaily) {
                    updateData.dailyReceiptCount = zimraDailyCount;
                    vLog(`[ZIMRA] Advancing dailyCount from ${localDaily} → ${zimraDailyCount} (ZIMRA is ahead)`);
                } else {
                    vLog(`[ZIMRA] Skipping dailyCount sync: local ${localDaily} >= ZIMRA ${zimraDailyCount} (keeping local)`);
                }

                if (Object.keys(updateData).length > 0) {
                    await persistFiscalState(updateData);
                }
            }

            // Always re-fetch the latest fiscal config after potential sync
            if (activeBranch) {
                activeBranch = await storage.getBranch(activeBranch.id);
                if (!activeBranch) throw new Error("Branch not found after sync");
                fiscalConfig = { ...fiscalConfig, ...activeBranch };
            } else {
                company = await storage.getCompany(company.id);
                if (!company) throw new Error("Company not found after sync");
                fiscalConfig = { ...fiscalConfig, ...company };
            }
        } else {
            // Re-fetch the latest fiscal config
            if (activeBranch) {
                activeBranch = (await storage.getBranch(activeBranch.id)) || activeBranch;
                fiscalConfig = { ...fiscalConfig, ...activeBranch };
            } else {
                const refreshed = await storage.getCompany(company.id);
                if (refreshed) {
                    fiscalConfig = { ...fiscalConfig, ...refreshed };
                }
            }
        }

        // RCPT041: local-only staleness check — when the day is open locally
        // we skip getStatus for speed, but a day older than the configured
        // threshold still needs closing so ZIMRA doesn't flag receipts yellow.
        if (fiscalState.fiscalDayOpen) {
            const openedAtCheck = fiscalState.fiscalDayOpenedAt ? new Date(fiscalState.fiscalDayOpenedAt) : null;
            const stalenessHoursCheck = activeBranch?.fiscalDayStalenessHours || company.fiscalDayStalenessHours || 24;
            if (openedAtCheck && !Number.isNaN(openedAtCheck.getTime()) &&
                (Date.now() - openedAtCheck.getTime() > stalenessHoursCheck * 60 * 60 * 1000)) {
                await autoCloseAndReopenDay('local staleness');
            }
        }

        // Preview numbers for local preflight only. Do not claim/persist counters yet:
        // a preflight failure never reached FDMS, so it must not burn a receipt number.
        let nextGlobalNo: number;
        let nextReceiptCounter: number;
        // Set when stale offline-claimed numbers are rebased onto fresh ones;
        // the stale offlinePreviousHash must then be ignored in favour of the
        // live chain hash below.
        let rebasedOfflineNumbers = false;

        if (zimraSync) {
            nextGlobalNo = zimraSync.nextGlobalNo;
            nextReceiptCounter = zimraSync.nextReceiptCounter;
        } else if (invoice.receiptGlobalNo && invoice.receiptCounter) {
            // Retry: reuse the numbers already locked to this invoice
            nextGlobalNo = invoice.receiptGlobalNo;
            nextReceiptCounter = invoice.receiptCounter;
            vLog(`[Fiscalize] Retry — reusing locked numbers: GlobalNo=${nextGlobalNo}, Counter=${nextReceiptCounter}`);
        } else {
            const counterSource = fiscalState;
            nextGlobalNo = (counterSource.lastReceiptGlobalNo || 0) + 1;
            nextReceiptCounter = (counterSource.dailyReceiptCount || 0) + 1;
            vLog(`[Fiscalize] Preflight preview: GlobalNo=${nextGlobalNo}, Counter=${nextReceiptCounter}`);
        }

        // 1. Get ZIMRA Config for correct Tax IDs
        let zimraConfig: ZimraConfigResponse | undefined;
        const dbTaxTypes = await storage.getTaxTypes(company.id);

        try {
            // Check cache first
            const cacheKey = getZimraConfigCacheKey(company.id, activeBranch);
            const cached = zimraConfigCache.get(cacheKey);
            const now = Date.now();
            
            if (cached && cached.expiresAt > now) {
                zimraConfig = cached.config;
                vLog(`[ZIMRA] Using cached config for company ${company.id}`);
            } else {
                vTime(`[ZIMRA] getConfig-${companyId}`);
                zimraConfig = await device.getConfig();
                vTimeEnd(`[ZIMRA] getConfig-${companyId}`);
                
                if (zimraConfig) {
                    zimraConfigCache.set(cacheKey, {
                        config: zimraConfig,
                        expiresAt: now + CONFIG_CACHE_TTL
                    });
                }
            }
            
            // Auto-update QR URL if missing or different/better
            if (zimraConfig && zimraConfig.qrUrl && (!fiscalConfig.qrUrl || fiscalConfig.qrUrl !== zimraConfig.qrUrl)) {
                vLog(`[ZIMRA] Auto-updating fiscal QR URL to: ${zimraConfig.qrUrl}`);
                await persistFiscalState({ qrUrl: zimraConfig.qrUrl });
                fiscalConfig.qrUrl = zimraConfig.qrUrl;
            }
        } catch (e) {
            console.warn("Failed to fetch ZIMRA config, using the last one received from this device");
            zimraConfig = zimraConfigCache.get(getZimraConfigCacheKey(company.id, activeBranch))?.config
                ?? await storage.getLastZimraConfig(company.id, fiscalConfig.fdmsDeviceSerialNo).catch(() => undefined);
        }

        const explicitlyNotVatRegistered = isNotVatRegistered(company, zimraConfig?.applicableTaxes);

        // Build the deterministic company tax mapping ONCE from live ZIMRA
        // config + local tax types. All lines resolve through this map so a
        // broken/ambiguous tax config surfaces as an actionable error before
        // the receipt ever reaches FDMS (instead of a Red validation from ZIMRA).
        const taxMapping = buildCompanyTaxMapping(dbTaxTypes, zimraConfig);
        const lineTaxIssues: { code: string; message: string }[] = [];
        const adjustedLines = !explicitlyNotVatRegistered && invoice.relatedInvoiceId && ["CreditNote", "DebitNote"].includes(invoice.transactionType || "")
            ? await storage.getAcceptedReceiptLines(invoice.relatedInvoiceId)
            : [];
        const currentInvoice = { ...invoice, items: linesWithOrderDiscount(invoice, invoice.items) };

        // Map Invoice to ReceiptData
        const receiptLines = await Promise.all(currentInvoice.items.map(async (item, index) => {
            let taxPercent = parseFloat(item.taxRate as any);
            const itemRate = taxPercent;
            let unitPrice = parseFloat(item.unitPrice as any);
            let lineTotal = parseFloat(item.lineTotal as any);

            if (explicitlyNotVatRegistered && taxPercent > 0) {
                if (!currentInvoice.taxInclusive) {
                    const taxFactor = 1 + (taxPercent / 100);
                    unitPrice = parseFloat((unitPrice * taxFactor).toFixed(2));
                    lineTotal = parseFloat((lineTotal * taxFactor).toFixed(2));
                }
                taxPercent = 0;
            }

            let taxID = 0;

            if (explicitlyNotVatRegistered) {
                const nonVatTax = zimraConfig?.applicableTaxes?.find(t =>
                    Math.abs(t.taxPercent || 0) < 0.01 &&
                    t.taxName?.toLowerCase().includes('non-vat')
                );
                if (nonVatTax) taxID = nonVatTax.taxID;
            }

            const adjusted = adjustedReceiptLine(adjustedLines, item.description, itemRate);
            if (adjusted?.taxID) {
                taxID = Number(adjusted.taxID);
                taxPercent = Number(adjusted.taxPercent || 0);
            }

            if (taxID === 0) {
                const itemTaxTypeId = (item as any).product?.taxTypeId || (item as any).taxTypeId;
                // An outdated rate, such as 15%, is on no device any more. With VAT included the
                // customer's total stays the same and only the VAT inside it is restated.
                const standard = standardTax(taxMapping.liveTaxes);
                if (standard && currentInvoice.taxInclusive && taxPercent > 0 && !taxMapping.byRate.has(Math.round(taxPercent * 100) / 100)) {
                    taxPercent = Number(standard.taxPercent);
                }
                const resolution = resolveLineTaxID(taxMapping, {
                    taxTypeId: itemTaxTypeId,
                    rate: taxPercent,
                    description: item.description || "",
                    forceNonVat: explicitlyNotVatRegistered
                });

                if (resolution.taxID) {
                    taxID = resolution.taxID;

                    // RCPT025 fix: sync taxPercent with the resolved tax ID's
                    // authoritative rate from the live ZIMRA config. The item's
                    // stored taxRate may be stale (e.g. 0% when the product's
                    // tax type maps to Standard 15.5%). ZIMRA rejects any
                    // receipt where taxPercent doesn't match the tax ID's rate.
                    const liveTax = zimraConfig?.applicableTaxes?.find(t => t.taxID === taxID);
                    const liveRate = liveTax ? Number(liveTax.taxPercent || 0) : null;
                    if (liveRate !== null && Math.abs(liveRate - taxPercent) > 0.01) {
                        const oldRate = taxPercent;
                        taxPercent = liveRate;
                        // Recompute line total for tax-inclusive invoices since
                        // the rate changed.
                        if (currentInvoice.taxInclusive) {
                            const preTaxBase = parseFloat((lineTotal / (1 + oldRate / 100)).toFixed(6));
                            lineTotal = parseFloat((preTaxBase * (1 + liveRate / 100)).toFixed(2));
                            unitPrice = parseFloat((lineTotal / parseFloat(item.quantity as any)).toFixed(2));
                        }
                        vLog(`[Fiscalize] RCPT025-prevent: taxPercent adjusted ${oldRate}% → ${liveRate}% to match resolved taxID ${taxID} (line ${index + 1})`);
                    }
                }
                if (resolution.issue) {
                    const label = (item.description || '').trim() || 'Item';
                    if (resolution.issue.severity === 'error') {
                        lineTaxIssues.push({
                            code: resolution.issue.code,
                            message: `Line ${index + 1} (${label}) — ${resolution.issue.message}`
                        });
                    } else {
                        vLog(`[Fiscalize] ${resolution.issue.code} (line ${index + 1} ${label}): ${resolution.issue.message}`);
                    }
                }
            }

            if (taxID === 0 && taxMapping.liveAvailable) {
                // A guessed ID can be the device's exempt tax: ZIMRA marks that receipt Red and the day cannot close.
                lineTaxIssues.push({
                    code: "TAX_RATE_UNKNOWN",
                    message: `Line ${index + 1} (${(item.description || '').trim() || 'Item'}) — ${itemRate}% is not a tax rate on this fiscal device. Update the product's tax rate.`
                });
            }
            if (taxID === 0) {
                // Last resort heuristic — flagged as a warning so admins notice
                taxID = ZimraDevice.getTaxID(taxPercent);
                vLog(`[Fiscalize] WARN: heuristic tax ID ${taxID} used for rate ${taxPercent}% (no live config match for ${item.description || 'item'}); check tax config.`);
            }

            // HS code must be exactly 4 or 8 digits (RCPT048). Normalize by
            // stripping separators/dots and validating, else fall back.
            const normalizeHs = (code: any) => {
                const digits = String(code || "").replace(/\D/g, "");
                return /^\d{4}$|^\d{8}$/.test(digits) ? digits : "";
            };
            let hsCode = normalizeHs(item.product?.hsCode);
            if (!hsCode) {
                const categoryMatch = await db
                    .select()
                    .from(products)
                    .where(
                        and(
                            eq(products.companyId, company.id),
                            item.product?.category ? eq(products.category, item.product.category) : eq(products.name, item.description),
                            isNotNull(products.hsCode),
                            ne(products.hsCode, "0000.00.00"),
                            ne(products.hsCode, "")
                        )
                    )
                    .limit(1);

                if (categoryMatch.length > 0 && categoryMatch[0].hsCode) {
                    hsCode = normalizeHs(categoryMatch[0].hsCode.trim());
                }
                if (!hsCode) {
                    hsCode = "99999999"; // Default fallback for services
                }
            }

            // Build receipt line, conditionally omitting taxPercent for exempt items
            const sentQuantity = exactRound2(Number(item.quantity || 0));
            const sentPrice = parseFloat(Number(unitPrice).toFixed(2));
            const receiptLineTotal = parseFloat(Number(lineTotal).toFixed(2));
            // Keep the saved billed amount authoritative. FDMS permits omitting
            // receiptLinePrice; do so when price × quantity changes the amount
            // after currency rounding, including legacy rounding and discounts.
            const computedLineTotal = exactMul2(sentPrice, sentQuantity);
            const unitPriceMatchesStoredLine = computedLineTotal === receiptLineTotal;
            const receiptLine: any = {
                receiptLineType: ((currentInvoice.transactionType || 'FiscalInvoice') !== 'CreditNote' && (currentInvoice.transactionType || 'FiscalInvoice') !== 'DebitNote' && Number(unitPrice) < 0) ? 'Discount' : 'Sale',
                receiptLineNo: index + 1,
                receiptLineHSCode: hsCode,
                receiptLineName: (item.description || '').trim() || 'Item without description',
                receiptLineQuantity: sentQuantity,
                receiptLineTotal,
                taxID: taxID,
            };
            if (unitPriceMatchesStoredLine) receiptLine.receiptLinePrice = sentPrice;
            if (adjusted?.taxID) {
                if (adjusted.taxCode) receiptLine.taxCode = adjusted.taxCode;
                if (adjusted.taxPercent != null) receiptLine.taxPercent = taxPercent;
            } else if (isExemptTax(taxMapping.liveTaxes.find((tax) => tax.taxID === taxID))) receiptLine.taxCode = 'C';
            else if (taxID !== 1) receiptLine.taxPercent = taxPercent;

            return receiptLine;
        }));

        const getZimraPaymentMethodCode = (methodName: string): 'Cash' | 'Card' | 'Other' | 'BankTransfer' | 'MobileWallet' => {
            const m = methodName.toUpperCase();
            if (['CASH'].includes(m)) return 'Cash';
            if (['CARD', 'SWIPE', 'POS'].includes(m)) return 'Card';
            if (['MOBILE', 'ECOCASH', 'ONE_MONEY', 'TELE_CASH', 'MOBILEWALLET'].includes(m)) return 'MobileWallet';
            if (['EFT', 'RTGS', 'TRANSFER', 'ZIPIT', 'BANKTRANSFER'].includes(m)) return 'BankTransfer';
            return 'Other';
        };

        const totalAmount = parseFloat(Number(invoice.total).toFixed(2));
        let payments: Array<{ moneyTypeCode: string, paymentAmount: number }> = [];

        if (invoice.splitPayments && Array.isArray(invoice.splitPayments) && invoice.splitPayments.length > 0) {
            payments = invoice.splitPayments.map((p: any) => ({
                moneyTypeCode: getZimraPaymentMethodCode(p.method),
                paymentAmount: parseFloat(Number(p.amount).toFixed(2))
            }));
            
            const sum = payments.reduce((acc, p) => acc + p.paymentAmount, 0);
            if (Math.abs(sum - totalAmount) > 0.05) {
                console.warn(`[Fiscalize] Split payments sum (${sum}) doesn't roughly match total (${totalAmount}).`);
            }
        } else {
            payments = [{
                moneyTypeCode: getZimraPaymentMethodCode(invoice.paymentMethod || 'CASH'),
                paymentAmount: totalAmount
            }];
        }

        let buyerData: any = undefined;
        let creditDebitNote = undefined;
        const transactionType = invoice.transactionType || "FiscalInvoice";
        let receiptType: any = "FiscalInvoice";

        if (transactionType === "CreditNote") receiptType = "CreditNote";
        if (transactionType === "DebitNote") receiptType = "DebitNote";

        // Receipt total via ZIMRA's bucket math (credit notes negative).
        const computedTotal = expectedReceiptTotal({
            receiptType,
            receiptLines: receiptLines as any,
            receiptLinesTaxInclusive: invoice.taxInclusive || false
        } as any);
        if (Math.abs(computedTotal - totalAmount) > 0.01) {
            vLog(`[Fiscalize] Total differs: invoice ${totalAmount.toFixed(2)} vs ZIMRA bucket math ${computedTotal.toFixed(2)}; submitting ZIMRA total.`);
        }
        const zimraTotal = roundMoney(computedTotal);

        // Re-anchor payments to the computed total (RCPT039). Split payments
        // are scaled proportionally; the last payment absorbs rounding so the
        // sum equals the computed total exactly.
        if (payments.length === 1) {
            payments[0].paymentAmount = Math.abs(zimraTotal);
        } else if (Math.abs(zimraTotal - totalAmount) > 0.01) {
            const scale = Math.abs(zimraTotal) / (Math.abs(totalAmount) || 1);
            let assigned = 0;
            for (let i = 0; i < payments.length; i++) {
                if (i === payments.length - 1) {
                    payments[i].paymentAmount = roundMoney(Math.abs(zimraTotal) - assigned);
                } else {
                    payments[i].paymentAmount = roundMoney(Number(payments[i].paymentAmount) * scale);
                    assigned = roundMoney(assigned + payments[i].paymentAmount);
                }
            }
        }

        if (receiptType === "CreditNote") {
            payments = payments.map(p => ({
                ...p,
                paymentAmount: -Math.abs(Number(p.paymentAmount || 0))
            }));
        } else {
            payments = payments.map(p => ({
                ...p,
                paymentAmount: Math.abs(Number(p.paymentAmount || 0))
            }));
        }

        // If CN/DN, we need original invoice details
        let originalInvoice = null;
        if (receiptType !== "FiscalInvoice") {
            if (!invoice.relatedInvoiceId) {
                throw new Error(`${receiptType} requires a related original invoice.`);
            }
            originalInvoice = await storage.getInvoice(invoice.relatedInvoiceId);
            if (!originalInvoice) {
                throw new Error(`Original invoice for this ${receiptType} not found.`);
            }
            if (!originalInvoice.fiscalCode) {
                throw new Error(`Original invoice must be fiscalized before a ${receiptType} can be issued.`);
            }

            // Spec 4.7: creditDebitNote: deviceID, receiptGlobalNo, fiscalDayNo
            creditDebitNote = {
                deviceID: parseInt(fiscalConfig.fdmsDeviceId || "0"),
                receiptGlobalNo: originalInvoice.receiptGlobalNo || originalInvoice.id,
                fiscalDayNo: originalInvoice.fiscalDayNo || 1,
                receiptID: originalInvoice.submissionId ? parseInt(originalInvoice.submissionId) : undefined
            };
        }

        // ZIMRA buyerData is optional, but buyerTIN is mandatory when buyerData is sent.
        // Keep named customers locally, but treat customers without a TIN as consumer sales for FDMS.
        const customerTin = invoice.customer?.tin?.trim();
        if (invoice.customer && customerTin) {
            buyerData = {
                buyerRegisterName: invoice.customer.name,
                buyerTradeName: invoice.customer.name,
                buyerTIN: customerTin,
            };

            // Only include VAT number if it exists
            if (invoice.customer.vatNumber && invoice.customer.vatNumber.trim()) {
                buyerData.vatNumber = invoice.customer.vatNumber.trim();
            }

            // Only include contacts if at least one field has data
            const hasPhone = invoice.customer.phone?.trim();
            const hasEmail = invoice.customer.email?.trim();

            if (hasPhone || hasEmail) {
                buyerData.buyerContacts = {};
                if (hasPhone) buyerData.buyerContacts.phoneNo = hasPhone;
                if (hasEmail) buyerData.buyerContacts.email = hasEmail;
            }

            // Only include address if at least one field has data
            const hasProvince = invoice.customer.city?.trim();
            const hasCity = invoice.customer.city?.trim();
            const hasStreet = invoice.customer.address?.trim();

            if (hasProvince || hasCity || hasStreet) {
                buyerData.buyerAddress = {};
                if (hasProvince) buyerData.buyerAddress.province = hasProvince;
                if (hasCity) buyerData.buyerAddress.city = hasCity;
                if (hasStreet) buyerData.buyerAddress.street = hasStreet;
                // houseNo and district are optional and not used in our schema
            }
        }

        // DEBUG: Write to file
        try {
            const logData = `[${new Date().toISOString()}] Invoice ${invoiceId}
        Existing GlobalNo: ${invoice.receiptGlobalNo}
        Existing ReceiptCounter: ${invoice.receiptCounter}
        ZimraSync: ${JSON.stringify(zimraSync)}
        Calculated NextGlobalNo: ${nextGlobalNo}
        Calculated NextReceiptCounter: ${nextReceiptCounter}
        --------------------------------\n`;
            fs.appendFileSync(path.join(process.cwd(), 'debug_fiscalize.log'), logData);
        } catch (err) { console.error("Failed to write debug log", err); }

        // ZIMRA Date Formatting — ISO 8601 local Harare time, no timezone suffix.
        // Format: YYYY-MM-DDTHH:mm:ss (24h, local time per ZIMRA spec example: 2019-09-23T14:43:23)
        // Harare is UTC+2, no DST. We manually offset to avoid Intl/locale quirks on the server.
        const formatZimraDate = (date: Date): string => {
            const harareMsOffset = 2 * 60 * 60 * 1000; // UTC+2, no DST
            const local = new Date(date.getTime() + harareMsOffset);
            return local.toISOString().slice(0, 19); // "YYYY-MM-DDTHH:mm:ss"
        };
        const parseZimraLocalDate = (value: string) => {
            const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/);
            return match ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4] - 2, +match[5], +match[6])) : null;
        };

        // Ensure receiptDate is after fiscalDayOpenedAt (RCPT014) and after lastReceiptAt (RCPT030)
        let nowAtHarare = new Date();
        const dayOpenedAt = fiscalState.fiscalDayOpenedAt
            ? new Date(fiscalState.fiscalDayOpenedAt)
            : null;
        const lastRcptAt = fiscalState.lastReceiptAt
            ? new Date(fiscalState.lastReceiptAt)
            : null;

        // Check against day opening — receipt must be after day was opened (RCPT014)
        if (dayOpenedAt && nowAtHarare.getTime() <= dayOpenedAt.getTime() + 1000) {
            vLog(`[ZIMRA] Guard: now (${nowAtHarare.toISOString()}) <= dayOpened (${dayOpenedAt.toISOString()}). Bumping by 1s.`);
            nowAtHarare = new Date(dayOpenedAt.getTime() + 2000);
        }

        // Check against last receipt — receipt must be after previous receipt (RCPT030).
        // Only bump if lastRcptAt is in the past or very recent (within 5 minutes).
        // If lastRcptAt is far in the future (stale bug), ignore it — don't send a future date.
        const fiveMinutes = 5 * 60 * 1000;
        const realNow = new Date();
        if (lastRcptAt && lastRcptAt.getTime() > realNow.getTime() + fiveMinutes) {
            vLog(`[ZIMRA] Guard: lastRcptAt (${lastRcptAt.toISOString()}) is far in the future — ignoring stale value, using real now.`);
            // Don't bump — lastRcptAt is stale/wrong, just use current time
        } else if (lastRcptAt && nowAtHarare.getTime() <= lastRcptAt.getTime() + 1000) {
            vLog(`[ZIMRA] Guard: now (${nowAtHarare.toISOString()}) <= lastRcpt (${lastRcptAt.toISOString()}). Bumping by 1s.`);
            nowAtHarare = new Date(lastRcptAt.getTime() + 2000);
        }

        // Offline-signed receipts carry the timestamp from signing time; it must
        // still satisfy RCPT014 (after day open) and RCPT030 (after the previous
        // receipt). Route it through the same guards as "now": the server re-signs
        // its own payload (see submitReceipt below), so bumping the submitted date
        // is safe. Without this, a queued offline sale whose signed date predates
        // the current day/receipt (day closed and reopened while it waited) would
        // be rejected — or worse, stored Grey against a chain it does not fit.
        let effectiveReceiptDate = invoice.offlineDate || formatZimraDate(nowAtHarare);
        if (invoice.offlineDate) {
            const signedAt = parseZimraLocalDate(invoice.offlineDate);
            if (signedAt) {
                const relevantLastReceipt = lastRcptAt && lastRcptAt.getTime() <= realNow.getTime() + fiveMinutes
                    ? lastRcptAt.getTime()
                    : 0;
                const earliestReceiptDate = Math.max(dayOpenedAt?.getTime() || 0, relevantLastReceipt);
                if (signedAt.getTime() <= earliestReceiptDate + 1000) {
                    effectiveReceiptDate = formatZimraDate(new Date(earliestReceiptDate + 2000));
                    vLog(`[ZIMRA] Guard (offline): moved signed date ${invoice.offlineDate} to ${effectiveReceiptDate}.`);
                }
            }
        }

        const activeFiscalDayNo = fiscalState.currentFiscalDayNo || status?.lastFiscalDayNo || 0;

        const receiptData: ReceiptData = {
            receiptType: receiptType,
            receiptCurrency: (invoice.currency || 'USD').toUpperCase(),
            receiptCounter: nextReceiptCounter,
            receiptGlobalNo: nextGlobalNo,
            fiscalDayNo: activeFiscalDayNo, // Use refreshed day after auto-open, not stale company state.
            invoiceNo: invoice.invoiceNumber,
            receiptDate: effectiveReceiptDate,
            receiptLines: receiptLines as any,
            receiptTaxes: [],
            receiptPayments: payments as any,
            receiptTotal: zimraTotal,
            receiptLinesTaxInclusive: invoice.taxInclusive || false,
            buyerData: buyerData,
            creditDebitNote: creditDebitNote,
            receiptNotes: invoice.notes?.trim() || (
                receiptType === 'CreditNote'
                    ? 'Correction of mistake'
                    : receiptType === 'DebitNote'
                        ? 'Correction of mistake'
                        : undefined
            ),
            receiptPrintForm: (isPos || invoice.isPos) ? 'Receipt48' : 'InvoiceA4',
        };

        vLog(`[Fiscalize] Prepared Receipt Data for Invoice ${invoiceId} (Date: ${receiptData.receiptDate}):`, JSON.stringify(receiptData, null, 2));

        // Submit with previous hash for chaining. This is recalculated after the
        // real receipt numbers are claimed, because preflight only uses a preview.
        let prevHash = nextReceiptCounter === 1 ? null : (invoice.offlinePreviousHash || fiscalState.lastFiscalHash || null);
        let result: any;

        try {
            await assertReceiptPreflight({
                company: {
                    ...company,
                    fiscalDayOpenedAt: fiscalState.fiscalDayOpenedAt,
                    lastReceiptAt: fiscalState.lastReceiptAt,
                    currentFiscalDayNo: receiptData.fiscalDayNo,
                    lastReceiptGlobalNo: receiptData.receiptGlobalNo,
                    dailyReceiptCount: receiptData.receiptCounter,
                    id: company.id // CRITICAL: Prevent activeBranch.id from overriding company.id
                },
                invoice,
                receiptData,
                originalInvoice,
                zimraConfig,
                taxIssues: lineTaxIssues
            });
        } catch (preflightErr: any) {
            if (preflightErr instanceof ZimraPreflightError) {
                const parsedValidationErrors = preflightErr.issues.map((issue: any) => ({
                    invoiceId: invoiceId,
                    errorCode: issue.code || 'PREFLIGHT',
                    errorMessage: issue.message,
                    errorColor: 'Red',
                    requiresPreviousReceipt: false
                }));
                try {
                    if (parsedValidationErrors.length > 0) {
                        await storage.createValidationErrors(parsedValidationErrors);
                        await storage.updateInvoice(invoiceId, { validationStatus: 'invalid', fdmsStatus: 'failed' });
                    }
                    
                    const needsTaxSync = preflightErr.issues.some((issue: any) => issue.code === 'TAX_LIVE_MISSING' || issue.code === 'RCPT025');
                    if (needsTaxSync && zimraConfig && !usesBranchFiscalState()) {
                        vLog(`[Fiscalize] Tax error detected (TAX_LIVE_MISSING or RCPT025). Auto-syncing ZIMRA taxes...`);
                        const taxesToSync = zimraConfig.applicableTaxes || zimraConfig.taxLevels || [];
                        if (taxesToSync.length > 0) {
                            await storage.syncTaxTypes(company.id, taxesToSync);
                            zimraConfigCache.delete(getZimraConfigCacheKey(company.id, activeBranch));
                        }
                    }
                } catch (saveErr) {
                    console.error("Error handling preflight failure details:", saveErr);
                }
            }
            throw preflightErr; // Propagate preflight errors WITHOUT locking sequence numbers
        }

        // Now that preflight passed, we are ready to make the network request.
        // Claim the actual numbers atomically, or reuse valid locked ones.
        if (zimraSync) {
            nextGlobalNo = zimraSync.nextGlobalNo;
            nextReceiptCounter = zimraSync.nextReceiptCounter;
        } else if (invoice.fiscalSignature && invoice.receiptGlobalNo && invoice.receiptCounter) {
            // Offline-signed receipt: prefer the counters that were signed offline.
            // Per the ZIMRA spec these must be EXACTLY one greater than the live
            // sequence (previous receipt + 1) — "ahead" is not enough. A
            // skip-ahead number (a gap in the chain) is stored Grey ("previous
            // receipt missing") and poisons the chain exactly like the day-4
            // anchor break did. Require an exact match on BOTH counters, and
            // if the client sent the previous hash it signed against, it must
            // still match the live chain.
            //
            // STALE COLLISION REBASE: when the claimed numbers are BEHIND the
            // live chain (two terminals / rapid sales claimed the same cached
            // pair and another sale already recorded them on FDMS), the sale's
            // content was never recorded — so rebase it onto fresh atomic
            // numbers with the live chain hash instead of failing forever.
            // The client's offline signature is intentionally NOT forwarded
            // (the server recomputes everything below), so rebasing is safe.
            const liveGlobal = fiscalState.lastReceiptGlobalNo ?? 0;
            const liveCounter = fiscalState.dailyReceiptCount ?? 0;
            const globalOk = invoice.receiptGlobalNo === liveGlobal + 1;
            const counterOk = invoice.receiptCounter === liveCounter + 1;
            if (!globalOk || !counterOk) {
                const staleCollision =
                    (invoice.receiptGlobalNo ?? 0) <= liveGlobal &&
                    (invoice.receiptCounter ?? 0) <= liveCounter;
                // The till numbered this sale in a day that has since been closed. The new day
                // counts from 1, so only the daily number is out of step. The overall number must still
                // be unused: a lower one may already be recorded, and must not be sent again.
                const newDaySinceSigned = globalOk && (justOpened ||
                    (!!invoice.fiscalDayNo && invoice.fiscalDayNo < (fiscalState.currentFiscalDayNo || 0)));
                if (staleCollision || newDaySinceSigned) {
                    const claimed = await storage.claimNextReceiptNumbers(company.id, usesBranchFiscalState() ? activeBranch.id : undefined);
                    nextGlobalNo = claimed.receiptGlobalNo;
                    nextReceiptCounter = claimed.receiptCounter;
                    rebasedOfflineNumbers = true;
                    vLog(`[Fiscalize] Offline collision — claimed GlobalNo=${invoice.receiptGlobalNo}/Counter=${invoice.receiptCounter} already recorded (live ${liveGlobal}/${liveCounter}); rebased to GlobalNo=${nextGlobalNo}/Counter=${nextReceiptCounter}`);
                } else {
                    if (!globalOk) {
                        throw new Error(`Offline receipt global number ${invoice.receiptGlobalNo} is not the next in sequence (expected ${liveGlobal + 1}). The POS claimed these numbers from an outdated or skipped cached sequence. Re-issue this sale from the POS to obtain fresh numbers.`);
                    }
                    throw new Error(`Offline receipt daily counter ${invoice.receiptCounter} is not the next in sequence (expected ${liveCounter + 1}). The POS claimed these numbers from an outdated or skipped cached sequence. Re-issue this sale from the POS to obtain fresh numbers.`);
                }
            }
            if (!rebasedOfflineNumbers) {
                const liveHash = fiscalState.lastFiscalHash || null;
                if (invoice.receiptCounter !== 1 && invoice.offlinePreviousHash && liveHash && invoice.offlinePreviousHash !== liveHash) {
                    throw new Error(`Offline receipt was signed against a previous hash that no longer matches the live chain. Re-issue this sale from the POS to obtain fresh numbers.`);
                }
                nextGlobalNo = invoice.receiptGlobalNo;
                nextReceiptCounter = invoice.receiptCounter;
                vLog(`[Fiscalize] Offline — using signed counters: GlobalNo=${nextGlobalNo}, Counter=${nextReceiptCounter}`);
            }
        } else if (
            invoice.receiptGlobalNo &&
            invoice.receiptCounter &&
            invoice.receiptGlobalNo === ((fiscalState.lastReceiptGlobalNo) || 0) &&
            invoice.receiptCounter === ((fiscalState.dailyReceiptCount) || 0)
        ) {
            // Retry after a post-preflight/submit failure: reuse the already claimed
            // high-water numbers. If another invoice moved the counters forward,
            // these locked numbers are stale and must not be reused.
            nextGlobalNo = invoice.receiptGlobalNo;
            nextReceiptCounter = invoice.receiptCounter;
            vLog(`[Fiscalize] Retry — safely reusing locked numbers: GlobalNo=${nextGlobalNo}, Counter=${nextReceiptCounter}`);
        } else {
            // First attempt, preflight passed: atomically claim the actual pair.
            const claimed = await storage.claimNextReceiptNumbers(company.id, usesBranchFiscalState() ? activeBranch.id : undefined);
            nextGlobalNo = claimed.receiptGlobalNo;
            nextReceiptCounter = claimed.receiptCounter;
            vLog(`[Fiscalize] Atomically claimed fresh numbers: GlobalNo=${nextGlobalNo}, Counter=${nextReceiptCounter}`);
        }

        // Update receiptData with the REAL assigned numbers
        receiptData.receiptCounter = nextReceiptCounter;
        receiptData.receiptGlobalNo = nextGlobalNo;
        prevHash = receiptData.receiptCounter === 1 ? null
            : (rebasedOfflineNumbers || !invoice.offlinePreviousHash) ? (fiscalState.lastFiscalHash || null) : invoice.offlinePreviousHash;

        // Note: The signature generation inside submitReceipt relies on these final counters!
        // The client's offline signature (if any) is intentionally NOT forwarded to
        // submitReceipt: the server recomputes taxes/totals/date from its own prepared
        // payload, and ZIMRA verifies the signature against exactly what is submitted.
        // Forwarding a client-computed signature (whose tax rounding or timestamp may
        // differ by a cent/second) makes ZIMRA reject the receipt with RCPT020
        // "Invoice signature is not valid". The server re-signs its own payload instead.
        const persistRetryAnchor = async () => {
            await storage.updateInvoice(invoiceId, {
                receiptGlobalNo: receiptData.receiptGlobalNo,
                receiptCounter: receiptData.receiptCounter,
                offlineDate: receiptData.receiptDate,
                offlinePreviousHash: prevHash
            });
        };

        try {
            try {
                await persistRetryAnchor();
                vTime(`[ZIMRA] submitReceipt-${companyId}-${nextGlobalNo}`);
                // Forward the till's offline signature only when its counters
                // were accepted as-is; submitReceipt verifies it against the
                // exact prepared payload and re-signs on any mismatch.
                const offlineSignatureToReuse = (!rebasedOfflineNumbers && invoice.fiscalSignature)
                    ? invoice.fiscalSignature
                    : undefined;
                result = await device.submitReceipt(receiptData, prevHash, true, offlineSignatureToReuse);
                vTimeEnd(`[ZIMRA] submitReceipt-${companyId}-${nextGlobalNo}`);
            } catch (submitErr: any) {
                // Auto-Open Retry Logic: Trigger on ZIMRA error code 310 or RCPT01 (FiscalDayClosed).
                const errStr = submitErr.toString();
                const isDayClosedError = errStr.includes('310') || 
                                         /\bRCPT01\b/i.test(errStr) ||
                                         errStr.toLowerCase().includes('fiscal day is closed') ||
                                         (submitErr instanceof ZimraApiError && (submitErr as any).details?.statusCode === 310);
                
                if (isDayClosedError) {
                    vLog("[ZIMRA] Auto-Open Retry: ZIMRA returned FiscalDayClosed (310, RCPT01, or text). Opening new day...");

                    try {
                        // 1. Open New Fiscal Day
                        const nextDay = (fiscalState.currentFiscalDayNo || 0) + 1;
                        const openResult = await device.openDay(nextDay) as any;
                        const actualNextDay = openResult.fiscalDayNo || nextDay;

                        // 2. Update Local State — reset daily counter to 0 for the new day
                        // Set openedAt slightly in the past so the receipt date comes STRICTLY AFTER it
                        const openedAt = new Date(Date.now() - 2000);
                        const dayUpdate = {
                            fiscalDayOpen: true,
                            currentFiscalDayNo: actualNextDay,
                            fiscalDayOpenedAt: openedAt,
                            dailyReceiptCount: 0,
                            lastFiscalHash: null
                        };
                        await persistFiscalState(dayUpdate);
                        
                        fiscalConfig = {
                            ...fiscalConfig,
                            ...dayUpdate
                        };

                        // 3. Atomically claim fresh numbers for the new day
                        const newDayClaimed = await storage.claimNextReceiptNumbers(company.id, usesBranchFiscalState() ? activeBranch?.id : undefined);
                        receiptData.receiptCounter = newDayClaimed.receiptCounter;
                        nextReceiptCounter = newDayClaimed.receiptCounter;
                        receiptData.receiptGlobalNo = newDayClaimed.receiptGlobalNo;
                        receiptData.fiscalDayNo = actualNextDay;
                        receiptData.receiptDate = formatZimraDate(new Date(Math.max(Date.now(), openedAt.getTime() + 2000)));
                        invoice.issueDate = parseZimraLocalDate(receiptData.receiptDate) || new Date();
                        prevHash = null; // First receipt of new day has no previous hash

                        vLog(`[ZIMRA] Retry: New day ${nextDay}, claimed Counter=${nextReceiptCounter}, GlobalNo=${newDayClaimed.receiptGlobalNo}`);

                        await assertReceiptPreflight({
                            company: {
                                ...company,
                                fiscalDayOpenedAt: fiscalState.fiscalDayOpenedAt,
                                lastReceiptAt: fiscalState.lastReceiptAt,
                                currentFiscalDayNo: receiptData.fiscalDayNo,
                                lastReceiptGlobalNo: receiptData.receiptGlobalNo,
                                dailyReceiptCount: receiptData.receiptCounter,
                                id: company.id // CRITICAL: Prevent activeBranch.id from overriding company.id
                            },
                            invoice,
                            receiptData,
                            originalInvoice,
                            zimraConfig,
                            taxIssues: lineTaxIssues
                        });
                        
                        await persistRetryAnchor();
                        vTime(`[ZIMRA] submitReceipt-retry-${companyId}-${nextGlobalNo}`);
                        result = await device.submitReceipt(receiptData, prevHash, true);
                        vTimeEnd(`[ZIMRA] submitReceipt-retry-${companyId}-${nextGlobalNo}`);

                    } catch (retryErr: any) {
                        console.error("[ZIMRA] Retry Failed:", retryErr);
                        throw new Error(`Fiscal Day Closed. Automatic opening failed: ${retryErr.message}`);
                    }
                } else {
                    throw submitErr;
                }
            }
    } catch (err: any) {
        // Log full error details for debugging
        console.log(`[LEKUKA] submitReceipt error:`, JSON.stringify(err?.details, null, 2));
        if (err?.details?.errors) {
            for (const [field, msgs] of Object.entries(err.details.errors)) {
                console.log(`[LEKUKA] validation error "${field}":`, JSON.stringify(msgs));
            }
        }
            // CRITICAL: Always lock the counters to this invoice on failure
            // This ensures resubmission uses the same number, and next invoice gets a new one.
            try {
                vLog(`[Fiscalize] Exception Caught. Saving Lock: GlobalNo=${nextGlobalNo}, Counter=${nextReceiptCounter} to Invoice ${invoiceId}`);
                await storage.updateInvoice(invoiceId, {
                    fdmsStatus: 'failed',
                    validationStatus: 'invalid', // Default to invalid on system error, specific errors overwritten below
                    lastValidationAttempt: new Date(),
                    receiptGlobalNo: nextGlobalNo,
                    receiptCounter: nextReceiptCounter
                });

                const lockUserId = userId?.toString();
                if (lockUserId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(lockUserId)) {
                    try {
                        await storage.lockInvoice(invoiceId, lockUserId);
                    } catch (lockError) {
                        console.error("Failure cleanup error:", lockError);
                    }
                }
            } catch (err2) {
                console.error("Failure reporting error:", err2);
            }

            // Handle ZIMRA API Errors (Validation details)
            if (err instanceof ZimraApiError) {
                const details = err.details || {};
                let parsedValidationErrors: any[] = [];
                let hasRedErrors = false;

                if (details.validationErrors && Array.isArray(details.validationErrors)) {
                    try {
                        parsedValidationErrors = details.validationErrors.map((e: any) => ({
                            invoiceId: invoiceId,
                            errorCode: e.validationErrorCode || 'UNKNOWN',
                            errorMessage: e.validationErrorMessage || e.errorMessage || e.message || 'Unknown Error',
                            errorColor: e.validationErrorColor || 'Red',
                            requiresPreviousReceipt: false
                        }));

                        if (parsedValidationErrors.length > 0) {
                            await storage.createValidationErrors(parsedValidationErrors);
                            hasRedErrors = parsedValidationErrors.some((e: any) => e.errorColor === 'Red');
                        }
                    } catch (saveErr) {
                        console.error("Failed to save validation errors during exception handling:", saveErr);
                    }
                }

                if (hasRedErrors) {
                    try { await storage.updateInvoice(invoiceId, { validationStatus: 'red' }); }
                    catch (e) { console.error("Failed to update status to red", e); }
                }
            }

            throw err; // Re-throw to propagate error to caller
        }

        vLog(`[Fiscalize] Result for Invoice ${invoiceId}:`, JSON.stringify(result, null, 2));

        // Handle validation errors
        const validationResult = result.validationResult;
        let validationStatus = 'valid';
        let validationErrors: any[] = [];

        if (validationResult && !validationResult.valid) {
            // Map ZIMRA validation colors
            if (validationResult.errors.some((e: any) => e.errorColor === 'Red')) {
                validationStatus = 'red';
            } else if (validationResult.errors.some((e: any) => e.errorColor === 'Grey')) {
                validationStatus = 'grey';
            } else if (validationResult.errors.some((e: any) => e.errorColor === 'Yellow')) {
                validationStatus = 'yellow';
            } else {
                validationStatus = 'invalid';
            }

            // Store validation errors
            validationErrors = validationResult.errors.map((error: any) => ({
                invoiceId,
                errorCode: error.errorCode,
                errorMessage: error.errorMessage,
                errorColor: error.errorColor,
                requiresPreviousReceipt: error.requiresPreviousReceipt
            }));

            // Save validation errors to database
            if (validationErrors.length > 0) {
                await storage.createValidationErrors(validationErrors);
            }
        }

        // RCPT012/011 fix: ZIMRA rejected the receipt because the submitted
        // global/daily number was not the next one (usually a number burned by
        // an earlier failure). Re-align the local high-water marks with ZIMRA's
        // actual state in BOTH directions so the desync does not cascade into
        // every later receipt: if ZIMRA's counters differ from ours (ahead or
        // behind), take ZIMRA's — it is authoritative for what it stored.
        if (validationStatus === 'red' && validationErrors.some((e) => e.errorCode === 'RCPT012' || e.errorCode === 'RCPT011')) {
            try {
                const syncStatus = await device.getStatus() as any;
                const syncGlobal = Number(syncStatus.lastReceiptGlobalNo || 0);
                const syncCounter = Number(syncStatus.lastReceiptCounter || 0);
                const counterUpdate: any = {};
                if (syncGlobal !== (fiscalState.lastReceiptGlobalNo || 0)) counterUpdate.lastReceiptGlobalNo = syncGlobal;
                if (syncCounter !== (fiscalState.dailyReceiptCount || 0)) counterUpdate.dailyReceiptCount = syncCounter;
                if (Object.keys(counterUpdate).length > 0) {
                    await persistFiscalState(counterUpdate);
                    vLog(`[Fiscalize] RCPT012/011: realigned counters to ZIMRA (global=${counterUpdate.lastReceiptGlobalNo ?? 'keep'}, daily=${counterUpdate.dailyReceiptCount ?? 'keep'}).`);
                } else {
                    vLog(`[Fiscalize] RCPT012/011 detected but ZIMRA counters already match; no realignment needed.`);
                }
            } catch (syncErr: any) {
                console.warn(`[Fiscalize] Counter realignment failed: ${syncErr.message}`);
            }
        }

        // Generate QR Code (if successful and synced/signed - validation errors don't prevent signature)
        let qrCode = '';
        if (result.synced) {
            qrCode = device.generateQrCode(result.signature, receiptData.receiptGlobalNo, receiptData.receiptDate);
        }

        // Update Invoice & Company Counters
        const updatedInvoice = await storage.fiscalizeInvoice(invoiceId, {
            fiscalCode: result.hash, // Corrected to SHA256 Hash for verification independently
            qrCodeData: qrCode,
            verificationCode: result.verificationCode,
            fiscalSignature: result.signature,
            fiscalDayNo: receiptData.fiscalDayNo,
            receiptCounter: receiptData.receiptCounter,
            receiptGlobalNo: receiptData.receiptGlobalNo,
            syncedWithFdms: result.synced,
            fdmsStatus: result.synced ? "Fiscalized" : "Failed",
            submissionId: result.operationID,
            validationStatus: validationStatus,
            lastValidationAttempt: new Date()
        });


        const companyUpdateData: any = {
            lastReceiptAt: parseZimraLocalDate(receiptData.receiptDate) || nowAtHarare
        };
        // Update Company Counters (Important!)
        // ZIMRA stores every receipt it accepts over the wire — including ones
        // with Red/Grey validation errors — and its sequence advances for all
        // of them. So as long as ZIMRA processed the call, the local counters
        // and hash must advance too, or the next receipt submits a number ZIMRA
        // already has (RCPT012/011). The RCPT012/011 realignment below heals the
        // only exception (a call ZIMRA rejected as non-sequential).
        companyUpdateData.lastReceiptGlobalNo = receiptData.receiptGlobalNo;
        companyUpdateData.dailyReceiptCount = receiptData.receiptCounter;
        // The chain uses this receipt's device signature hash (FDMS spec 13.2.1).
        // receiptServerSignature.hash is instead the server-signature hash from
        // section 13.2.2, derived from receiptDeviceSignature + receiptID + date.
        companyUpdateData.lastFiscalHash = result.hash;
        await persistFiscalState(companyUpdateData);

        return updatedInvoice;

    } catch (e: any) {
        if (e instanceof ZimraApiError) {
            throw new Error(e.message);
        }
        throw e;
    } finally {
        await releaseFiscalDeviceLock(fiscalLock);
    }
};

// LEKUKA (Lesotho) Fiscalization
export const processInvoiceFiscalizationLEKUKA = async (
    invoiceId: number,
    companyId: number,
    userId?: number | string,
    isSuperAdmin: boolean = false,
    isPos: boolean = false
) => {
    const invoice = await storage.getInvoice(invoiceId);
    if (!invoice) throw new Error("Invoice not found");
    if (isQuotationDocument(invoice)) throw new Error("Convert the quotation to an invoice before fiscalising.");
    if (invoice.fiscalCode) {
        throw new Error(`Invoice ${invoice.invoiceNumber} is already fiscalized and cannot be submitted again.`);
    }

    if (userId) {
        const users = await storage.getCompanyUsers(companyId);
        const isMember = users.some(u => u.id === userId);
        if (!isMember && !isSuperAdmin) throw new Error("You do not have permission to fiscalize for this company");
    }

    let company: any = await storage.getCompany(companyId);
    if (!company) throw new Error("Company not found");

    const isLekuka = company.fiscalProvider === "LEKUKA" || company.country === "Lesotho";
    if (!isLekuka) {
        throw new Error("Company is not configured for LEKUKA fiscalization");
    }

    if (!company.fdmsDeviceId) {
        throw new Error("Company has not configured its RSL (LEKUKA) device ID");
    }

    const device = new LekukaDevice({
        baseUrl: (company.lekukaGatewayUrl || getLekukaGatewayUrl(company.zimraEnvironment)).trim(),
        deviceId: company.fdmsDeviceId,
        privateKey: company.zimraPrivateKey,
        certificate: company.zimraCertificate,
    }, getZimraLogger(companyId));
    device.setInvoiceId(invoiceId);

    const items = linesWithOrderDiscount(invoice, invoice.items || []);
    const productIds = items
        .map((item: any) => item.product?.id || item.productId)
        .filter(Boolean);
    const leviesMap = await fetchProductLevies(companyId, productIds);

    // Current gateway environment — mappings are env-scoped because test
    // and production gateways issue DIFFERENT taxIDs for the same tax.
    const lekukaEnv = (company.zimraEnvironment === "production" ? "production" : "test") as "test" | "production";
    const buildTaxMapping = async () => {
        const mapping = new Map<number, LekukaMappedTax>();
        const companyTaxTypes = await db.select().from(taxTypes).where(eq(taxTypes.companyId, companyId));
        for (const tt of companyTaxTypes) {
            if (!tt.lekukaTaxId || !tt.lekukaTaxType) continue;
            if ((tt.lekukaEnvironment || "test") !== lekukaEnv) continue; // never mix envs
            if (tt.isActive === false) continue; // expired/superseded per last sync
            mapping.set(tt.id, {
                taxID: parseInt(tt.lekukaTaxId),
                taxType: tt.lekukaTaxType as LekukaTaxType,
                taxRate: Number(tt.rate || 0),
                taxCode: tt.lekukaTaxCode || undefined,
                validFrom: tt.lekukaValidFrom,
                validTill: tt.lekukaValidTill,
            });
        }
        return mapping;
    };

    // Resolve the receipt date BEFORE building lines — validity windows are
    // evaluated against it.
    const resolveReceiptDate = () => {
        let d = invoice.offlineDate || formatLesothoDate(new Date());
        if (invoice.offlineDate) {
            const parseHarareLocal = (v: string) => {
                const m = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
                return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 2, +m[5], +m[6])) : null;
            };
            const signedAt = parseHarareLocal(invoice.offlineDate);
            if (signedAt) d = formatLesothoDate(signedAt);
        }
        return d;
    };
    const effectiveReceiptDate = resolveReceiptDate();

    // Fail locally with readable errors — never at the gateway.
    let taxMapping = await buildTaxMapping();
    assertLekukaTaxPreflight(items, taxMapping, leviesMap, effectiveReceiptDate);

    const buildSignedReceipt = async (
        receiptCounter: number, receiptGlobalNo: number, prevHash: string | null,
        lines: LekukaReceiptLine[],
    ) => {
        const receipt: LekukaReceipt = {
            receiptType, receiptCurrency: "LSL",
            receiptCounter, receiptGlobalNo,
            invoiceNo: invoice.invoiceNumber,
            receiptDate: effectiveReceiptDate,
            receiptLinesTaxInclusive: invoice.taxInclusive || false,
            receiptLines: lines,
            receiptPayments: payments,
            buyerData, creditDebitNote,
            receiptNotes: invoice.notes?.trim() || (
                receiptType === 'CreditNote'
                    ? 'Correction of mistake'
                    : receiptType === 'DebitNote'
                        ? 'Correction of mistake'
                        : undefined
            ),
            // Spec TaxRoundingType — stored per company, stable per fiscal day.
            taxRoundingType: (company.lekukaTaxRoundingType === "PerReceiptLine" ? "PerReceiptLine" : "PerReceipt"),
        };
        const prepared = prepareLekukaReceipt(receipt);
        return { prepared, signed: device.signReceipt(prepared, prevHash || undefined) };
    };

    const taxInclusive = !!invoice.taxInclusive;
    const receiptLines = buildLekukaReceiptLines(items, leviesMap, taxMapping, taxInclusive);

    const getPaymentMethodCode = (methodName: string): LekukaReceiptPayment["moneyTypeCode"] => {
        const m = methodName.toUpperCase();
        if (["CASH"].includes(m)) return "Cash";
        if (["CARD", "SWIPE", "POS"].includes(m)) return "Card";
        if (["MOBILE", "ECOCASH", "ONE_MONEY", "TELE_CASH", "MOBILEWALLET"].includes(m)) return "MobileWallet";
        if (["EFT", "RTGS", "TRANSFER", "ZIPIT", "BANKTRANSFER"].includes(m)) return "BankTransfer";
        return "Other";
    };

    const totalAmount = parseFloat(Number(invoice.total).toFixed(2));
    let payments: LekukaReceiptPayment[] = [];

    if (invoice.splitPayments && Array.isArray(invoice.splitPayments) && invoice.splitPayments.length > 0) {
        payments = invoice.splitPayments.map((p: any) => ({
            moneyTypeCode: getPaymentMethodCode(p.method),
            paymentAmount: parseFloat(Number(p.amount).toFixed(2)),
        }));
    } else {
        payments = [{
            moneyTypeCode: getPaymentMethodCode(invoice.paymentMethod || "CASH"),
            paymentAmount: totalAmount,
        }];
    }

    const transactionType = invoice.transactionType || "FiscalInvoice";
    let receiptType: LekukaReceipt["receiptType"] = "FiscalInvoice";
    if (transactionType === "CreditNote") receiptType = "CreditNote";
    if (transactionType === "DebitNote") receiptType = "DebitNote";

    let creditDebitNote: LekukaReceipt["creditDebitNote"] = undefined;
    if (receiptType !== "FiscalInvoice") {
        if (!invoice.relatedInvoiceId) throw new Error(`${receiptType} requires a related original invoice.`);
        const originalInvoice = await storage.getInvoice(invoice.relatedInvoiceId);
        if (!originalInvoice) throw new Error(`Original invoice for this ${receiptType} not found.`);
        if (!originalInvoice.fiscalCode) throw new Error(`Original invoice must be fiscalized before a ${receiptType} can be issued.`);
        creditDebitNote = {
            deviceID: parseInt(company.fdmsDeviceId || "0"),
            receiptGlobalNo: originalInvoice.receiptGlobalNo || originalInvoice.id,
            fiscalDayNo: originalInvoice.fiscalDayNo || 1,
        };
    }

    const customerTin = invoice.customer?.tin?.trim() || invoice.buyerTin?.trim();
    const customerVat = invoice.customer?.vatNumber?.trim() || invoice.buyerVat?.trim();
    let buyerData: any = {
        buyerRegisterName: invoice.customer?.name || invoice.customerName || "Walk-in Customer",
        buyerTradeName: invoice.customer?.name || invoice.customerName || "Walk-in Customer",
    };
    // TIN is mandatory — use customer TIN or fallback (RSL requires exactly 11 chars)
    buyerData.buyerTIN = customerTin ? String(customerTin).replace(/\D/g, "").padStart(11, "0").slice(0, 11) : "00000000000";
    // VATNumber — Lekuka requires EXACTLY 8 characters
    if (customerVat) {
        const vatDigits = customerVat.replace(/\D/g, "");
        if (vatDigits.length === 8) {
            buyerData.VATNumber = vatDigits;
        } else if (vatDigits.length > 8) {
            // Truncate to 8 digits (Lekuka gateway validation: min 8, max 8)
            buyerData.VATNumber = vatDigits.slice(0, 8);
            console.log(`[LEKUKA] buyer VAT truncated from ${vatDigits} to ${buyerData.VATNumber} (Lekuka requires exactly 8 chars)`);
        } else {
            console.log(`[LEKUKA] buyer VAT "${customerVat}" has ${vatDigits.length} digits, Lekuka requires exactly 8. Not sending.`);
        }
    }
    console.log(`[LEKUKA] buyerData:`, JSON.stringify(buyerData));
    if (invoice.customer?.phone?.trim() || invoice.customer?.email?.trim()) {
        buyerData.buyerContacts = {};
        if (invoice.customer.phone?.trim()) buyerData.buyerContacts.phoneNo = invoice.customer.phone.trim();
        if (invoice.customer.email?.trim()) buyerData.buyerContacts.email = invoice.customer.email.trim();
    }
    if (invoice.customer?.city?.trim() || invoice.customer?.address?.trim()) {
        buyerData.buyerAddress = {};
        if (invoice.customer.city?.trim()) buyerData.buyerAddress.city = invoice.customer.city.trim();
        if (invoice.customer.address?.trim()) buyerData.buyerAddress.street = invoice.customer.address.trim();
    }

    // HIGH #9: Acquire advisory lock to prevent race conditions on receipt counters
    let fiscalLock: { client: any; lockKey: number } | null = null;
    try {
        fiscalLock = await acquireFiscalDeviceLock(companyId, null);

    // Sync counters from RSL before assigning — prevents RCPT052/053
    // when local DB counters are stale (e.g. after a failed post-submit DB write).
    let nextReceiptCounter = (company.dailyReceiptCount || 0) + 1;
    let nextGlobalNo = (company.lastReceiptGlobalNo || 0) + 1;
    try {
        const rslStatus = await device.getStatus();
        const rslDayNo = rslStatus?.fiscalDayNo || rslStatus?.FiscalDayNo;
        const rslReceiptCount = rslStatus?.receiptCounter ?? rslStatus?.ReceiptCounter;
        const rslGlobalNo = rslStatus?.globalCounter ?? rslStatus?.GlobalCounter ?? rslStatus?.lastReceiptGlobalNo;
        console.log(`[LEKUKA] RSL status for counter sync: dayNo=${rslDayNo} receiptCount=${rslReceiptCount} globalNo=${rslGlobalNo}`);
        if (typeof rslReceiptCount === "number" && rslReceiptCount >= nextReceiptCounter) {
            console.log(`[LEKUKA] Bumping receiptCounter from ${nextReceiptCounter} to ${rslReceiptCount + 1} (RSL has ${rslReceiptCount})`);
            nextReceiptCounter = rslReceiptCount + 1;
        }
        if (typeof rslGlobalNo === "number" && rslGlobalNo >= nextGlobalNo) {
            console.log(`[LEKUKA] Bumping globalNo from ${nextGlobalNo} to ${rslGlobalNo + 1} (RSL has ${rslGlobalNo})`);
            nextGlobalNo = rslGlobalNo + 1;
        }
        if (typeof rslDayNo === "number" && rslDayNo > (company.currentFiscalDayNo || 0)) {
            console.log(`[LEKUKA] Updating fiscalDayNo from ${company.currentFiscalDayNo} to ${rslDayNo}`);
            await storage.updateCompany(companyId, { currentFiscalDayNo: rslDayNo } as any);
            company = await storage.getCompany(companyId);
        }
    } catch (statusErr: any) {
        console.warn(`[LEKUKA] Could not sync counters from RSL status: ${statusErr?.message} — using local values`);
    }
    const activeFiscalDayNo = company.currentFiscalDayNo || 1;
    const prevHash = invoice.offlinePreviousHash || ((nextReceiptCounter === 1) ? null : (company.lastFiscalHash || null));

    let deviceHash = ""; // The device signature hash (SHA-256 of input) — used for chaining
    let deviceSignature = ""; // The RSA device signature — input to the QR verification code (spec section 11)
    const submitOnce = async (lines: LekukaReceiptLine[]) => {
        const { prepared, signed } = await buildSignedReceipt(nextReceiptCounter, nextGlobalNo, prevHash, lines);
        console.log(`[LEKUKA] prepared receipt buyerData:`, JSON.stringify((signed as any).buyerData));
        console.log(`[LEKUKA] prepared receipt keys:`, Object.keys(signed).join(", "));
        // Store the device hash for chaining to the next receipt
        deviceHash = signed.receiptDeviceSignature?.hash || "";
        deviceSignature = signed.receiptDeviceSignature?.signature || "";
        console.log(`[LEKUKA] device hash for chain: ${deviceHash?.slice(0, 20)}...`);
        // Use submitSignedReceipt to avoid double signReceipt (buildSignedReceipt already signed it)
        const result = await device.submitSignedReceipt(signed);
        return { prepared, signed, result };
    };

    let prepared: LekukaReceipt;
    let signed: LekukaReceipt;
    let result: any;
    let alreadyRetriedTax = false;
    try {
        ({ prepared, signed, result } = await submitOnce(receiptLines));
    } catch (err: any) {
        const code = String(err?.details?.errorCode || "");
        const detail = String(err?.details?.detail || err?.message || "");
        const combined = code + " " + detail;

        // RCPT01 / RCPT02 = fiscal day is closed on RSL. Auto-open a new day and retry once.
        if (/RCPT01|RCPT02|fiscal day is closed/i.test(combined)) {
            console.log(`[LEKUKA] RCPT01 — fiscal day closed on RSL. Auto-opening new day...`);
            try {
                const openDate = formatLesothoDate(new Date());
                const openResult = await device.openDay(openDate);
                console.log(`[LEKUKA] OpenDay result:`, JSON.stringify(openResult));
                const newDayNo = (company.currentFiscalDayNo || 0) + 1;
                await storage.updateCompany(companyId, {
                    fiscalDayOpen: true,
                    fiscalDayOpenedAt: new Date(),
                    currentFiscalDayNo: newDayNo,
                    dailyReceiptCount: 0,
                    lastFiscalDayStatus: "FiscalDayOpened",
                } as any);
                // Reload company to pick up the new day number
                company = await storage.getCompany(companyId);
                // Retry the receipt with fresh counters
                ({ prepared, signed, result } = await submitOnce(receiptLines));
            } catch (openErr: any) {
                console.error(`[LEKUKA] Auto-open day failed:`, openErr.message);
                throw err; // throw original RCPT01 error
            }
        } else
        // RCPT025 = the gateway disagrees about a tax triple (e.g. a rate was
        // superseded after our last sync). Re-sync once from authoritative
        // data, rebuild, retry once — then surface RSL's message verbatim.
        // Safe: the first attempt failed validation, so nothing was recorded.
        if (/RCPT025/.test(combined)) {
            const fresh = await device.getConfig();
            const freshTaxes = fresh?.applicableTaxes || [];
            if (!freshTaxes.length) throw err;
            await storage.syncLekukaTaxes(companyId, freshTaxes, lekukaEnv);
            taxMapping = await buildTaxMapping();
            assertLekukaTaxPreflight(items, taxMapping, leviesMap, effectiveReceiptDate);
            ({ prepared, signed, result } = await submitOnce(buildLekukaReceiptLines(items, leviesMap, taxMapping, taxInclusive)));
        } else {
            throw err;
        }
    }

    // RSL returns receiptServerSignature as "hash certThumbprint" string or as object
    // { hash, signature, certificateThumbprint }, plus receiptID + operationID.
    let serverHash = result.hash || "";
    let serverSignature = result.signature || "";
    let certThumbprint = "";
    const rslReceiptId = result.receiptID ?? result.receiptId ?? null;
    const serverSig = result.receiptServerSignature;
    if (serverSig) {
        if (typeof serverSig === "string") {
            const parts = serverSig.trim().split(/\s+/);
            serverHash = parts[0] || "";
            certThumbprint = parts[1] || "";
            serverSignature = serverSig;
        } else {
            serverHash = serverSig.hash || "";
            serverSignature = serverSig.signature || "";
            certThumbprint = serverSig.certificateThumbprint || "";
        }
    }
    console.log(`[LEKUKA] RSL response — receiptID: ${result.receiptID} serverHash: ${serverHash?.slice(0, 20)}..., certThumbprint: ${certThumbprint?.slice(0, 16)}...`);

    // Check for Red validation errors
    const redErrors = (result.validationErrors || []).filter((e: any) => e.validationErrorColor === "Red");
    if (redErrors.length > 0) {
        const errMsgs = redErrors.map((e: any) => `${e.validationErrorCode}: ${e.validationErrorDescription}`).join("; ");
        const hasRCPT025 = redErrors.some((e: any) => e.validationErrorCode === "RCPT025");

        // RCPT025 = tax mismatch. Re-sync tax config from RSL and retry once.
        if (hasRCPT025 && !alreadyRetriedTax) {
            console.log(`[LEKUKA] RCPT025 in validation errors — re-syncing taxes and retrying...`);
            try {
                const fresh = await device.getConfig();
                const freshTaxes = fresh?.applicableTaxes || [];
                if (freshTaxes.length) {
                    await storage.syncLekukaTaxes(companyId, freshTaxes, lekukaEnv);
                    taxMapping = await buildTaxMapping();
                    assertLekukaTaxPreflight(items, taxMapping, leviesMap, effectiveReceiptDate);
                    alreadyRetriedTax = true;
                    ({ prepared, result } = await submitOnce(buildLekukaReceiptLines(items, leviesMap, taxMapping, taxInclusive)));
                    // Re-check after retry
                    const retryRedErrors = (result.validationErrors || []).filter((e: any) => e.validationErrorColor === "Red");
                    if (retryRedErrors.length === 0) {
                        console.log(`[LEKUKA] Retry succeeded — no red errors.`);
                    } else {
                        const retryMsgs = retryRedErrors.map((e: any) => `${e.validationErrorCode}: ${e.validationErrorDescription}`).join("; ");
                        console.warn(`[LEKUKA] Retry still has red errors: ${retryMsgs}`);
                    }
                }
            } catch (retryErr: any) {
                console.warn(`[LEKUKA] RCPT025 retry failed: ${retryErr?.message}`);
            }
        }

        // Re-evaluate red errors after potential retry
        const finalRedErrors = (result.validationErrors || []).filter((e: any) => e.validationErrorColor === "Red");
        if (finalRedErrors.length > 0) {
            const finalMsgs = finalRedErrors.map((e: any) => `${e.validationErrorCode}: ${e.validationErrorDescription}`).join("; ");
            console.warn(`[LEKUKA] Red validation warnings — receipt processed but flagged: ${finalMsgs}`);
            if (!result.receiptID || !serverHash) {
                console.error(`[LEKUKA] No receiptID/hash from RSL — cannot save. Throwing.`);
                throw new Error(`RSL rejected receipt: ${finalMsgs}`);
            }
            console.log(`[LEKUKA] RSL assigned receiptID=${result.receiptID} despite red errors — saving fiscal data.`);
        }
    }

    // Verification / QR data per LEKUKA spec section 11: first 16 hex chars of
    // MD5 over the RECEIPT DEVICE signature. Using the server hash here makes
    // the portal lookup miss and report the invoice as not received.
    let verificationCode = "";
    if (deviceSignature) {
        try {
            verificationCode = calculateLekukaVerificationCode(deviceSignature);
        } catch (e) {
            console.warn("[LEKUKA] Failed to calculate verification code:", e);
        }
    }

    // QR code URL: test → https://invoice.rsl.org.ls:8443/  prod → https://invoice.rsl.org.ls/
    const isTestEnv = (company.zimraEnvironment || "test") !== "production";
    const qrBaseUrl = company.qrUrl
        || (isTestEnv ? "https://invoice.rsl.org.ls:8443/" : "https://invoice.rsl.org.ls/");
    const qrCode = device.generateQrCode(verificationCode, prepared.receiptGlobalNo, prepared.receiptDate, qrBaseUrl);

    console.log(`[LEKUKA] Updating invoice ${invoiceId} — deviceHash=${deviceHash?.slice(0, 20)}... verificationCode=${verificationCode} qrCode=${qrCode?.slice(0, 60)}... rslReceiptId=${rslReceiptId}`);
    const updatedInvoice = await storage.fiscalizeInvoice(invoiceId, {
        fiscalCode: deviceHash,
        qrCodeData: qrCode,
        verificationCode,
        fiscalSignature: deviceSignature || serverSignature,
        fiscalDayNo: activeFiscalDayNo,
        receiptCounter: prepared.receiptCounter,
        receiptGlobalNo: prepared.receiptGlobalNo,
        syncedWithFdms: true,
        fdmsStatus: "Fiscalized",
        submissionId: result.operationID || (rslReceiptId ? String(rslReceiptId) : undefined),
        validationStatus: redErrors.length > 0 ? "red" : "green",
        lastValidationAttempt: new Date(),
    });

    console.log(`[LEKUKA] Updating company ${company.id} — lastReceiptGlobalNo=${prepared.receiptGlobalNo} lastFiscalHash(device)=${deviceHash?.slice(0, 20)}...`);
    await storage.updateCompany(company.id, {
        lastReceiptAt: new Date(),
        lastReceiptGlobalNo: prepared.receiptGlobalNo,
        dailyReceiptCount: prepared.receiptCounter,
        // CRITICAL: Use DEVICE hash for chain integrity, NOT the server hash.
        // The next receipt's signature input includes this hash at the end.
        lastFiscalHash: deviceHash || serverHash,
    });

    return updatedInvoice;
    } finally {
        await releaseFiscalDeviceLock(fiscalLock);
    }
};
