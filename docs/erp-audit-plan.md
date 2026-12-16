# FiscalStack ERP functional audit implementation plan

Draft 1 • 15 December 2026 • [Screen register](erp-screen-register.md)

**Decision to support** — Which processes can a Zimbabwean SME safely run from entry through correction and financial close? Which need changes, a controlled workaround or more evidence? Use distribution and light manufacturing as the initial business model. Cover optional industries separately so a defect in one does not obscure the readiness of another.

**Scope** — Review each user-facing feature of the ERP across web, desktop, mobile, connected devices and integrations. Include employee records, positions, leave, procedures and standalone loan records. Defer payroll and any dependent calculations or reports. This draft defines the work. No screen has yet been signed off. No changes to the application or production records are part of this plan.

## 1. Establish the test environment and baseline

- [ ] Record release, database migration level, enabled products, permissions, currencies, calendars, tax settings, devices and deployment differences. Identify which features each business actually uses. Preserve evidence of the initial settings.
- [ ] Prepare a resettable staging company with synthetic data, a second company, two branches, two locations per branch, open and closed dates, an uncovered date and two currencies. Use test fiscal devices and simulated communications and payments. Keep a clean snapshot and a separate anonymized history snapshot for migration tests.
- [ ] Set up named requester, salesperson, cashier, storekeeper, buyer, supplier maintainer, finance clerk, manager, controller, administrator and read-only auditor accounts. Include one combined role to check conflicts, one revoked account and a second simultaneous session.
- [ ] Agree recognition timing, rounding, tax treatment, stock policy, tolerances and approval limits with process owners. Record assumptions where policy is silent. Independently calculate expected values before running each case. Track unresolved policy questions separately from application failures.
- [ ] Run a pilot on one sales order, two deliveries, two invoices and a return. Confirm that evidence can connect the screen, document, stock movement, statement and journal. Refine the case template before expanding coverage.

## 2. Phase 1 — Inventory every screen and trace the handoffs

The [register](erp-screen-register.md) starts with 194 web route declarations, 192 unique patterns and 186 in scope. Resolve duplicate supplier and restaurant layout entries. Inspect all role menus and deep links, expand every report key, and compare mounted pages with page files and available business actions. Identify hidden, retired, unlinked and unavailable functions. Add mobile, desktop, printer, bridge and integration screens with their own IDs. A shared screen gets separate cases wherever behavior changes by entry point.

| Workstream | Starting paths | What to exercise |
|---|---:|---|
| Platform | 14 | Authentication, onboarding, branch switching, settings, team, approvals, subscriptions, jobs and activity logs. Test changed roles and stale sessions. |
| Sales | 27 | CRM, commissions, customer credit, quotes, orders, deposits, picks, deliveries, invoices, recurring sales, payments, templates and POS. Follow shortages and refunds. |
| Purchasing | 17 | Supplier creation, requisition, competing quotations, PO, receiving, freight allocation, bills, expense funding, vendor credits, payments and returns. |
| Stock | 26 | Item variants, units, imports, price changes, serials, batches, locations, transfers, physical counts, corrections, valuation, replenishment and stock history. |
| Production | 13 | Recipes, bills of materials, revisions, routings, capacity, material planning, issues, scrap, partial output, job closure, work in progress and cost variances. |
| Finance | 30 | Accounts, segments, opening balances, journals, receivables, payables, assets, cashbook, bank matching, FX, tax, fiscalization, periods, reporting and close. |
| Reporting | 17 | Expand each report variant. Tie dashboard, detail, drill-down, statement, print and export to the same dated documents. |
| Specialist | 28 | Freight receipt and landed cost, vehicle agreements and collections, bus seats, duplicate tickets and cash-up, restaurant tables, kitchen queue and cancelled orders. |
| HR | 9 | Employee lifecycle, positions, overlapping leave, delegated approvals, procedure acknowledgment and access after exit. Limit shared setup to in-scope fields. |
| Public | 5 | Verify entry points, product claims, integration links and handoff to the correct company and product. |

### Repeat this worksheet for every page

