# Web audit by screen

[Decision and findings](audit-results.md) · [Observed controls](audit-controls.md) · [Business tests](audit-transactions.md)

Native PostgreSQL, Chrome 1440 × 940, owner session except public entry. ID 1 was used for detail links except production run 4 after run 1 failed to load. A render means visible text was captured. It gives no assurance over data accuracy. Refresh was retested for department-dependent pages. The device was unconfigured, so repeated fiscal status 400 responses are counted separately. Calls include background requests. See the controls file for specific actions.

| ID | Module | Attempted path | Observed result | Calls requiring review |
|---|---|---|---|---|
| [W001](audit-controls.md#w001) | Platform | `/auth` | Rendered | — |
| [W002](audit-controls.md#w002) | Platform | `/forgot-password` | Rendered | — |
| [W003](audit-controls.md#w003) | Platform | `/reset-password` | Rendered | — |
| [W004](audit-controls.md#w004) | Sales | `/pos-login` | Rendered | — |
| [W005](audit-controls.md#w005) | Platform | `/onboarding` | Redirect → /auth | — |
| [W006](audit-controls.md#w006) | Platform | `/dashboard` | Rendered | — |
| [W007](audit-controls.md#w007) | Sales | `/invoices` | Rendered | — |
| [W008](audit-controls.md#w008) | Sales | `/invoices/new` | Rendered with request error | 401 /api/v1/payroll/departments |
| [W009](audit-controls.md#w009) | Sales | `/invoice-templates` | Rendered | — |
| [W010](audit-controls.md#w010) | Sales | `/invoices/:id` | Rendered | — |
| [W011](audit-controls.md#w011) | Sales | `/customers` | Rendered | — |
| [W012](audit-controls.md#w012) | Sales | `/customers/:id` | Rendered | — |
| [W013](audit-controls.md#w013) | Purchasing | `/suppliers` | Rendered | — |
| [W014](audit-controls.md#w014) | Purchasing | `/expenses` | Rendered with request error | 401 /api/v1/payroll/departments |
| [W015](audit-controls.md#w015) | Stock | `/inventory/reports/projected-sales` | Rendered with request error | 404 /api/companies/1/reports/inventory-projection-data |
| [W016](audit-controls.md#w016) | Stock | `/inventory/reports/replenishment` | Rendered with request error | 404 /api/companies/1/reports/inventory-projection-data |
| [W017](audit-controls.md#w017) | Stock | `/inventory/reports/stock-takes` | Rendered | — |
| [W018](audit-controls.md#w018) | Stock | `/inventory/reports/transfers` | Rendered | — |
| [W019](audit-controls.md#w019) | Stock | `/inventory/reports/ledger` | Rendered | — |
| [W020](audit-controls.md#w020) | Stock | `/inventory/reports/overview` | Rendered | — |
| [W021](audit-controls.md#w021) | Stock | `/inventory/reports/historical` | Rendered | — |
| [W022](audit-controls.md#w022) | Stock | `/inventory/reports/dead-stock` | Rendered | — |
| [W023](audit-controls.md#w023) | Stock | `/inventory/reports/production` | Rendered with request error | 404 /api/companies/1/inventory/production-runs |
| [W024](audit-controls.md#w024) | Production | `/inventory/production` | Rendered | — |
| [W025](audit-controls.md#w025) | Production | `/manufacturing/bom` | Rendered | — |
| [W026](audit-controls.md#w026) | Production | `/manufacturing/bom/new` | Rendered | — |
| [W027](audit-controls.md#w027) | Production | `/manufacturing/production-runs` | Rendered | — |
| [W028](audit-controls.md#w028) | Production | `/manufacturing/work-orders` | Redirect → /manufacturing/production-runs | 404 /api/companies/1/inventory/production-runs |
| [W029](audit-controls.md#w029) | Production | `/manufacturing/production-runs/new` | Rendered | — |
| [W030](audit-controls.md#w030) | Production | `/manufacturing/production-runs/:id` | Rendered | — |
| [W031](audit-controls.md#w031) | Production | `/manufacturing/work-centers` | Rendered | — |
| [W032](audit-controls.md#w032) | Production | `/manufacturing/standard-costs` | Rendered | — |
| [W033](audit-controls.md#w033) | Production | `/manufacturing/routings` | Rendered | — |
| [W034](audit-controls.md#w034) | Production | `/manufacturing/mrp` | Rendered | — |
| [W035](audit-controls.md#w035) | Production | `/manufacturing/reports` | Rendered | — |
| [W036](audit-controls.md#w036) | Production | `/manufacturing` | Rendered | — |
| [W037](audit-controls.md#w037) | Purchasing | `/inventory/procurement-requisitions` | Rendered with request error | 401 /api/v1/payroll/departments |
| [W038](audit-controls.md#w038) | Purchasing | `/inventory/purchase-orders` | Rendered | — |
| [W039](audit-controls.md#w039) | Purchasing | `/inventory/purchase-orders/new` | Rendered with request error | 401 /api/v1/payroll/departments |
| [W040](audit-controls.md#w040) | Purchasing | `/inventory/purchase-orders/:id` | Rendered | — |
| [W041](audit-controls.md#w041) | Purchasing | `/inventory/purchase-returns` | Rendered | — |
| [W042](audit-controls.md#w042) | Purchasing | `/inventory/purchase-returns/new` | Rendered | — |
| [W043](audit-controls.md#w043) | Purchasing | `/inventory/purchase-returns/:id` | Rendered | — |
| [W044](audit-controls.md#w044) | Stock | `/inventory` | Rendered | — |
| [W045](audit-controls.md#w045) | Stock | `/inventory/adjustments` | Rendered | — |
| [W046](audit-controls.md#w046) | Stock | `/inventory/adjustments/report` | Rendered | — |
| [W047](audit-controls.md#w047) | Stock | `/inventory/stock-counts` | Rendered | — |
| [W048](audit-controls.md#w048) | Stock | `/inventory/bulk-adjust` | Redirect → /inventory/adjustments | — |
| [W049](audit-controls.md#w049) | Stock | `/inventory/stock-take` | Rendered | — |
| [W050](audit-controls.md#w050) | Stock | `/inventory/account` | Rendered | — |
| [W051](audit-controls.md#w051) | Stock | `/inventory/transfers` | Rendered | — |
| [W052](audit-controls.md#w052) | Stock | `/inventory/transfers/new` | Rendered | — |
| [W053](audit-controls.md#w053) | Stock | `/inventory/transfers/:id` | Rendered | — |
| [W054](audit-controls.md#w054) | Stock | `/inventory/locations` | Rendered | — |
| [W055](audit-controls.md#w055) | Purchasing | `/inventory/grvs/new` | Rendered with request error | 404 /api/accounting/accounts/1 |
| [W056](audit-controls.md#w056) | Purchasing | `/inventory/grvs/:id` | Rendered with request error | 404 /api/accounting/accounts/1 |
| [W057](audit-controls.md#w057) | Reporting | `/sales-reports/:reportKey?` | Rendered | — |
| [W058](audit-controls.md#w058) | Reporting | `/reports/inventory` | Rendered with request error | 404 /api/inventory/expiring-batches |
| [W059](audit-controls.md#w059) | Reporting | `/reports/financial` | Redirect → /accounting/reports/financial | — |
| [W060](audit-controls.md#w060) | Reporting | `/reports/daily` | Rendered | — |
| [W061](audit-controls.md#w061) | Stock | `/products/bulk-adjust` | Rendered | — |
| [W062](audit-controls.md#w062) | Stock | `/products` | Rendered | — |
| [W063](audit-controls.md#w063) | Stock | `/serial-tracking` | Rendered | — |
| [W064](audit-controls.md#w064) | Specialist | `/freight` | Rendered | — |
| [W065](audit-controls.md#w065) | Specialist | `/freight/forwarders` | Rendered | — |
| [W066](audit-controls.md#w066) | Specialist | `/freight/consignments` | Rendered | — |
| [W067](audit-controls.md#w067) | Specialist | `/freight/receiving` | Rendered | — |
| [W068](audit-controls.md#w068) | Specialist | `/freight/reports` | Rendered | — |
| [W069](audit-controls.md#w069) | Sales | `/crm` | Rendered | — |
| [W070](audit-controls.md#w070) | Sales | `/crm/enquiries` | Rendered | — |
| [W071](audit-controls.md#w071) | Sales | `/crm/commissions` | Rendered | — |
| [W072](audit-controls.md#w072) | Specialist | `/vehicles` | Rendered | — |
| [W073](audit-controls.md#w073) | Specialist | `/vehicles/profitability` | Rendered | — |
| [W074](audit-controls.md#w074) | Specialist | `/vehicles/costing` | Rendered | — |
| [W075](audit-controls.md#w075) | Specialist | `/vehicles/statements` | Rendered | — |
| [W076](audit-controls.md#w076) | Specialist | `/vehicles/agreements` | Rendered | — |
| [W077](audit-controls.md#w077) | Specialist | `/vehicles/:id` | Rendered | — |
| [W078](audit-controls.md#w078) | Sales | `/services` | Redirect → /products | — |
| [W079](audit-controls.md#w079) | Finance | `/tax-config` | Rendered | — |
| [W080](audit-controls.md#w080) | Platform | `/settings` | Rendered | — |
| [W081](audit-controls.md#w081) | Platform | `/approvals` | Rendered | — |
| [W082](audit-controls.md#w082) | Finance | `/currencies` | Redirect → /settings | — |
| [W083](audit-controls.md#w083) | Platform | `/audit-logs` | Rendered | — |
| [W084](audit-controls.md#w084) | Platform | `/team-settings` | Rendered | — |
| [W085](audit-controls.md#w085) | Platform | `/system/mx-3f7a` | Rendered | — |
| [W086](audit-controls.md#w086) | Reporting | `/reports/pos` | Rendered | — |
| [W087](audit-controls.md#w087) | Reporting | `/reports/tax` | Rendered with request error | 404 /api/companies/1/zimra-logs |
| [W088](audit-controls.md#w088) | Reporting | `/reports/branches` | Rendered | — |
| [W089](audit-controls.md#w089) | Reporting | `/reports/customer-statements` | Rendered | — |
| [W090](audit-controls.md#w090) | Reporting | `/reports/supplier-statements` | Rendered | — |
| [W091](audit-controls.md#w091) | Reporting | `/reports/cash-collection` | Rendered | — |
| [W092](audit-controls.md#w092) | Reporting | `/reports/partnership-sales` | Rendered | — |
| [W093](audit-controls.md#w093) | Reporting | `/reports-module` | Redirect → /reports | — |
| [W094](audit-controls.md#w094) | Reporting | `/reports/sales` | Redirect → /sales-reports | — |
| [W095](audit-controls.md#w095) | Reporting | `/reports/sales-by-customer` | Redirect → /sales-reports/customers | — |
| [W096](audit-controls.md#w096) | Reporting | `/reports/sales-by-item` | Redirect → /sales-reports/items | — |
| [W097](audit-controls.md#w097) | Reporting | `/reports/:reportKey?` | Rendered | — |
| [W098](audit-controls.md#w098) | Sales | `/payments-received/:id?` | Rendered | — |
| [W099](audit-controls.md#w099) | Sales | `/payments/:id/preview` | Redirect → /pos | — |
| [W100](audit-controls.md#w100) | Platform | `/profile` | Rendered | — |
| [W101](audit-controls.md#w101) | Specialist | `/restaurant/layout` | Rendered | — |
| [W102](audit-controls.md#w102) | Finance | `/zimra-settings` | Rendered | — |
| [W103](audit-controls.md#w103) | Finance | `/zimra-logs` | Rendered | — |
| [W104](audit-controls.md#w104) | Platform | `/jobs` | Rendered with request error | 400 /api/jobs/logs |
| [W105](audit-controls.md#w105) | Platform | `/api-logs` | Rendered | — |
| [W106](audit-controls.md#w106) | Finance | `/fdms-test` | Rendered | — |
| [W107](audit-controls.md#w107) | Sales | `/quotations` | Rendered | — |
| [W108](audit-controls.md#w108) | Sales | `/sales-orders` | Rendered | — |
| [W109](audit-controls.md#w109) | Sales | `/pick-lists` | Rendered | — |
| [W110](audit-controls.md#w110) | Sales | `/sales-orders/new` | Rendered with request error | 401 /api/v1/payroll/departments |
| [W111](audit-controls.md#w111) | Sales | `/sales-orders/:id/edit` | Rendered with request error | 401 /api/v1/payroll/departments |
| [W112](audit-controls.md#w112) | Sales | `/sales-orders/:id` | Rendered | — |
| [W113](audit-controls.md#w113) | Stock | `/compound-products/new` | Rendered | — |
| [W114](audit-controls.md#w114) | Stock | `/compound-products/:id/edit` | Rendered | — |
| [W115](audit-controls.md#w115) | Stock | `/compound-products` | Rendered | — |
| [W116](audit-controls.md#w116) | Reporting | `/sales-order-reports` | Rendered | — |
| [W117](audit-controls.md#w117) | Purchasing | `/stock-receipt` | Rendered | — |
| [W118](audit-controls.md#w118) | Sales | `/quotations/new` | Rendered with request error | 401 /api/v1/payroll/departments |
| [W119](audit-controls.md#w119) | Sales | `/quotations/:id` | Rendered with request error | 401 /api/v1/payroll/departments |
| [W120](audit-controls.md#w120) | Sales | `/recurring` | Rendered | — |
| [W121](audit-controls.md#w121) | Platform | `/subscription` | Rendered | — |
| [W122](audit-controls.md#w122) | Sales | `/pos/my-sales` | Rendered | — |
| [W123](audit-controls.md#w123) | Sales | `/pos/reports` | Redirect → /reports/pos | — |
| [W124](audit-controls.md#w124) | Sales | `/pos/all-sales` | Rendered | — |
| [W125](audit-controls.md#w125) | Sales | `/pos` | Rendered | — |
| [W126](audit-controls.md#w126) | Sales | `/pos-settings` | Redirect → /settings | — |
| [W127](audit-controls.md#w127) | Specialist | `/bus/fleet` | Rendered | — |
| [W128](audit-controls.md#w128) | Specialist | `/bus/dashboard` | Rendered | — |
| [W129](audit-controls.md#w129) | Specialist | `/bus/trips` | Rendered | — |
| [W130](audit-controls.md#w130) | Specialist | `/bus/tracking` | Rendered | — |
| [W131](audit-controls.md#w131) | Specialist | `/bus/conductors` | Rendered | — |
| [W132](audit-controls.md#w132) | Specialist | `/bus/reports/daily` | Rendered | — |
| [W133](audit-controls.md#w133) | Specialist | `/bus/reports/range` | Rendered | — |
| [W134](audit-controls.md#w134) | Specialist | `/bus/reports/conductor` | Rendered | — |
| [W135](audit-controls.md#w135) | Specialist | `/bus/reports/cashup` | Rendered | — |
| [W136](audit-controls.md#w136) | Specialist | `/bus/reports` | Redirect → /bus/reports/daily | — |
| [W137](audit-controls.md#w137) | Specialist | `/bus/trip-performance` | Rendered | — |
| [W138](audit-controls.md#w138) | Specialist | `/bus/manifest` | Redirect → /pos | — |
| [W139](audit-controls.md#w139) | Specialist | `/bus/tickets` | Rendered | — |
| [W140](audit-controls.md#w140) | Specialist | `/restaurant/kds` | Rendered | — |
| [W141](audit-controls.md#w141) | Specialist | `/restaurant/orders` | Rendered | — |
| [W142](audit-controls.md#w142) | Specialist | `/order-status` | Rendered | — |
| [W143](audit-controls.md#w143) | Finance | `/accounting/coa` | Rendered | — |
| [W144](audit-controls.md#w144) | Finance | `/accounting/segments` | Rendered | — |
| [W145](audit-controls.md#w145) | Finance | `/accounting/dashboard` | Rendered | — |
| [W146](audit-controls.md#w146) | Finance | `/accounting/opening-balances` | Rendered | — |
| [W147](audit-controls.md#w147) | Finance | `/accounting/journal` | Rendered | — |
| [W148](audit-controls.md#w148) | Finance | `/accounting/audit-trail` | Rendered | — |
| [W149](audit-controls.md#w149) | Finance | `/accounting/allocations` | Rendered | — |
| [W150](audit-controls.md#w150) | Finance | `/accounting/reports/trial-balance` | Rendered | — |
| [W151](audit-controls.md#w151) | Finance | `/accounting/reports/ledger` | Rendered | — |
| [W152](audit-controls.md#w152) | Finance | `/accounting/reports/financial` | Rendered | — |
| [W153](audit-controls.md#w153) | Finance | `/accounting/reports/balance-sheet` | Rendered | — |
| [W154](audit-controls.md#w154) | Finance | `/accounting/reports/cash-flow` | Rendered | — |
| [W155](audit-controls.md#w155) | Finance | `/accounting/accounts-receivable` | Rendered | — |
| [W156](audit-controls.md#w156) | Finance | `/accounting/accounts-payable` | Rendered | — |
| [W157](audit-controls.md#w157) | Finance | `/accounting/reports/aging` | Rendered | — |
| [W158](audit-controls.md#w158) | Finance | `/accounting/reports/cost-centers` | Rendered | — |
| [W159](audit-controls.md#w159) | Finance | `/accounting/reports/vat-return` | Rendered | — |
| [W160](audit-controls.md#w160) | Finance | `/accounting/fixed-assets` | Rendered | — |
| [W161](audit-controls.md#w161) | Finance | `/accounting/fixed-assets/depreciation` | Rendered | — |
| [W162](audit-controls.md#w162) | Finance | `/accounting/reconciliation` | Rendered | — |
| [W163](audit-controls.md#w163) | Finance | `/accounting/periods` | Rendered | — |
| [W164](audit-controls.md#w164) | Finance | `/accounting/ledger/:id` | Rendered | — |
| [W165](audit-controls.md#w165) | Finance | `/accounting/debtors/:id` | Rendered | — |
| [W166](audit-controls.md#w166) | Finance | `/accounting/creditors/:id` | Rendered | — |
| [W167](audit-controls.md#w167) | Finance | `/accounting/cashbook` | Rendered | — |
| [W168](audit-controls.md#w168) | Purchasing | `/supplier-invoices` | Rendered | — |
| [W169](audit-controls.md#w169) | Purchasing | `/supplier-invoices/new` | Rendered | — |
| [W170](audit-controls.md#w170) | Purchasing | `/supplier-invoices/:id` | Rendered | — |
| [W171](audit-controls.md#w171) | Purchasing | `/supplier-credit-notes` | Rendered | — |
| [W172](audit-controls.md#w172) | Purchasing | `/supplier-credit-notes/new` | Rendered | — |
| [W174](audit-controls.md#w174) | HR | `/hr` | Rendered | — |
| [W175](audit-controls.md#w175) | HR | `/hr/operations` | Rendered | — |
| [W179](audit-controls.md#w179) | HR | `/hr/employees` | Rendered | — |
| [W180](audit-controls.md#w180) | HR | `/hr/positions` | Rendered | — |
| [W181](audit-controls.md#w181) | HR | `/hr/sop` | Rendered | — |
| [W182](audit-controls.md#w182) | HR | `/hr/loans` | Rendered | — |
| [W183](audit-controls.md#w183) | HR | `/hr/leave` | Rendered | — |
| [W184](audit-controls.md#w184) | HR | `/hr/setup` | Rendered | — |
| [W185](audit-controls.md#w185) | HR | `/hr/setup/:legacy` | Redirect → /hr/setup | — |
| [W188](audit-controls.md#w188) | Public | `/solutions/pos` | Rendered | — |
| [W189](audit-controls.md#w189) | Public | `/solutions/hardware` | Rendered | — |
| [W190](audit-controls.md#w190) | Public | `/integrations` | Redirect → /integrations/ | — |
| [W191](audit-controls.md#w191) | Public | `/solutions` | Rendered | — |
| [W192](audit-controls.md#w192) | Public | `/` | Rendered | — |

## Additional sales report routes

| Path | Destination | Captured content sample |
|---|---|---|
| /sales-reports/summary | /sales-reports/summary | oices Currency Subtotal Tax Total 15 Dec 2026 3 USD 320.00 32.00 352.00 Select a row to view details |
| /sales-reports/customers | /sales-reports/customers | s · USD 352.00 Customer Invoices Currency Total Test Buyer 3 USD 352.00 Select a row to view details |
| /sales-reports/items | /sales-reports/items | d Currency Revenue Test Item 10.00 USD 200.00 Test Item 6.00 USD 120.00 Select a row to view details |
| /sales-reports/profitability | /sales-reports/profitability | 0.00 USD 200.00 USD 100.00 USD 100.00 50.00% Tracked item 6.00 USD 120.00 USD 60.00 USD 60.00 50.00% |
| /sales-reports/abc | /sales-reports/abc | Tracked item TEST2 6.00 USD 120.00 85.7% 85.7% 2 Class C Test Item TEST1 1.00 USD 20.00 14.3% 100.0% |
| /sales-reports/daily | /sales-reports/daily | ons Review and approve customer quotations. Partnership Sales Partner revenue share and commissions. |
| /sales-reports/orders | /sales-reports/orders | ons Review and approve customer quotations. Partnership Sales Partner revenue share and commissions. |
| /sales-reports/pos | /sales-reports/pos | ons Review and approve customer quotations. Partnership Sales Partner revenue share and commissions. |
| /sales-reports/statements | /sales-reports/statements | ons Review and approve customer quotations. Partnership Sales Partner revenue share and commissions. |
| /sales-reports/invoices | /sales-reports/invoices | ons Review and approve customer quotations. Partnership Sales Partner revenue share and commissions. |
| /sales-reports/quotations | /sales-reports/quotations | ons Review and approve customer quotations. Partnership Sales Partner revenue share and commissions. |
| /sales-reports/partnerships | /sales-reports/partnerships | ons Review and approve customer quotations. Partnership Sales Partner revenue share and commissions. |
