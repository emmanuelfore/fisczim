# Automated check results

[Audit](audit-results.md)

Executable checks can use mocks. No screen inherits a pass from a suite.

## server/__tests__/accounting-hardening.test.ts

- passed — cashbook account selection includes configured settlement accounts and excludes other ledger accounts
- passed — cashbook account selection recognises Bank Transfer as a POS bank payment
- passed — cashbook account selection recognises BANK_TRANSFER as a POS bank payment
- passed — cashbook account selection recognises bank-transfer as a POS bank payment
- passed — cashbook account selection recognises BankTransfer as a POS bank payment
- passed — cashbook account selection recognises BANK as a POS bank payment
- passed — cashbook account selection recognises TRANSFER as a POS bank payment
- passed — cashbook account selection recognises EFT as a POS bank payment
- passed — cashbook account selection recognises RTGS as a POS bank payment
- passed — cashbook account selection recognises ZIPIT as a POS bank payment
- passed — cashbook account selection keeps CASH outside POS bank-transfer routing
- passed — cashbook account selection keeps CREDIT outside POS bank-transfer routing
- passed — cashbook account selection keeps CARD outside POS bank-transfer routing
- passed — cashbook account selection keeps ECOCASH outside POS bank-transfer routing
- passed — manual journal sanitization forces MANUAL and strips control fields supplied by the client
- passed — manual journal sanitization turns a client idempotency key into a server posting key
- passed — bank statement import sanitization strips reconciliation state from imported lines
- passed — requireAccountingPermission always denies API-key contexts
- passed — requireAccountingPermission denies a user without the permission
- passed — requireAccountingPermission allows a user with the permission
- passed — accounting defaults persisted settings win over defaults, missing keys fall back
- passed — migration 0103 invariants does not renumber or delete legacy ledger rows
- passed — migration 0103 invariants backfills base amount with the foreign / rate convention
- passed — migration 0103 invariants adds balance enforcement and partial line ordinal uniqueness

## server/__tests__/accounting-tenant-scope.test.ts

- passed — statement lines are only readable by the company owning the statement a line request for someone else's statement reads nothing, not even the lines
- passed — statement lines are only readable by the company owning the statement the owning company still gets its lines
- passed — chart of accounts reads are company scoped getAccountById filters on both the id and the company
- passed — manual bank reconciliation writes nothing it cannot justify a line from another tenant's statement is refused before any update
- passed — manual bank reconciliation writes nothing it cannot justify a ledger entry from another tenant is refused before any update
- passed — manual bank reconciliation writes nothing it cannot justify the ledger entry is proved company-owned through its journal, not a column it does not have
- passed — manual bank reconciliation writes nothing it cannot justify matching into a different bank account is refused
- passed — manual bank reconciliation writes nothing it cannot justify rejects an unknown or mismatched bank currency null
- passed — manual bank reconciliation writes nothing it cannot justify rejects an unknown or mismatched bank currency ZAR
- passed — manual bank reconciliation writes nothing it cannot justify a one-cent discrepancy cannot be reconciled
- passed — manual bank reconciliation writes nothing it cannot justify a legitimate match still writes both sides
- passed — manual bank reconciliation writes nothing it cannot justify clearing the ledger line names the company, because 692 ledger ids are shared
- passed — manual bank reconciliation writes nothing it cannot justify reconciling a void journal or already-reconciled ledger entry is refused
- passed — auto-reconciliation is bounded to the caller's statement someone else's statement is refused before it can mark their lines cleared
- passed — auto-reconciliation is bounded to the caller's statement the statement probe is company scoped
- passed — receivables use the applied portion of each receipt splits a customer by currency in balances and aging
- passed — receivables use the applied portion of each receipt detail and overdue reports agree to the cent
- passed — expense category totals and percentages stay in their own currency

## server/__tests__/aging.test.ts

- passed — aging buckets places each boundary day in exactly one bucket
- passed — aging buckets never returns a bucket outside the canonical set
- passed — aging buckets accumulates balances into the matching bucket only
- passed — aging buckets keeps the accounting wire field names aligned with the canonical buckets
- passed — days overdue counts whole elapsed days and stays negative before the due date
- passed — resolveDueDate prefers the due date over the issue date
- passed — resolveDueDate ages from the issue date when no due date is recorded
- passed — resolveDueDate ignores an unparseable date instead of producing NaN buckets

## server/__tests__/approval-security-guards.test.ts

- passed — supplier bills are re-proved before cash is released a cancelled bill cannot be paid
- passed — supplier bills are re-proved before cash is released a bill still awaiting invoice approval cannot be paid
- passed — supplier bills are re-proved before cash is released a bill with a failed three-way match cannot be paid
- passed — supplier bills are re-proved before cash is released an approved, open, matched bill remains payable
- passed — deferred supplier payments allocate bills exactly once allocated payments post every bill inside the payment transaction
- passed — sales-order invoices are revalidated at approval time a pick list that is no longer dispatched fails before any invoice write
- passed — sales-order invoices are revalidated at approval time picked quantities that no longer cover the invoice fail cleanly
- passed — sales-order invoices are revalidated at approval time a still-valid fulfilment issues the persisted invoice lines
- passed — purchase requisition approval retries returns the purchase order already linked to the requisition without inserting another

## server/__tests__/asset-acquisition.test.ts

- passed — one register row, one linked posted acquisition and equal gross cost lines
- passed — duplicate requests fail before insert
- passed — missing funding mapping fails before insert
- passed — closed purchase period propagates failure to transaction
- passed — one cent imbalance cannot create a header
- passed — paid expense posts gross cost and credits protected configured cash
- passed — expense cannot redirect cash to inventory control
- passed — manual entries still cannot post to protected cash

## server/__tests__/auth-security.test.ts

- passed — authentication security helpers normalizes account identifiers before lookup and throttling
- passed — authentication security helpers audit details correlate a subject without storing raw credentials or email
- passed — authentication security helpers audit details remain safe when an attacker omits or corrupts the email field
- passed — authentication security helpers records only redacted authentication metadata with the client IP

## server/__tests__/crm-quotation-dimensions.test.ts

