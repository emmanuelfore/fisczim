# Valdo Investments | Live release and reconciliation

15 December 2026 | Company 166 | USD | All branches

## Production release

The expense and asset changes were built from the VPS source after the sales release and deployed to fiscalstack.co.zw. The previous application is dist.previous-valdo-20261215071506. Source backups and isolated database test scripts are in /root/valdo-release-qLXy/clean and its parent. The production source uses the payment mapping helper for POS bank detection. Retain the sales release changes when merging local work.

Paid expense creation and financial edits now use a validated settlement path. Only the internal paid-expense function can authorize a protected payment account. The original manual control guard remains. Unpaid expenses require a supplier bill. Other requires an explicit eligible account. No failed expense was replayed. No test expenses or assets remain in production. Confirm exchange rates before entering historical foreign expenses because the workflow uses the configured rate.

New fixed assets post gross cost against selected cash, bank or opening equity in one transaction, with tenant, classification, period and retry checks. The purchase date is the posting date. Existing supplier bills and financed purchases still need a separate linkage workflow. The December depreciation cutoff finding below remains open.

## Inventory posted directly in PostgreSQL

The owner approved the active product list and edited costs, using opening equity. Inactive items 30680 and 30735 account for USD 5,866 of the previous estimate. They were excluded. Twenty priced items are included. The 231 unpriced BOLTS_M10X150 are pending. [Item reconciliation](Valdo-inventory.csv) covers all 24 active or inactive items with stock or movement activity.

| Date | Journal | Debit | Credit | USD |
|---|---:|---|---|---:|
| 8 Dec | 71436 | 1300 Inventory, 20 item lines | 3105 Opening Balance Equity | 25,345.10 |
| 14 Dec | 71437 | 5001 Inventory Adjustments | 1300 Inventory | 28.00 |
| 14 Dec | 71438 | 5000 Cost of Sales, INV-009 | 1300 Inventory | 28.00 |

Closing inventory agrees to the application valuation at USD 25,289.10. The opening schedule restores the two wire units removed by movements 85863 and 85978. The three maintenance journals have no application user ID. Before-state exports and inventory.sql are in /root/valdo-release-qLXy/inventory. Corrections should use linked reversals. Do not rerun the opening import.

The product quantities were authoritative for this financial reconciliation. Warehouse records and original stock movements were preserved. Review physical quantities for 30491 and 30492 (production run 8), 30703, 30734, 30700 and 30496. The WAC report falls back to catalog costs on unpriced movements. Future edits may diverge from the posted ledger until durable cost layers and revaluation journals are implemented.

## Verification

All 55 targeted local tests passed. The deployed posting methods passed isolated PostgreSQL checks for cash expenses, asset acquisitions, retry rejection, invalid account rejection, unpaid expense rejection and protected manual journals. The public frontend bundle matched the deployed file. The service was online and required authentication. No signed-in interactive browser submission was performed.

Read-only checks used production trial balance and valuation methods with the deployed balance sheet calculation. Ten posted journals balanced individually. The balance sheet difference was zero on 8, 15 and 31 December. On 15 December cash of 36.00 plus inventory of 25,289.10 and fixed assets of 20,560.00 gives assets of 45,885.10. Opening equity of 45,905.10 less a net loss of 20.00 gives the same total. The 31 December calculation includes the previously scheduled 110.19 depreciation.

---

The following 14 December audit is retained as a historical record. The release and inventory results above supersede earlier pending items.

# Valdo Investments | Accounting audit and delivery plan

14 December 2026 | Live verification for Valdo Investments, company 166, USD. Findings below supersede the initial source review.

## Completed production correction

The owner confirmed opening cost at 8 December with no debt or earlier accumulated depreciation. A tenant-specific snapshot of the register, journals, ledger lines, accounts, periods and depreciation runs was saved in the root-only VPS directory /root/valdo-166-IC1gTe alongside post.sql. The live correction used a single serializable PostgreSQL transaction with tenant and baseline checks, database triggers and distinct posting keys. It bypassed application approval screens. No application user ID was assigned to these maintenance journals.

