# ERP audit verification, 17 December 2026

The isolated audit branch includes upstream requisition changes through `205d631`. Verification used a new synthetic PostgreSQL 17.12 database on loopback. No customer data, production configuration or live services were used for these runs.

## Results

| Check | Observed result |
| --- | --- |
| Vitest | All 662 tests in 67 suites passed, including payroll and approval guards. |
| API regression with database guards enabled | All 210 response checks met the expected status, including negative and role cases. The monetary, quantity and ledger assertions passed. |
| Reconciliation | Neither review query returned exceptions for the synthetic company. A separate deliberately orphaned product triggered both warehouse and layer warnings. |
| Migration replay | Seven selected migrations ran twice each against a schema generated from the current application. |
| Journal controls | One valid journal accepted. Six invalid cases rejected, covering empty postings, document and base imbalances, another company's account, edits to posted amounts and duplicate posting keys. |
| Stock counts | Correct inventory credit and adjustment debit for a loss. The lock, inactive account and injected posting error preserved the draft and balances. Two simultaneous requests completed once. |

## What changed

- Two-person review is explicit in the test company's requisition and supplier-payment policies. Existing company policy settings are unchanged. A supplied cost centre must belong to the company. Requisition and purchase order numbers now include a random suffix to prevent same-second collisions.
- Direct receipts share validation and approval handling. A repeated receipt reference is checked inside the transaction. Rejected receipts left movement, journal and stock totals unchanged.
- A delivery can be invoiced after an earlier delivery on the same order. Dispatch consumes cost layers. Concurrent alternate conversions shared one issued invoice and one pair of revenue and cost journals. Crediting it reversed both cost and sale.
- Stock counts, manual production issues and returns post inventory and accounting together. Manual material costs are derived from stock and issue records. The test cleared a custom WIP account and tied stock value to the inventory ledger.
- Supplier approval checks the supplier change history again at execution. A supplier change invalidated the pending payment. Return reversals require an independent reviewer, original postings and linked shipment evidence. The suite covered shipped and completed returns, a locked period, repeated reversal and tax rounding.
- Recovered source helpers are versioned. The allocation migration was reconstructed from the schema. The original SQL was unavailable. The new deferred journal checks complement migration 0103 and do not repair historical records.

## Repeat locally

Use a disposable empty PostgreSQL database named `erp_regression_*` on `127.0.0.1`. Set `ERP_TEST_DATABASE_URL` for that database. Run these commands in order from the project root with dependencies installed. The scripts retain synthetic rows for inspection.

```sh
node node_modules/vitest/vitest.mjs run --maxWorkers=2
node --import tsx scripts/local-erp-regression.mjs --with-guards
node scripts/audit-migration-verification.mjs
node --import tsx scripts/audit-count-verification.mjs
```

## Release gates

This evidence supports branch review. It does not establish production readiness. The migration test starts with a current schema. Rehearse the upgrade and restore against a historical copy before deployment. Review older invoices without shipment links, unlinked returns and past balances against the original documents. Historical credit and stock movements were not modified.

There is no staging environment. The full screen and branch-role matrix, real printer and fiscal-device recovery, external integrations, prior-month close, backup restoration and business sign-off remain open in [the UAT checklist](audit-uat.md). The full TypeScript check and the server and client compilation passed using the existing dependency installation. The local type check used explicit paths to the installed PostgreSQL declarations and nanoid package. The server build used NODE_PATH to locate nanoid. Vite warned about chunks above 500 kB. Public static files, including the offline installer, were excluded from this compilation check. A clean dependency installation and packaged deployment remain unverified.
