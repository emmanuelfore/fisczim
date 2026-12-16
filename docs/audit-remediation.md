# FiscalStack remediation and verification

16 December 2026 · Local PostgreSQL 17 and Chrome · Payroll excluded

**Release decision — keep the deployment on hold.** The nine original blocker scenarios passed the local checks below. These results apply to synthetic records on a schema generated from the application. They do not establish historical integrity, tax compliance, live integration behavior or complete screen coverage. No production data was changed.

[Original findings](audit-results.md) · [Repeatable API and database regression](../scripts/local-erp-regression.mjs) · [Synthetic inputs](../scripts/erp-regression-fixture.json) · [Read-only review query](../scripts/erp-reconciliation.sql)

## Verification summary

| Check | Final observed result |
|---|---|
| API replay | 146 expected responses including deliberately rejected operations. The final run exited successfully. |
| Selected automated tests | 571 passed across 55 files, with payroll-related suites excluded. An earlier worker timed out under parallel load. The isolated rerun passed. |
| Static checking | TypeScript completed with exit code 0 after correcting nullable fields, recipe typing and the FX fixture types. |
| Client build | Vite completed with exit code 0 and a browser compatibility data age warning. |
| Browser | 186 routes visited with 24 targeted retries and two empty master submissions. The retries preceded the final return and manual output form changes. Those changes were built and checked through the API. |

## Critical blockers

| Finding | Remediation and observed evidence | Remaining acceptance work |
|---|---|---|
| B1 Sales credits | The original invoice is locked during validation. Seven against six was rejected. Two issued successfully and five more were rejected. Validation checks document and grouped item balances. | Test mixed discounts, independent price-only adjustments and multiple simultaneous approvers. Identically priced items with the same product and tax rate are grouped. |
| B2 Sales and ledger | The alternate conversion creates an issued document linked to the delivery. A $44 void required a credit note. Issuing it reversed $44 AR, $40 revenue, $4 tax and $20 each of inventory and cost of sales. | Review historical cancelled documents with remaining postings. The alternate action issues immediately for users with direct authority. The regular draft action still produces an unposted draft. |
| B3 Cash | Concurrent $20 requests returned the same receipt ID. Reusing the key with a different amount was rejected. The payment modal and allocation workbench supply a request ID. | Integrators must reuse the original key on retry. Unkeyed submissions and retries from a newly opened form can be distinct transactions. |
| B4 Stock | Dispatch synchronizes location and product stock. Ten tracked units less six showed four at $10. Stock and location balances agreed on all three products at the reconciliation checkpoint. | Test branch reservations, batch expiry, concurrent picking and mixed valuation methods through the UI. |
| B5 Counts | An independent four-to-three adjustment posted a $10 inventory credit and a $10 adjustment expense. | Force a period lock or account failure during count approval and check rollback on a staging copy. |
| B6 Direct receiving | Zero and negative quantities and a reused receipt reference returned 400. The valid receipt was retained. | Verify suppliers with overlapping references and historical duplicate receipts before rollout. |
| B7 Supplier returns | Seven against six accepted was rejected. A second user approved two units. Shipping and completion generated an untaxed $20 credit. Cancellation after shipment was refused. Stock returns now require a confirmed receipt and matching cost. | Test repeated SKUs with different prices, split supplier bills, nonrecoverable tax and foreign currency. A linked post-shipment reversal still requires a separate process. |
| B8 Manufacturing | Recipe output posted $20 to WIP and cleared it on completion. A manual issue of three and return of one at $10 also cleared WIP. Finished stock was two at $20 each. | Verify account mapping and absorption with finance. Accounting settings now expose WIP, stock adjustments and conversion cost absorption. The defaults are 1005, 5001 and 5000. A $30 custom WIP posting to 1399 was verified. Changing the mapping before close blocked completion until restored. Confirm old unposted issues before completing legacy jobs. |
| B9 Production controls | Empty recipe, terminal state at creation, manual completion without issue, excessive material withdrawal, excess return, yield above plan, repeat completion and late issue were rejected. | Manual runs now select an active recipe to identify output and require manual material issues. Review existing runs without a recipe and test rework and waste. |

