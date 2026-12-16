# Phase 3 — UAT execution and release checklist

[Findings](audit-results.md) · [Transaction log](audit-transactions.md) · [Additional independent cases](erp-audit-plan.md)

A checked box means the stated outcome was observed in the local run. Unchecked cases include failures and remaining work. Use a separate copy of the baseline for each retest. Record build, user, source IDs, before/after report, screenshot, journal, actual, reviewer and date for each. Capture a failed attempt before making any correction.

## A. Repeat the clean cycle

- [ ] Set up a second staging company with two owners, clerk, cashier, buyer, approver and read-only auditor. Seed two warehouses, approved customer, supplier, tracked product at cost $10 and selling price $20. Zero opening balances for comparison to the run. Use a synthetic 10% sales rate and zero on this purchase. Test an explicit nonzero opening bank separately.
- [x] Create requisition for 10 × $10. Submit, select the $100 supplier quote and generate one sent PO. Repeating submission or conversion must produce no second document. E111–117.
- [x] Create receiving draft. Accept six. Try billing ten. Expect a variance of four and $40. Try receiving five more. Expect rejection. E118–122.
- [ ] Reopen PO and choose receive remaining. Expect a new draft with four and no re-entry. **Failed** at E120. The following workaround succeeded.
- [x] From receiving, create a new document linked to that PO, enter four, confirm, bill $60 and $40, pay each once. AP aging empty. E123–129.
- [x] In the single receipt variant accept ten, verify debit inventory $100 and credit GRNI $100. Bill debits GRNI, credits AP $100. Payment debits AP, credits cash $100. Reject duplicate confirmation, bill and payment. E5–16, E23 and E82.
- [x] Create quote $200 before tax, $220 gross. Convert to sales order. Before picking, attempt dispatch and draft invoicing. Both must fail. E1–7.
- [x] Pick six, confirm, dispatch and invoice. Draft has no posting on this path. At issue expect $132 AR, $120 sales, $12 tax, $60 cost of sales and $40 inventory GL. E8–15.
- [ ] Compare product card, location and valuation immediately. All must show four units worth $40. **Failed** with tracking enabled at E72.
- [ ] Pick four, dispatch, use the order screen to create the second $88 invoice. **Failed** at E20. Confirm explicit delivery selection at E21–22. Verify no duplicate first invoice.
- [x] Allocate $150 as $132 and $18. Remaining balance $70. Reject $70.01 applied. Two concurrent $70 receipts must yield exactly one success. E24–27.
- [x] Verify AR, AP and GRNI zero. Cash $120, cost of sales $100, revenue $200 and output tax $20. Trial balance $220 each side, profit $100, assets $120, liabilities plus equity $120. E28–32.
- [x] Import USD −100, +150 and +70 with closing balance $120. Match three. Reimport and verify no second ledger match. E41–46.
- [ ] Prevent or flag duplicate statement creation. Add an unmatched $5 charge and reconcile to $115. Create-from-line returned 501. Retest cashbook workaround independently.
- [x] Lock November, try a $25 November receipt and an overlapping period. Both rejected. Verify reversed dates also rejected. E38–40 and E104.

## B. Retest exceptions independently