- passed — vehicle imports and CRM handoff issues an agency vehicle invoice with unassigned ledger lines in a company that uses dimensions
- failed — vehicle imports and CRM handoff returns the saved fee invoice when the post-commit fiscalization lookup fails
- passed — vehicle imports and CRM handoff a new reservation cannot overwrite an existing reservation
- passed — vehicle imports and CRM handoff a reservation requires a company-owned customer
- passed — vehicle imports and CRM handoff agreement terms are locked once a vehicle has an invoice
- passed — vehicle imports and CRM handoff agency handover records agreement completion and one delivery event
- passed — vehicle imports and CRM handoff blocks unpaid handover through both entry points unless a reason is recorded
- passed — vehicle imports and CRM handoff validates uploaded vehicle document files before writing
- passed — vehicle imports and CRM handoff saves a typed PDF against the selected company's vehicle
- passed — vehicle imports and CRM handoff agreement list reports collected funds and balance in the agreement currency
- passed — vehicle imports and CRM handoff collections includes financing and keeps report and next-payment currencies distinct
- passed — vehicle imports and CRM handoff vehicle statement uses agreement terms and actual receipts in the deal currency
- passed — vehicle imports and CRM handoff retrying a completed CRM conversion reuses the customer without adding activity
- passed — optional invoice dimensions allows omitted or partial dimensions while validating supplied IDs
- passed — CRM enquiry to quotation configured tenant without resolvable dimensions is rejected before an insert
- passed — CRM enquiry to quotation legacy tenants with no configured dimensions keep nullable values
- passed — CRM enquiry to quotation product and location dimensions are persisted and sent to the approval gate
- passed — deferred approval execution quotation creation keeps the captured analytical dimensions
- passed — deferred approval execution sales order creation persists the dimensions carried in its payload

## server/__tests__/customer-flow-tenant.test.ts

- passed — company resolution an explicitly named company is used only when the user belongs to it
- passed — company resolution a single membership is inferred, multiple memberships are not guessed
- passed — company resolution an API key cannot be redirected to another tenant
- passed — delivery invoice drafts uses dispatched quantities and creates a draft without posting or changing the order
- passed — delivery invoice drafts returns the linked invoice on retry and refuses an order without a dispatch
- passed — delivery invoice drafts a second delivery creates its own draft and records its exact pick line
- passed — quotation conversion a draft-like quotation cannot be converted on either mount
- passed — quotation conversion a foreign quotation id is not found and the quote lookup is company-scoped
- passed — quotation conversion quote-to-order conversion waits for the sales-order approval policy
- passed — quotation conversion an approved quotation converts using the verified company
- passed — sales order dimension capture a configured tenant with no resolvable dimensions is refused with 400 before any write
- passed — sales order dimension capture legacy tenants with no configured dimensions still capture nulls
- passed — sales order dimension capture product and location fallbacks reach both the stored order and approval payload
- passed — fulfilment approval gate pending and rejected orders cannot be picked, confirmed, dispatched or invoiced
- passed — fulfilment approval gate legacy and approved orders are not blocked
- passed — fulfilment approval gate pick list writes are constrained through their company-owned parent
- passed — sales order reads, patches and approvals an arbitrary companyId is refused on the list endpoint
- passed — sales order reads, patches and approvals a patch cannot overwrite approvalStatus and is company-scoped
- passed — sales order reads, patches and approvals approval requires permission, a different reviewer and a scoped update
- passed — proof of delivery capture dispatch persists the saved POD reference and attachment URL
- passed — proof of delivery capture blank POD values become null and legacy dispatches still succeed
- passed — proof of delivery capture a non-http(s) attachment URL is refused before any dispatch write
- passed — pick list overview the overview is tenant-scoped and includes line totals
- passed — pick list overview an arbitrary companyId is refused on the overview endpoint

## server/__tests__/invoice-from-sales-order-approval.test.ts

- passed — invoicing from a dispatched sales order an approval-required result is 202 and performs no invoice, GL or stock write
- passed — invoicing from a dispatched sales order a direct posting tags every GL line with the sales order department
- passed — invoicing from a dispatched sales order the fulfilment check still runs before the approval gate

## server/__tests__/invoice-lifecycle.test.ts

- passed — invoice correction lifecycle allows a draft CreditNote with the default fiscalization preference to be issued
- passed — invoice correction lifecycle allows a draft DebitNote with the default fiscalization preference to be issued
- passed — invoice correction lifecycle protects legacy FDMS records marked fiscalized
- passed — invoice correction lifecycle issued invoices are correctable until fiscal or ledger evidence exists
- passed — invoice correction lifecycle successful fiscalization is detected on issued invoices
- passed — invoice correction lifecycle empty fiscal fields from a failed attempt are not treated as evidence
- passed — invoice correction lifecycle ledger posting evidence is detected

## server/__tests__/pos-shift-scope.test.ts

- passed — closing a shift writes one tenant's row the update is filtered on the company the caller is acting for
- passed — closing a shift writes one tenant's row a shift belonging to another company is not returned, so the caller gets nothing to echo
- passed — drawer activity is only visible to the company that owns the shift payouts are read through the shift with its company attached
- passed — drawer activity is only visible to the company that owns the shift a payout against another company's shift is refused before anything is written
- passed — drawer activity is only visible to the company that owns the shift a payout on the caller's own shift still records the expense
- passed — the company a shift route acts for a company named by the caller is used when they belong to it
- passed — the company a shift route acts for naming someone else's company earns nothing, not even a lookup of their shift
- passed — the company a shift route acts for the web client's X-Company-ID header is honoured
- passed — the company a shift route acts for an API key cannot be pointed at a company other than its own
- passed — the company a shift route acts for with nothing named, one owned shift decides the company
- passed — the company a shift route acts for with nothing named and two of the caller's companies holding that id, it is refused
- passed — the company a shift route acts for an unauthenticated caller has no company
- passed — the company used by routes without a resource id a named company is only accepted when the caller belongs to it
- passed — the company used by routes without a resource id the web client's header and the session default are both honoured
- passed — the company used by routes without a resource id an API key cannot be redirected to another tenant
- passed — the company used by routes without a resource id with no company named, a single membership decides the tenant

## server/__tests__/procurement-approval.test.ts

- passed — purchase order approval amount exclusive tax counts towards the threshold even when omitted from the submitted line
- passed — purchase order approval amount inclusive prices do not have tax added twice and stored tax amounts count for legacy exclusive lines
- passed — purchase requisition approval registration the approval type is fully wired into the central framework
- passed — purchase requisition approval registration stored policies without requisition normalize to a SoD-safe default
- passed — purchase requisition approval registration operational roles can raise or approve requisitions, but not both by default

