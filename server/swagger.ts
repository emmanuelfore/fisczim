import swaggerUi from 'swagger-ui-express';
import type { Express } from 'express';

const fiscalizePayload = {
    type: 'object',
    description: 'Minimum viable request: only `items` is required. Everything else is optional and defaults from your company profile.',
    required: ['items'],
    properties: {
        items: {
            type: 'array',
            minItems: 1,
            items: {
                type: 'object',
                required: ['name', 'quantity', 'unitPrice'],
                properties: {
                    name: { type: 'string', minLength: 1, description: 'Item name as shown on the receipt' },
                    quantity: { type: 'number', minimum: 0, exclusiveMinimum: true, description: 'Must be greater than 0' },
                    unitPrice: { type: 'number', minimum: 0 },
                    taxType: { type: 'string', enum: ['STANDARD', 'ZERO_RATED', 'EXEMPT'], default: 'STANDARD', description: '(Optional) STANDARD applies company VAT rate. ZERO_RATED = taxable at 0%. EXEMPT = not subject to VAT.' },
                    taxInclusive: { type: 'boolean', default: false, description: '(Optional) Set true if unitPrice already includes VAT. Server strips tax automatically.' },
                    hsCode: { type: 'string', nullable: true, maxLength: 8, description: '(Optional) Must be 4 or 8 digits (RCPT048). Defaults based on taxType: STANDARD→99001000, ZERO_RATED→99002000, EXEMPT→99003000' },
                    sku: { type: 'string', nullable: true, description: '(Optional) Client reference — stored locally, not sent to the fiscal authority' },
                    discount: { type: 'number', minimum: 0, nullable: true, description: '(Optional) Line-level discount amount (absolute, subtracted from the line total)' },
                    additionalTaxes: {
                        type: 'array',
                        description: '(Optional) Per-line additional taxes (levies) — passed through unchanged. Only applied by providers that support levies.',
                        items: {
                            type: 'object',
                            required: ['taxID', 'taxType', 'taxRate'],
                            properties: {
                                taxID: { type: 'number' },
                                taxType: { type: 'string', enum: ['PercentageLevy', 'FixedValueLevy', 'WithholdingTax'] },
                                taxRate: { type: 'number' },
                                appliedForQuantity: { type: 'number' },
                            }
                        }
                    },
                }
            }
        },
        buyer: {
            type: 'object',
            description: '(Optional) Buyer info. Defaults to "Walk-in Customer" if omitted.',
            properties: {
                name: { type: 'string', nullable: true, description: '(Optional) Display name fallback — stored as the invoice customer name' },
                registeredName: { type: 'string', nullable: true, description: '(Optional) Legal/registered company name' },
                tradeName: { type: 'string', nullable: true, description: '(Optional) Trading name (if different)' },
                vatNumber: { type: 'string', nullable: true, maxLength: 20, description: '(Optional) Buyer VAT number exactly as issued by the authority. 4–20 characters after trimming.' },
                tin: { type: 'string', nullable: true, maxLength: 20, description: '(Optional) Buyer TIN exactly as issued by the authority (digits, letters and the separators the issuer uses). 4–20 chars.' },
                email: { type: 'string', format: 'email', maxLength: 100, nullable: true, description: '(Optional)' },
                phone: { type: 'string', maxLength: 20, nullable: true, description: '(Optional)' },
                province: { type: 'string', nullable: true, description: '(Optional)' },
                street: { type: 'string', nullable: true, description: '(Optional)' },
                houseNo: { type: 'string', nullable: true, description: '(Optional)' },
                city: { type: 'string', nullable: true, description: '(Optional)' },
            }
        },
        splitPayments: {
            type: 'array',
            description: '(Optional) For split tenders. Overrides paymentMethod. Amounts must sum to the gross total (RCPT039).',
            items: {
                type: 'object',
                required: ['method', 'amount'],
                properties: {
                    method: { type: 'string', description: 'Any payment name — mapped to the provider money type for you: CASH, CARD/SWIPE/POS, MOBILE/ECOCASH/ONE_MONEY, EFT/RTGS/ZIPIT/TRANSFER' },
                    amount: { type: 'number' },
                }
            }
        },
        invoiceNumber: { type: 'string', description: '(Optional) Stored exactly as you send it — the number on your printed receipt, and the one a later correction is filed under. Auto-generated (INV-XXXX) when omitted. Must be unique per company; a retry of an already-saved number returns 409.' },
        date: { type: 'string', description: '(Optional) YYYY-MM-DD. Defaults to today. Supports ISO 8601 with or without timezone.' },
        currency: { type: 'string', pattern: '^[A-Za-z]{3}$', example: 'USD', description: '(Optional) ISO 4217 code. Defaults to **your company currency** when omitted — omit it unless you are billing in a second currency. The fiscal authority rejects codes the device does not accept (readable 422).' },
        paymentMethod: { type: 'string', enum: ['CASH', 'CARD', 'MOBILE', 'TRANSFER', 'BANK_TRANSFER', 'ECOCASH', 'ONE_MONEY', 'EFT', 'RTGS', 'ZIPIT'], default: 'CASH', description: '(Optional) Defaults to CASH' },
        transactionType: { type: 'string', enum: ['FiscalInvoice', 'CreditNote', 'DebitNote'], default: 'FiscalInvoice', description: '(Optional) Determines the kind of fiscal document being generated. Defaults to Standard Sale (FiscalInvoice) if omitted.' },
        relatedInvoiceNumber: { type: 'string', description: '(Optional) Required for CreditNote or DebitNote. Provide the invoice number of the original invoice being corrected.' },
        creditNoteReason: { type: 'string', description: '(Optional) Required for CreditNote/DebitNote. Why the correction is being issued.' },
        subtotal: { type: 'number', minimum: 0, description: 'Accepted for compatibility. FiscalStack calculates the subtotal from items.' },
        taxAmount: { type: 'number', minimum: 0, description: 'Accepted for compatibility. FiscalStack calculates the tax from items.' },
        total: { type: 'number', minimum: 0, description: 'Accepted for compatibility. FiscalStack calculates the gross total from items.' },
        salesOrderId: { type: 'integer', minimum: 1, description: 'Optional linked sales order.' },
        departmentId: { type: 'integer', minimum: 1, description: 'Optional department dimension.' },
        costCenterId: { type: 'integer', minimum: 1, description: 'Optional cost centre dimension.' },
        locationId: { type: 'integer', minimum: 1, description: 'Optional location dimension.' },

        // Offline receipt metadata
        offlineSignature: { type: 'string', description: '(Optional) Offline fiscal signature' },
        offlineReceiptCounter: { type: 'number', description: '(Optional) Offline daily receipt counter' },
        offlineGlobalReceiptCounter: { type: 'number', description: '(Optional) Offline global receipt number' },
        offlinePreviousHash: { type: 'string', description: '(Optional) Previous receipt hash in the offline chain. Omit for the first receipt when no previous hash exists' },
        offlineFiscalDay: { type: 'number', description: '(Optional) Offline fiscal day number' },
        offlineDate: { type: 'string', description: '(Optional) Original receipt timestamp used for offline signing' },
    },
};