- [ ] **B1** On the $132 invoice, enter seven units for credit. Reject before issue. Credit two only. Expect $44 credit, $4 tax reduction and four units left eligible. Reject five further units. For a physical return at original cost add $20 stock, reverse $20 COGS. For a price concession move no stock.
- [ ] **B2** Use alternate order conversion for two dispatched units. Verify no $44 AR, $40 revenue, $4 tax or $20 cost on draft. Void it. No posted residue and zero invoiced units. Aging minus AR must be zero.
- [ ] **B3** On an open $132 invoice send one $20 receipt twice with the same key and reference. Expect one payment, $20 cash and $112 outstanding. Repeat with connection loss after commit. Refuse reuse of the key for a changed amount.
- [ ] **B4–B6** Receive ten tracked units at $10. Issue six. Count three with independent approval. Inventory $30, shrinkage $10 and location three. Replay the receipt and try zero and −1. Require no additional movements, journals or GRNI.
- [x] Block count self-approval, repeat completion and dispatch of four when only three are available. E74, E79–80.
- [ ] **B7** Purchase ten and accept six with no purchase tax. Reject return of seven. Return two, ship and complete. Expect $20 supplier credit, zero input tax change, two units out. Block cancellation unless the reversal restores all effects.
- [ ] **B8–B9** Make two outputs from four $10 components. Debit WIP $40 and credit raw stock $40, then debit finished stock $40 and credit WIP $40. Finished cost $20 each. Require WIP zero. Reject empty recipe, terminal status on creation, unapproved excess quantity and a second completion.
- [x] **Transfers** Reject identical source and destination. Submit, approve with another user and dispatch two. Dispatcher cannot receive. Other owner receives two. Reject repeat. Verify transit zero and destination two. E134–144.
- [x] **Journals** Reject $10 debit versus $9.99 credit and cashier posting. Save balanced draft, post independently, reject second posting, reverse once and block repeat. E98–99, E106–107, E130–132.
- [ ] Post the same $10 voucher directly with calendar date. Expect one journal and identical account effects. **Failed** E105. Test a locked date and an uncovered date with all document types.
- [x] **Assets** Register a $1,200 machine over five years, zero salvage, Dec 1 acquisition. Duplicate acquisition rejected. Dec 31 charge $19.71 posted once under current calculation. Second run $0. E151–155.
- [ ] At Dec 15 verify future charge does not distort as-of register reporting. After depreciation dispose at $1,200. Expected gain $19.71, gross and accumulated balances zero for that asset. Disposal currently unavailable.
- [ ] **Master records** Leave customer and supplier names blank, then try spaces and duplicate external IDs through list, inline creation and CSV. Expect no unnamed records and a clear row-level error. Blank UI saves failed this control.
- [ ] **Overpayment** Pay $80 on a $70 balance with $70 allocated. Expect $10 unused credit or explicit rejection without posting. Refund $10 once and tie bank to customer history. Test credit limit, discount and write-off at approval threshold ±$0.01.
- [ ] **Cancellation** Reserve ten, cancel before picking and verify ten available. After shipping six cancel four only. Keep six delivered, $132 invoice and original cost. Check deposits are refunded or transferred with authorization.

## C. Remaining acceptance gates

- [ ] For each [screen](audit-screens.md) verify visible actions, required fields, inaccessible roles, branch switching, empty and populated records, slow or failed saves, double submits, back navigation and fresh login. Attach evidence per action. Confirm exported rows and totals against displayed filters, including inactive records, CSV quoting and mixed currencies.
- [ ] Run a migrated prior-month close. Compare historical aging before and after later receipts. Verify year end, retained earnings, FX revaluation, controlled reopening and changes by user and date. Reconcile each control by branch and currency.
- [ ] Test serial and batch expiry, reorder threshold, two simultaneous warehouse picks, landed costs, work order scrap, material returns, routing time, cost variance and settlement.
- [ ] Run two cashiers with a $50 float and a $22 sale. Disconnect after checkout, reconnect and expect $72 once. Test cash-up variance, printer failure and fiscal rejection with test devices. Reconcile accepted receipts, credit references and VAT output to the GL.
- [ ] Exercise CRM commission reversal, vehicle fee retry, freight cost allocation, one seat requested twice, kitchen cancellation, leave overlap, employee termination access and independent approvals. Confirm desktop and mobile recovery on supported devices.
- [ ] Verify tenant isolation with two companies. Test supplier maintenance versus disbursement, delegation expiry, override reasons and audit export. Demonstrate backup restoration and reconciliation after recovery.
- [ ] Operations signs stock and fulfilment. Finance signs bank, AR, AP, tax, inventory, WIP, assets, close and corrections. QA attaches regression results. Sponsor records scope, unresolved risks and date. Do not sign off any affected workflow while its release blockers remain open.

Release ______ · Company ______ · Operations ______ · Finance ______ · QA ______ · Sponsor ______ · Date ______