## server/__tests__/product-scope.test.ts

- passed — resolveProductScope defaults to the full platform when unset
- passed — resolveProductScope recognises hr in any case or with stray whitespace
- passed — resolveProductScope an unrecognised value never narrows the surface
- passed — isHrSurfacePath serves the HR screens
- passed — isHrSurfacePath keeps the plumbing a signed-in customer needs
- passed — isHrSurfacePath denies every other module by default
- passed — isHrSurfacePath ignores query strings and fragments
- passed — isHrSurfacePath normalises trailing slashes
- passed — isHrSurfacePath does not treat a sibling prefix as in-scope
- passed — isHrSurfacePath the HR home path is itself reachable

## server/__tests__/production-costing.test.ts

- passed — buildCostSummary returns zeros for an empty run
- passed — buildCostSummary computes totals and variance percentages
- passed — buildCostSummary handles string-number edge cases gracefully
- passed — snapshotPlannedCosts returns zeros when BOM is missing
- passed — snapshotPlannedCosts calculates material cost from standard costs, qty and scrap
- passed — snapshotPlannedCosts calculates labor and overhead from routing operations
- passed — accumulateMaterialCost sums issues and subtracts returns
- passed — accumulateMaterialCost returns 0 with no issues
- passed — accumulateLaborCost sums labor and overhead from time confirmations
- passed — calculateVariances variance = actual - planned, expenses folded into overhead
- passed — calculateVariances returns zeros for a missing run

## server/__tests__/quotation-security.test.ts

- passed — quotation capture a product from another tenant is refused before any insert
- passed — quotation capture client totals and tax rates are replaced by company-owned values
- passed — approved quotations are immutable a commercial edit is refused inside the storage transaction
- passed — approved quotations are immutable an explicit revision saves changes and returns an unconverted quotation to draft
- passed — approved quotations are immutable a quotation linked to a sales order cannot be reopened

## server/__tests__/report-dates.test.ts

- passed — parseReportRange defaults to the current calendar month
- passed — parseReportRange defaults to the current year when asked
- passed — parseReportRange defaults to all time when asked
- passed — parseReportRange makes a supplied end date cover the whole day
- passed — parseReportRange rejects an unparseable bound instead of querying with Invalid Date
- passed — parseReportRange rejects an inverted range
- passed — parseReportRange requires both bounds in required mode
- passed — parseReportRange reads alternate query keys
- passed — parseReportRange treats a blank parameter as absent
- passed — parseOptionalRange leaves absent bounds undefined so statements stay unbounded
- passed — parseOptionalRange still validates and closes the supplied end day
- passed — parseAsOfDate falls back to now and rejects garbage

## server/__tests__/report-routes.test.ts

- passed — Property 6: Server authorization report endpoints return 403 for companyId not owned by the user
- passed — Property 6: Server authorization report endpoints return 200 for owned companyId
- passed — Property 6: Server authorization superAdmin bypasses ownership check
- passed — Property 7: Server date range filtering all returned records fall within the requested date range
- passed — Property 7: Server date range filtering returns 400 for invalid date format
- passed — Property 8: Monetary amount format all monetary fields match \d+\.\d{2} pattern for any generated dataset
- passed — Property 8: Monetary amount format monetary pattern rejects values without two decimal places

## server/__tests__/settings-consistency.test.ts

- passed — workspace and module settings module visibility does not decide the workspace
- passed — workspace and module settings explicit module off wins even in its native workspace
- passed — workspace and module settings legacy bus flag keeps the bus workspace until App Mode clears it
- passed — role and approval defaults roles with granular settings permissions can reach settings
- passed — role and approval defaults commission direct action still requires approve permission
- passed — role and approval defaults every approval type starts disabled
- passed — tax bracket rates legacy fraction rows display as percentages

## server/__tests__/settlement-fx.test.ts

- passed — realized settlement differences receipts release each document at its own rate and advances at today's rate
- passed — realized settlement differences supplier payments reverse the FX direction
- passed — realized settlement differences partial allocations clear the entire original balance including the rounding cent
- passed — realized settlement differences base receipts and on-account payments need no FX entry
- passed — realized settlement differences rejects invalid rate 0
- passed — realized settlement differences rejects invalid rate -1
- passed — realized settlement differences rejects invalid rate Infinity
- passed — realized settlement differences rejects invalid rate NaN
- passed — realized settlement differences rejects invalid rate 1e-7
- passed — realized settlement differences rejects invalid rate null
- passed — realized settlement differences rejects rates on base money, missing historical rates and excess allocations
- passed — foreign tax and sales lines round to the same base total as the invoice

## server/__tests__/settlement.test.ts

- passed — settlement amounts rejects null
- passed — settlement amounts rejects true
- passed — settlement amounts rejects undefined
- passed — settlement amounts rejects null
- passed — settlement amounts rejects null
- passed — settlement amounts rejects "1e3"
- passed — settlement amounts rejects ""
- passed — settlement amounts rejects -1
- passed — settlement amounts rejects 0.001
- passed — settlement amounts rejects "4.555"
- passed — settlement amounts accepts 0
- passed — settlement amounts accepts "0.10"
- passed — settlement amounts accepts 0.29
- passed — settlement amounts accepts "100.00"
- passed — settlement amounts accepts "24.0000"
- passed — allocation checks against the locked document allows the last cent and refuses the next
- passed — allocation checks against the locked document rechecks a supplier bill after intervening payments
- passed — allocation checks against the locked document blocks paid
- passed — allocation checks against the locked document blocks CANCELLED
- passed — allocation checks against the locked document blocks voided
- passed — allocation checks against the locked document blocks draft
- passed — allocation checks against the locked document blocks quote
- passed — allocation checks against the locked document blocks pending_approval
- passed — allocation checks against the locked document refuses credit notes, zero and fractional cents
- passed — separates currency totals and averages and preserves cents

## server/__tests__/sop-routes.test.ts