## Other findings

| Finding | Local result | Limits |
|---|---|---|
| H1 Partial delivery | The second delivery generated its own $88 draft without an explicit delivery ID. An explicit retry found that same draft. The page supplies the delivery ID and offers the next batch. | Verify the new button in a live picking session with two warehouse operators. |
| H2 Partial receiving | Two concurrent PO actions created and reused the same remaining four-unit receipt. The excess bill failed the match. Correct receipts, bills and payments succeeded. | Retest concurrent receipt confirmation and supplier shortages. |
| H3 Journals | The dated $10 direct entry posted successfully. | Repeat with production roles and local reporting cutoff. |
| H4 Master data | In Chrome both empty saves kept the dialog open with a required-name message. | Check older unnamed masters and every inline importer. |
| H5–H6 Lookups and reports | Corrected department, projection, production, accounts, expiry and tax requests. The targeted retry showed production yields and projected quantities. | Validate forecast assumptions and tax log completeness. The local company returned 400 on the separate ZIMRA status request. |
| H7 Accounting services | API tests covered rules, allocation, group trial, eliminations, FX and disposal. $10.03 split into $2.51 and $7.52. A $1,200 asset with $9.20 depreciation sold for $1,100 produced a $90.80 loss. Revaluing 60 ZAR from 4 to 5 per base unit produced a $3 loss and a next-day reversal. | Group reporting uses aligned accounts and one base currency. Eliminations are a worksheet. FX uses current open AR/AP, supplied rates and configured control accounts. Historical and bank revaluation remain open. |
| H8 Navigation | Payment preview and bus manifest opened without the POS redirect. | No real passenger data, printing or device testing. |
| H9 Approvals | An owner could no longer approve their own requisition or return. A second owner succeeded. | Confirm the two-person policy, including the purchase-order approval permission for returns. Vendor maintenance and payment release combinations still need a full role matrix. |
| H10 Assets | Future depreciation was refused and a valid date posted. A repeat acquisition and repeat disposal were refused. | Confirm asset lives, posting date and disposal tax treatment. |
| M1 Banking | Repeat statement was rejected. An unmatched $5 fee posted and reconciled once. Another match was refused. | Entry creation covers base-currency expense and revenue only. Review overlapping files and genuine same-amount entries. |
| M2 Jobs | Jobs opened with company scope. | Exercise worker failure and retry. |
| M3 Vehicles | The fee invoice response preserves the saved invoice on lookup failure. The automated warning test passed. | A real device submission and recovery remain unverified. |
| L1 Routes | Removed duplicate suppliers and restaurant layout definitions. Both URLs opened on retry. | Check branch and filter persistence. |

## Finance screen retest

Using synthetic data in Chrome, a $1,200 asset sold for $1,100 before depreciation left a $100 loss. A $5 bank charge created one journal and an immediate match. A $10.03 expense allocation produced $2.51 and $7.52. FX preview showed a $3 loss and posting created two opposite journals. The group trial and adjustment workflow returned a worksheet without posting into the individual ledgers. In the final browser fixture the two companies contributed $1,200 and $100. The worksheet showed $1,300 before a $5 elimination and $1,295 afterwards. The six primary-company journals balanced and the second company retained only its original posting. The test checked the sold asset and reconciled bank line directly in PostgreSQL. These are separate records from the API fixture, which includes depreciation before disposal.

To repeat the [finance browser tests](../scripts/local-finance-browser.mjs), use the same isolated database setup as the API run with a separate empty database. Set `ERP_TEST_CHROME` to the Chrome executable path and `ERP_TEST_SITE` to the Vite build folder containing index.html. Run `node --import tsx scripts/local-erp-regression.mjs --finance-ui`. The harness binds to a random loopback port and blocks external requests from the test page.

## Accounting API handoff

