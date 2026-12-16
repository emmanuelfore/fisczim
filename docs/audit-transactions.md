# Transaction evidence

[Findings](audit-results.md)

Sequential observation IDs for the native PostgreSQL run. Main owner is A, second owner B, cashier C. HTTP success indicates application acceptance only. The output is condensed to operational fields. Negative tests intentionally include rejected requests and incomplete payloads. Times, generated identifiers and long lists are abbreviated.

| ID | User | Operation | Inputs | HTTP | Observed response |
|---|---|---|---|---|---|
| 1 | A | quotations | {"companyId":1,"customerId":1,"quotationNumber":"Q01","currency":"USD","subtotal":"200","total":"200","taxAmount":"0","status":"approved","items":[{"productId":1,"description":"Test Item","quantity":"10","unitPrice":"20","taxRate":"0","total":"200","lineTotal":"200"}]} | 201 | {"id":1,"customerId":1,"total":"220.00","status":"approved"} |
| 2 | A | companies/1/purchase-orders | {"supplierId":1,"status":"SENT","items":[{"productId":1,"quantity":10,"unitCost":10,"taxRate":0}]} | 201 | {"id":1,"supplierId":1,"status":"SENT"} |
| 3 | A | purchase-orders/1/create-gdn | {} | 201 | Draft GRV created from purchase order. GDN 1 DRAFT |
| 4 | A | sales-orders/from-quotation | {"quotationId":1} | 201 | {"id":1,"customerId":1,"total":"220.00","status":"confirmed"} |
| 5 | A | companies/1/gdns/1/confirm | {"supplierId":1,"grvNumber":"AUD-01","items":[{"productId":1,"quantity":10,"unitCost":10,"taxRate":0,"draftLineId":1,"id":1}]} | 200 | GDN confirmed and stock posted |
| 6 | A | sales-orders/1/draft-invoice | {} | 409 | Dispatch the order before creating a draft invoice |
| 7 | A | sales-orders/1/dispatch | {} | 400 | Confirm picking before dispatch |
| 8 | A | sales-orders/1/pick-list | {"locationId":1} | 200 | {} |
| 9 | A | companies/1/gdns/1/confirm | {"supplierId":1,"grvNumber":"AUD-01","items":[{"productId":1,"quantity":10,"unitCost":10,"taxRate":0,"draftLineId":1,"id":1}]} | 409 | This GDN has already been processed. |
| 10 | A | companies/1/supplier-invoices | {"supplierId":1,"invoiceNumber":"AP001","date":"2026-12-15T16:11:36.948Z","totalAmount":"100","taxAmount":"0","currency":"USD","purchaseOrderId":1,"referenceGdnId":1,"grvReference":"AUD-01","items":[{"productId":1,"quantity":10,"unitPrice":10}]} | 201 | {"id":1,"supplierId":1,"invoiceNumber":"AP001","totalAmount":"100.00","status":"unpaid","paidAmount":"0.00"} |
| 11 | A | sales-orders/1/pick-list/confirm | {"items":[{"salesOrderItemId":1,"pickedQuantity":6}]} | 200 | {} |
| 12 | A | sales-orders/1/dispatch | {} | 200 | {} |
| 13 | A | sales-orders/1/draft-invoice | {} | 201 | {"id":1,"customerId":1,"invoiceNumber":"DRAFT-SO-1-1797351097193","total":"132.00","status":"draft","paidAmount":"0.00","alreadyExists":false} |
| 14 | A | companies/1/supplier-payments | {"companyId":1,"supplierId":1,"supplierInvoiceId":1,"amount":"100","paymentMethod":"Bank","currency":"USD"} | 400 | [ { "code": "invalid_type", "expected": "string", "received": "undefined", "path": [ "method" ], "message": "Required" } ] |
| 15 | A | invoices/1 | {"status":"issued"} | 200 | {"id":1,"customerId":1,"invoiceNumber":"INV-001","total":"132.00","status":"issued","paidAmount":"0.00"} |
| 16 | A | companies/1/supplier-payments | {"companyId":1,"supplierId":1,"supplierInvoiceId":1,"amount":"100","method":"Bank","currency":"USD"} | 201 | {"id":1,"supplierId":1,"amount":"100.00"} |
| 17 | A | sales-orders/1/pick-list | {"locationId":1,"nextBatch":true} | 200 | {} |
| 18 | A | sales-orders/1/pick-list/confirm | {"items":[{"salesOrderItemId":1,"pickedQuantity":4}]} | 200 | {} |
| 19 | A | sales-orders/1/dispatch | {} | 200 | {} |
| 20 | A | sales-orders/1/draft-invoice | {} | 200 | {"id":1,"customerId":1,"invoiceNumber":"INV-001","total":"132.00","status":"issued","paidAmount":"0.00","alreadyExists":true} existing |
| 21 | A | sales-orders/1/draft-invoice | {"deliveryId":2} | 201 | {"id":2,"customerId":1,"invoiceNumber":"DRAFT-SO-1-1797351127271","total":"88.00","status":"draft","paidAmount":"0.00","alreadyExists":false} |
| 22 | A | invoices/2 | {"status":"issued"} | 200 | {"id":2,"customerId":1,"invoiceNumber":"INV-002","total":"88.00","status":"issued","paidAmount":"0.00"} |
| 23 | A | companies/1/supplier-payments | {"companyId":1,"supplierId":1,"supplierInvoiceId":1,"amount":"100","method":"Bank","currency":"USD"} | 400 | Supplier bill AP001 is already fully paid |
| 24 | A | accounting/receipts/customer | {"customerId":1,"amount":150,"paymentMethod":"Bank","allocations":[{"invoiceId":1,"amount":132},{"invoiceId":2,"amount":18}]} | 201 | {} receipt 1 |
| 25 | A | accounting/receipts/customer | {"customerId":1,"amount":70.01,"paymentMethod":"Bank","allocations":[{"invoiceId":2,"amount":70.01}]} | 400 | Allocation exceeds remaining balance of USD 70.00. Refresh the document and try again. |
| 26 | A | accounting/receipts/customer | {"customerId":1,"amount":70,"paymentMethod":"Bank","allocations":[{"invoiceId":2,"amount":70}]} | 201 | {} receipt 3 |
| 27 | A | accounting/receipts/customer | {"customerId":1,"amount":70,"paymentMethod":"Bank","allocations":[{"invoiceId":2,"amount":70}]} | 400 | Cannot allocate a payment to a document marked paid |
| 28 | A | accounting/trial-balance |  | 200 | {} |
| 29 | A | accounting/reports/profit-and-loss |  | 200 | {"revenue":200,"costOfSales":100,"grossProfit":100,"otherIncome":0,"operatingExpenses":0,"financeCosts":0,"otherExpenses":0,"netProfit":100} |
| 30 | A | accounting/reports/balance-sheet |  | 200 | {"assets":120,"liabilities":20,"equity":0,"liabilitiesAndEquity":120,"equationDifference":0} |
| 31 | A | accounting/reports/ar-aging |  | 200 | [] |
| 32 | A | accounting/reports/ap-aging |  | 200 | [] |
| 33 | A | accounting/reconciliation/statements | {"statementDate":"2026-12-15","closingBalance":120,"accountId":22,"lines":[{"amount":-100,"date":"2026-12-15","description":"AUD -100"},{"amount":150,"date":"2026-12-15","description":"AUD 150"},{"amount":70,"date":"2026-12-15","description":"AUD 70"}]} | 400 | Select the bank statement currency |
| 34 | A | accounting/reconciliation/statements/1/auto-match | {} | 404 | Bank statement not found for this company |
| 35 | A | accounting/reconciliation/statements/1/lines |  | 200 | [] |
| 36 | A | accounting/reconciliation/statements | {"statementDate":"2026-12-15","closingBalance":120,"accountId":22,"lines":[{"amount":-100,"date":"2026-12-15","description":"AUD -100"},{"amount":150,"date":"2026-12-15","description":"AUD 150"},{"amount":70,"date":"2026-12-15","description":"AUD 70"}]} | 400 | Select the bank statement currency |
| 37 | A | accounting/reconciliation/create-match | {"statementLineId":1} | 404 | Bank statement line not found for this company |
| 38 | A | accounting/periods | {"name":"November","startDate":"2026-11-01","endDate":"2026-11-30","status":"LOCKED"} | 200 | {"id":1,"status":"LOCKED"} |
| 39 | A | accounting/receipts/customer | {"paymentDate":"2026-11-15","amount":25,"customerId":1} | 400 | Customer receipt posting is blocked because November is locked. |
| 40 | A | accounting/periods | {"name":"Overlap","startDate":"2026-11-10","endDate":"2026-11-19"} | 400 | Financial period dates overlap an existing period |
| 41 | A | accounting/reconciliation/statements | {"statementDate":"2026-12-15","closingBalance":120,"currency":"USD","accountId":22,"lines":[{"amount":-100,"date":"2026-12-15","description":"AUD -100"},{"amount":150,"date":"2026-12-15","description":"AUD 150"},{"amount":70,"date":"2026-12-15","description":"AUD 70"}]} | 200 | {"id":1} |
| 42 | A | accounting/reconciliation/statements/1/auto-match | {} | 200 | {"success":true,"matchedCount":3} |
| 43 | A | accounting/reconciliation/statements/1/lines |  | 200 | [{"id":1,"statementId":1,"date":"2026-12-15T00:00:00.000Z","description":"AUD -100","amount":"-100.00","isReconciled":true,"matchedLedgerEntryId":11,"createdAt":"2026-12-15T18:13:44.702Z"},{"id":2,"statementId":1,"date":"2026-12-15T00:00:00 |
| 44 | A | accounting/reconciliation/statements | {"statementDate":"2026-12-15","closingBalance":120,"currency":"USD","accountId":22,"lines":[{"amount":-100,"date":"2026-12-15","description":"AUD -100"},{"amount":150,"date":"2026-12-15","description":"AUD 150"},{"amount":70,"date":"2026-12-15","description":"AUD 70"}]} | 200 | {"id":2} |
| 45 | A | accounting/reconciliation/create-match | {"statementLineId":1} | 501 | Manual bank reconciliation match is not implemented. Nothing was saved or posted. |
| 46 | A | accounting/reconciliation/statements/2/auto-match | {} | 200 | {"success":true,"matchedCount":0} |
| 47 | A | accounting/reconciliation/create-match | {"statementLineId":4} | 501 | Manual bank reconciliation match is not implemented. Nothing was saved or posted. |
| 48 | A | invoices/1/credit-note | {} | 422 | Enter a reason for the credit note. |
| 49 | A | invoices/1/credit-note | {"reason":"Customer returned goods","items":[{"productId":1,"quantity":7}]} | 201 | {"id":3,"customerId":1,"invoiceNumber":"CN-001","total":"154.00","status":"draft","paidAmount":"0.00"} |
| 50 | A | invoices/1/credit-note | {"reason":"Customer returned goods","items":[{"productId":1,"quantity":2}]} | 201 | {"id":4,"customerId":1,"invoiceNumber":"CN-002","total":"44.00","status":"draft","paidAmount":"0.00"} |
| 51 | A | invoices/3 | {"status":"issued"} | 200 | {"id":3,"customerId":1,"invoiceNumber":"CN-001","total":"154.00","status":"issued","paidAmount":"0.00"} |
| 52 | A | invoices/4 | {"status":"issued"} | 200 | {"id":4,"customerId":1,"invoiceNumber":"CN-002","total":"44.00","status":"issued","paidAmount":"0.00"} |
| 53 | A | companies/1/reports/stock-valuation |  | 200 | [] |
| 54 | A | companies/1/products |  | 200 | Product 1, default tracking disabled, quantity 10 |
| 55 | A | accounting/reports/ar-aging |  | 200 | [{"customerId":1,"customerName":"Test Buyer","current":-198,"days30":0,"days60":0,"days90":0,"over90":0,"total":-198}] |
| 56 | A | accounting/reports/profit-and-loss |  | 200 | {"revenue":20,"costOfSales":100,"grossProfit":-80,"otherIncome":0,"operatingExpenses":0,"financeCosts":0,"otherExpenses":0,"netProfit":-80} |
| 57 | A | accounting/reports/balance-sheet |  | 200 | {"assets":-78,"liabilities":2,"equity":0,"liabilitiesAndEquity":-78,"equationDifference":0} |
| 58 | A | companies/1/inventory/location-stocks |  | 400 | locationId query param is required. |
| 59 | A | accounting/revaluation | {"cutOffDate":"2026-12-15"} | 501 | FX revaluation is not implemented. Nothing was saved or posted. |
| 60 | A | accounting/fixed-assets/1/dispose | {} | 501 | Fixed asset disposal is not implemented. Nothing was saved or posted. |
| 61 | A | accounting/allocations |  | 501 | Cost allocation rules is not implemented. Nothing was saved or posted. |
| 62 | A | companies/1/accounting/consolidated-trial-balance |  | 501 | Consolidated group trial balance is not implemented. Nothing was saved or posted. |
| 63 | A | companies/1/accounting/run-eliminations | {} | 501 | Consolidation eliminations is not implemented. Nothing was saved or posted. |
| 64 | A | companies/1/inventory/batch-stock-in | {"supplierId":1,"grvNumber":"TRACK","items":[{"productId":2,"quantity":10,"unitCost":10}]} | 201 | Batch stock recorded successfully |
| 65 | A | quotations | {"companyId":1,"customerId":1,"quotationNumber":"Q02","currency":"USD","subtotal":"200","total":"200","taxAmount":"0","status":"approved","items":[{"productId":2,"description":"Test Item","quantity":"10","unitPrice":"20","taxRate":"0","total":"200","lineTotal":"200"}]} | 201 | {"id":2,"customerId":1,"total":"220.00","status":"approved"} |
| 66 | A | sales-orders/from-quotation | {"quotationId":2} | 201 | {"id":2,"customerId":1,"total":"220.00","status":"confirmed"} |
| 67 | A | sales-orders/2/pick-list | {"locationId":1} | 200 | {} |
| 68 | A | sales-orders/2/pick-list/confirm | {"items":[{"salesOrderItemId":2,"pickedQuantity":6}]} | 200 | {} |
| 69 | A | sales-orders/2/dispatch | {} | 200 | {} |
| 70 | A | sales-orders/2/draft-invoice | {} | 201 | {"id":5,"customerId":1,"invoiceNumber":"DRAFT-SO-2-1797351353661","total":"132.00","status":"draft","paidAmount":"0.00","alreadyExists":false} |
| 71 | A | invoices/5 | {"status":"issued"} | 200 | {"id":5,"customerId":1,"invoiceNumber":"INV-003","total":"132.00","status":"issued","paidAmount":"0.00"} |
| 72 | A | companies/1/reports/stock-valuation |  | 200 | [{"productId":2,"name":"Tracked item","sku":"TEST2","category":null,"stockLevel":"10.00","currency":"USD","unitCost":"10.0000","valuationMethod":"WAC","totalValuation":100,"totalValue":"100.00"}] |
| 73 | A | companies/1/stock-takes | {"items":[{"productId":2,"systemCount":4,"physicalCount":3,"unitCost":10}]} | 201 | {"id":1,"status":"draft"} |
| 74 | A | stock-takes/1/complete | {} | 403 | You cannot approve or reject your own request |
| 75 | B | stock-takes/1/complete | {} | 200 | Stock take completed and inventory adjusted |
| 76 | A | companies/1/reports/stock-valuation |  | 200 | [{"productId":2,"name":"Tracked item","sku":"TEST2","category":null,"stockLevel":"3.00","currency":"USD","unitCost":"10.0000","valuationMethod":"WAC","totalValuation":30,"totalValue":"30.00"}] |
| 77 | A | sales-orders/2/pick-list | {"locationId":1,"nextBatch":true} | 200 | {} |
| 78 | A | sales-orders/2/pick-list/confirm | {"items":[{"salesOrderItemId":2,"pickedQuantity":9}]} | 200 | {} |
| 79 | A | sales-orders/2/dispatch | {} | 409 | Insufficient stock for Test Item |
| 80 | B | stock-takes/1/complete | {} | 409 | Stock take is completed and cannot be completed again |
| 81 | A | companies/1/inventory/batch-stock-in | {"supplierId":1,"grvNumber":"NEG","items":[{"productId":2,"quantity":-1,"unitCost":10}]} | 201 | Batch stock recorded successfully |
| 82 | A | companies/1/supplier-invoices | {"supplierId":1,"invoiceNumber":"AP001","date":"2026-12-15T16:17:23.201Z","totalAmount":"100","taxAmount":"0","currency":"USD","purchaseOrderId":1,"referenceGdnId":1,"grvReference":"AUD-01","items":[{"productId":1,"quantity":10,"unitPrice":10}]} | 400 | Supplier invoice number AP001 already exists for this company. |
| 83 | A | companies/1/inventory/batch-stock-in | {"supplierId":1,"grvNumber":"ZERO","items":[{"productId":2,"quantity":0,"unitCost":10}]} | 201 | Batch stock recorded successfully |
| 84 | A | companies/1/inventory/batch-stock-in | {"supplierId":1,"grvNumber":"TRACK","items":[{"productId":2,"quantity":10,"unitCost":10}]} | 201 | Batch stock recorded successfully |
| 85 | A | accounting/receipts/customer | {"customerId":1,"amount":20,"reference":"TEST-RETRY","allocations":[{"invoiceId":5,"amount":20}]} key same-token | 201 | {} receipt 5 |
| 86 | A | accounting/receipts/customer | {"customerId":1,"amount":20,"reference":"TEST-RETRY","allocations":[{"invoiceId":5,"amount":20}]} key same-token | 201 | {} receipt 6 |
| 87 | A | sales-orders/2/dispatch | {} | 200 | {} |
| 88 | A | invoices/from-sales-order | {"salesOrderId":2} | 200 | {"id":5,"customerId":1,"invoiceNumber":"INV-003","total":"132.00","status":"partial","paidAmount":"40.00","alreadyExists":true} existing |
| 89 | A | quotations | {"companyId":1,"customerId":1,"quotationNumber":"Q02","currency":"USD","subtotal":"200","total":"200","taxAmount":"0","status":"approved","items":[{"productId":2,"description":"Test Item","quantity":"10","unitPrice":"20","taxRate":"0","total":"200","lineTotal":"200"}]} | 201 | {"id":3,"customerId":1,"total":"220.00","status":"approved"} |
| 90 | A | sales-orders/from-quotation | {"quotationId":3} | 201 | {"id":3,"customerId":1,"total":"220.00","status":"confirmed"} |
| 91 | A | sales-orders/3/pick-list | {"locationId":1} | 200 | {} |
| 92 | A | sales-orders/3/pick-list/confirm | {"items":[{"salesOrderItemId":3,"pickedQuantity":2}]} | 200 | {} |
| 93 | A | sales-orders/3/dispatch | {} | 200 | {} |
| 94 | A | invoices/from-sales-order | {"salesOrderId":3,"itemsToInvoice":[{"salesOrderItemId":3,"quantityToInvoice":2}]} | 200 | {"id":6,"customerId":1,"invoiceNumber":"INV-1797351452275","total":"44.00","status":"draft","paidAmount":"0.00"} |
| 95 | A | invoices/6/void | {"reason":"Cancel draft transaction"} | 200 | {"action":"cancelled"} |
| 96 | A | accounting/reports/ar-aging |  | 200 | [{"customerId":1,"customerName":"Test Buyer","current":-106,"days30":0,"days60":0,"days90":0,"over90":0,"total":-106}] |
| 97 | A | accounting/reports/ap-aging |  | 200 | [] |
| 98 | A | accounting/journal | {"entryDate":"2026-12-15","description":"Audit reclass","lines":[{"accountCode":"5021","type":"DEBIT","amount":10},{"accountCode":"5001","type":"CREDIT","amount":9.99}]} | 400 | Journal entry is out of balance (base currency). Debits: 10.00, Credits: 9.99 |
| 99 | C | accounting/journal | {"entryDate":"2026-12-15","description":"Audit reclass","lines":[{"accountCode":"5021","type":"DEBIT","amount":10},{"accountCode":"5001","type":"CREDIT","amount":10}]} | 403 | You do not have permission to accounting.journal.post. |
| 100 | A | accounting/journal | {"entryDate":"2026-12-15","description":"Audit reclass","lines":[{"accountCode":"5021","type":"DEBIT","amount":10},{"accountCode":"5001","type":"CREDIT","amount":10}]} key audit-reclass-001 | 400 | value.toISOString is not a function |
| 101 | A | accounting/journal | {"entryDate":"2026-12-15","description":"Audit reclass","lines":[{"accountCode":"5021","type":"DEBIT","amount":10},{"accountCode":"5001","type":"CREDIT","amount":10}]} key audit-reclass-001 | 400 | value.toISOString is not a function |
| 102 | A | accounting/audit-trail |  | 200 | [{"id":18,"companyId":1,"branchId":null,"entryDate":"2026-12-15T16:17:32.275Z","description":"COGS for Invoice INV-1797351452275","referenceType":"INVOICE","referenceId":"6","journalType":"GENERAL","status":"POSTED","approvalStatus":"APPROV |
| 103 | C | companies/1/inventory/batch-stock-in | {"supplierId":1,"grvNumber":"AUD-01","items":[{"productId":1,"quantity":10,"unitCost":10,"taxRate":0}]} | 403 | You do not have permission for direct goods receipt. Use the GDN workflow instead. |
| 104 | A | accounting/periods | {"name":"bad dates","startDate":"2026-09-30","endDate":"2026-09-01"} | 400 | Start date cannot be after end date |
| 105 | A | accounting/journal | {"entryDate":"2026-12-15","description":"Audit reclassification","referenceType":"JOURNAL","referenceId":"JV-001","lines":[{"accountId":6,"type":"DEBIT","amount":10,"memo":""},{"accountId":96,"type":"CREDIT","amount":10,"memo":""}]} | 400 | value.toISOString is not a function |
| 106 | A | accounting/journal-drafts | {"entryDate":"2026-12-15","description":"Audit reclassification","referenceType":"JOURNAL","referenceId":"JV-001","lines":[{"accountId":6,"type":"DEBIT","amount":10,"memo":""},{"accountId":96,"type":"CREDIT","amount":10,"memo":""}]} | 200 | {"id":1,"status":"DRAFT"} |
| 107 | B | accounting/journal-drafts/1/post | {} | 200 | {"id":19,"status":"POSTED"} |
| 108 | A | jobs/logs?companyId=1 |  | 200 | [] |
| 109 | A | companies/1/zimra/logs |  | 200 | [] |
| 110 | A | companies/1/inventory/expiring-batches |  | 200 | [] |
| 111 | A | companies/1/procurement/requisitions | {"departmentId":1,"costCenterId":1,"items":[{"description":"Tracked item","productId":2,"quantity":10,"unitCost":10,"requisitionItemId":1}]} | 201 | {"id":1,"status":"DRAFT","estimatedTotal":"100.00"} |
| 112 | A | companies/1/procurement/requisitions/1/submit | {} | 200 | {} |
| 113 | A | companies/1/procurement/requisitions/1/submit | {} | 409 | Requisition is already APPROVED |
| 114 | A | companies/1/procurement/requisitions/1/quotes | {"supplierId":1,"quoteNumber":"S1","items":[{"description":"Tracked item","productId":2,"quantity":10,"unitCost":10,"requisitionItemId":1}]} | 201 | {"id":1,"supplierId":1,"status":"RECEIVED","total":"100.00"} |
| 115 | A | companies/1/procurement/quotes/1/select | {} | 200 | {"id":1,"supplierId":1,"status":"SELECTED","total":"100.00"} |
| 116 | A | companies/1/procurement/requisitions/1/create-po | {} | 201 | {"id":2,"supplierId":1,"status":"SENT"} |
| 117 | A | companies/1/procurement/requisitions/1/create-po | {} | 409 | A supplier quote must be selected before creating a purchase order |
| 118 | A | purchase-orders/2/create-gdn | {} | 201 | Draft GRV created from purchase order. GDN 2 DRAFT |
| 119 | A | companies/1/gdns/2/confirm | {"supplierId":1,"grvNumber":"PART1","items":[{"quantity":6,"unitCost":10,"productId":2,"id":2,"draftLineId":2}]} | 200 | GDN confirmed and stock posted |
| 120 | A | purchase-orders/2/create-gdn | {} | 200 | A receiving document already exists for this purchase order. GDN 2 CONFIRMED |
| 121 | A | companies/1/supplier-invoices | {"supplierId":1,"invoiceNumber":"AP002","date":"2026-12-15T16:19:20.507Z","totalAmount":"100","taxAmount":"0","currency":"USD","purchaseOrderId":2,"referenceGdnId":2,"grvReference":"PART1","items":[{"productId":2,"quantity":10,"unitPrice":10}]} | 400 | Three-Way Match Failed: quantity variance 4.0000 qty / 40.00 value. A variance approval is required before this bill can be posted. |
| 122 | A | companies/1/gdns | {"gdnNumber":"PART2","purchaseOrderId":2,"supplierId":1,"items":[{"productId":2,"quantity":5,"quantityReceived":5,"unitCost":10}]} | 400 | Three-Way Match Failed: Receiving 5 would exceed the remaining ordered quantity 4 for product:2 on purchase order PO-20261215161905 (ordered 10). |
| 123 | A | companies/1/gdns | {"gdnNumber":"PART2","purchaseOrderId":2,"supplierId":1,"items":[{"productId":2,"quantity":4,"quantityReceived":4,"unitCost":10}]} | 201 | GDN recorded for admin confirmation GDN 3 DRAFT |
| 124 | A | companies/1/gdns/3/confirm | {"supplierId":1,"grvNumber":"PART2","items":[{"quantity":4,"unitCost":10,"productId":2,"id":3,"draftLineId":3}]} | 200 | GDN confirmed and stock posted |
| 125 | A | companies/1/supplier-invoices | {"supplierId":1,"invoiceNumber":"P-2","date":"2026-12-15T16:19:43.148Z","totalAmount":"60","taxAmount":"0","currency":"USD","purchaseOrderId":2,"referenceGdnId":2,"grvReference":"PART1","items":[{"productId":2,"quantity":6,"unitPrice":10}]} | 201 | {"id":2,"supplierId":1,"invoiceNumber":"P-2","totalAmount":"60.00","status":"unpaid","paidAmount":"0.00"} |
| 126 | A | companies/1/supplier-invoices | {"supplierId":1,"invoiceNumber":"P-3","date":"2026-12-15T16:19:43.237Z","totalAmount":"40","taxAmount":"0","currency":"USD","purchaseOrderId":2,"referenceGdnId":3,"grvReference":"PART2","items":[{"productId":2,"quantity":4,"unitPrice":10}]} | 201 | {"id":3,"supplierId":1,"invoiceNumber":"P-3","totalAmount":"40.00","status":"unpaid","paidAmount":"0.00"} |
| 127 | A | companies/1/supplier-payments | {"companyId":1,"supplierId":1,"supplierInvoiceId":2,"amount":"60","method":"Bank","currency":"USD"} | 201 | {"id":2,"supplierId":1,"amount":"60.00"} |
| 128 | A | companies/1/supplier-payments | {"companyId":1,"supplierId":1,"supplierInvoiceId":3,"amount":"40","method":"Bank","currency":"USD"} | 201 | {"id":3,"supplierId":1,"amount":"40.00"} |
| 129 | A | accounting/reports/ap-aging |  | 200 | [] |
| 130 | B | accounting/journal-drafts/1/post | {} | 409 | Only DRAFT journal entries can be posted (current: POSTED) |
| 131 | B | accounting/journal/19/reverse | {"reason":"Cancel reclass"} | 200 | {"success":true} |
| 132 | B | accounting/journal/19/reverse | {"reason":"Cancel reclass"} | 400 | Only POSTED journal entries can be reversed (current status: REVERSED). |
| 133 | A | companies/1/purchase-returns | {"supplierId":1,"purchaseOrderId":2,"goodsDeliveryNoteId":2,"returnNumber":"RETURN-7","reason":"Damaged units","items":[{"productId":2,"quantity":7,"unitCost":10}]} | 201 | {"id":1,"supplierId":1,"status":"DRAFT"} |
| 134 | A | companies/1/inventory/locations | {"name":"Second Warehouse","code":"TWO","type":"WAREHOUSE"} | 201 | {"id":2} |
| 135 | A | companies/1/inventory/locations |  | 200 | [{"id":1,"companyId":1,"type":"WAREHOUSE","name":"Main Warehouse","code":"MAIN-WAREHOUSE","address":null,"branchId":null,"departmentId":null,"isDefaultReceiving":true,"isDefaultDispatch":true,"isActive":true,"createdAt":"2026-12-15T18:11:29 |
| 136 | A | companies/1/inventory/transfers | {"fromLocationId":1,"toLocationId":1,"items":[{"productId":2,"quantity":2,"unitCost":10}]} | 400 | Select different source and destination locations. |
| 137 | A | companies/1/inventory/transfers | {"fromLocationId":1,"toLocationId":2,"items":[{"productId":2,"quantity":2,"unitCost":10}]} | 201 | Transfer order created DRAFT |
| 138 | A | companies/1/inventory/transfers/1/submit | {} | 200 | Transfer submitted for approval PENDING_APPROVAL |
| 139 | B | companies/1/inventory/transfers/1/approve | {} | 200 | Transfer approved successfully APPROVED |
| 140 | A | companies/1/inventory/transfers/1/dispatch | {} | 200 | Transfer dispatched successfully IN_TRANSIT |
| 141 | A | companies/1/inventory/transfers/1/receive | {} | 403 | You cannot receive a transfer you dispatched |
| 142 | A | companies/1/inventory/transfers/1/receive | {} | 403 | You cannot receive a transfer you dispatched |
| 143 | B | companies/1/inventory/transfers/1/receive | {} | 200 | Transfer received and stock posted RECEIVED |
| 144 | B | companies/1/inventory/transfers/1/receive | {} | 400 | Only in-transit transfers can be received. |
| 145 | A | purchase-returns/1/status | {"status":"SHIPPED"} | 400 | A draft purchase return must first be Approved. |
| 146 | A | purchase-returns/1/status | {"status":"APPROVED"} | 200 | {"id":1,"supplierId":1,"status":"APPROVED"} |
| 147 | A | purchase-returns/1/status | {"status":"SHIPPED"} | 200 | {"id":1,"supplierId":1,"status":"SHIPPED"} |
| 148 | A | purchase-returns/1/status | {"status":"COMPLETED"} | 200 | {"id":1,"supplierId":1,"status":"COMPLETED"} |
| 149 | A | purchase-returns/1/status | {"status":"CANCELLED"} | 200 | {"id":1,"supplierId":1,"status":"CANCELLED"} |
| 150 | A | companies/1/manufacturing/bom | {"productId":3,"name":"Kit","items":[{"componentProductId":2,"quantity":2,"unitOfMeasure":"each"}]} | 201 | {"id":1} |
| 151 | A | accounting/fixed-assets | {"name":"Machine","purchaseDate":"2026-12-01","purchasePrice":1200,"usefulLifeYears":5,"assetAccountId":42,"depreciationExpenseAccountId":103,"accumulatedDepreciationAccountId":46,"requestId":"28d7a4b7-472c-4bd4-ba95-084c08a452b9","fundingId":22} | 201 | {"id":1,"status":"ACTIVE"} |
| 152 | A | accounting/fixed-assets | {"name":"Machine","purchaseDate":"2026-12-01","purchasePrice":1200,"usefulLifeYears":5,"assetAccountId":42,"depreciationExpenseAccountId":103,"accumulatedDepreciationAccountId":46,"requestId":"28d7a4b7-472c-4bd4-ba95-084c08a452b9","fundingId":22} | 400 | Acquisition already posted. Refresh the asset register. |
| 153 | A | accounting/fixed-assets/depreciate | {"date":"2026-12-31"} | 200 | {"success":true,"amount":19.71} |
| 154 | A | accounting/fixed-assets/depreciate | {"date":"2026-12-31"} | 200 | {"success":true,"amount":0} |
| 155 | A | accounting/fixed-assets |  | 200 | [{"id":1,"companyId":1,"branchId":null,"name":"Machine","description":null,"serialNumber":null,"purchaseDate":"2026-12-01T00:00:00.000Z","purchasePrice":"1200.00","salvageValue":"0.00","usefulLifeYears":5,"depreciationMethod":"STRAIGHT_LINE |
| 156 | A | companies/1/manufacturing/production-runs | {"bomId":1,"plannedQuantity":2} | 201 | {"id":2,"status":"PLANNED"} |
| 157 | A | companies/1/manufacturing/production-runs/1/release | {"goodQuantity":2} | 200 | {"id":1,"status":"RELEASED"} |
| 158 | A | companies/1/manufacturing/production-runs/1/start | {"goodQuantity":2} | 200 | {"id":1,"status":"IN_PROGRESS"} |
| 159 | A | companies/1/manufacturing/production-runs/1/complete | {"goodQuantity":2} | 200 | {"id":1,"status":"COMPLETED"} |
| 160 | A | companies/1/manufacturing/production-runs/1/complete | {"goodQuantity":2} | 400 | Production run already completed |
| 161 | A | companies/1/manufacturing/production-runs | {"bomId":1,"plannedQuantity":2,"status":"COMPLETED"} | 201 | {"id":3,"status":"COMPLETED"} |
| 162 | A | companies/1/manufacturing/production-runs/2/release | {"goodQuantity":2} | 200 | {"id":2,"status":"RELEASED"} |
| 163 | A | companies/1/manufacturing/production-runs/2/start | {"goodQuantity":2} | 200 | {"id":2,"status":"IN_PROGRESS"} |
| 164 | A | companies/1/manufacturing/production-runs/2/complete | {"goodQuantity":2} | 200 | {"id":2,"status":"COMPLETED"} |
| 165 | A | companies/1/manufacturing/production-runs/2/complete | {"goodQuantity":2} | 400 | Production run already completed |
| 166 | A | companies/1/manufacturing/bom | {"productId":3,"name":"Kit2","lines":[{"componentProductId":2,"quantity":2,"unitOfMeasure":"each"}]} | 201 | {"id":2} |
| 167 | A | companies/1/manufacturing/production-runs | {"bomId":2,"plannedQuantity":2} | 201 | {"id":4,"status":"PLANNED"} |
| 168 | A | companies/1/manufacturing/production-runs/4/release | {"goodQuantity":2} | 200 | {"id":4,"status":"RELEASED"} |
| 169 | A | companies/1/manufacturing/production-runs/4/start | {"goodQuantity":2} | 200 | {"id":4,"status":"IN_PROGRESS"} |
| 170 | A | companies/1/manufacturing/production-runs/4/complete | {"goodQuantity":2} | 200 | {"id":4,"status":"COMPLETED"} |