- passed — the library list carries the counts, the reader's own signature and the tab totals
- passed — the library list a requester without payroll.write is only shown the versions people signed
- passed — the answer key waits for the signature an unsigned reader gets the questions without correctIndex or explanation
- passed — the answer key waits for the signature a payroll writer gets the full rows, because they set the marking
- passed — the answer key waits for the signature a reader who has signed can see what they got wrong
- passed — publish refuses an unfinished version, by name empty body
- passed — publish refuses an unfinished version, by name no readers
- passed — publish refuses an unfinished version, by name an exam with no questions
- passed — publish refuses an unfinished version, by name several missing pieces are all named at once
- passed — publish refuses an unfinished version, by name publishing from a draft is an approval decision, not a clerical one
- passed — publish refuses an unfinished version, by name a complete draft publishes and retires the version it replaces
- passed — a published version is immutable editing it is refused, and nothing is written
- passed — a published version is immutable so is adding a question to it
- passed — a published version is immutable and so is changing who was asked to sign it
- passed — a published version is immutable only a draft can be deleted
- passed — signing means typing your own name a signature that is not the account holder's name is refused
- passed — signing means typing your own name the name on the account still matches when it is only cased differently
- passed — signing means typing your own name someone who is not on the reader list cannot sign, whoever they name
- passed — signing means typing your own name a draft or a retired version is not open for signatures
- passed — the exam is the signature's price below the pass mark nothing is recorded and the score comes back
- passed — the exam is the signature's price an unanswered question is refused before any marking
- passed — the exam is the signature's price at the pass mark the signature is recorded with the score
- passed — one signature per person per version a second signature on the same version is a 409 the client can show
- passed — one signature per person per version and the common case is caught on the read, before an insert is even tried
- passed — another company's document does not exist here not on the edit path
- passed — another company's document does not exist here not on the read path, and a draft is invisible to a reader
- passed — another company's document does not exist here not on the child rows either: a question of another document cannot be deleted
- passed — another company's document does not exist here and the coverage sheet is a management view
- passed — drafting a version a code already at version 1 is refused with the code and version named
- passed — drafting a version a department from another company is refused before the insert
- passed — drafting a version a signature window of more than a year is rejected
- passed — drafting a version an exam question with one option is not a question
- passed — drafting a version and a correctIndex outside the option list is refused
- passed — drafting a version a reader who is not a user of this company names the offenders
- passed — drafting a version an empty reader list saves, but publish refuses it
- passed — drafting a version a reissue is a new draft at the next version, with the questions copied forward
- passed — drafting a version a second draft of a code that is already being drafted is refused
- passed — a reader with no payroll permissions still sees the versions waiting on their signature
- passed — a reader with no payroll permissions still opens the version they were named on, without the answer key
- passed — a reader with no payroll permissions is refused the library, where drafts and who-has-not-signed live
- passed — a reader with no payroll permissions and an account that is not in this company is turned away before a read

## server/__tests__/staff-number.test.ts

- passed — staff numbers normalises for comparisons and ZIMRA-facing output
- passed — staff numbers accepts the shared 2-30 character format only
- passed — staff numbers generated numbers stay valid even with legacy prefixes

## server/__tests__/stock-take-scope.test.ts

- passed — stock take completion an id owned by another company cannot be completed
- passed — stock take completion the completion write is scoped and draft-only
- passed — stock take completion completion lines are restricted to the company's products
- passed — stock take reads getStockTake scopes both the header and its products

## server/__tests__/three-way-enforcement.test.ts

- passed — assertReceiptWithinPurchaseOrder allows a receipt inside the remaining ordered quantity
- passed — assertReceiptWithinPurchaseOrder blocks over-receipt
- passed — assertReceiptWithinPurchaseOrder blocks lines that are not on the purchase order
- passed — assertReceiptWithinPurchaseOrder aggregates duplicate purchase order lines when checking capacity
- passed — assertNoOpenReceivingDocument blocks a second open GDN for the same purchase order
- passed — assertNewSupplierInvoiceNumber blocks a duplicate active invoice number
- passed — assertNewSupplierInvoiceNumber does not block credit notes
- passed — assertPurchaseOrderEditable blocks PO edits once a receiving document exists
- passed — findReceivingDocumentByReference matches a confirmed GRV number with different case and whitespace
- passed — findReceivingDocumentByReference matches the displayed GDN number
- passed — findReceivingDocumentByReference matches a numeric receiving document id
- passed — findReceivingDocumentByReference returns null for an unknown reference

## server/__tests__/three-way-match.test.ts

- passed — purchaseOrderGrossTotal derives the authorised amount from lines, not a missing total column
- passed — purchaseOrderGrossTotal adds line VAT when the order is tax exclusive
- passed — purchaseOrderGrossTotal does not double-count VAT on a tax inclusive order
- passed — purchaseOrderGrossTotal a 15% VAT bill on an exclusive order stays inside the 5% tolerance
- passed — purchaseOrderGrossTotal an order with no lines authorises nothing
- passed — threeWayMatchStatus waits for a bill rather than matching against nothing
- passed — threeWayMatchStatus matches PO, GRV and bill when all three agree
- passed — threeWayMatchStatus ignores the rounding drift from a 2dp unit price by using the stored line total
- passed — threeWayMatchStatus reports a quantity mismatch before a price variance
- passed — threeWayMatchStatus reports a price variance when quantities agree but the bill costs more
- passed — threeWayMatchStatus matches on quantity and value alone for a GRV with no purchase order
- passed — threeWayMatchStatus treats an empty bill as a mismatch rather than a match against a zero total
- passed — evaluateThreeWayMatch detects offsetting line price errors that a totals-only check would miss
- passed — evaluateThreeWayMatch accepts a short receipt when the bill matches what was received
- passed — evaluateThreeWayMatch rejects over-receipt and a bill for more than was received
- passed — evaluateThreeWayMatch normalises tax-inclusive bills against tax-exclusive PO and GRV lines

## server/__tests__/vehicle-payment-plan.test.ts

- passed — vehicle payment plan keeps the deposit separate and clamps instalments to the end of shorter months
- passed — vehicle payment plan shows fixed interest and admin fee separately from the deposit
- passed — vehicle payment plan retains flat and reducing-balance interest calculations
- passed — vehicle payment plan puts any rounding remainder on the final instalment

## server/tests/lekuka-taxes.test.ts

