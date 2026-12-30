import { getAdjustmentNoteReasonError } from "../shared/adjustment-note.js";

import axios, { AxiosInstance } from 'axios';
import https from 'https';
import crypto from 'crypto';
import forge from 'node-forge';
import {
    buildFiscalDayDeviceSignatureInput,
    buildReceiptDeviceSignatureInput,
    normalizeFiscalCountersForSignature,
} from './lib/fiscal-signatures.js';
import { exactRound2, exactRound6, exactMul2, exactAdd2, exactSub2, exactDiv2 } from './lib/fiscal-money.js';
import { isExemptTax } from './lib/tax-mapping.js';

export class ZimraApiError extends Error {
    public statusCode: number;
    public endpoint: string;
    public details: any;

    constructor(message: string, statusCode: number, endpoint: string, details?: any) {
        super(message);
        this.name = 'ZimraApiError';
        this.statusCode = statusCode;
        this.endpoint = endpoint;
        this.details = details;

        // Simplify stack trace to hide internal axios details
        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, ZimraApiError);
        }
    }
}

export class ZimraOfflineError extends Error {
    public endpoint: string;
    constructor(message: string, endpoint: string) {
        super(message);
        this.name = 'ZimraOfflineError';
        this.endpoint = endpoint;
    }
}

// Base URLs
const ZIMRA_TEST_URL = 'https://fdmsapitest.zimra.co.zw';
const ZIMRA_PROD_URL = 'https://fdmsapi.zimra.co.zw';
// LEKUKA gateways — on the `lekuka` branch (COUNTRY_SCOPE=Lesotho) every
// fiscal call must hit RSL, not ZIMRA. Mirrors shared/lekuka.ts constants
// so getZimraBaseUrl remains the single fiscal gateway resolver.
const LEKUKA_TEST_GATEWAY = 'https://lekukaapi.rsl.org.ls:8443';
const LEKUKA_PROD_GATEWAY = 'https://lekukaapi.rsl.org.ls';

/**
 * Get the appropriate fiscal gateway base URL based on environment.
 * On the `lekuka` branch (COUNTRY_SCOPE=Lesotho) this resolves to the RSL
 * LEKUKA gateway so *all* endpoints hit lekuka URL rather than ZIMRA.
 * @param environment - 'test' or 'production'
 * @returns The base URL for the specified environment
 */
export function getZimraBaseUrl(environment: 'test' | 'production' = 'test'): string {
    const isLekukaDeployment = (process.env.COUNTRY_SCOPE || "").trim().toLowerCase() === "lesotho";
    if (isLekukaDeployment) {
        return environment === 'production' ? LEKUKA_PROD_GATEWAY : LEKUKA_TEST_GATEWAY;
    }
    return environment === 'production' ? ZIMRA_PROD_URL : ZIMRA_TEST_URL;
}

// Types
export interface ZimraConfig {
    deviceId: string;
    deviceSerialNo: string;
    activationKey: string;
    baseUrl?: string;
    deviceModelName?: string;
    deviceModelVersion?: string;
    privateKey?: string; // PEM
    certificate?: string; // PEM
}

export interface ReceiptLine {
    receiptLineType: 'Sale' | 'Discount';
    receiptLineNo: number;
    receiptLineHSCode: string;
    receiptLineName: string;
    receiptLinePrice?: number;
    receiptLineQuantity: number;
    receiptLineTotal: number;
    taxPercent?: number;
    taxID: number;
    taxCode?: string;
}

export interface ReceiptTax {
    taxPercent?: number;
    taxID: number;
    taxAmount: number;
    salesAmountWithTax: number;
    taxCode?: string;
}

export interface ReceiptPayment {
    moneyTypeCode: 'Cash' | 'Card' | 'MobileWallet' | 'Coupon' | 'Credit' | 'BankTransfer' | 'Other';
    paymentAmount: number;
}

export interface ReceiptData {
    receiptType: 'FiscalInvoice' | 'CreditNote' | 'DebitNote';
    receiptCurrency: string;
    receiptCounter: number;
    receiptGlobalNo: number;
    invoiceNo: string;
    receiptDate: string; // YYYY-MM-DDTHH:MM:SS
    receiptLines: ReceiptLine[];
    receiptTaxes: ReceiptTax[];
    receiptPayments: ReceiptPayment[];
    receiptTotal: number;
    receiptLinesTaxInclusive: boolean;
    buyerData?: any;
    receiptNotes?: string;
    creditDebitNote?: any;
    fiscalDayNo?: number;
    // Optional print form hint (FDMS spec: Receipt48 for thermal, InvoiceA4 for A4).
    receiptPrintForm?: 'Receipt48' | 'InvoiceA4';
}

export interface TaxpayerAddress {
    province: string;
    city: string;
    street: string;
    houseNo: string;
    district: string;
}

export interface TaxpayerContacts {
    phoneNo: string;
    email: string;
}

export interface TaxpayerInfo {
    taxPayerName: string;
    taxPayerTIN: string;
    vatNumber: string;
    deviceBranchName: string;
    deviceBranchAddress: TaxpayerAddress;
    deviceBranchContacts: TaxpayerContacts;
}

export interface ZimraLogger {
    log(invoiceId: number | null, endpoint: string, request: any, response: any, statusCode?: number, errorMessage?: string): Promise<void>;
}

// ZIMRA API Response Types (based on FDMS Specification)

export type DeviceOperatingMode = 'Online' | 'Offline';
export type FiscalDayStatus = 'FiscalDayOpened' | 'FiscalDayClosed' | 'FiscalDayCloseFailed';
export type FiscalDayReconciliationMode = 'Manual' | 'Automatic';
export type ReceiptType = 'FiscalInvoice' | 'CreditNote' | 'DebitNote';

export type ValidationErrorColor = 'Grey' | 'Yellow' | 'Red';

export interface ValidationError {
    errorCode: string;
    errorMessage: string;
    errorColor: ValidationErrorColor;
    requiresPreviousReceipt: boolean;
}

export interface ReceiptValidationResult {
    valid: boolean;
    errors: ValidationError[];
    receiptId?: string;
    fiscalCode?: string;
    signature?: string;
}