const fiscalizeResult = {
    type: 'object',
    properties: {
        success: { type: 'boolean' },
        fiscalCode: { type: 'string', description: 'Fiscal (verification) code issued by the provider' },
        qrCode: { type: 'string', description: 'QR code URL — render this visually on the receipt' },
        receiptNumber: { type: 'integer', description: 'Global receipt sequence number from the provider' },
        verificationCode: { type: 'string', nullable: true },
        deviceId: { type: 'string', nullable: true },
        synced: { type: 'boolean', nullable: true },
        validationStatus: { type: 'string', nullable: true },
        receipt: {
            type: 'object',
            description: 'ZIMRA-aligned receipt generated from the invoice and fiscalisation result',
            properties: {
                invoiceNo: { type: 'string' },
                receiptDate: { type: 'string', format: 'date' },
                receiptType: { type: 'string', enum: ['FiscalInvoice', 'CreditNote', 'DebitNote'] },
                receiptCurrency: { type: 'string' },
                receiptTotal: { type: 'number' },
                receiptCounter: { type: 'integer' },
                receiptGlobalNo: { type: 'integer' },
                fiscalDayNo: { type: 'integer' },
                receiptLinesTaxInclusive: { type: 'boolean' },
                buyerData: {
                    type: 'object',
                    nullable: true,
                    properties: {
                        buyerRegisterName: { type: 'string' },
                        buyerTradeName: { type: 'string' },
                        vatNumber: { type: 'string' },
                        buyerTIN: { type: 'string' },
                        buyerContacts: {
                            type: 'object',
                            properties: {
                                phoneNo: { type: 'string' },
                                email: { type: 'string' },
                            }
                        },
                        buyerAddress: {
                            type: 'object',
                            properties: {
                                street: { type: 'string' },
                                houseNo: { type: 'string' },
                                city: { type: 'string' },
                                province: { type: 'string' },
                            }
                        },
                    }
                },
                receiptLines: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            receiptLineNo: { type: 'integer' },
                            receiptLineName: { type: 'string' },
                            receiptLineType: { type: 'string' },
                            receiptLineQuantity: { type: 'number' },
                            receiptLinePrice: { type: 'number' },
                            receiptLineTotal: { type: 'number' },
                            receiptLineHSCode: { type: 'string' },
                            taxPercent: { type: 'number' },
                        }
                    }
                },
                receiptTaxes: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            taxPercent: { type: 'number' },
                            taxAmount: { type: 'number' },
                            salesAmountWithTax: { type: 'number' },
                        }
                    }
                },
                receiptPayments: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            moneyTypeCode: { type: 'string' },
                            paymentAmount: { type: 'number' },
                        }
                    }
                },
                receiptNotes: { type: 'string' },
            }
        }
    },
};