- passed — LEKUKA CSR common name (RSL spec) CN is RSL-<serial>-<zero-padded-10-digit-deviceId>
- passed — LEKUKA CSR common name (RSL spec) CN without serial falls back to RSL-<paddedId>
- passed — LEKUKA tax preflight (fail locally, never at the gateway) passes for mapped, valid taxes
- passed — LEKUKA tax preflight (fail locally, never at the gateway) rejects unmapped product tax
- passed — LEKUKA tax preflight (fail locally, never at the gateway) rejects expired gateway tax
- passed — LEKUKA tax preflight (fail locally, never at the gateway) rejects not-yet-valid gateway tax
- passed — LEKUKA tax preflight (fail locally, never at the gateway) rejects WithholdingTax as a line main tax
- passed — LEKUKA tax preflight (fail locally, never at the gateway) rejects unmapped levy and fixed levy without quantity
- passed — LEKUKA receipt tax table (spec objects) Exempt lines carry no rate and zero tax
- passed — LEKUKA receipt tax table (spec objects) PerReceipt vs PerReceiptLine rounding differ on fractional lines
- passed — LEKUKA receipt tax table (spec objects) ReceiptTax groups by taxID + taxCode

## server/tests/lekuka.test.ts

- passed — LEKUKA receipt preparation builds the v1.11 device-signature input in its documented order
- passed — LEKUKA receipt preparation includes a percentage levy in both line data and aggregated receipt taxes
- passed — LEKUKA receipt preparation adds a fixed levy to an exclusive receipt total
- passed — LEKUKA receipt preparation rejects a fixed levy without its required appliedForQuantity

## server/tests/zimra-compliance.test.ts

- passed — ZIMRA Compliance a product-less discount is prepared as a valid FDMS discount line
- passed — ZIMRA Compliance signature hash matches the ZIMRA FDMS Specification example (Device 321, Day 84)
- passed — ZIMRA Compliance tax percentages are formatted as strings with 2 decimals
- passed — ZIMRA Compliance CreditNote amounts result in negative counter updates

## lib/__tests__/company-auth.test.ts

- passed — company auth hardening allows API key access only on approved integration paths
- passed — company auth hardening rejects API key requests that target another company id in the path
- passed — company auth hardening attaches company context for allowed API key routes
- passed — company auth hardening allows the /api/fiscal alias, which resolves the tenant from the key
- passed — company auth hardening company id 0 in the path is not a tenant, so the key's company is used
- passed — company auth hardening rejects authenticated users without company membership on company-scoped routes
- passed — company auth hardening owner-protected routes still allow legacy company admins
- passed — company auth hardening rejects non-canonical company id path segments such as +8 or %38 instead of failing open
- passed — company auth hardening attachApiKeyContext preserves an existing authenticated user

## lib/__tests__/currency.test.ts

- passed — isLotiCompany recognises a Lesotho tenant from any of its three columns
- passed — isLotiCompany a RSL tenant books in loti even while its currency column is still the USD default
- passed — isLotiFiscalAccount the gateway identity decides loti, never the currency column
- passed — currencySign the loti is written M and an unknown code keeps its ISO label
- passed — currencySign formatMoney groups and always shows two decimals
- passed — currencySign currencyLabel keeps the ISO code where a screen prints code + amount
- passed — formatCurrencyAmount keeps the existing code-prefixed shape for USD and ZiG
- passed — formatCurrencyAmount switches to the sign for the loti
- passed — formatCurrencyAmount an amount that Intl cannot format falls back to the sign rather than throwing
- passed — defaultCurrencySeeds a Lesotho tenant seeds loti alone, as the base
- passed — defaultCurrencySeeds a Zimbabwe tenant keeps the USD base with ZiG alongside
- passed — canonicalCurrency and isSupportedCurrency the ZiG aliases collapse onto the one code the app books
- passed — canonicalCurrency and isSupportedCurrency only codes the app can print are billable

## lib/__tests__/fiscal-provider.test.ts

- passed — provider detection the company's own provider decides outside a Lesotho-scoped deployment
- passed — provider detection a Lesotho-scoped deployment routes every company to RSL
- passed — certificateThumbprint is the uppercase SHA-1 of the certificate DER, as the gateway expects
- passed — certificateThumbprint unparseable or absent certificates yield no thumbprint
- passed — certificateExpiry reads the certificate expiry as an ISO timestamp
- passed — certificateExpiry unparseable or absent certificates yield no expiry
- passed — confirmCompanyCertificate a single-step gateway has nothing to confirm
- passed — confirmCompanyCertificate renewal confirms the certificate that was just issued, not the previous one

## lib/__tests__/fiscal-signatures.test.ts

- passed — fiscal signature canonicalization matches the FDMS fiscal invoice example with tax codes and previous hash
- passed — fiscal signature canonicalization matches the FDMS fiscal invoice example without tax codes
- passed — fiscal signature canonicalization formats exempt and non-exempt tax percentages exactly as FDMS expects
- passed — fiscal signature canonicalization uses deterministic tax ordering and changes the signature input when a signed field changes
- passed — fiscal signature canonicalization builds fiscal day signatures with stable documented ordering and formatting
- passed — fiscal signature canonicalization normalizes fiscal day counters into a stable order

## lib/__tests__/fiscal-state.test.ts

- passed — fiscal state ownership keeps company state authoritative when a branch does not have full fiscal credentials
- passed — fiscal state ownership switches ownership to the branch when it has its own FDMS device and keys

## lib/__tests__/guard-middleware.test.ts

- passed — guardMiddleware answers 500 instead of hanging when an async guard rejects
- passed — guardMiddleware still settles for a caller that awaits it
- passed — guardMiddleware lets a synchronous throw reach the same handler
- passed — guardMiddleware passes a guard that succeeds straight through
- passed — guardMiddleware does not write over a response already sent

## lib/__tests__/social-inbound.test.ts

- passed — Meta webhook signature accepts both hub signature versions
- passed — Meta webhook signature rejects a payload edited in flight
- passed — Meta webhook signature rejects the wrong secret, a missing header and a malformed header
- passed — Meta webhook signature fails closed when no app secret is on file
- passed — Meta webhook signature verifies against the raw body even when Express already parsed it
- passed — TikTok webhook signature accepts a fresh timestamp + nonce + body envelope
- passed — TikTok webhook signature rejects a delivery replayed outside the freshness window
- passed — TikTok webhook signature rejects a missing timestamp or nonce
- passed — Meta leadgen notification pulls the ids a lead row is keyed on
- passed — Meta leadgen notification ignores changes that are not leadgen and leads with no id
- passed — Meta leadgen notification tolerates a payload with no entry array
- passed — Meta leadgen notification fills contact details from the Graph API answer set
- passed — Meta leadgen notification keeps the notification values when the API returns nothing useful
- passed — comment webhooks reads a Facebook page comment
- passed — comment webhooks skips reactions and posts that are not comments
- passed — comment webhooks reads an Instagram comment from its own envelope
- passed — TikTok lead events reads a delivery with the answers inline
- passed — TikTok lead events falls back to the bare id when the app has no answer access
- passed — TikTok lead events treats a single-message payload as one lead
- passed — capture attribution text names the campaign for a lead form
- passed — capture attribution text links a comment back to the post
- passed — capture attribution text only accepts the three platforms