These endpoints require an authenticated company user with the relevant module permission. Asset disposal, FX, bank creation and allocation posting additionally check direct journal posting permission. Examples are synthetic. Substitute the actual account IDs and company scope in a staging database. The Finance dashboard exposes Cost allocations, FX revaluation and Group trial balance. The asset register offers Dispose asset on active assets. In Bank Reconciliation, select a single unmatched base currency statement line to reveal Create and match.

| Method and path | Example request or parameters | Effect |
|---|---|---|
| GET /api/accounting/allocations | Company header | List company rules |
| POST /api/accounting/allocations | `{"name":"Reclass","sourceAccountId":103,"targets":[{"accountId":95,"basisPoints":2500},{"accountId":96,"basisPoints":7500}]}` | Create an expense split. Weights total 10,000. |
| POST /api/accounting/allocations/run | `{"ruleId":1,"asOfDate":"2026-12-15","amount":10.03}` | Credit source expense and debit target expenses once per rule and date. The amount cannot exceed the cumulative debit balance of the source account through the posting date. |
| GET /api/companies/1/accounting/consolidated-trial-balance | `companyIds=1,2&asOfDate=2026-12-15` | Include the current company and each selected company with access. Review account codes and balances. |
| POST /api/companies/1/accounting/run-eliminations | `{"companyIds":[1,2],"adjustments":[{"debitCode":"2000","creditCode":"1200","amount":5,"reason":"Matched intercompany balance"}]}` | Return adjusted worksheet totals. Validate counterparties externally. No persistent group journal. |
| POST /api/accounting/fixed-assets/1/dispose | `{"disposalDate":"2026-12-15","disposalType":"SALE","cashAccountId":22,"resultAccountId":103,"proceedsAmount":1100,"notes":"Sale after depreciation"}` | Derecognize cost and accumulated depreciation. Use WRITE_OFF without proceeds for a write-off. |
| POST /api/accounting/revaluation | `{"cutOffDate":"2026-12-16","rates":{"ZAR":5},"post":false}` | Use today's date and foreign units per base unit. Review the proposed lines, then send post set to true once with the returned previewId. Without a matching preview ID the request is rejected. The next-day reversing journal is written in the same transaction. |
| POST /api/accounting/reconciliation/create-match | `{"statementLineId":4,"targetAccountId":103,"description":"Bank fee"}` | Post the signed statement amount and match the bank line atomically. |

## Repeat and release

- [x] Run the API regression against an empty local PostgreSQL database. Set `ERP_TEST_DATABASE_URL` to a database on 127.0.0.1 named `erp_regression_*` and run `node --import tsx scripts/local-erp-regression.mjs` from the repository root. Use a fresh database each time. The fixture leaves synthetic data for inspection. Its dates assume a business date on or after 16 December 2026.
- [x] At the checkpoint before the last credit, 39 journal groups balanced and warehouse values of $20, $50 and $40 tied to the $110 inventory ledger. The later credit reversal was checked separately. The FX test inserts a synthetic foreign open item directly, so the fixture is unsuitable for a final AR subledger tie-out.
- [x] Run the FX smoke suite, including split settlement, journal rollback, aging, bank currency, costing and base trial balance.
- [x] Visit 186 route patterns and retry 24 selected pages. Both master validation dialogs were exercised. These are page and selected action checks. Some first-pass redirects, missing fixture records and the fiscal status error still require staging verification.
- [ ] Apply [the allocation rule migration](../migrations/20261216_allocation_rules.sql) on staging through the normal release process. Verify the existing posting key, idempotency and fulfilment columns and indexes.
- [ ] Run the review query with a read-only role and company ID bound as $1. It checks excessive credits, stock divergence, excessive supplier returns, inactive invoice postings and future depreciation. It returned zero rows in the final synthetic run. Independently reconcile duplicate receipts, GRNI, WIP, stock counts, AR and AP with original source records. Obtain finance approval for any corrections.
- [ ] Repeat the [business UAT gates](audit-uat.md) with realistic roles, devices, migrations, external services and backups. Approve the policy choices and unresolved cases above before live operations.