const string = { type: 'string' };
const integer = { type: 'integer' };
const number = { type: 'number' };
const boolean = { type: 'boolean' };
const timestamp = { type: 'string', format: 'date-time', nullable: true };
const object = (properties: Record<string, unknown>, required?: string[]) =>
    ({ type: 'object', properties, ...(required ? { required } : {}) });
const array = (items: object) => ({ type: 'array', items });
const ref = (name: string) => ({ $ref: '#/components/schemas/' + name });
const json = (schema: object, examples?: Record<string, { summary: string; value: object }>) =>
    ({ 'application/json': { schema, ...(examples ? { examples } : {}) } });
const response = (description: string, schema: object, examples?: Parameters<typeof json>[1]) =>
    ({ description, content: json(schema, examples) });

const message = object({ message: string, details: {}, suggestion: string }, ['message']);
const apiError = object({
    error: string, message: string, statusCode: integer,
    details: array(object({ field: string, message: string })),
    hint: string, issues: array({ type: 'object' }), retryable: boolean,
    fiscalizationStatus: string, invoiceId: integer, jobId: integer,
});
const legacy = (data: object) => object({
    Code: { ...string, enum: ['0', '1'], description: 'String result code. 1 indicates success and 0 indicates failure.' },
    Message: string,
    DeviceID: { ...string, description: 'Registered device ID, or an empty string if unavailable.' },
    DeviceSerialNumber: string,
    FiscalDay: { ...string, description: 'Locally recorded fiscal-day number as a string, or an empty string.' },
    QRcode: string,
    VerificationCode: string,
    Data: data,
}, ['Code', 'Message', 'DeviceID', 'DeviceSerialNumber', 'FiscalDay', 'QRcode', 'VerificationCode', 'Data']);

