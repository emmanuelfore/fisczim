# Manufacturing audit — 12 December 2026

Scope: manufacturing screens and components, API routes, production completion storage, costing service, and stock read/write paths. Findings below are source-code findings; no live company data was changed or production run reconciled.

## Implemented in this change

- BOM edit/delete endpoints and UI, delete confirmation, search, activation/deactivation, shared validation, company-owned product checks, transactional line replacement/deletion, and protection for BOMs referenced by production runs. Used recipes must be replaced with a new version; version copying/snapshots remain future work.
- Manufacturing now writes signed inventory transactions, which are the source used by the tracked-product stock list. Previously completion updated balance tables only, so visible stock remained unchanged. Manual issues/returns use the same posting helper. Ledger, balances, and movement records commit together.
- Completion locks the run and rejects completed, settled, or cancelled runs, preventing repeat completion from duplicating stock. Quantities are validated. Inventory queries refresh after completion.
- Returns cannot exceed net issued material. Material cost updates are inside the manual movement transaction; automatic completion now persists material cost.
- Legacy start/complete/material endpoints forward to the main endpoints. New runs can only be created in PLANNED status.
- Simple runs remain visible through left joins, with null-safe report names. A simple run without an output receipt can no longer silently complete without producing stock.
- Standard-cost validity now includes future expiry dates and excludes expired costs; planned costing chooses the latest applicable cost. Non-component BOM lines are excluded from input costing/consumption.
- BOM cost report uses distinct table aliases, cost price, and scrap. Estimated component quantities show scrap. Work-center code validation matches the API. Time postings check company ownership and reject terminal run states.
- Finished-good weighted average no longer counts the newly received quantity twice.

## Remaining defects and priorities

| Priority | Finding and evidence | Recommended next change |
| --- | --- | --- |
| Critical | Historical runs lack inventory ledger entries. Fixing future completion cannot repair old quantities. `storage.completeWorkOrder` formerly wrote only balance tables; `storage.getProducts` reads the ledger. | Reconcile the affected company's completed runs against issues, receipts, and existing ledger references. Produce a dry-run adjustment list before applying any backfill; never rerun completion. |
| High | One manual issue suppresses all automatic BOM consumption at completion (`storage.completeWorkOrder`, `existingIssues.length`). A partially issued recipe can finish while other components remain unconsumed. | Track net issued quantities per component and compare against actual output including scrap; explicitly choose remaining automatic consumption versus actual-consumption approval. |
| High | Manual/SIMPLE output has no receipt posting screen or API in this module. Completion previously treated the sum of material quantities as a monetary cost. | Add finished-product/location selection, transactional output receipt posting, actual issue-value costing, and receipt/output reconciliation. Current completion guard prevents false success but does not implement this workflow. |
| High | By-products/co-products have schema support but no complete output/cost-allocation workflow. | Add receipt posting and an explicit cost allocation policy; ensure outputs are never treated as raw-material demand. |
| High | MRP compares each run separately with the full stock balance, so two runs can allocate the same available stock. It also treats output lines as demand and does not net reservations/open purchase orders. | Aggregate component demand, use the inventory ledger and reservations, then net incoming supply by required date. Add a transaction around run creation and results; mark complete only on success. |
| High | MRP approval sends no supplier from the UI; backend purchase approval creates a PO header without lines. Approval is not transactional or locked, allowing duplicate documents. | Add supplier selection, company ownership checks, PO items with quantities/costs, and atomic approval. Production recommendations need active company-scoped BOM selection and planned-cost snapshots. Transfer recommendations need source/destination and lines. |
| High | Related-ID validation is incomplete for customer/sales order/routing/machine/operator/employee, standard-cost product, routing operations, and schedule lines. Several routes insert raw request bodies. | Apply explicit schemas and company ownership checks to every reference; verify related records belong to each other, not merely the same company. |
| High | Start/release/settle use read-then-write without conditional updates; time confirmation checks can race completion. Cost snapshots/variance calculations occur after separate commits. | Use run locks or compare-and-set transitions and transaction-scoped costing. Add concurrent request regression tests. |
| High | General inventory uses the first company location; customer production goes to separate customer stock and therefore does not increase general sellable stock. Negative stock is allowed. | Add explicit input/output warehouse selection and availability checks; show customer-owned vs general stock clearly. Preserve company/customer/location scope in customer-stock lookup. |
| High | Financial posting is incomplete: issues do not establish a corresponding WIP journal here, completion silently skips missing accounts/closed periods, and settlement changes status without posting variance journals. | Define and test the complete accounting flow, closed-period behavior, and failure handling. PostgreSQL transaction errors cannot safely be swallowed without savepoints. |
| Medium | Reports UI derives BOM costs and work-center hours from list responses that do not include lines/time confirmations; it can display misleading zeros. Date/filter buttons are inactive, and variance sign differs across screens. | Connect the UI to dedicated report endpoints, add date filters, use one variance convention, and include settled runs consistently. |
| Medium | Work centers/routings lack editing/deactivation and operation management UI. Scheduling/reservations have schema/API fragments but no complete planning workflow. | Deliver CRUD, routing operations, capacity/calendar scheduling, reservations, and release checks as complete vertical workflows. |
| Medium | Quantities allow four decimal places in BOMs but stock ledger/location columns store two. UOM conversion is absent; the UOM is free text. | Define supported quantity precision and base units, migrate consistently, and validate conversions before stock posting. |
| Medium | BOMs have a version label but no immutable revision model, cloning, effective dates, approval, nested-cycle detection, or audit history. | Add version copying and immutable run snapshots before allowing used recipe changes. |
| Medium | Material/time forms do not consistently refresh stock/cost lists, and several screens show empty states when queries fail. | Standardize company-scoped cache invalidation, loading/error states, and retry feedback. |