| Date | Journal | Debit | Credit | USD |
|---|---:|---|---|---:|
| Dec 8 | 71426 | 1502 Generator | 3105 Opening Balance Equity | 1,560.00 |
| Dec 8 | 71427 | 1502 Diamond Mesh Machine | 3105 Opening Balance Equity | 5,000.00 |
| Dec 8 | 71428 | 1502 Barbed Wire Machine | 3105 Opening Balance Equity | 7,000.00 |
| Dec 8 | 71429 | 1503 Pick-Up Truck | 3105 Opening Balance Equity | 7,000.00 |
| Dec 31 | 71430 | 1502 Machinery and Equipment | 1506 Accumulated Depreciation | 110.19 |

All four contra mappings now point to 1506. Original journal 71335 dated Dec 31 remains intact. The reclassification preserves the amount already calculated from the purchase date. Review that period against the Dec 8 cutover before the next run. The other three assets have no runs and the code defaults to purchase date. Add an explicit depreciation start date before running them. The register already reflects the future charge. At Dec 14 the ledger shows USD 20,560 PPE plus USD 36 cash. At Dec 31 existing entries yield USD 20,449.81 net PPE. These are ledger results before any further activity. No UI rendering was verified.

All seven posted journals balanced individually in base currency, including invoice 71367 for USD 36. Twelve VOID headers excluded. Balance, immutability and audit triggers enabled. No financial periods configured. 118 accounts, no parent links. Nonstandard normal balances reviewed include allowance, accumulated depreciation, treasury stock, sales and purchase offsets. No posted AR or AP balance, one paid invoice, one quote and no supplier bills. Historical aging still requires regression testing.

The deployed createFixedAsset writes only the register. Local acquisition changes await a coordinated client/server release. Production logs confirm HTTP 400 for Valdo expense requests and the 1000 control-account conflict. No expenses persisted. The POS helper issue applies to local source tests. The compiled live bundle differs from source, so avoid replacing it with an unverified build.

Inventory has 79 products, 76 tracked, 23 with positive quantity. 22 priced lines extend to USD 31,155.10 using current catalog costs. BOLTS_M10X150 has 231 units at zero. All 25 inventory movements have zero or absent unit cost, including 12 GRN receipts, nine manual stock-ins, two corrections, one damage and one invoice stock-out. No nonzero branch stock rows found. Reconcile the quantity source and reconstruct cost of sold/damaged goods before posting. No stock value was posted.

## Original source review and implementation plan

## Why the statement can balance and still be incomplete

The original createFixedAsset in server/storage.ts saved cost and net book value only. runDepreciation independently debits expense and credits accumulated depreciation. A missing acquisition removes both sides of an entry. A perfectly balanced trial balance can therefore contain negative net equipment. Example in base currency: equipment costing 10,000 with 600 depreciation should show cost 10,000, accumulated depreciation (600), carrying value 9,400. Repair only the missing gross cost and its verified offset if the 600 is correct.

The local change makes new registrations explicit paid purchases or verified opening balances. UI and API must deploy together. POST /api/accounting/fixed-assets now requires fundingId and a UUID requestId stable across retries. It writes the register and journal in one transaction using company base currency, purchase date, user and branch. Verify migration 0103 first. Existing supplier bills, unpaid purchases, financed assets, prior depreciation at migration, FX purchases and reclassifications require separate workflows. Do not re-enter them. Replace the current cash/bank name filter with company-approved funding account IDs before broader rollout.

## Source audit and priorities