## lib/__tests__/zoho-books.test.ts

- passed — mapZohoInvoiceToFiscalizePayload maps lines, scales to sub_total, applies prefix and buyer tax ids
- passed — mapZohoInvoiceToFiscalizePayload treats exempt tax names and defaults unknown currencies
- passed — mapZohoInvoiceToFiscalizePayload keeps the invoice's own currency, aliases ZiG and falls back on the company
- passed — mapZohoInvoiceToFiscalizePayload backs tax out of tax-inclusive rates
- passed — buildCustomFieldWriteback matches fields by label and reports missing labels
- passed — invoice QR tokens signs and verifies per company + invoice
- passed — invoice QR tokens builds an encoded public URL

## src/lib/api.test.ts

- passed — preserves company and branch on a forbidden ZIMRA sample-documents action
- passed — preserves company and branch on a forbidden ZIMRA sample-script action
- passed — preserves company and branch on a forbidden ZIMRA config/reset action
- passed — clears the selection when access to the selected company is denied

## src/lib/product-landing.test.ts

- passed — product landing selection selects each product using its exact hostname
- passed — product landing selection preserves the existing landing on fiscalstack.co.zw
- passed — product landing selection preserves the existing landing on www.fiscalstack.co.zw
- passed — product landing selection preserves the existing landing on fiscalzone.co.zw
- passed — product landing selection preserves the existing landing on fiscalstack.co.ls
- passed — product landing selection preserves the existing landing on payroll.fiscalstack.co.zw.example.com
- passed — product landing selection preserves the existing landing on demo.fiscalstack.co.zw
- passed — product landing selection preserves the existing landing on localhost

## src/lib/session.test.ts

- passed — concurrent requests renew once before sending
- passed — server outage preserves renewal credentials
- passed — a late rejection cannot erase a newer session
- passed — logout wins over a pending renewal
- passed — a revoked session is cleared
- passed — offline sign-out clears the session without a network call

## src/lib/vehicle-schedule.test.ts

- passed — vehicle schedule balances shows how much of an instalment the customer has covered
- passed — vehicle schedule balances labels 2026-11-24 with 100 remaining as overdue
- passed — vehicle schedule balances labels 2026-11-25 with 100 remaining as due
- passed — vehicle schedule balances labels 2026-11-26 with 100 remaining as upcoming
- passed — vehicle schedule balances labels 2026-11-24 with 0 remaining as paid
- passed — customer deal preview includes overdue and today's unpaid amounts, with the next future payment shown separately
- passed — customer deal preview applies existing receipts to a draft schedule in due order

## v1/__tests__/customers.test.ts

- passed — Customers Router — Property 3: companyId always comes from API key POST / always uses req.company.id ignoring body.companyId
- passed — Customers Router — Property 4: Cross-company access returns 404 GET /:id returns 404 when customer belongs to a different company
- passed — Customers Router — Property 4: Cross-company access returns 404 PUT /:id returns 404 when customer belongs to a different company

## v1/__tests__/fiscal-device-ops.test.ts

- passed — POST /api/v1/fiscal/ping a LEKUKA company pings the RSL gateway
- passed — POST /api/v1/fiscal/ping an unregistered company is a 400, not a 500
- passed — POST /api/v1/fiscal/open-day a LEKUKA company opens the day on RSL and takes its day number
- passed — POST /api/v1/fiscal/open-day an already-open RSL day is reported, not opened twice
- passed — POST /api/v1/fiscal/open-day a ZIMRA company still uses the FDMS gateway
- passed — POST /api/v1/fiscal/open-day provider rejection keeps its status code
- passed — POST /api/v1/fiscal/close-day a LEKUKA company closes on RSL with counters from stored receipts
- passed — POST /api/v1/fiscal/close-day a rejected RSL closure leaves the day open for retry
- passed — POST /api/v1/fiscal/close-day no open day is a 400 and never marks the day as close-failed
- passed — POST /api/v1/fiscal/certificate/issue a LEKUKA company renews on RSL and stores the new pair without returning it
- passed — POST /api/v1/fiscal/certificate/issue a supplied CSR keeps the private key client-side
- passed — POST /api/v1/fiscal/certificate/issue a ZIMRA company renews on FDMS, and a caller CSR is refused
- passed — POST /api/v1/fiscal/certificate/issue renewal needs a device: the CSR is built from the real serial so the CN matches
- passed — POST /api/v1/fiscal/certificate/confirm a ZIMRA company is told there is nothing to confirm
- passed — POST /api/v1/fiscal/certificate/confirm a LEKUKA company confirms, and an unparseable certificate falls back to the pending one
- passed — uniform /api/v1 gateway passthrough transact re-dispatches to the company scoped by the API key
- passed — uniform /api/v1 gateway passthrough a company id in the payload cannot steer the tenant
- passed — uniform /api/v1 gateway passthrough the router's own endpoints are not intercepted

## v1/__tests__/fiscal-reads.test.ts

- passed — GET /api/v1/fiscal/status ZIMRA company reads from the FDMS gateway and is labelled ZIMRA
- passed — GET /api/v1/fiscal/status LEKUKA company reads from the RSL gateway and is labelled LEKUKA
- passed — GET /api/v1/fiscal/status is read-only — no local counter writes
- passed — GET /api/v1/fiscal/status unregistered company gets 400 and no gateway call
- passed — GET /api/v1/fiscal/status registered device without credentials is a 400, not a transport failure
- passed — GET /api/v1/fiscal/status server-certificate is public — missing device credentials still answer
- passed — GET /api/v1/fiscal/status provider rejection keeps the gateway status code
- passed — GET /api/v1/fiscal/config passes certificateValidTill through
- passed — GET /api/v1/fiscal/config LEKUKA company uses its own gateway
- passed — GET /api/v1/fiscal/server-certificate forwards the thumbprint to the ZIMRA gateway
- passed — GET /api/v1/fiscal/server-certificate LEKUKA server certificate needs no device key pair