## Verification

Targeted automated tests cover signed ledger postings, location/branch balance writes, posting without a warehouse, rejecting foreign products/locations before writes, BOM validation, and existing production-costing behavior. Type checking is run separately. Live database rollback/concurrency checks, browser workflow validation, and historical stock reconciliation are still required before treating the entire module as production-ready.

## GitHub revision verification

This initial audit was against local base aabba392. GitHub main 89cbafd contains later accounting and pagination changes. The CI branch preserves its postToLedger completion posting and BOM pagination. The closed-period/swallowed-error finding above applies to the older local checkout and is already addressed in that GitHub revision; the remaining accounting flow still requires end-to-end verification.



- Completion now aggregates component requirements (including duplicate lines and scrap) and deducts only the balance after net issues/returns. Partial manual issues no longer suppress consumption of the rest of the recipe. Over-issued quantities remain actual consumption, without automatic stock returns.
- Simple-run material cost uses monetary issue/return values rather than adding quantities. Manual output posting remains unfinished and completion without a receipt remains blocked.
- Customer stock lookup now includes company and location.
- MRP aggregates planned-run component demand before comparing against ledger stock, excludes output lines, uses active company-owned sub-BOMs, and commits results atomically under a repeatable-read snapshot. Netting open purchase orders, reservations, and supply dates remains future work; the UI states this limitation.
- Purchase recommendations now require a company-owned supplier, create a populated draft purchase order, and atomically mark approval under a recommendation lock. Production recommendations select an active company-owned BOM and snapshot planned costs within the same transaction. Transfer recommendations cannot create incomplete transfers.
- MRP now displays product names and actual shortages, provides supplier selection, and distinguishes query failures from empty results.
- Regression tests cover multi-run demand, duplicate components, partial issues and returns, scrap, purchase-order lines, repeat approval, foreign suppliers, and missing active BOMs.

GitHub Actions run 48965527179 did not execute any validation steps: GitHub reported the account was locked due to a billing issue. Local checks are reported separately; this is not a passing CI result. No production deployment or historical inventory backfill has been performed.