const unauthorized = response('Missing or invalid X-API-Key.', message);
const forbidden = response('The credential is not permitted to access this route.', message);
const providerError = response('Gateway request failed. The HTTP status may come from the provider. Inspect the response message and any provider details.', message);
const legacyError = ref('RevMaxError');
const subscription = response('The production device requires an active subscription.', object({
    message: string, suggestion: string, deviceSerialNo: string, macAddress: string,
}));

const transactRequest = object({
    CURRENCY: { ...string, example: 'USD', description: 'Currency code supported by the device.' },
    INVOICENUMBER: { ...string, example: 'POS-1001', description: 'Stable printed document number. The server trims it and checks for an existing invoice or external reference in this company.' },
    INVOICEAMOUNT: { ...string, example: '10.00', description: 'Gross invoice amount including tax, as a decimal string.' },
    INVOICETAXAMOUNT: { ...string, example: '0.00', description: 'Tax included in the gross amount. Use the string "0.00" for a zero-tax sale.' },
    INVOICEFLAG: { ...string, enum: ['01', '02', '03'], description: '01 fiscal invoice, 02 credit note, 03 debit note.' },
    ITEMSXML: {
        ...string,
        description: 'XML encoded as a JSON string. Use an ITEMS root and one ITEM per line. The parser reads ITEMNAME1 (or ITEMNAME2), QTY, PRICE, AMT (line total), TAXR (percentage), and optional TAXCODE and TAXID. Use device-configured taxes. For 0% rates, supply tax identifiers to distinguish zero-rated and exempt items.',
    },
    CURRENCIES: { ...string, description: 'XML encoded as a JSON string, with a CurrenciesReceived root and at least one Currency element. This handler parses the XML and uses CURRENCY for the invoice currency.' },
    CUSTOMERNAME: { ...string, default: 'Walk-in Customer' },
    CUSTOMEREMAIL: string,
    CUSTOMERVATNUMBER: string,
    CUSTOMERADDRESS: string,
    CUSTOMERTELEPHONENUMBER: string,
    CUSTOMERTIN: { ...string, description: 'Legacy input accepted by the handler. This route currently does not use it when creating the invoice.' },
    ORIGINALINVOICENUMBER: { ...string, description: 'Original document number for credit and debit notes.' },
    INVOICECOMMENT: { ...string, description: 'Document notes or reason for a correction.' },
    DATE: { ...string, description: 'Printed invoice date. Send an ISO date or timestamp. Missing or unparseable values use server time.' },
    TAXINCLUSIVE: {
        oneOf: [boolean, integer, string],
        description: 'Whether the line prices already include VAT. Boolean true, numeric 1 and the strings "1", "true" and "yes" are treated as true. When omitted, the server infers it from the gross amount, tax and sum of line amounts.',
    },
}, ['CURRENCY', 'INVOICENUMBER', 'INVOICEAMOUNT', 'INVOICETAXAMOUNT', 'INVOICEFLAG', 'ITEMSXML', 'CURRENCIES']);

const taxBucket = object({ taxID: integer, taxCode: string, taxPercent: number });
const offlineState = object({
    deviceId: string,
    deviceSerialNo: string,
    zimraEnvironment: { ...string, description: 'Device environment. Defaults to test when unset.' },
    qrUrl: { ...string, description: 'Base URL used for receipt verification QR codes.' },
    zimraPrivateKey: { ...string, description: 'Private signing key for this device. Secret. Store in protected storage on the authorised till and exclude from logs and support captures.' },
    zimraCertificate: { ...string, description: 'Device certificate, or an empty string if unset.' },
    lastFiscalHash: { ...string, description: 'Last recorded receipt hash. An empty string means no hash is recorded.' },
    currentFiscalDayNo: integer,
    fiscalDayOpen: boolean,
    fiscalDayOpenedAt: timestamp,
    dailyReceiptCount: { ...integer, description: 'Last recorded daily receipt count.' },
    lastReceiptGlobalNo: { ...integer, description: 'Last recorded global receipt number.' },
    lastReceiptAt: timestamp,
    taxes: object({
        STANDARD: taxBucket, ZERO_RATED: taxBucket, EXEMPT: taxBucket,
    }, ['STANDARD', 'ZERO_RATED', 'EXEMPT']),
});