- [ ] Record menu, URL, user, company, branch, currency, device, prerequisites and entry source. Open from menu, direct link, related document and browser history. Verify title, defaults and scope.
- [ ] List each tab, tile, card, field, row action, overflow menu, button, keyboard shortcut, dialog and bulk action. Give each distinct behavior a child ID. Note visible, disabled and hidden states and the business reason.
- [ ] Check each field for requiredness, default, precision, unit, dependency, source and editability. Try blank, zero, negative, threshold minus one increment, exact threshold, above threshold, duplicate, whitespace, long text and inactive references where meaningful.
- [ ] Exercise create, save draft, cancel, edit, submit, reject, revise, approve, post, print, copy, reverse and retry wherever applicable. Reload and verify persistence. Attempt forbidden transitions. Check unsaved changes, empty lists, slow loads, failure messages and recovery.
- [ ] Check filters, sorts, pagination, time zones, inclusive end dates, search, selections across pages, totals and exported rows. Verify saved filters after company changes. Compare narrow screen and desktop layouts where supported.
- [ ] Follow each action into the next role’s work queue, downstream document, available stock, subledger, tax report, GL and audit history. Capture inherited fields and every manual re-entry. Check for missing, duplicated or premature effects.
- [ ] Repeat material actions with a disallowed role, changed permissions, double click, simultaneous users, lost connection after save and retry. Require one authorized outcome or no committed changes. Reopen in a fresh session.
- [ ] Record actual results and supporting IDs. Mark irrelevant cases with a reason. Never pass an untested child action because the page opens.

### Transaction maps to deliver

| Loop | Trace in both directions | Evidence at every boundary |
|---|---|---|
| Order to cash | Quote → order → reserve → pick → dispatch → invoice → receipt → allocation → bank → GL. Repeat for direct sale, deposit, partial delivery, cancellation, return and refund. | Remaining quantities, price, discount, customer, currency, tax, delivery link, issue date, stock cost, margin, open amount and credit exposure. |
| Procure to pay | Request → quote selection → PO → goods receipt → bill → payment → bank → GL. Repeat with short receipt, duplicate bill, variance, supplier return and credit. | Approval authority, ordered/received/billed quantities, goods received not invoiced (GRNI), input tax, supplier balance and bank reference. |
| Record to report | Opening balances → daily postings → tax → bank reconciliation → trial balance → statements → close → next period reversal. | Source counts and amounts, journal sides, subledger controls, outstanding bank items, retained earnings, comparative dates and locked balances. |
| Other operations | Transfer → receive → count. Materials → work in progress → output → sale. Asset purchase → depreciation → disposal. Trace each enabled specialist workflow into collections, stock and finance. | Ownership, location, custody, valuation, classification, orphan records and rollback after a failed handoff. |

## 3. Phase 2 — Challenge the business logic and compare peers

For each feature ask who needs it, what decision it supports, when ownership or liability changes, which amount is authoritative and how a mistake is corrected. A screen can behave as designed and still allow a bad business outcome. Record that as a design gap. Identify needless re-entry, ambiguous statuses, missing work queues, poor defaults and actions with no downstream owner.

### Benchmark method

Use US documentation as a functional reference. Record product, plan, region, add-on, source and review date for each comparison. Confirm Zimbabwe-specific requirements independently with current local sources during execution. Documented peer behavior and hands-on peer testing get separate evidence labels. Do not infer that an undocumented capability is absent.