## v1/__tests__/fiscalize.test.ts

- passed — Pass-Through Handler — Property 3: companyId always comes from API key, never from request body storage.createInvoice is always called with companyId from req.company.id, not from request body
- passed — Pass-Through Handler — Property 3: companyId always comes from API key, never from request body createInvoice companyId matches req.company.id even when body has same companyId
- passed — Pass-Through Handler — Property 3: companyId always comes from API key, never from request body createInvoice companyId matches req.company.id when body has no companyId
- passed — Pass-Through Handler — Property 5: Invoice total arithmetic is always correct subtotal, taxAmount, and total passed to createInvoice always match the formula
- passed — Pass-Through Handler — Property 5: Invoice total arithmetic is always correct single item: lineTotal, subtotal, taxAmount, total are computed correctly
- passed — Pass-Through Handler — Property 5: Invoice total arithmetic is always correct multiple items with mixed tax rates: totals are computed correctly
- passed — Pass-Through Handler — Property 6: Item defaults are applied when optional fields are omitted items without taxRate use company.defaultTaxRate; fallback to 15.5.5 when company has no default
- passed — Pass-Through Handler — Property 6: Item defaults are applied when optional fields are omitted items without taxRate fall back to 15.5% when company has no defaultTaxRate
- passed — Pass-Through Handler — Property 6: Item defaults are applied when optional fields are omitted items without hsCode succeed regardless of company defaultHsCode (falls back to 04021099)
- passed — Pass-Through Handler — Property 6: Item defaults are applied when optional fields are omitted item with explicit taxType (ZERO_RATED) uses 0%, not company default
- passed — Pass-Through Handler — Property 6: Item defaults are applied when optional fields are omitted item without taxRate uses company defaultTaxRate of 20%
- passed — Pass-Through Handler — Property 6: Item defaults are applied when optional fields are omitted item without taxRate and no company default uses 15.5%
- passed — Pass-Through Handler — Property 7: Buyer info stored inline on invoice buyer name, vatNumber, and TIN are stored on the invoice record (buyerName, buyerVat, buyerTin)
- passed — Pass-Through Handler — Property 7: Buyer info stored inline on invoice invoice is not linked to a pre-existing customer record (no getCustomer call)
- passed — Pass-Through Handler — Property 7: Buyer info stored inline on invoice buyer with name, vatNumber, and tin are all stored on the invoice
- passed — Pass-Through Handler — Property 7: Buyer info stored inline on invoice buyer with only name stores customerName on the invoice
- passed — Pass-Through Handler — Property 12: Fiscalization failure returns 422 with FISCALIZATION_FAILED any processInvoiceFiscalization error yields 422 FISCALIZATION_FAILED with original message
- passed — Pass-Through Handler — buyer tax identifiers pass through unformatted accepts a Lesotho-shaped TIN and 8-digit VAT number, stored verbatim
- passed — Pass-Through Handler — buyer tax identifiers pass through unformatted accepts a ZIMRA-shaped TIN and VAT number
- passed — Pass-Through Handler — buyer tax identifiers pass through unformatted null buyer identifiers, contacts and address parts are accepted, not a 400
- passed — Pass-Through Handler — buyer tax identifiers pass through unformatted rejects a blank-looking identifier and a wrongly-shaped currency with 400
- passed — Pass-Through Handler — currency defaults to the company profile omitted currency uses the company currency on the invoice and the receipt
- passed — Pass-Through Handler — currency defaults to the company profile explicit currency wins and is normalised to upper case
- passed — Pass-Through Handler — currency defaults to the company profile company with no usable currency on file still fiscalizes (USD fallback)
- passed — Pass-Through Handler — currency defaults to the company profile a company currency with stray spaces or lower case is normalised
- passed — Pass-Through Handler — currency defaults to the company profile a Lesotho tenant still holding the schema's USD default is issued in loti
- passed — Pass-Through Handler — currency defaults to the company profile a currency the tenant does not trade in is rejected before anything is stored
- passed — Pass-Through Handler — currency defaults to the company profile a second currency the tenant enabled is accepted
- passed — Pass-Through Handler — currency defaults to the company profile the ZWL alias is fiscalised under the code the tenant holds
- passed — Pass-Through Handler — currency defaults to the company profile a currency the tenant switched off still corrects documents already issued in it
- passed — Pass-Through Handler — currency defaults to the company profile loti is refused on an account that is not on the Lesotho gateway
- passed — Pass-Through Handler — currency defaults to the company profile a ZIMRA tenant whose own currency column says LSL is refused, not silently loti
- passed — Pass-Through Handler — currency defaults to the company profile an RSL tenant is fiscalised in loti without naming the currency
- passed — Pass-Through Handler — currency defaults to the company profile credit note in the company currency needs no explicit currency field
- passed — Pass-Through Handler — Lesotho lines name a product and a gateway tax each line is issued against an inline product and the goods VAT rate
- passed — Pass-Through Handler — Lesotho lines name a product and a gateway tax a stocked product keeps the gateway tax the tenant mapped to it
- passed — Pass-Through Handler — Lesotho lines name a product and a gateway tax a product with no gateway tax is mapped before the receipt is issued
- passed — Pass-Through Handler — Lesotho lines name a product and a gateway tax a second document for the same item reuses the product it created
- passed — Pass-Through Handler — Lesotho lines name a product and a gateway tax an account with no mapped gateway tax is refused before anything is stored
- passed — Pass-Through Handler — Lesotho lines name a product and a gateway tax a Zimbabwe document stores no product and no tax type
- passed — Pass-Through Handler — the caller's invoice number is the stored number a sent invoice number renames the stored document before it is fiscalised
- passed — Pass-Through Handler — the caller's invoice number is the stored number an omitted invoice number keeps the one storage issued
- passed — Pass-Through Handler — the caller's invoice number is the stored number a number already on file is refused before a document is written
- passed — Pass-Through Handler — the caller's invoice number is the stored number a document that cannot be renamed is retained, not deleted

## v1/__tests__/invoice-authority.test.ts