| Area | What exists | Gap and action |
|---|---|---|
| Posting | server/storage.ts postToLedger validates amounts, tenant accounts, base totals and single-currency totals before writing. Period locks, drafts, approvals, posting keys and reversals exist. Migration 0103 defines deferred balance, immutability and audit triggers. | P0 Verify installed triggers, missing headers/lines, legacy zero base amounts, account ownership and retries. A line trigger alone cannot catch a header with no lines. Require a deferred header check and unique event keys across writers. |
| Chart | shared/schema.ts accounts has parent, type, subtype, category, normal balance, control and IFRS tags. Seeded 1000 cash, 1200 AR, 1300 inventory are current debit assets. 1500-1505 PPE are non-current debit assets. 1506 is a credit contra-asset. 2000 AP is a current credit liability. 5019 depreciation and 5100 operating expenses are debit expenses. | P0 Confirm actual company mappings. Reject cycles, cross-company parents, inactive targets and incompatible classifications. Separate summary-only accounts from posting accounts. Preserve signed contra balances. Review every override, including payment clearing and tax accounts. |
| Expense | server/routes.ts expense creation checks permissions, schema, period, dimensions and approval. storage.createExpense wraps insert and posting in a transaction. | P0 Reproduce with Valdo's redacted response. Default 5100/1000 conflicts with checkControlAccounts treating EXPENSE as manual and seeded 1000 as protected. Keep protection. Allow only validated server-selected settlement credits for paid expenses. Unpaid expenses go through supplier bills. Persist FX rate, segment and creator. Surface validation details in use-expenses.ts. Test direct, approved, edit, void and failed rollback. |
| Sales and receipts | Invoice, tax, credit notes, customer receipts and separate positive COGS posting paths exist. | P0 storage.ts uses isPosBankPayment without a definition/import. 13 routing tests failed. Restore via shared payment mapping. Reconcile split tenders and settlement clearing. Require distinct sale and cost keys because both use INVOICE and the same ID. Check positive sales skipped by validPostLines length guard. |
| Purchases | SupplierInvoice, SupplierPayment, credit/debit notes, FX differences, goods receipt and GRNI paths exist. | P1 Match receipt to bill to payment. Verify partial receipts, returns, tax, withholding and landed costs. Clear GRNI once. Never capitalize the receipt again on billing. |
| AR and AP | getARAgingReport and getAPAgingReport exist. | P1 Both exclude currently paid invoices even for historical cutoffs. Reconstruct signed invoices, credit notes, allocations, reversals and FX through cutoff. Reconcile open items to 1200/2000 or mapped controls. Separate deposits and unapplied cash. December invoice paid in January must remain open at December close. |
| Stock | updateProduct changes product fields. server/lib/inventory.ts supports moving average, GRV posting and stock movements. Invoice COGS only posts when positive. | P0 A price edit supplies no evidence of acquisition or quantity. Trace import, adjustments, counts, transfers, manufacturing, returns and stock sold at zero cost. Require valued opening movements or documented zero-cost exceptions. |
| Assets | Mapping fields, register, locked depreciation runs and net book value updates exist. | P0 Reconcile historical costs before next run. P1 add in-service date, bill/journal linkage, opening accumulated depreciation and disposal. Disposal route currently returns not implemented. |
| Reports | getLedgerEntries and getTrialBalance include posted and reversed originals. Trial balance UI groups by type and already links to ledger. Balance sheet derives from trial balance with special treatment of 3100. | P1 Preserve original plus dated reversal. Replace per-account queries with grouped SQL. Verify branch filter precedence, retained earnings roll-forward and fiscal-year boundaries. Replace hard-coded 3100 with role mapping. Consolidated group trial balance is unimplemented and distinct from account grouping. |

## Valdo recovery sequence