const spec = {
    openapi: '3.0.0',
    info: {
        title: 'FiscalStack Fiscalisation API',
        version: '1.0.0',
        description: [
            'Authenticate with the X-API-Key header over HTTPS. The key selects the company and its configured fiscal device. These URLs take no company ID.',
            '**Online workflow:** load registered device details and applicable taxes, check live status, open a fiscal day if needed, and submit invoices with POST /api/zimra/transact. Check the receipt and any validation warnings before printing. Close the fiscal day once its receipts are reconciled.',
            '**Offline workflow:** while connected, get offline state for an authorised till. Preserve the locally signed receipt data and its original sequence. When connected again, submit queued invoices individually with POST /api/v1/fiscalize.',
        ].join('\n\n'),
    },
    servers: [{ url: '/', description: 'Current environment' }],
    tags: [
        { name: 'Online fiscalisation' }, { name: 'Device' },
        { name: 'Fiscal day' }, { name: 'Offline fiscalisation' },
    ],
    security: [{ ApiKeyAuth: [] }],
    components: {
        securitySchemes: {
            ApiKeyAuth: {
                type: 'apiKey', in: 'header', name: 'X-API-Key',
                description: 'FiscalStack integration key for the company that owns the fiscal device.',
            },
        },
        schemas: {
            RevMaxError: legacy({ type: 'object' }),
            OnlineInvoice: transactRequest,
            OfflineState: offlineState,
            FiscalizeInvoice: fiscalizePayload,
            FiscalizeReceipt: fiscalizeResult,
            ApiError: apiError,
        },
    },
    paths: {
        '/api/zimra/transact': {
            post: {
                operationId: 'submitOnlineInvoice',
                tags: ['Online fiscalisation'],
                summary: 'Submit an invoice for online fiscalisation',
                description: [
                    'Submits a RevMax-style JSON document for the company’s registered ZIMRA device. Check live status and make sure the day is open. Supply invoice totals as decimal strings and embed both XML fragments as JSON strings. The XML tag names and uppercase JSON fields are case-sensitive.',
                    'A new successful submission returns fiscal proof in Data.receipt, plus QRcode and VerificationCode for printing. Review Data.validationErrors even on HTTP 200. A repeat with the same document number returns the existing proof with Data.duplicate set to true when proof is available.',
                    'After a timeout, keep the original invoice number when checking the result. A 409 means there is a stored invoice without fiscal proof. Reconcile that record before sending a replacement number. The invoice can already be saved when a later subscription or gateway step fails.',
                ].join('\n\n'),
                requestBody: {
                    required: true,
                    content: json(ref('OnlineInvoice'), {
                        zeroRatedSale: {
                            summary: 'Zero-rated sale with a single XML line',
                            value: {
                                CURRENCY: 'USD', INVOICENUMBER: 'POS-1001',
                                INVOICEAMOUNT: '10.00', INVOICETAXAMOUNT: '0.00', INVOICEFLAG: '01',
                                TAXINCLUSIVE: false,
                                ITEMSXML: '<ITEMS><ITEM><ITEMNAME1>Example item</ITEMNAME1><QTY>1</QTY><PRICE>10.00</PRICE><AMT>10.00</AMT><TAXR>0</TAXR><TAXID>2</TAXID></ITEM></ITEMS>',
                                CURRENCIES: '<CurrenciesReceived><Currency><Name>USD</Name><Amount>10.00</Amount><Rate>1</Rate></Currency></CurrenciesReceived>',
                            },
                        },
                    }),
                },
                responses: {
                    200: response('Receipt issued or existing fiscal proof returned. Check Code, Data.duplicate and any validation errors.', legacy(object({
                        receipt: object({
                            hash: string, qrCode: string, verificationCode: string,
                            receiptGlobalNo: integer, receiptCounter: integer,
                        }),
                        qrCode: string, verificationCode: string, duplicate: boolean,
                        validationErrors: array(object({ errorCode: string, errorMessage: string, errorColor: string, requiresPreviousReceipt: boolean })),
                    }))),
                    400: response('Required fields are missing or the company has no registered device.', legacyError),
                    401: unauthorized, 402: subscription, 403: forbidden,
                    409: response('The document number is already stored without fiscal proof.', legacyError),
                    500: response('Invalid embedded XML or an invoice processing or gateway failure. The invoice may already exist.', legacyError),
                },
            },
        },
        '/api/zimra/device-status': {
            get: {
                operationId: 'getDeviceStatus',
                tags: ['Device'],
                summary: 'Check the connection and fiscal-day status',
                description: 'Queries the configured fiscal gateway and updates FiscalStack’s stored day and counter state when appropriate. Use Data.fiscalDayStatus for the gateway result. FiscalDayCloseInitiated means closure is still processing. FiscalDayCloseFailed means the day remains open. After requesting closure, look for FiscalDayClosed before treating the day as closed.',
                responses: {
                    200: response('Gateway responded. Sequence numbers may be absent if the gateway did not return them.', legacy(object({
                        fiscalDayStatus: { ...string, example: 'FiscalDayOpened' },
                        lastReceiptGlobalNo: integer, lastFiscalDayNo: integer, operationID: string,
                        fiscalDayClosingErrorCode: { ...string, nullable: true },
                        fiscalDayOpenedAt: timestamp,
                    }))),
                    400: response('The company lacks a registered fiscal device or required ZIMRA signing configuration.', legacyError),
                    401: unauthorized, 403: forbidden,
                    default: response('The gateway or status refresh failed. Inspect Message for details.', legacyError),
                },
            },
        },
        '/api/zimra/device-details': {
            get: {
                operationId: 'getDeviceDetails',
                tags: ['Device'],
                summary: 'Read registered device details',
                description: 'Reads the registered device and taxpayer details stored in FiscalStack. Use them to populate receipt headers. Unconfigured text fields are returned as empty strings. LOGOURL is made absolute when the stored path is relative to the request host.',
                responses: {
                    200: response('Registered device and taxpayer metadata.', legacy(object({
                        TIN: { ...string, description: 'Taxpayer identification number.' },
                        BPN: { ...string, description: 'Business partner number.' },
                        VAT: { ...string, description: 'VAT registration number.' },
                        COMPANYNAME: string, ADDRESS: string,
                        REGISTRATIONNUMBER: { ...string, description: 'Registered fiscal device ID.' },
                        SERIALNUMBER: string, LOGOURL: string,
                    }))),
                    401: unauthorized, 403: forbidden,
                    404: response('No registered device was found for this company.', legacyError),
                    500: response('Could not load device details.', legacyError),
                },
            },
        },
        '/api/zimra/applicable-taxes': {
            get: {
                operationId: 'getApplicableTaxes',
                tags: ['Device'],
                summary: 'Load the device’s tax rates',
                description: 'Reads the device’s live ZIMRA configuration. Use the returned tax identifiers, validity dates and percentages when building invoice lines. Match by tax ID and classification where multiple taxes share a rate. ZIMRA can omit taxPercent for exempt taxes.',
                responses: {
                    200: response('Configured taxes. The array is empty when the configuration has no applicableTaxes or taxLevels.', object({
                        applicableTaxes: array(object({
                            taxID: integer, taxCode: string, taxName: string, taxPercent: number,
                            taxValidFrom: string, taxValidTill: string,
                        })),
                    }, ['applicableTaxes'])),
                    400: response('The company has no registered ZIMRA device or the gateway rejected the request.', message),
                    401: unauthorized, 403: forbidden, default: providerError,
                },
            },
        },
        '/api/zimra/day/open': {
            post: {
                operationId: 'openFiscalDay',
                tags: ['Fiscal day'],
                summary: 'Open the fiscal day',
                description: 'Send an empty request. The server checks the gateway and returns the existing day number when the day is already open. Otherwise, ZIMRA uses the last day number plus one and the server resets the daily receipt count and previous hash on success. Check device status if the result is uncertain.',
                responses: {
                    200: response('The day opened or was already open. For a new day, the reply includes the gateway’s result.', object({
                        fiscalDayNo: integer, operationID: string, message: string,
                    })),
                    400: response('No registered device, or the gateway rejected the open request.', message),
                    401: unauthorized, 402: subscription, 403: forbidden, default: providerError,
                },
            },
        },
        '/api/zimra/day/close': {
            post: {
                operationId: 'closeFiscalDay',
                tags: ['Fiscal day'],
                summary: 'Close the fiscal day',
                description: [
                    'For ZIMRA, send an empty request. FiscalStack calculates counters from stored invoices for the current fiscal day, signs the close request and polls ZIMRA for confirmation. Reconcile queued receipts and resolve validation errors before closing.',
                    'HTTP 200 confirms closure. HTTP 202 means the request was submitted but confirmation is pending or unavailable. Poll GET /api/zimra/device-status. If the gateway reports FiscalDayCloseFailed, inspect the closing error code and correct the issue before retrying.',
                ].join('\n\n'),
                requestBody: {
                    description: 'Optional overrides for devices configured with LEKUKA. Omit the body to calculate counters from stored invoices and use the recorded day and receipt count.',
                    content: json(object({
                        fiscalDayNo: integer,
                        receiptCounter: integer,
                        counters: array({ type: 'object', description: 'Counter in the configured gateway’s format.' }),
                    })),
                },
                responses: {
                    200: response('Day closed. The ZIMRA response includes the submitted counter count and Z-report data.', object({
                        success: boolean, message: string, fiscalDayNo: integer, receiptCounter: integer,
                        countersSubmitted: integer, result: { type: 'object' }, reportData: { type: 'object' },
                    })),
                    202: response('Closure submitted but unconfirmed. Poll device-status for the outcome.', object({
                        success: { ...boolean, example: false }, message: string, fiscalDayStatus: string, fiscalDayNo: integer,
                    })),
                    400: response('No registered device or recorded fiscal day, or closure failed validation. Check the closing error code for missing receipts, receipt validation errors, counter mismatches or a bad signature.', object({
                        message: string, suggestion: string, fiscalDayStatus: string, fiscalDayClosingErrorCode: string,
                        details: {}, recovery: {},
                    })),
                    401: unauthorized, 403: forbidden,
                    default: response('Closure failed. After gateway retries, the response can include the attempt count, upstream details and recovery options.', object({
                        message: string, fiscalDayNo: integer, attempts: integer, lastError: string,
                        statusCode: integer, endpoint: string, details: {}, zimraErrorCode: string,
                        recovery: object({ options: array(string), manualClosureUrl: string }),
                    })),
                },
            },
        },
        '/api/zimra/offline-state': {
            get: {
                operationId: 'getOfflineState',
                tags: ['Offline fiscalisation'],
                summary: 'Load provisioning for offline fiscalisation',
                description: [
                    'Use while online to provision an authorised till. The response includes the device identity, certificate, private signing key, receipt sequence, previous hash and resolved tax buckets. Counters and timestamps are a snapshot of the state stored in FiscalStack. Tax buckets prefer device configuration, then company tax settings, then built-in defaults.',
                    '**This response contains the actual device private key.** Request it over HTTPS on a trusted device. Store it in protected local storage and keep the response out of logs and browser history exports. Use the snapshot to continue the receipt sequence and preserve the original counters, timestamp and signature with each queued invoice.',
                ].join('\n\n'),
                responses: {
                    200: response('Offline signing material and stored fiscal state.', ref('OfflineState')),
                    401: unauthorized, 403: forbidden,
                    404: response('The device is missing, unregistered or has no private key.', message),
                    500: response('Could not load offline provisioning.', message),
                },
            },
        },
        '/api/v1/fiscalize': {
            post: {
                operationId: 'syncOfflineInvoice',
                tags: ['Offline fiscalisation'],
                summary: 'Sync a queued offline invoice',
                description: [
                    'Submit one invoice per request, in receipt order. Send the original printed invoice number, issue date, currency, line data and tender. Pass the stored offline signature, daily counter, global counter, fiscal day and original signed timestamp with the invoice. Include the previous hash when present. Omit absent optional fields such as offlinePreviousHash.',
                    'FiscalStack calculates totals and resolves tax types from the items and company configuration. For credit and debit notes, provide the original fiscalised invoice number and a reason. Offline counters and signatures may be rebuilt by the server when the submitted sequence needs to be reconciled with the live gateway.',
                    'Store the returned fiscal proof and compare the returned receipt numbers and sync status with the local queue entry. HTTP 202 is an approval request. HTTP 409 confirms that the invoice number already exists in FiscalStack. A 422 with fiscalizationStatus set to retry_pending means the invoice is stored and has entered the server retry flow. Reconcile the existing invoice and its receipt state before resubmitting or changing the number.',
                    'The same JSON endpoint also accepts a one-step online invoice when offline metadata is omitted. For an ordinary sale, only the items array is required.',
                ].join('\n\n'),
                requestBody: {
                    required: true,
                    content: json(ref('FiscalizeInvoice'), {
                        queuedInvoice: {
                            summary: 'Queued sale with offline receipt metadata (illustrative signature)',
                            value: {
                                invoiceNumber: 'TILL-1001', date: '2026-12-08', currency: 'USD', paymentMethod: 'CASH',
                                items: [{ name: 'Example item', quantity: 1, unitPrice: 10, taxType: 'ZERO_RATED' }],
                                offlineSignature: '<signature from the queued receipt>', offlineReceiptCounter: 1,
                                offlineGlobalReceiptCounter: 101, offlineFiscalDay: 9, offlineDate: '2026-12-08T10:15:00',
                            },
                        },
                        minimumSale: {
                            summary: 'Minimal online pass-through sale',
                            value: { items: [{ name: 'Example item', quantity: 1, unitPrice: 10 }] },
                        },
                    }),
                },
                responses: {
                    200: response('Fiscal proof and receipt details returned. Inspect synced and validationStatus when present.', ref('FiscalizeReceipt')),
                    202: response('Invoice issuance or discount approval is pending. No invoice was created by this request.', object({
                        status: { ...string, example: 'pending_approval' }, requiresApproval: boolean,
                        approvalType: string, approvalId: { ...integer, nullable: true },
                        approval: { type: 'object', nullable: true }, message: string,
                    })),
                    400: response('Invalid request, date, totals or missing correction fields. Validation details may identify individual fields.', ref('ApiError')),
                    401: response('Missing or invalid X-API-Key.', ref('ApiError')),
                    403: response('The credential or invoice operation is forbidden.', ref('ApiError')),
                    404: response('A referenced record, such as the original invoice being corrected, was not found.', ref('ApiError')),
                    409: response('An invoice with this number already exists. Verify its fiscalisation status before resubmitting.', ref('ApiError')),
                    422: response('Invoice or correction could not be fiscalised. If retry_pending is present, keep invoiceId and any jobId for reconciliation.', ref('ApiError')),
                    500: response('Internal invoice processing failed. The issued invoice can be retained, including when its number could not be set.', ref('ApiError')),
                },
            },
        },
    },
};

export function setupSwagger(app: Express) {
    app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(spec, {
        customCss: '.swagger-ui .topbar { display: none }',
        customSiteTitle: 'FiscalStack Fiscalisation API Docs',
    }));
    console.log('Swagger UI configured for FiscalStack Fiscalisation API');
}
