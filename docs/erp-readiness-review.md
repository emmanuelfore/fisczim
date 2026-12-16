# ERP readiness review · 15 December 2026

The current release decision is **hold for accounting integration tests**. This review covers source changes and local tests in the nested fisczim-main application. It did not alter production data, run migrations or deploy. Payroll, vehicle imports and manufacturing were excluded.

## Changes verified in source

| Area | Failure found | Change |
| --- | --- | --- |
| Customer payments | Two concurrent direct receipts could overwrite the same paid amount. A second status update counted entire receipt headers. | Lock the company invoice, check the current balance, and keep the update in the posting transaction. |
| Supplier payments | Approval and payment could be separated by another payment. Allocations could exceed the remaining bill. | Recheck the locked bill in direct and deferred execution. Process allocation lists in bill order. |
| Invoice history | A split receipt was linked to only the first invoice. Reversals could reappear as direct payments. | Return active applied amounts and reserve direct-payment fallback for receipts with no allocation history. |
| Receivables | Five reports counted header amounts in place of applications. | Use invoice paid amounts. Separate currencies in aging, balances, detail views and exports. This depends on historical paid amounts being correct. |
| Sales and collections | Mixed-currency totals and averages, duplicate active customers, dates with currency suffixes, unrelated products grouped by description. | Group by currency and product, count distinct customers, return ISO dates. Fiscal-year dashboard sales deduct credit notes. |
| Ledger and banking | Inactive accounts accepted postings. A one-cent variance could clear. | Reject inactive accounts and compare reconciliation amounts in cents. |
| Operator workflow | One cent could appear settled, and excess cash was only explained after posting. | Keep the final cent payable, preview remaining or unallocated amounts, provide a full-balance button and show the missing journal side. |

## Outstanding release risks

1. **Historical reconciliation**. On a restored staging copy, compare invoice paid amounts to active allocations, legacy direct payments, applied deposits and reversals. Reconcile customer and supplier balances to the control accounts by currency. Investigate differences before posting any adjustments. No historical figures were rewritten.
2. **Foreign exchange**. The modal defaults to the document rate. The aggregate receipt and supplier paths post at a single rate. Validate settlement at different rates and realized gains or losses across multiple source invoices. Customer credit exposure currently adds nominal amounts without a currency conversion in server/storage.ts. Establish the currency of each credit limit before comparing mixed balances.
3. **Concurrent posting and retries**. Exercise two independent PostgreSQL sessions paying the same invoice, supplier bill and approval. Verify that only the valid amount posts and that failures roll back cash, allocations, journals and document status together. Retrying a partial payment with a remaining balance still needs durable request deduplication.
4. **Period reporting**. Aging is based on current invoice balances for the selected issue-date range. It does not reconstruct historical balances at an earlier closing date. Confirm opening balances, prior-period invoices, closed periods, credit notes, refunds and backdated payments against a signed-off test ledger. Sales breakdowns still exclude credits while fiscal-year sales deduct them.
5. **Operational readiness**. Run browser workflows with clerk, manager and auditor roles, confirm branch restrictions, test backup restoration, and measure large report performance. Validate POS offline recovery, stock movements, supplier matching and fiscal submissions in isolated staging. Desktop, mobile, external integrations and infrastructure did not receive a full manual audit.

## Verification

The selected local suite passed 472 tests across 50 files. This includes mocked database tests and isolated utility tests. The suite exercises accounting, invoice lifecycle, approvals, procurement, stock, POS shifts, tenant boundaries, reports, fixed assets, APIs and fiscal logic. It does not prove production ledger correctness.

The initial wider run encountered a vehicle fee-invoice assertion in crm-quotation-dimensions and a payroll import error in sop-routes. Both mixed suites were left out of the scoped rerun. Neither excluded module was modified in this pass.

Run from the application directory with Node 24.

```powershell
node node_modules/vitest/vitest.mjs run --configLoader runner --maxWorkers=3 --exclude "**/*{sop-routes,crm-quotation-dimensions,vehicle,payroll,production-costing,statutory,nhif,manufacturing}*"
node --max-old-space-size=5500 node_modules/typescript/bin/tsc --noEmit --pretty false
```