| Peer reference | Test on FiscalStack | What counts as comparable |
|---|---|---|
| [Zoho Inventory packages](https://www.zoho.com/us/inventory/help/sales-orders/packages.html) | Pack six of ten units, dispatch them and fulfill four later. Trace both consignments. | Each shipment is identifiable, remaining quantities are clear and neither delivery can be billed twice. |
| [Zoho Books purchase approvals](https://www.zoho.com/us/books/kb/transaction-approval/enable-purchase-transaction-approval.html) | Route orders, bills and vendor credits through different levels. Amend the amount after approval. | Approval follows delegated authority and material changes trigger renewed review under the agreed policy. |
| [QuickBooks Online Plus and Advanced purchase orders](https://quickbooks.intuit.com/learn-support/en-us/help-article/purchase-orders/add-purchase-orders-expenses-bills-checks-online/L9pRK49uC_US_en_US) | Convert a PO in parts. Review remaining quantities after each linked bill. | Original terms carry forward, open quantities remain visible and the PO closes at the right point. |
| [QuickBooks Online audit log](https://quickbooks.intuit.com/learn-support/en-us/help-article/audit-log/use-audit-log-quickbooks-online/L2WoVnW6I_US_en_US) | Change a supplier, settings and a transaction. Locate the change as an auditor. | Who, when, affected record and change can be reconstructed, including deletions and automated activity. |

Expand the comparison to every applicable child feature, including bank rules, reconciliation corrections, closing dates, recurring documents, multicurrency, valuation, aging, custom reports, imports and exports. Compare both vendors where relevant. For manufacturing and local fiscal functions without a direct equivalent, use approved operational requirements. Measure steps, repeated inputs, correction effort and traceability for the same scenario.

Keep separate columns for **execution** (Pass, Fail, Blocked, Unrun, N/A), **peer comparison** (Ahead, Equivalent, Partial, Missing, Unverified, No direct equivalent) and **business risk**. An alternative workflow can be equivalent when it preserves the same outcome and controls. A peer feature alone does not establish a requirement.

### Priority questions already visible in the local source

These are investigation leads. Confirm each on the target release and look for alternate supported workflows.

| Risk if reproduced | Module and evidence | Challenge and decisive test |
|---|---|---|
| Critical Blocker | Sales — [alternate invoice path](../server/routes/customer-flow.ts#L1217) | Why can the direct branch create a draft and call ledger posting? Compare direct, approval and normal UI paths. Inspect GL before issue, after issue, after cancellation and on retry. |
| Critical Blocker | Inventory — [stock count](../server/lib/inventory.ts#L615) | The count updates quantity without a visible journal here. Reduce ten units costing $10 to nine. Locate the $10 loss and matching inventory credit, including any background posting. |
| Critical Blocker | Production — [completion](../server/storage.ts#L10556) | Can a job finish without its journal when accounts 1300 or 1005 are absent? Use a custom chart and trace both material issues and completion. |
| High | Fulfilment — [order button](../client/src/pages/sales-order-details.tsx#L207) and [delivery selection](../server/routes/customer-flow.ts#L668) | The order action omits delivery ID. After the first invoice, can staff reach the second delivery, or do they reopen the first invoice? Check every entry point. |
| High | Returns — [credit cost](../server/storage.ts#L2426) | Sell at cost $10, change catalog cost to $14, then return one unit. Explain any $4 difference against the original issue and approved valuation policy. |
| High | Purchasing — [variance waiver](../server/routes.ts#L9281) | Can the same authorized person enter a bill and waive their own mismatch? Test maker, reviewer, separate payment approver, changed vendor details and split payments. |
| High | Finance — [period check](../server/storage.ts#L10016) | What happens outside all defined periods? Compare covered, uncovered, locked and reopened dates on GL, imports, stock, backdated credits and automated postings. |
| High | Bank, FX and assets — [create and match](../server/routes.ts#L20038), [revaluation](../server/routes.ts#L19361), [disposal](../server/routes.ts#L19176) | These handlers explicitly report unimplemented operations. Test existing-entry matching separately. Locate any alternate way to book bank charges, revalue open balances and retire assets with a full audit trail. |
| High | Tax — [VAT status](../server/routes.ts#L19481) | Does Submitted mean an internal status, manual filing or external acceptance? Reconcile the return to documents and require an acknowledgment before claiming external acceptance. |
| Medium | Management reports — [allocations](../server/routes.ts#L17448) and [consolidation](../server/routes.ts#L17780) | Check whether users can run advertised actions. Reconcile cost splits and eliminations if required. Increase risk if essential to the company close. |

Also test discounts and write-offs at delegated limits, unbalanced entries, inactive accounts, negative stock across all channels, reorder alerts, FIFO versus weighted average, tax-inclusive rounding, zero-rated versus exempt sales, missing rates, historical aging and import rollback. Revisit the [previous review](erp-readiness-review.md) against this build.

**Ranking** — Critical Blocker covers material corruption, duplicate or unauthorized posting, or inability to complete an essential cycle safely. High covers significant exposure or a recurring manual control. Medium covers recoverable disruption or material inefficiency. Low covers minor friction with correct results. Rank by observed impact, frequency, detectability and available controls. Track uncertain impact explicitly.

## 4. Phase 3 — Build and run the manual UAT pack

Create one checkable script per business task, linked to all affected screen IDs and controls. Separate the operator’s steps from the reviewer’s independent reconciliation. Record each step before moving on. Restore the stated snapshot before each exception.

### Pilot with independently calculated balances

Use USD, perpetual inventory, no discounts or freight, recoverable input tax on the bill and a synthetic 10% tax rate for arithmetic only. Assume ownership passes on dispatch and invoice immediately in the same period. Inspect the interval between those events separately. All balances start at zero except a $1,000 bank debit and $1,000 opening equity credit.

- [ ] **P01** Buyer requests 10 units at $10, selects the quote and obtains PO approval. Expect $100 net, $10 tax, $110 gross commitment, stock zero, GL unchanged.
- [ ] **P02** Storekeeper receives six and then four. Expect stock and GRNI of $60 then $100, open PO quantities four then zero. Reject another unit. Confirm one movement per receipt.
- [ ] **P03** Match supplier bills of $66 and $44 against their receipts. GRNI falls to $40 then zero. Input tax reaches $6 then $10. Payables reach $66 then $110. Stock stays at ten.
- [ ] **P04** Pay $110 once. Bank $890, payables zero. Retry the same request and confirm no further movement. Save snapshot A.
- [ ] **S01** Quote ten at $20 and convert to one sales order. Expect $200 net, $20 tax, $220 gross, no receivable or revenue. Confirm ten on hand. If fully reserved, available is zero.
- [ ] **S02** Pick and dispatch six. Four remain on hand and four are outstanding. Verify the delivery is visible as unbilled. Draft from delivery, record any GL change and issue once. Expect AR $132, sales $120, output tax $12, cost of sales $60 and inventory $40. Save snapshot B.
- [ ] **S03** Dispatch and invoice the remaining four. Expect a distinct $88 invoice, AR $220, sales $200, output tax $20, cost of sales $100, stock zero. Repeat each invoice action and check the count stays two.
- [ ] **S04** Receive $150 and allocate $132 and $18. Bank $1,040, AR $70 entirely on invoice two. Save snapshot C. Collect $70. Bank $1,110, AR zero.
- [ ] **R01** Import bank movements −$110, +$150 and +$70. Match each once. Expect three matches, no new cash postings, no outstanding items and zero difference. Reimport the file and inspect duplicate handling.
- [ ] **R02** Before tax settlement or closing, verify debits of bank $1,110, input tax $10 and cost of sales $100. Credits are opening equity $1,000, revenue $200 and output tax $20. Both sides total $1,220. Net tax payable $10, profit $100, net operating cash inflow $110. With tax presented net, assets $1,110 equal liabilities $10 plus equity including profit $1,100.
- [ ] **R03** Close the period. Reopen the reports after next-period activity and compare saved totals. Check journal drill-down, exports, audit log, opening balances and historical aging.

### Exception branches

- [ ] **E01** From A cancel an unshipped order after reserving ten. All ten become available, stock $100, no sale. From B cancel only the remaining four. Keep AR $132, inventory $40 and the original delivery. Reject cancellation that erases it.
- [ ] **E02** From C tender $80 against $70. Prevent an $80 allocation. If excess is accepted, bank $1,120, invoice due zero and customer credit $10. Refund $10 once to restore $1,110. If excess is prohibited, verify no posting and a clear instruction.
- [ ] **E03** From B return two saleable units. Credit $44, including $4 tax. AR $88, stock six worth $60, net sales $80, cost of sales $40. Attempt to return five more and require rejection. Repeat as price-only credit with no stock movement.
- [ ] **E04** From P03 before payment, ship two units back and post the associated vendor credit once. Stock $80, input tax $8, payable $88 and cleared return suspense. Attempt duplicate credit and over-return.
- [ ] **E05** From C let two clerks pay the last $70 concurrently. Expect one settlement, bank $1,110, AR zero. Repeat with a lost response and with $69.99 paid. The latter leaves $0.01 due.
- [ ] **E06** From R03 submit a $25 expense into the locked period. Expect no change to cash, expenses or source status implying success. Try via import and delayed approval. Post in the open period and verify prior bank $1,110 and current bank $1,085.
- [ ] **E07** Void an unissued draft with no ledger impact. Correct an issued $132 sale from B through the approved full credit and six-unit physical return. Expect AR, net revenue, output tax and cost of sales zero, stock $100. Repeat after collection and verify a refund or explicit customer credit.
- [ ] **E08** In isolation invoice 200 foreign units at two units per USD and settle at 2.5 per USD without tax. Expect $100 initial AR, $80 bank, $20 realized loss and zero AR. Repeat for a supplier liability and expect a $20 gain. Test missing and inverse rates.
- [ ] **E09** Buy five at $10 and five at $14. Issue six. FIFO gives cost $64 and stock $56. Weighted average gives cost $72 and stock $48. Compare movements, valuation, GL and margin for each separately. Try issuing five more.
- [ ] **E10** Split a $100 receipt across two invoices for $40 and $60. Reverse once and verify both balances reopen, cash decreases $100, the original remains traceable and repeat reversal is blocked.

### Execution record and deliverables

| Record | Required information |
|---|---|
| Screen and action | Stable ID, release, path, menu, role, company, branch, object state, field or action, dependencies and expected business rule |
| Test | Scenario, fixture, user steps, expected values, observed values, variance, status, date, tester, screenshots, document IDs, movement IDs, journal IDs and exports |
| Finding | Reproduction, business impact, affected population, peer source and edition, risk, workaround, proposed fix, owner, target date and retest evidence |
| Coverage | Unique screens discovered, actions inventoried, cases designed, passed, failed, blocked, unrun and justified exclusions by module and role |

Report execution coverage as (passed + failed) divided by all applicable cases, including blocked and unrun in the denominator. Show pass rate separately. Never average away a critical failure. Expand the inventory when a new action is found. Preserve prior results by build.

Deliver a risk-ranked Markdown inventory and handoff map, a risk-ranked control and peer comparison table, a checkable UAT pack, evidence index, defect register and release recommendation. After the pilot, estimate effort using measured time per action and workflow, including role variations, resets and retests. Report progress by completed module and unresolved dependency.

### Go-live sign-off

- [ ] **Functional QA** reconciles menus, routes and observed actions. Each applicable action has a result and each exclusion has a reason. Unexecuted critical paths remain open.
- [ ] **Operations** verifies both full and partial cycles, stock by location, counts, transfers, returns and optional industry workflows against physical evidence.
- [ ] **Finance** reconciles opening balances, AR, AP, GRNI, stock, work in progress, assets, bank, tax and statements by date and currency. No unexplained differences remain.
- [ ] **Controller** witnesses restricted actions, maker and reviewer separation, posting limits, lock enforcement, audit history, approved corrections and a parallel month-end.
- [ ] **Tax lead** validates effective rules, fiscal sequence, rejected documents, recovery, acknowledgments and return totals in the appropriate test environment.
- [ ] **Implementation lead** demonstrates migration totals, backup restoration, interrupted posting recovery, device synchronization and duplicate prevention.
- [ ] **Business sponsor** reviews unresolved risks and owners. Recommend holding any affected process with a critical blocker. Document any accepted residual risks, compensating controls, expiry and retest date.

**Sign-off record** — Release ____ · Company ____ · Process ____ · Decision ____ · Open defects ____ · Evidence ____ · Owner ____ · Date ____

## Evidence available at planning time

The revised local selection passed 76 tests across eight suites covering customer flow, invoice lifecycle, order invoicing approval, approval safeguards, procurement approval, three-way matching, stock count scope and aging. These are automated checks with isolated dependencies. Browser workflows, real database postings, devices, production build parity and external acknowledgments remain unverified. The four linked peer references establish the initial comparison criteria. The full feature comparison is scheduled for Phase 2.