// ZIMRA Validation Error Codes Map
export const ZIMRA_VALIDATION_ERRORS: Record<string, Omit<ValidationError, 'errorMessage'> & { errorMessage: string }> = {
    'RCPT010': { errorCode: 'RCPT010', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Wrong currency code is used' },
    'RCPT011': { errorCode: 'RCPT011', errorColor: 'Red', requiresPreviousReceipt: true, errorMessage: 'Receipt counter is not sequential' },
    'RCPT012': { errorCode: 'RCPT012', errorColor: 'Red', requiresPreviousReceipt: true, errorMessage: 'Receipt global number is not sequential' },
    'RCPT013': { errorCode: 'RCPT013', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice number is not unique' },
    'RCPT014': { errorCode: 'RCPT014', errorColor: 'Yellow', requiresPreviousReceipt: false, errorMessage: 'Receipt date is earlier than fiscal day opening date' },
    'RCPT015': { errorCode: 'RCPT015', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Credited/debited invoice data is not provided' },
    'RCPT016': { errorCode: 'RCPT016', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'No receipt lines provided' },
    'RCPT017': { errorCode: 'RCPT017', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Taxes information is not provided' },
    'RCPT018': { errorCode: 'RCPT018', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Payment information is not provided' },
    'RCPT019': { errorCode: 'RCPT019', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice total amount is not equal to sum of all invoice lines' },
    'RCPT020': { errorCode: 'RCPT020', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice signature is not valid' },
    'RCPT021': { errorCode: 'RCPT021', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'VAT tax is used in invoice while taxpayer is not VAT taxpayer' },
    'RCPT022': { errorCode: 'RCPT022', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice sales line price must be greater than 0 (less than 0 for Credit note), discount line price must be less than 0 for Invoice' },
    'RCPT023': { errorCode: 'RCPT023', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice line quantity must be positive' },
    'RCPT024': { errorCode: 'RCPT024', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice line total is not equal to unit price * quantity' },
    'RCPT025': { errorCode: 'RCPT025', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invalid tax is used' },
    'RCPT026': { errorCode: 'RCPT026', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Incorrectly calculated tax amount' },
    'RCPT027': { errorCode: 'RCPT027', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Incorrectly calculated total sales amount (including tax)' },
    'RCPT028': { errorCode: 'RCPT028', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Payment amount must be greater than or equal 0 (less than or equal to 0 for Credit note)' },
    'RCPT029': { errorCode: 'RCPT029', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Credited/debited invoice information provided for regular invoice' },
    'RCPT030': { errorCode: 'RCPT030', errorColor: 'Red', requiresPreviousReceipt: true, errorMessage: 'Invoice date is earlier than previously submitted receipt date' },
    'RCPT031': { errorCode: 'RCPT031', errorColor: 'Yellow', requiresPreviousReceipt: false, errorMessage: 'Invoice is submitted with the future date' },
    'RCPT032': { errorCode: 'RCPT032', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Credit / debit note refers to non-existing invoice' },
    'RCPT033': { errorCode: 'RCPT033', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Credited/debited invoice is issued more than 12 months ago' },
    'RCPT034': { errorCode: 'RCPT034', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Note for credit/debit note is not provided' },
    'RCPT035': { errorCode: 'RCPT035', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Total credit note amount exceeds original invoice amount' },
    'RCPT036': { errorCode: 'RCPT036', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Credit/debit note uses other taxes than are used in the original invoice' },
    'RCPT037': { errorCode: 'RCPT037', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice total amount is not equal to sum of all invoice lines and taxes applied' },
    'RCPT038': { errorCode: 'RCPT038', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice total amount is not equal to sum of sales amount including tax in tax table' },
    'RCPT039': { errorCode: 'RCPT039', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice total amount is not equal to sum of all payment amounts' },
    'RCPT040': { errorCode: 'RCPT040', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Invoice total amount must be greater than or equal to 0 (less than or equal to 0 for Credit note)' },
    'RCPT041': { errorCode: 'RCPT041', errorColor: 'Yellow', requiresPreviousReceipt: false, errorMessage: 'Invoice is issued after fiscal day end' },
    'RCPT042': { errorCode: 'RCPT042', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Credit/debit note uses other currency than is used in the original invoice' },
    'RCPT043': { errorCode: 'RCPT043', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'Mandatory buyer data fields are not provided' },
    'RCPT047': { errorCode: 'RCPT047', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'HS code must be sent if taxpayer is a VAT payer' },
    'RCPT048': { errorCode: 'RCPT048', errorColor: 'Red', requiresPreviousReceipt: false, errorMessage: 'HS code length must be 4 or 8 digits if taxpayer is not VAT payer, 4 or 8 digits if taxpayer is VAT payer and applied tax percent is bigger than 0, 8 digits if taxpayer is VAT payer and applied tax percent is equal to 0 or is empty' },
};

export interface ZimraTax {
    taxID: number;
    taxCode?: string; // Some devices return this
    taxPercent?: number; // Not returned for exempt
    taxName: string;
    taxValidFrom: string; // Date
    taxValidTill?: string; // Date
}

export interface ZimraAddress {
    province: string;
    city: string;
    street: string;
    houseNo: string;
    district: string;
}

export interface ZimraContacts {
    phoneNo: string;
    email: string;
}

export interface SignatureDataEx {
    hash: string;
    signature: string;
}

export interface FiscalDayCounter {
    fiscalCounterType: string;
    fiscalCounterCurrency: string;
    fiscalCounterTaxPercent?: number;
    fiscalCounterTaxID?: number;
    fiscalCounterMoneyType?: string;
    fiscalCounterValue: number;
}

export interface FiscalDayDocumentQuantity {
    receiptType: ReceiptType;
    receiptCurrency: string;
    receiptQuantity: number;
    receiptTotalAmount: number;
}

export interface ZimraConfigResponse {
    operationID: string;
    taxPayerName: string;
    taxPayerTIN: string;
    vatNumber?: string;
    deviceSerialNo: string;
    deviceBranchName: string;
    deviceBranchAddress: ZimraAddress;
    deviceBranchContacts?: ZimraContacts;
    deviceOperatingMode: DeviceOperatingMode;
    taxPayerDayMaxHrs: number;
    taxpayerDayEndNotificationHrs: number;
    applicableTaxes: ZimraTax[];
    certificateValidTill: string; // Date
    qrUrl: string;
    // Legacy support - map applicableTaxes to taxLevels for backward compatibility
    taxLevels?: ZimraTax[];
    deviceModelName?: string;
    deviceModelVersion?: string;
}

export interface ZimraStatusResponse {
    operationID: string;
    fiscalDayStatus: FiscalDayStatus;
    fiscalDayReconciliationMode?: FiscalDayReconciliationMode;
    fiscalDayServerSignature?: SignatureDataEx;
    fiscalDayClosed?: string; // DateTime
    fiscalDayClosingErrorCode?: string;
    fiscalDayCounters?: FiscalDayCounter[];
    fiscalDayDocumentQuantities?: FiscalDayDocumentQuantity[];
    lastReceiptGlobalNo?: number;
    lastReceiptCounter?: number;
    lastFiscalDayNo?: number;
}

export class ZimraDevice {
    private config: ZimraConfig;
    private axiosInstance: AxiosInstance;
    private logger?: ZimraLogger;
    private currentInvoiceId?: number;

    constructor(config: ZimraConfig, logger?: ZimraLogger) {
        this.config = {
            baseUrl: ZIMRA_TEST_URL, // Default to test
            deviceModelName: 'Server',
            deviceModelVersion: '1.0',
            ...config,
        };

        // Configure Axios with mTLS if certs are present
        const httpsAgent =
            this.config.privateKey && this.config.certificate
                ? new https.Agent({
                    cert: this.config.certificate,
                    key: this.config.privateKey,
                    rejectUnauthorized: process.env.NODE_ENV === "production",
                })
                : new https.Agent({
                    rejectUnauthorized: process.env.NODE_ENV === "production",
                });

        this.axiosInstance = axios.create({
            baseURL: this.config.baseUrl,
            httpsAgent,
            timeout: 30000, // 30 seconds timeout
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                DeviceModelName: this.config.deviceModelName,
                DeviceModelVersion: this.config.deviceModelVersion,
            },
        });

        this.logger = logger;
    }

    public static getTaxID(taxPercent: number): number {
        const percent = Math.abs(taxPercent);
        if (percent === 15.5 || percent === 15) return 3; // Standard
        if (percent === 0) return 2; // Default to Zero Rated
        return 3; // Fallback to Standard
    }

    // --- Core Utils ---

    private async wrapRequest<T>(endpoint: string, requestFn: () => Promise<any>): Promise<T> {
        let requestPayload: any = null;
        try {
            const response = await requestFn();

            if (this.logger && this.currentInvoiceId) {
                // Safely extract request data
                try {
                    // Try to get data from the original request object if possible
                    // But wrapRequest is generic. Let's rely on data passed to makeRequest.
                } catch (e) { }
            }

            return response.data;
        } catch (error: any) {
            // Handle Network Errors / Timeouts
            if (!error.response) {
                console.warn(`ZIMRA Network Error [${endpoint}]: ${error.message}`);
                throw new ZimraOfflineError(error.message, endpoint);
            }

            // Handle Server Errors (502, 503, 504 are usually ZIMRA gateway issues)
            const statusCode = error.response.status;
            if (statusCode >= 502 && statusCode <= 504) {
                console.warn(`ZIMRA Server Down [${endpoint}]: Status ${statusCode}`);
                throw new ZimraOfflineError(`Server unreachable (${statusCode})`, endpoint);
            }

            let message = error.message;
            let details = error.response?.data;

            if (error.response?.data) {
                const d = error.response.data;
                if (d.detail) message = d.detail;
                else if (d.message) message = d.message;
                else if (typeof d === 'string') message = d;
                else message = JSON.stringify(d);
            }
            
            // LOG THE FAILED REQUEST
            if (this.logger) {
                let requestPayload = null;
                try {
                    // Try extract original payload from axios config
                    requestPayload = error.config?.data;
                    if (typeof requestPayload === 'string') {
                        requestPayload = JSON.parse(requestPayload);
                    }
                } catch(e) {}
                
                // Fallback to minimal identity details if we couldn't parse the axios payload
                if (!requestPayload) {
                    requestPayload = { deviceId: this.config.deviceId, deviceSerialNo: this.config.deviceSerialNo };
                }

                // Friendly endpoint names mapping to match successful logs
                const friendlyEndpointMap: Record<string, string> = {
                    'RegisterDevice': 'Device Registration',
                    'VerifyTaxpayerInformation': 'Verify Taxpayer',
                    'IssueCertificate': 'Issue Certificate'
                };
                const friendlyName = friendlyEndpointMap[endpoint] || endpoint;

                this.logger.log(this.currentInvoiceId || null, friendlyName, requestPayload, details || null, statusCode, message).catch(console.error);
            }

            console.error(`ZIMRA API Error [${endpoint}]: ${message} (Status: ${statusCode})`);
            throw new ZimraApiError(message, statusCode, endpoint, details);
        }
    }

    private getHash(data: string): string {
        const hash = crypto.createHash('sha256').update(data, 'utf8').digest('base64');
        return hash;
    }

    private signData(data: string): string {
        if (!this.config.privateKey) throw new Error('Private key required for signing');
        const sign = crypto.createSign('SHA256');
        sign.update(data);
        sign.end();
        return sign.sign(this.config.privateKey, 'base64');
    }

    private verifySignature(data: string, signatureBase64: string): boolean {
        try {
            if (!this.config.privateKey) return false;
            const publicKey = crypto.createPublicKey(this.config.privateKey);
            const verify = crypto.createVerify('SHA256');
            verify.update(data);
            verify.end();
            return verify.verify(publicKey, signatureBase64, 'base64');
        } catch {
            return false;
        }
    }

    private taxCalculator(saleAmount: number, taxRate: number, isInclusive: boolean = true): number {
        const rate = taxRate / 100;
        const sign = saleAmount < 0 ? -1 : 1;
        const absoluteSaleAmount = Math.abs(saleAmount);
        const roundMoney = (value: number) => sign * (Math.round(value * 100) / 100);

        if (isInclusive) {
            // taxAmount = (((SUM(receiptLineTotal)) * taxPercent) / (1+taxPercent))
            const taxAmount = (absoluteSaleAmount * rate) / (1 + rate);
            return roundMoney(taxAmount);
        } else {
            // taxAmount = SUM(receiptLineTotal) * taxPercent
            const taxAmount = absoluteSaleAmount * rate;
            return roundMoney(taxAmount);
        }
    }

    public calculateVerificationCode(signatureBase64: string): string {
        try {
            // 1. Decode Base64
            const buf = Buffer.from(signatureBase64, 'base64');
            // 2. Convert to Hex (Upper case)
            const hex = buf.toString('hex').toUpperCase();
            // 3. MD5 Hash
            const md5 = crypto.createHash('md5').update(hex).digest('hex').toUpperCase();
            // 4. Format: XXXX-XXXX-XXXX-XXXX
            return `${md5.slice(0, 4)}-${md5.slice(4, 8)}-${md5.slice(8, 12)}-${md5.slice(12, 16)}`;
        } catch (e) {
            console.error("Failed to generate verification code:", e);
            return "";
        }
    }

    // --- Public Methods ---

    /**
     * Verify Taxpayer Information before registration
     */
    public async verifyTaxpayerInformation(): Promise<TaxpayerInfo> {
        const url = `/Public/v1/${this.config.deviceId}/VerifyTaxpayerInformation`;
        console.log(`Verifying Taxpayer for DeviceID: ${this.config.deviceId}`);

        return this.wrapRequest<TaxpayerInfo>('VerifyTaxpayerInformation', async () => {
            const response = await this.axiosInstance.post(url, {
                activationKey: this.config.activationKey,
                deviceSerialNo: this.config.deviceSerialNo
            });

            if (this.logger) {
                this.logger.log(null, 'Verify Taxpayer', { deviceId: this.config.deviceId, deviceSerialNo: this.config.deviceSerialNo }, response.data, response.status);
            }
            return response;
        });
    }

    /**
     * Register a new device to get a certificate
     */
    public async registerDevice(): Promise<{ certificate: string; privateKey: string }> {
        // 1. Generate RSA Key Pair
        const keys = forge.pki.rsa.generateKeyPair(2048);
        const privateKey = forge.pki.privateKeyToPem(keys.privateKey);
        const publicKey = keys.publicKey;

        // 2. Generate CSR
        const deviceIdPadded = this.config.deviceId.padStart(10, '0');
        const serialForCN = this.config.deviceSerialNo; // spaces preserved per user request
        const commonName = `ZIMRA-${serialForCN}-${deviceIdPadded}`;

        const csr = forge.pki.createCertificationRequest();
        csr.publicKey = publicKey;
        csr.setSubject([{ name: 'commonName', value: commonName }]);
        csr.sign(keys.privateKey, forge.md.sha256.create());
        const csrPem = forge.pki.certificationRequestToPem(csr);

        // 3. Send Request
        // Registration endpoint is /Public/v1/{deviceID}/RegisterDevice
        const url = `/Public/v1/${this.config.deviceId}/RegisterDevice`;

        return this.wrapRequest('RegisterDevice', async () => {
            const response = await this.axiosInstance.post(url, {
                activationKey: this.config.activationKey,
                certificateRequest: csrPem,
            });

            if (this.logger) {
                this.logger.log(null, 'Device Registration', { deviceId: this.config.deviceId, deviceSerialNo: this.config.deviceSerialNo }, response.data, response.status);
            }

            if (response.status === 200 && response.data.certificate) {
                return {
                    data: { // Wrap in data structure expected by wrapRequest logic 
                        certificate: response.data.certificate,
                        privateKey: privateKey,
                    }
                };
            }
            throw new Error(`Registration failed: ${JSON.stringify(response.data)}`);
        });
    }

    /**
     * Issue/Renew Certificate
     */
    public async issueCertificate(): Promise<{ certificate: string; privateKey: string }> {
        // 1. Generate NEW RSA Key Pair
        const keys = forge.pki.rsa.generateKeyPair(2048);
        const privateKey = forge.pki.privateKeyToPem(keys.privateKey);
        const publicKey = keys.publicKey;

        // 2. Generate CSR
        const deviceIdPadded = this.config.deviceId.padStart(10, '0');
        const serialForCN = this.config.deviceSerialNo; // spaces preserved per user request
        const commonName = `ZIMRA-${serialForCN}-${deviceIdPadded}`;

        const csr = forge.pki.createCertificationRequest();
        csr.publicKey = publicKey;
        csr.setSubject([{ name: 'commonName', value: commonName }]);
        csr.sign(keys.privateKey, forge.md.sha256.create());
        const csrPem = forge.pki.certificationRequestToPem(csr);

        // 3. Make Authenticated Request
        return this.wrapRequest('IssueCertificate', async () => {
            // using makeRequest below wraps it again? No, let's call axios directly to avoid double wrapping or use makeRequest carefully.
            // Actually, IssueCertificate is a Device/v1 endpoint?
            // The original code passed 'IssueCertificate' to makeRequest. 
            // makeRequest constructs url: `/Device/v1/${this.config.deviceId}/${endpoint}`
            // If we use makeRequest, it will use wrapRequest if we refactor makeRequest.
            // So let's refactor makeRequest FIRST (see below chunk), then this can just use makeRequest.

            // Wait, makeRequest returns `response.data`.
            // If we use makeRequest, we are good.
            // But makeRequest inside this logic needs to be cleaner.
            // Let's rely on the updated makeRequest.

            const data = await this.makeRequest('POST', 'IssueCertificate', {
                certificateRequest: csrPem
            }) as any;

            if (data.certificate) {
                return {
                    certificate: data.certificate,
                    privateKey: privateKey // Return the one we generated!
                };
            }
            throw new Error("Certificate field missing in response");
        });
    }

    /**
     * Get Server Certificate
     */
    public async getServerCertificate(thumbprint?: string): Promise<any> {
        let url = `/Public/v1/GetServerCertificate`;
        if (thumbprint) {
            url += `?thumbprint=${encodeURIComponent(thumbprint)}`;
        }
        return this.wrapRequest('GetServerCertificate', () => this.axiosInstance.get(url));
    }

    public async getStatus(): Promise<ZimraStatusResponse> {
        return this.makeRequest('GET', 'GetStatus') as Promise<ZimraStatusResponse>;
    }

    public async getConfig(): Promise<ZimraConfigResponse> {
        return this.makeRequest('GET', 'GetConfig') as Promise<ZimraConfigResponse>;
    }

    public async ping(): Promise<{ operationID: string; reportingFrequency: number }> {
        return this.makeRequest('POST', 'Ping') as any;
    }

    public async openDay(fiscalDayNo: number) {
        // FDMS expects local time without a zone. Harare is UTC+2 all year.
        const fiscalDayOpened = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 19);
        const payload = {
            fiscalDayNo,
            fiscalDayOpened,
        };
        return this.makeRequest('POST', 'OpenDay', payload);
    }

    public async closeDay(fiscalDayNo: number, fiscalDayDate: string, lastReceiptCounter: number, counters: any[]) {
        const deviceId = parseInt(this.config.deviceId);
        const normalizedCounters = normalizeFiscalCountersForSignature(counters);
        const stringToSign = buildFiscalDayDeviceSignatureInput({
            deviceId,
            fiscalDayNo,
            fiscalDayDate,
            counters: normalizedCounters,
        });

        console.log("Step 2 - Concatenate all fields:");
        console.log(stringToSign);

        const hash = this.getHash(stringToSign);

        console.log("Step 3 - Hash with SHA-256:");
        console.log(hash);

        const signature = this.signData(stringToSign);

        console.log(`[ZIMRA] CloseDay Signature Base: ${stringToSign}`);

        const payload = {
            deviceID: deviceId,
            fiscalDayNo,
            fiscalDayDate, // ZIMRA expects this in the body for signature verification!
            fiscalDayCounters: normalizedCounters,
            fiscalDayDeviceSignature: {
                hash,
                signature
            },
            receiptCounter: lastReceiptCounter
        };

        return this.makeRequest('POST', 'CloseDay', payload);
    }

    public async submitReceipt(receiptData: ReceiptData, previousReceiptHash: string | null = null, allowOffline = false, preComputedSignature?: string): Promise<{
        response: any;
        signature: string;
        hash: string;
        verificationCode: string;
        synced: boolean;
        validationResult?: ReceiptValidationResult;
    }> {
        // 1. Prepare/Fix Receipt Data (Calculate Taxes, etc.)
        const prepared = this.prepareReceipt(receiptData);

        // The first receipt of a fiscal day starts a new chain. A hash left over from the day
        // before, or from the test device, makes ZIMRA reject its signature (RCPT020).
        if (Number(prepared.receiptCounter) === 1) previousReceiptHash = null;

        // 2. Generate Signature
        const stringToSign = buildReceiptDeviceSignatureInput({
            deviceId: this.config.deviceId,
            receiptType: prepared.receiptType,
            receiptCurrency: prepared.receiptCurrency,
            receiptGlobalNo: prepared.receiptGlobalNo,
            receiptDate: prepared.receiptDate,
            receiptTotal: prepared.receiptTotal,
            receiptTaxes: prepared.receiptTaxes,
            previousReceiptHash,
        });

        console.log('Receipt String to Sign:', stringToSign);

        const hash = this.getHash(stringToSign);
        let signature: string;

        if (preComputedSignature && this.verifySignature(stringToSign, preComputedSignature)) {
            // The till signed exactly the payload we are about to submit. Reuse
            // it so the printed QR/verification code matches what ZIMRA records.
            signature = preComputedSignature;
            console.log('Using verified offline signature');
        } else {
            if (preComputedSignature) {
                console.warn('Discarding offline signature: prepared payload differs from the signed one');
            }
            signature = this.signData(stringToSign);
        }

        const finalPayload = {
            deviceID: parseInt(this.config.deviceId),
            receipt: {
                ...prepared,
                receiptDeviceSignature: {
                    hash,
                    signature
                }
            }
        };

        try {
            const response = await this.makeRequest('POST', 'SubmitReceipt', finalPayload);

            // Check if the response contains validation errors
            const validationResult = this.parseValidationResponse(response);
            const verificationCode = this.calculateVerificationCode(signature);

            if (!validationResult.valid) {
                return {
                    response,
                    signature,
                    hash,
                    verificationCode,
                    synced: true,
                    validationResult
                };
            }

            return { response, signature, hash, verificationCode, synced: true };
        } catch (error) {
            if (allowOffline && error instanceof ZimraOfflineError) {
                console.info("Offline Fallback: Returning generated signatures for local record.");
                return {
                    response: null,
                    signature,
                    hash,
                    verificationCode: this.calculateVerificationCode(signature),
                    synced: false
                };
            }
            throw error;
        }
    }

    // --- Internal Helpers ---

    private prepareReceipt(data: ReceiptData): ReceiptData {
        // Clone data
        const receipt = JSON.parse(JSON.stringify(data)) as ReceiptData;

        // 1. Fix Lines (HS Codes, Tax IDs)
        receipt.receiptLines = receipt.receiptLines.map((line) => {
            let taxID = line.taxID;
            // Auto-detect tax ID if not set correctly based on percent
            const absTaxPercent = Math.abs(line.taxPercent || 0);
            if (!taxID) {
                if (absTaxPercent === 0) {
                    // Check if name or code indicates exempt. Otherwise default to Zero Rate (2)
                    // We can't see the name here directly, so we'll rely on the fact that 
                    // Zero Rate (2) is more common for 0%. 
                    // Exempt (1) usually has to be explicitly set.
                    taxID = 2;
                }
                else if (absTaxPercent === 15.5) taxID = 3; // Standard
                else if (absTaxPercent === 5) taxID = 1; // DEPRECATED: 5% should probably be ID 3 now if 1 is reserved for Exempt
                else taxID = 3; // Default
            }

            // FDMS makes receiptLinePrice optional. Preserve the saved line
            // total when its cent rounding cannot be represented by price ×
            // quantity; recompute only when a unit price is supplied.
            const hasUnitPrice = line.receiptLinePrice != null && Number.isFinite(Number(line.receiptLinePrice));
            const sentPrice = hasUnitPrice ? exactRound6(Number(line.receiptLinePrice)) : undefined;
            const sentQty = exactRound6(line.receiptLineQuantity);
            let linePrice = sentPrice;
            let lineTotal = sentPrice === undefined ? exactRound2(line.receiptLineTotal) : exactMul2(sentPrice, sentQty);

            // ZIMRA Rule: CreditNote values must be negative
            if (receipt.receiptType === 'CreditNote') {
                if (linePrice !== undefined && linePrice > 0) linePrice = -linePrice;
                if (lineTotal > 0) lineTotal = -lineTotal;
            }

            // Mapping taxID to taxCode from the device's live applicableTaxes.
            // Uses the tax's NAME to determine role, not the numeric ID (which
            // varies across devices: 3, 515, 517 are all "Standard Rated").
            let taxCode = line.taxCode;
            if (!taxCode) {
                const liveTax = (this as any).config?.applicableTaxes?.find?.((t: any) => t.taxID === taxID);
                if (liveTax) {
                    const name = (liveTax.taxName || '').toLowerCase();
                    if (name.includes('exempt')) taxCode = 'C';
                    else if (name.includes('zero')) taxCode = 'B';
                    else if (liveTax.taxPercent > 0 && !name.includes('non-vat') && !name.includes('withholding')) taxCode = 'A';
                    else if (liveTax.taxPercent > 0) taxCode = 'D';
                    else taxCode = 'B';
                } else {
                    // Fallback for legacy 1-6 IDs
                    if (taxID === 1) taxCode = 'C'; // Exempt
                    else if (taxID === 2) taxCode = 'B'; // Zero Rated
                    else if (taxID === 3) taxCode = 'A'; // Standard
                    else if (taxID === 4) taxCode = 'E'; // Other?
                    else taxCode = 'A'; // Fallback
                }
            }

            const result: ReceiptLine = {
                ...line,
                receiptLineType: line.receiptLineType || 'Sale',
                receiptLineHSCode: (line.receiptLineHSCode || '04021099').trim(), // Default per Python
                receiptLineName: (line.receiptLineName || '').trim() || 'Item without description',
                receiptLineQuantity: sentQty,
                receiptLineTotal: lineTotal,
                taxID,
                taxPercent: line.taxPercent,
                taxCode
            };
            if (linePrice === undefined) delete result.receiptLinePrice;
            else result.receiptLinePrice = linePrice;

            // "In case of exempt which does not send tax percent value"
            if (taxID === 1 || (taxCode === 'C' && line.taxPercent == null)) {
                delete result.taxPercent;
            }

            return result;
        });

        // 2. Calculate Taxes
        // IMPORTANT (RCPT027/RCPT037): aggregate each tax bucket's base amount
        // UNROUNDED and round only once at the end. Rounding the tax per line
        // before summing (e.g. 8.556→8.56 per line) produces a different total
        // than ZIMRA's server-side calculation (round(224.40×15.5%)=34.78,
        // total 259.18) and causes Red validation errors.
        const taxMap = new Map<string, { taxPercent?: number; taxID: number; taxCode?: string; baseTotal: number }>();

        receipt.receiptLines.forEach(line => {
            const key = `${line.taxPercent}-${line.taxID}-${line.taxCode || ''}`;
            if (!taxMap.has(key)) {
                taxMap.set(key, {
                    taxPercent: line.taxPercent,
                    taxID: line.taxID,
                    taxCode: line.taxCode,
                    baseTotal: 0
                });
            }
            taxMap.get(key)!.baseTotal = exactAdd2(taxMap.get(key)!.baseTotal, line.receiptLineTotal);
        });

        receipt.receiptTaxes = Array.from(taxMap.values()).map(t => {
            const result: ReceiptTax = {
                taxPercent: t.taxPercent,
                taxID: t.taxID,
                taxCode: t.taxCode,
                taxAmount: 0,
                salesAmountWithTax: 0
            };

            if (receipt.receiptLinesTaxInclusive) {
                // Line totals already include tax: gross = sum(lines), embedded tax derived from gross.
                // Exact-decimal math throughout so we match the gateway's arithmetical rounding.
                result.salesAmountWithTax = exactRound2(t.baseTotal);
                if (t.taxPercent) {
                    const rate = t.taxPercent / 100;
                    result.taxAmount = exactSub2(result.salesAmountWithTax, exactDiv2(result.salesAmountWithTax, 1 + rate));
                }
            } else {
                // Line totals are net: tax = rate × sum(lines), gross = net + tax
                const netTotal = exactRound2(t.baseTotal);
                if (t.taxPercent) {
                    result.taxAmount = exactMul2(netTotal, t.taxPercent / 100);
                    result.salesAmountWithTax = exactAdd2(netTotal, result.taxAmount);
                } else {
                    result.taxAmount = 0;
                    result.salesAmountWithTax = netTotal;
                }
            }

            // "In case of exempt which does not send tax percent value"
            if (t.taxID === 1 || (t.taxCode === 'C' && t.taxPercent == null)) {
                delete result.taxPercent;
            } else {
                result.taxPercent = parseFloat((t.taxPercent || 0).toFixed(2));
            }

            return result;
        });

        // 3. Totals (Strictly based on SUM OF TAX TABLE to satisfy RCPT038)
        const calculatedTotal = receipt.receiptTaxes.reduce((acc, t) => exactAdd2(acc, t.salesAmountWithTax), 0);
        receipt.receiptTotal = exactRound2(calculatedTotal);

        // 4. Ensure payments match strictly (RCPT039)
        if (receipt.receiptPayments && receipt.receiptPayments.length > 0) {
            const paymentTotal = receipt.receiptPayments.reduce((acc, p) => exactAdd2(acc, p.paymentAmount), 0);

            // If mismatch is small (rounding), fix the first payment (likely CASH/Card)
            const diff = exactSub2(receipt.receiptTotal, paymentTotal);
            if (Math.abs(diff) > 0.001) {
                if (Math.abs(diff) <= 0.05) {
                    // Fix small rounding difference
                    receipt.receiptPayments[0].paymentAmount = exactAdd2(receipt.receiptPayments[0].paymentAmount, diff);
                } else {
                    // Force fix the main payment
                    console.warn(`Payment total mismatch: ${paymentTotal} vs ${receipt.receiptTotal}. Adjusting payment.`);
                    receipt.receiptPayments[0].paymentAmount = exactAdd2(receipt.receiptPayments[0].paymentAmount, diff);
                }
            }
        } else {
            // If no payments provided, add a default Cash payment (safer than failing)
            receipt.receiptPayments = [{
                moneyTypeCode: 'Cash',
                paymentAmount: receipt.receiptTotal
            }];
        }

        // receipt.receiptLinesTaxInclusive = true; // REMOVED: Should respect input

        // Format Date
        // receipt.receiptDate must be YYYY-MM-DDTHH:MM:SS
        // Assuming input is valid or ISO string

        // 5. Credit/Debit Note Population (RCPT015, RCPT034)
        if (receipt.receiptType === 'CreditNote' || receipt.receiptType === 'DebitNote') {
            // Ensure creditDebitNote object exists
            if (!receipt.creditDebitNote) {
                receipt.creditDebitNote = {};
            }

            const reasonError = getAdjustmentNoteReasonError(receipt.receiptType, receipt.receiptNotes);
            if (reasonError) throw Object.assign(new Error(reasonError), { statusCode: 422, code: "RCPT034" });
            receipt.receiptNotes = receipt.receiptNotes?.trim();
        }

        return receipt;
    }

    private parseValidationResponse(response: any): ReceiptValidationResult {
        // Check if response contains validation errors
        if (!response || typeof response !== 'object') {
            return { valid: true, errors: [] };
        }

        const errors: ValidationError[] = [];

        // Check for validationErrors array in the response (actual ZIMRA format)
        if (response.validationErrors && Array.isArray(response.validationErrors)) {
            for (const error of response.validationErrors) {
                const errorCode = error.validationErrorCode;
                const errorColor = error.validationErrorColor;
                const customMessage = error.validationErrorMessage || error.errorMessage || error.message;

                if (errorCode && ZIMRA_VALIDATION_ERRORS[errorCode]) {
                    const errorInfo = ZIMRA_VALIDATION_ERRORS[errorCode];
                    errors.push({
                        errorCode,
                        errorMessage: customMessage || errorInfo.errorMessage,
                        errorColor: errorColor as ValidationErrorColor,
                        requiresPreviousReceipt: errorInfo.requiresPreviousReceipt
                    });
                } else if (errorCode) {
                    // Handle unknown error codes
                    errors.push({
                        errorCode,
                        errorMessage: customMessage || `Validation error ${errorCode}`,
                        errorColor: (errorColor as ValidationErrorColor) || 'Red',
                        requiresPreviousReceipt: false
                    });
                }
            }
        }

        // Check for legacy format validation error codes in response properties
        if (response.errorCode && ZIMRA_VALIDATION_ERRORS[response.errorCode]) {
            const errorInfo = ZIMRA_VALIDATION_ERRORS[response.errorCode];
            errors.push({
                errorCode: response.errorCode,
                errorMessage: response.errorMessage || response.message || `Validation error ${response.errorCode}`,
                errorColor: errorInfo.errorColor,
                requiresPreviousReceipt: errorInfo.requiresPreviousReceipt
            });
        }

        // If no errors found, consider it valid
        return {
            valid: errors.length === 0,
            errors,
            receiptId: response.receiptID || response.receiptId || response.operationID,
            fiscalCode: response.fiscalCode,
            signature: response.receiptServerSignature?.signature || response.signature
        };
    }

    private getEndpointDescription(endpoint: string, data?: any): string {
        if (endpoint === 'SubmitReceipt' && data?.receipt?.receiptType) {
            const type = data.receipt.receiptType;
            if (type === 'FiscalInvoice') return 'Invoice Submission';
            if (type === 'CreditNote') return 'Credit Note Submission';
            if (type === 'DebitNote') return 'Debit Note Submission';
            return `Submit ${type}`;
        }

        const mapping: Record<string, string> = {
            'OpenDay': 'Open Fiscal Day',
            'CloseDay': 'Close Fiscal Day',
            'GetStatus': 'Check Status',
            'GetConfig': 'Sync Config',
            'Ping': 'Ping Request',
            'VerifyTaxpayerInformation': 'Verify Taxpayer',
            'RegisterDevice': 'Device Registration',
            'IssueCertificate': 'Certificate Issuance'
        };

        return mapping[endpoint] || endpoint;
    }

    private async makeRequest(method: 'GET' | 'POST', endpoint: string, data?: any) {
        const url = `/Device/v1/${this.config.deviceId}/${endpoint}`;

        let responseData: any = null;
        let statusCode: number | undefined;
        let errorMessage: string | undefined;
        const logEndpoint = this.getEndpointDescription(endpoint, data);

        try {
            responseData = await this.wrapRequest(endpoint, () =>
                this.axiosInstance.request({
                    method,
                    url,
                    data,
                })
            );
            statusCode = 200; // If wrapRequest didn't throw, it's 200/201
            return responseData;
        } catch (error: any) {
            statusCode = error.statusCode || 500;
            errorMessage = error.message;
            responseData = error.details || { error: error.message };
            throw error;
        } finally {
            const allowedLogs = ['OpenDay', 'CloseDay', 'SubmitReceipt', 'GetConfig'];
            if (this.logger && allowedLogs.includes(endpoint)) {
                // Log only specific endpoints
                this.logger.log(
                    this.currentInvoiceId || null,
                    logEndpoint,
                    data || {},
                    responseData,
                    statusCode,
                    errorMessage
                ).catch(err => console.error("Failed to save ZIMRA log:", err));
            }
        }
    }

    public static formatZimraDate(date: Date): string {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Africa/Harare',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false
        }).formatToParts(date);
        const p = (t: string) => parts.find(x => x.type === t)?.value;
        return `${p('year')}-${p('month')}-${p('day')}T${p('hour')}:${p('minute')}:${p('second')}`;
    }

    public setInvoiceId(id: number) {
        this.currentInvoiceId = id;
    }

    public async fiscalizeInvoice(invoice: any, company: any, taxTypes?: any[]): Promise<any> {
        // Fetch live ZIMRA tax config — this is the authoritative source for tax IDs
        let zimraConfig: ZimraConfigResponse | undefined;
        try {
            zimraConfig = await this.getConfig() as ZimraConfigResponse;
        } catch (configErr: any) {
            console.warn('[ZIMRA-RevMax] Could not fetch getConfig for tax resolution:', configErr.message);
        }

        // Build a tax lookup function using ONLY getConfig taxes
        const resolveTaxID = (taxRate: number, taxCode?: string, description?: string): number => {
            if (zimraConfig?.applicableTaxes && zimraConfig.applicableTaxes.length > 0) {
                const targetPercent = taxRate;

                // For 0%, disambiguate Exempt (1) vs Zero Rated (2) by taxCode or description
                if (targetPercent === 0) {
                    const isExempt =
                        taxCode === 'EXE' ||
                        taxCode === 'C' ||
                        (description || '').toLowerCase().includes('exempt');

                    const match = zimraConfig.applicableTaxes.find(t => {
                        const pct = Math.abs((t.taxPercent || 0) - 0) < 0.01;
                        if (!pct) return false;
                        const liveIsExempt = (t.taxName || '').toLowerCase().includes('exempt');
                        return isExempt === liveIsExempt;
                    });
                    if (match) return match.taxID;

                    // Fallback: first 0% entry
                    const any0 = zimraConfig.applicableTaxes.find(t => Math.abs((t.taxPercent || 0)) < 0.01);
                    if (any0) return any0.taxID;
                }

                // For non-zero rates, match by percent
                const match = zimraConfig.applicableTaxes.find(t =>
                    Math.abs((t.taxPercent || 0) - targetPercent) < 0.01
                );
                if (match) return match.taxID;
            }

            // Final fallback when getConfig unavailable: use the company's
            // configured tax type for this rate, never a guessed tax ID.
            const localTax = (taxTypes || []).find(t =>
                Math.abs(parseFloat(t.rate) - taxRate) < 0.01 && t.zimraTaxId != null
            );
            if (localTax?.zimraTaxId != null) return Number(localTax.zimraTaxId);

            if (taxRate === 0) return 2; // Zero Rated
            return 3;
        };

        // Final safety net: a rate the device does not recognise must never be
        // submitted. Inclusive invoices store a rate derived from printed cents
        // (e.g. 13.42%) which ZIMRA rejects with RCPT025 "Invalid tax is used".
        // Snap any unconfigured positive rate to the configured standard rate.
        const normaliseTaxRate = (rawRate: number): number => {
            if (!Number.isFinite(rawRate) || rawRate <= 0) return 0;
            const configured = zimraConfig?.applicableTaxes || [];
            if (configured.length === 0) return rawRate; // nothing authoritative to compare against

            if (configured.some(t => Math.abs((t.taxPercent || 0) - rawRate) < 0.01)) return rawRate;

            const standard = configured.find(t =>
                (t.taxPercent || 0) > 0 && /standard/i.test(t.taxName || '')
            ) || configured
                .filter(t => (t.taxPercent || 0) > 0)
                .sort((a, b) => (b.taxPercent || 0) - (a.taxPercent || 0))[0];

            if (standard && (standard.taxPercent || 0) > 0) {
                console.warn(
                    `[ZIMRA-RevMax] Invoice ${invoice.invoiceNumber}: unconfigured tax ${rawRate}% ` +
                    `is not in GetConfig; using standard ${standard.taxPercent}%`
                );
                return standard.taxPercent || 0;
            }
            return rawRate;
        };

        // Map Invoice to ReceiptData
        const receiptData: ReceiptData = {
            receiptType: 'FiscalInvoice',
            receiptCurrency: invoice.currency || 'USD',
            receiptCounter: invoice.receiptCounter || ((company.dailyReceiptCount || 0) + 1),
            receiptGlobalNo: invoice.receiptGlobalNo || ((company.lastReceiptGlobalNo || 0) + 1),
            fiscalDayNo: company.currentFiscalDayNo,
            invoiceNo: invoice.invoiceNumber,
            receiptDate: ZimraDevice.formatZimraDate(new Date()), // Docs: local time YYYY-MM-DDTHH:mm:ss
            receiptLines: invoice.items.map((item: any, index: number) => {
                // Normalise against GetConfig before resolving the tax ID: the
                // rate and the ID must describe the same configured tax.
                const taxRate = normaliseTaxRate(parseFloat(item.taxRate) || 0);
                // Resolve taxID exclusively from getConfig
                const taxID = resolveTaxID(taxRate, item.taxCode, item.description);
                const exempt = isExemptTax(zimraConfig?.applicableTaxes?.find(t => t.taxID === taxID));

                return {
                    receiptLineType: 'Sale',
                    receiptLineNo: index + 1,
                    receiptLineHSCode: item.product?.hsCode || item.hsCode || item.hscode || '00000000',
                    receiptLineName: (item.description || '').trim() || 'Item without description',
                    receiptLinePrice: parseFloat(item.unitPrice),
                    receiptLineQuantity: parseFloat(item.quantity),
                    receiptLineTotal: parseFloat(item.lineTotal || item.total),
                    ...(exempt ? { taxCode: 'C' } : { taxPercent: taxRate }),
                    taxID: taxID
                };
            }),
            receiptTaxes: [],
            receiptPayments: [{
                moneyTypeCode: 'Cash',
                paymentAmount: parseFloat(invoice.total)
            }],
            receiptTotal: parseFloat(invoice.total),
            receiptLinesTaxInclusive: invoice.taxInclusive ?? true,
            receiptNotes: invoice.notes || undefined,
            receiptPrintForm: invoice.isPos ? 'Receipt48' : 'InvoiceA4',
        };

        // Populate buyerData whenever the customer has a TIN (mandatory for ZIMRA buyerData)
        const customerTin = String(invoice.customer?.tin || '').trim();
        if (invoice.customer && customerTin) {
            const buyerData: any = {
                buyerRegisterName: invoice.customer.name,
                buyerTradeName: invoice.customer.name,
                buyerTIN: customerTin,
            };
            const buyerVat = String(invoice.customer.vatNumber || '').trim();
            if (buyerVat) {
                buyerData.vatNumber = buyerVat;
            }
            const buyerPhone = String(invoice.customer.phone || '').trim();
            const buyerEmail = String(invoice.customer.email || '').trim();
            if (buyerPhone || buyerEmail) {
                buyerData.buyerContacts = {};
                if (buyerPhone) buyerData.buyerContacts.phoneNo = buyerPhone;
                if (buyerEmail) buyerData.buyerContacts.email = buyerEmail;
            }
            const buyerCity = String(invoice.customer.city || '').trim();
            const buyerStreet = String(invoice.customer.address || '').trim();
            if (buyerCity || buyerStreet) {
                buyerData.buyerAddress = {};
                if (buyerCity) {
                    buyerData.buyerAddress.province = buyerCity;
                    buyerData.buyerAddress.city = buyerCity;
                }
                if (buyerStreet) buyerData.buyerAddress.street = buyerStreet;
            }
            receiptData.buyerData = buyerData;
        }

        // Determine Receipt Type
        if (invoice.transactionType === 'CreditNote' || invoice.total < 0) {
            receiptData.receiptType = 'CreditNote';
        } else if (invoice.transactionType === 'DebitNote') {
            receiptData.receiptType = 'DebitNote';
        }

        // Handle Credit/Debit Note references
        if (receiptData.receiptType !== 'FiscalInvoice') {
            if (invoice.relatedInvoiceNumber || invoice.originalInvoiceNumber) {
                receiptData.creditDebitNote = {
                    receiptNumber: invoice.relatedInvoiceNumber || invoice.originalInvoiceNumber,
                    receiptDate: invoice.relatedInvoiceDate ? new Date(invoice.relatedInvoiceDate).toISOString().slice(0, 19) : undefined,
                    receiptFiscalCode: invoice.relatedFiscalCode || invoice.fiscalCode,
                    receiptDeviceID: parseInt(invoice.relatedDeviceId || company.fdmsDeviceId || this.config.deviceId)
                };
            }
        }

        // Submit to ZIMRA — with auto-open day on FiscalDayClosed error
        let result: any;
        try {
            result = await this.submitReceipt(receiptData, company.lastFiscalHash, false);
        } catch (submitErr: any) {
            const errStr = (submitErr?.message || submitErr?.toString() || '').toLowerCase();
            const isDayClosed =
                errStr.includes('fiscal day is closed') ||
                errStr.includes('submit receipt is not allowed') ||
                errStr.includes('fiscaldayclosed') ||
                (submitErr?.details?.statusCode === 310);

            if (!isDayClosed) throw submitErr;

            // Auto-open a new fiscal day
            console.log('[ZIMRA-RevMax] Fiscal day closed — attempting auto-open...');
            const status = await this.getStatus() as any;
            const nextDayNo = (status.lastFiscalDayNo || company.currentFiscalDayNo || 0) + 1;
            const openResult = await this.openDay(nextDayNo) as any;
            const actualDay = openResult.fiscalDayNo || nextDayNo;
            console.log(`[ZIMRA-RevMax] Opened new fiscal day: ${actualDay}`);

            // Update company state (best-effort, non-blocking)
            try {
                const { storage } = await import('./storage.js');
                const openedAt = new Date(Date.now() - 2000); // slightly in the past so receipt date is AFTER it
                await (storage as any).updateCompany(company.id, {
                    fiscalDayOpen: true,
                    currentFiscalDayNo: actualDay,
                    fiscalDayOpenedAt: openedAt,
                    dailyReceiptCount: 0,
                    lastFiscalHash: null
                });
                // Update local company reference so counters are correct
                company.currentFiscalDayNo = actualDay;
                company.fiscalDayOpen = true;
                company.dailyReceiptCount = 0;
                company.lastFiscalHash = null;
            } catch (updateErr: any) {
                console.warn('[ZIMRA-RevMax] Could not persist auto-open state:', updateErr.message);
            }

            // Recalculate receipt with new fiscal day and reset counter
            receiptData.fiscalDayNo = actualDay;
            receiptData.receiptCounter = 1;
            receiptData.receiptGlobalNo = (company.lastReceiptGlobalNo || 0) + 1;

            // Retry submission with fresh day
            result = await this.submitReceipt(receiptData, null, false);
        }

        // Generate Verification Code (MD5 of Hex Signature)
        // 1. Convert signature (Base64) to Buffer
        const signatureBytes = Buffer.from(result.signature, 'base64');
        // 2. Convert to Hex
        const hexStr = signatureBytes.toString('hex').toLowerCase();
        // 3. MD5 Hash of RAW BYTES (not hex string)
        const md5Hash = crypto.createHash('md5').update(signatureBytes).digest('hex').toUpperCase();
        // 4. First 16 chars
        const verificationCode = md5Hash.substring(0, 16).toUpperCase();

        // Generate QR Code URL
        // generateQrCode uses internal logic that duplicates the hashing above, but we trust it or pass params?
        // It takes signature, globalNo, date.
        // Let's use it directly.
        const qrCode = this.generateQrCode(result.signature, receiptData.receiptGlobalNo, receiptData.receiptDate);

        return {
            ...result,
            verificationCode,
            qrCode,
            receiptGlobalNo: receiptData.receiptGlobalNo,
            receiptCounter: receiptData.receiptCounter,
            // Return raw data usually needed
            deviceID: this.config.deviceId,
            fiscalDayNo: company.currentFiscalDayNo
        };
    }

    // --- QR Code ---
    public generateQrCode(signature: string, receiptGlobalNo: number, receiptDate: string) {
        // Signature is base64. 
        // 1. Get first 16 chars of MD5(Hex(signature_bytes))

        try {
            const signatureBytes = Buffer.from(signature, 'base64');
            const hexStr = signatureBytes.toString('hex').toLowerCase(); // Keep for debug if needed, but hash bytes
            // MD5 Hash of RAW BYTES
            const md5Hash = crypto.createHash('md5').update(signatureBytes).digest('hex').toUpperCase();
            const finalHash = md5Hash.substring(0, 16);

            // 2. Build String
            const deviceIdPadded = this.config.deviceId.padStart(10, '0');
            // Date format for QR: DDMMYYYY
            // receiptDate is YYYY-MM-DDTHH:MM:SS
            const dateDate = new Date(receiptDate);
            const day = dateDate.getDate().toString().padStart(2, '0');
            const month = (dateDate.getMonth() + 1).toString().padStart(2, '0');
            const year = dateDate.getFullYear();
            const qrDate = `${day}${month}${year}`;

            const globalNoPadded = receiptGlobalNo.toString().padStart(10, '0');

            const qrUrl = this.config.baseUrl?.includes('test')
                ? 'https://fdmstest.zimra.co.zw/'
                : 'https://fdms.zimra.co.zw/';

            return `${qrUrl}${deviceIdPadded}${qrDate}${globalNoPadded}${finalHash}`;
        } catch (e) {
            console.error('QR Gen Error:', e);
            return '';
        }
    }
}