- passed — authoritative create gate an approval submission creates no invoice
- passed — authoritative create gate a second active invoice for the same sales order is refused with 409
- passed — authoritative create gate resolved department and cost centre are written to the invoice
- passed — authoritative create gate a company API key can issue an invoice without a user principal
- passed — authoritative create gate invoice issuance still requires an authenticated actor
- passed — invoice mutation guards only true drafts can be deleted
- passed — invoice mutation guards refuses to delete a draft with a posted journal or payment
- passed — retryable fiscalization a device failure leaves durable state and never deletes the invoice

## v1/__tests__/invoices.test.ts

- passed — Invoices Router — Property 3: companyId always comes from API key, never from request body storage.createInvoice is always called with companyId from req.company.id, not from request body
- passed — Invoices Router — Property 3: companyId always comes from API key, never from request body createInvoice companyId matches req.company.id even when body has same companyId
- passed — Invoices Router — Property 4: Cross-company resource access always returns 404 GET /:id returns 404 when invoice belongs to a different company
- passed — Invoices Router — Property 4: Cross-company resource access always returns 404 PUT /:id returns 404 when invoice belongs to a different company
- passed — Invoices Router — Property 4: Cross-company resource access always returns 404 DELETE /:id returns 404 when invoice belongs to a different company
- passed — Invoices Router — Property 4: Cross-company resource access always returns 404 POST /:id/fiscalize returns 404 when invoice belongs to a different company
- passed — Invoices Router — Property 4: Cross-company resource access always returns 404 GET /:id returns 404 when invoice does not exist
- passed — Invoices Router — Property 5: Invoice total arithmetic is always correct subtotal, taxAmount, and total passed to createInvoice always match the formula
- passed — Invoices Router — Property 5: Invoice total arithmetic is always correct single item: subtotal, taxAmount, total are computed correctly
- passed — Invoices Router — Property 5: Invoice total arithmetic is always correct multiple items with mixed tax rates: totals are computed correctly
- passed — Invoices Router — Property 10: productId causes tax and HS code to be pulled from product record taxRate in stored item always comes from product record when productId is provided
- passed — Invoices Router — Property 10: productId causes tax and HS code to be pulled from product record hsCode in stored item comes from product record when productId is provided
- passed — Invoices Router — Property 10: productId causes tax and HS code to be pulled from product record returns 400 when productId references a product not found
- passed — credit note issuance requires a reason (undefined)
- passed — credit note issuance requires a reason ("")
- passed — credit note issuance requires a reason (" \t\n ")
- passed — Invoices Router — Property 11: Re-fiscalizing an already-fiscalized invoice returns 409 POST /:id/fiscalize returns 409 ALREADY_FISCALIZED when invoice already has a fiscalCode
- passed — Invoices Router — Property 11: Re-fiscalizing an already-fiscalized invoice returns 409 processInvoiceFiscalization is never called when invoice is already fiscalized
- passed — Invoices Router — Property 11: Re-fiscalizing an already-fiscalized invoice returns 409 POST /:id/fiscalize proceeds normally for an issued invoice when fiscalCode is null
- passed — Invoices Router — Property 12: Fiscalization failure returns 422 with FISCALIZATION_FAILED any processInvoiceFiscalization error yields 422 FISCALIZATION_FAILED with original message
- passed — Invoices Router — Property 12: Fiscalization failure returns 422 with FISCALIZATION_FAILED fiscalization error message is preserved in the 422 response

## v1/__tests__/middleware.test.ts

- passed — resolveApiKey middleware — Property 1: Invalid API key always returns 401 missing X-API-Key header returns 401 with MISSING_API_KEY
- passed — resolveApiKey middleware — Property 1: Invalid API key always returns 401 any arbitrary X-API-Key string that storage cannot resolve returns 401 INVALID_API_KEY
- passed — resolveApiKey middleware — Property 1: Invalid API key always returns 401 valid API key (storage returns a company) calls next and does not return 401
- passed — resolveApiKey middleware — Property 2: Valid API key attaches company to request context for any valid API key, req.company equals the company returned by storage and next() is called

## v1/__tests__/products.test.ts

- passed — Products Router — Property 4: Cross-company access returns 404 PUT /:id returns 404 when product belongs to a different company

## v1/__tests__/zoho-idempotency.test.ts

- passed — Zoho fiscalization claim reserves a document before invoking fiscalization and rejects concurrent requests
- passed — Zoho fiscalization claim rejects a changed payload under the same invoice ID
- passed — Zoho fiscalization claim persists success before replaying the same receipt

## lib/__tests__/inventory-projections.test.ts

- passed — inventory reports keeps every report in the same navigation group on direct entry
- passed — inventory reports projects invoice sales across inclusive calendar days, excluding other movements
- passed — inventory reports does not invent demand when no sales exist and rejects inverted dates

## lib/__tests__/product-home-route.test.ts

- passed — product login destinations routes HR cashiers and bus-configured companies to HR
- passed — product login destinations routes bus cashiers to ticketing
- passed — product login destinations preserves existing main-platform destinations

## lib/__tests__/product-host-scope.test.ts

- passed — product subdomain isolation selects exact hosts and preserves full-platform and HR deployments
- passed — product subdomain isolation keeps module routes isolated, including deep links and trailing slashes
- passed — product subdomain isolation prevents settings from exposing other modules

## lib/__tests__/product-scope.test.ts

- passed — default build surface scope resolves to full when the flag is unset
- passed — default build surface nothing is hidden

## lib/__tests__/report-utils.test.ts

- passed — filterRecords every result contains the search term in at least one string field
- passed — filterRecords no non-matching record appears in the result
- passed — filterRecords empty search term returns all records
- passed — filterRecords with explicit fields, only those fields are searched
- passed — computeTotal sum equals arithmetic sum of the field across all records
- passed — computeTotal returns 0 for empty array
- passed — computeTotal ignores unparseable values
- passed — generateCsv CSV row count matches record count
- passed — generateCsv header row matches columns
- passed — generateCsv values with commas are quoted
- passed — generateCsv empty records produce only header
- passed — generateCsv { key, header } columns label the header but read the field
- passed — generateCsv missing fields export as empty cells
- passed — generateCsv quotes and newlines inside values are escaped
- passed — generateCsvFilename filename matches {report-name}-{yyyy-MM-dd}-{yyyy-MM-dd}.csv
- passed — generateCsvFilename specific date formatting
- passed — report headers separate currencies and aggregate cents