1. Confirm deployment, company ID, base currency, cutoff, branch and open periods. Take a recoverable snapshot. Run valdo-checks.sql via psql with the verified company_id. It checks current all-time balances, not historical cutoff balances. Zero journals checked is not a pass. Investigate every flagged ID including reversed originals. Compare active register totals to the corresponding GL codes, allowing for disposals and unrelated balances.
2. Match each asset to invoices, payments, opening schedules, manual and grouped journals, including differently coded costs. Link existing postings. Reclassify mis-expensed purchases against the original expense where appropriate. Never credit cash twice. Verify gross cost, available-for-use date, cumulative depreciation, currency and branch. Route locked dates to controller review. No silent date changes.
3. For verified missing paid purchases only, or verified opening cost where the purchase date is also the correct posting date, use scripts/valdo-assets.ts. Review JSON contains companyId, reviewerId and assets. Each row needs assetId, expectedCost as a two-decimal string, expectedAssetAccountId, fundingId, evidence reference and confirmedUnposted true. Run node --import tsx scripts/valdo-assets.ts review.json with DATABASE_URL configured. Preview first. Append --apply only for reviewed rows. An authorized reviewer with direct posting and fixed asset permissions is required. The script skips same-value debits and linked acquisitions. This can skip legitimate identical purchases and cannot detect every combined journal. Manually review skipped and grouped entries. Preview does not test period locks. Reconcile posted IDs after commit. Reverse errors through approved journals.
4. Rebuild owned stock from dated counts and receipts by SKU and warehouse. Exclude services, consignment and non-owned goods. Distinguish unknown from genuinely free items. Verify costs against source documents and apply the chosen cost formula consistently. Example with no prior value posted: 100 units at 5, 30 sold, no other movements. Recognize 500 at entry against the documented source and 150 of COGS against inventory. Closing inventory is 350. Post only differences after checking existing GL. Do not duplicate quantities or revise locked periods automatically. Review net realizable value.
5. Sign off when journal exceptions are resolved, trial balance nets to zero, assets equal liabilities plus equity, register agrees to cost and contra accounts, stock valuation equals inventory GL, open items agree to AR/AP and bank balances reconcile. A repeated recovery run must create zero additional entries. Retain before/after schedules and journal IDs.

## Architecture and delivery iterations

**Iteration 1 - posting reliability.** Keep postToLedger as the single writer. Define event rules by document type, lifecycle action and version. Derive trusted account roles server-side. Validate approval, period, dimensions, currency and tenant before commit. Persist source change, subledger movement, journal and linkage together. Key by company, source, ID, event, version and posting purpose. Reject conflicting payloads on retry. Corrections use linked reversal and replacement. Queue external notifications after commit.

**Iteration 2 - coverage and reconciliation.** Build an expected-event register and compare with actual postings in both directions. Track source ID, journal ID, event, status, amount, cutoff and exception owner. Cover POS, sales, receipts, refunds, bills, supplier payments, expenses, transfers, bank fees, opening balances, depreciation, disposal, stock losses, production, payroll, commissions, vehicle and bus workflows, taxes and FX. Existing specialized posting calls are evidence of partial coverage only. For each event test create, retry, approval, void, partial settlement, reversal, locked period and tenant isolation. Drafts, quotes, catalog edits and internal same-value warehouse moves should not create financial effects.

**Iteration 3 - reporting.** Use one authorized ledger query for trial balance, GL, profit and loss and statement of financial position. Carry company, as-of or range, timezone, branch, cost centre, currency and comparison period into every link and export. Roll direct balances plus descendants exactly once. Render statement > current/non-current > group > subgroup > account > dated ledger > journal > source and reversal. Show opening, period debits/credits, running and closing balance ordered by date, journal ID and ordinal. Add counterparty, reference, original currency and rate. Link inventory and PPE to reconciliation schedules. Preserve filters on return. Test parent equals children plus direct postings, exported totals match, and unauthorized users cannot drill across tenants.

**Iteration 4 - rollout.** Test in a restored staging copy, parallel-run one close, review discrepancies, pilot Valdo and enable per company. Block close on unexplained differences. Monitor missing and duplicate postings daily. Roll back code separately from financial corrections.

## Evidence and limits

Five new mocked acquisition tests passed, including one-cent rejection and locked periods. The tenant and payroll suites passed. Initial hardening suite had 13 failures relating to POS routing. The initial source review was followed by the live checks above. The generic CLI and read-only SQL file remain untested end to end. This is a source review, not an assurance opinion.

Reference points: [IAS 2](https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/), [IAS 16](https://www.ifrs.org/issued-standards/list-of-standards/ias-16-property-plant-and-equipment/), [Zoho Books items](https://www.zoho.com/us/books/help/items/) and [inventory reports](https://www.zoho.com/us/books/help/reports/inventory.html). Confirm Valdo's applicable framework and accounting policy before correcting historical balances.

