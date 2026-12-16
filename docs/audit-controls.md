# Control observations

[Screen results](audit-screens.md)

Only controls visible in the tested state are listed. Labels can repeat. Field text may be a placeholder or input type. Tab selection verifies active state. Dialog and export attempts verify only the recorded response. A form remaining open is inconclusive unless validation was observed. Control lists can include shared navigation.

## W001

`/auth` · Platform · Rendered · [Router](../client/src/App.tsx#L493)

- **Headings** Access your workspace
- **Visible buttons** English · Sign In · Sign Up · Forgot password? · Show password · Sign In · Sign Up
- **Fields** name@company.com · password

## W002

`/forgot-password` · Platform · Rendered · [Router](../client/src/App.tsx#L494)

- **Headings** Forgot password
- **Visible buttons** Send Reset Link
- **Fields** Enter your email

## W003

`/reset-password` · Platform · Rendered · [Router](../client/src/App.tsx#L495)

- **Headings** Invalid Link

## W004

`/pos-login` · Sales · Rendered · [Router](../client/src/App.tsx#L496)

- **Visible buttons** AUTHORIZE
- **Fields** cashier@store.com · password

## W005

`/onboarding` · Platform · Redirect → /auth · [Router](../client/src/App.tsx#L500)

- **Headings** Access your workspace
- **Visible buttons** English · Sign In · Sign Up · Forgot password? · Show password · Sign In · Sign Up
- **Fields** name@company.com · password

## W006

`/dashboard` · Platform · Rendered · [Router](../client/src/App.tsx#L502)

- **Headings** Sales Trend · Quick Actions · Recent Invoices · Recent Invoice Status · Inventory Summary · Low Stock Items · Out of Stock Items · Active Customers

## W007

`/invoices` · Sales · Rendered · [Router](../client/src/App.tsx#L505)

- **Visible buttons** Export · Create Invoice · All Statuses · All Types · All Customers · Date range · Clear filters · ALL · ISSUED · DRAFT · PAID · UNPAID · TODAY · THIS WEEK · THIS MONTH · submit · submit · submit · button · 20 · Prev · Next
- **Fields** Search invoice, customer, VAT number...

## W008

`/invoices/new` · Sales · Rendered with request error · [Router](../client/src/App.tsx#L508)

- **Headings** Invoice Setup · Line items · Notes · Banking Details · Invoice Summary
- **Visible buttons** Back · Save Draft Invoice · Preview PDF · Issue Invoice · Issue & Fiscalize · Tax Exclusive · Tax Inclusive · button · button · button · button · button · button · Select customer · Add · Add Item · Scan Barcode · Add Discount · Select Item · submit · Add Line · Save as company default · Preview PDF · Review & Issue Invoice · Issue & Fiscalize
- **Fields** date · date · Optional purchase order no. · Description (optional) · Quantity · Price · Invoice notes, terms and conditions, payment instructions, etc. · e.g. Stanbic, CBZ · Beneficiary Name · Account Number · Sort Code
- **Request exceptions** 401 /api/v1/payroll/departments

## W009

`/invoice-templates` · Sales · Rendered · [Router](../client/src/App.tsx#L511)

- **Headings** Template Designer
- **Visible buttons** Left · Header right · Comfortable · button · Save Template Settings · Modern Blue Clean SaaS-style invoice with a confident blue accent. · Executive Slate Formal, boardroom-ready layout with strong contrast. · Emerald Trade Fresh commercial styling for distributors and retailers. · Midnight Gold Premium dark header with a warm gold accent. · Minimal White Quiet whitespace, light rules, and reduced visual weight. · Classic Ledger Traditional accounting document with compact details. · Ledger Green Accounting-led layout with crisp green totals. · Boutique Rose Soft but professional styling for design-led brands. · Industrial Steel Durable, technical look for workshops and manufacturers. · Coral Studio Warm accent with a friendly service-business feel. · Legal Plain Conservative template for regulated or document-heavy teams. · Teal Horizon Balanced teal system with calm section panels. · Sunrise Amber Warm commercial document with clear totals. · Mono Precision High-legibility monochrome layout for printing. · Royal Indigo Polished indigo identity for professional services. · Clean Gray Neutral, simple, and easy for customers to scan. · Compact Pro Dense information display for long invoices. · Compact Trade Tight item rows with green accents for trade invoices and quotes. · Compact Monochrome A dense black-and-white layout for long printed invoices. · Compact Slate A short slate masthead with tightly spaced item rows. · Premium Carbon Dark premium masthead with crisp body sections. · Retail Fresh Bright, approachable retail layout with visible payment details. · Service Navy Trustworthy navy treatment for service teams and contractors.
- **Fields** color · text

## W010

`/invoices/:id` · Sales · Rendered · [Router](../client/src/App.tsx#L514)

- **Visible buttons** submit · Fiscalize · Share · Download · button · Details · Payments · ZIMRA
- **Tabs seen** Details · Payments · ZIMRA

## W011

`/customers` · Sales · Rendered · [Router](../client/src/App.tsx#L517)

- **Visible buttons** Export CSV · Import CSV · Add Customer · All Status · All Types · View Statement · button · Delete customer · submit · 20 · Prev · Next
- **Fields** Search customers, email, phone...
- **Action attempts** Import CSV → dialog opened · Add Customer → dialog opened
- **Export attempts** Export CSV → file contents unverified
- **Form probes** Import CSV → Download CSV → open · Add Customer → Save Customer → closed

## W012

`/customers/:id` · Sales · Rendered · [Router](../client/src/App.tsx#L520)

- **Headings** Test Buyer
- **Visible buttons** Back to Customers · Create Sales Order · Create Invoice · Create Quotation · Overview · Statement of Account · Exclusive Products · Save Changes · View All Invoices 1 invoices · View All Sales Orders Customer order history
- **Fields** text · text · text · text · text · text
- **Tabs seen** Overview · Statement of Account · Exclusive Products
- **Action attempts** Create Sales Order → /sales-orders/new

## W013

`/suppliers` · Purchasing · Rendered · [Router](../client/src/App.tsx#L523)

- **Visible buttons** Export CSV · Import CSV · Add Supplier · All Status · button · button · 20 · Prev · Next
- **Fields** Search suppliers...
- **Action attempts** Import CSV → dialog opened · Add Supplier → dialog opened
- **Export attempts** Export CSV → file contents unverified
- **Form probes** Import CSV → Download CSV → open · Add Supplier → Save Supplier → closed

## W014

`/expenses` · Purchasing · Rendered with request error · [Router](../client/src/App.tsx#L526)

- **Headings** 0.00 · 0
- **Visible buttons** Export · Record Expense · All Categories
- **Fields** Search expenses...
- **Request exceptions** 401 /api/v1/payroll/departments

## W015

`/inventory/reports/projected-sales` · Stock · Rendered with request error · [Router](../client/src/App.tsx#L529)

- **Visible buttons** Export CSV
- **Fields** From date · To date · 7 days 30 days 60 days 90 days · Search report
- **Request exceptions** 404 /api/companies/1/reports/inventory-projection-data

## W016

`/inventory/reports/replenishment` · Stock · Rendered with request error · [Router](../client/src/App.tsx#L532)

- **Visible buttons** Export CSV
- **Fields** From date · To date · 7 days 30 days 60 days 90 days · Search report
- **Request exceptions** 404 /api/companies/1/reports/inventory-projection-data

## W017

`/inventory/reports/stock-takes` · Stock · Rendered · [Router](../client/src/App.tsx#L535)

- **Visible buttons** Export CSV
- **Fields** From date · To date · All statuses · All stock takes · Search report

## W018

`/inventory/reports/transfers` · Stock · Rendered · [Router](../client/src/App.tsx#L538)

- **Visible buttons** Export CSV
- **Fields** From date · To date · All statuses · Search report

## W019

`/inventory/reports/ledger` · Stock · Rendered · [Router](../client/src/App.tsx#L541)

- **Visible buttons** All Movement Types
- **Fields** Search by product name or SKU... · date · date

## W020

`/inventory/reports/overview` · Stock · Rendered · [Router](../client/src/App.tsx#L544)

- **Visible buttons** All Locations
- **Fields** Search by product name or SKU...

## W021

`/inventory/reports/historical` · Stock · Rendered · [Router](../client/src/App.tsx#L547)

- **Visible buttons** Calculate Balances
- **Fields** date

## W022

`/inventory/reports/dead-stock` · Stock · Rendered · [Router](../client/src/App.tsx#L550)

- **Visible buttons** All Ageing Buckets
- **Fields** Search by part, SKU, brand, category... · date · date

## W023

`/inventory/reports/production` · Stock · Rendered with request error · [Router](../client/src/App.tsx#L553)

- **Fields** Search by batch number or notes...
- **Request exceptions** 404 /api/companies/1/inventory/production-runs

## W024

`/inventory/production` · Production · Rendered · [Router](../client/src/App.tsx#L556)

- **Visible buttons** Products · All categories · Add · Select input stock · button · Add · Select output product · button · Post Production
- **Fields** Auto-generated if blank · e.g. Hind quarter breakdown batch, bakery production run, repackaging... · Qty · Qty

## W025

`/manufacturing/bom` · Production · Rendered · [Router](../client/src/App.tsx#L559)

- **Visible buttons** New BOM
- **Action attempts** New BOM → /manufacturing/bom/new

## W026

`/manufacturing/bom/new` · Production · Rendered · [Router](../client/src/App.tsx#L562)

- **Headings** Materials Needed for One Unit
- **Visible buttons** Select the finished product · Add Component · Select raw material · Component · Remove component · Cancel · Save Recipe
- **Fields** e.g. Standard Wooden Chair · version · lines.0.quantity · e.g. kg, L, pcs · lines.0.scrapPercentage
- **Action attempts** Add Component → no outcome established

## W027

`/manufacturing/production-runs` · Production · Rendered · [Router](../client/src/App.tsx#L565)

- **Visible buttons** New Production Run
- **Action attempts** New Production Run → /manufacturing/production-runs/new

## W028

`/manufacturing/work-orders` · Production · Redirect → /manufacturing/production-runs · [Router](../client/src/App.tsx#L568)

- **Visible buttons** New Production Run
- **Action attempts** New Production Run → /manufacturing/production-runs/new
- **Request exceptions** 404 /api/companies/1/inventory/production-runs

## W029

`/manufacturing/production-runs/new` · Production · Rendered · [Router](../client/src/App.tsx#L571)

- **Visible buttons** Recipe (uses BOM) · Select a recipe · Select a Customer (for direct routing to customer stock) · Cancel · Create Production Run
- **Fields** plannedQuantity
- **Action attempts** Create Production Run → /manufacturing/production-runs

## W030

`/manufacturing/production-runs/:id` · Production · Rendered · [Router](../client/src/App.tsx#L574)


## W031

`/manufacturing/work-centers` · Production · Rendered · [Router](../client/src/App.tsx#L577)

- **Visible buttons** New Workstation
- **Action attempts** New Workstation → dialog opened
- **Form probes** New Workstation → Save → open

## W032

`/manufacturing/standard-costs` · Production · Rendered · [Router](../client/src/App.tsx#L580)

- **Visible buttons** Add Planned Cost
- **Action attempts** Add Planned Cost → dialog opened
- **Form probes** Add Planned Cost → Save → open

## W033

`/manufacturing/routings` · Production · Rendered · [Router](../client/src/App.tsx#L583)

- **Visible buttons** New Process
- **Action attempts** New Process → dialog opened
- **Form probes** New Process → Save → open

## W034

`/manufacturing/mrp` · Production · Rendered · [Router](../client/src/App.tsx#L586)

- **Headings** No Material Checks Yet
- **Visible buttons** Check Material Needs · Check Material Needs

## W035

`/manufacturing/reports` · Production · Rendered · [Router](../client/src/App.tsx#L589)

- **Visible buttons** Last 30 days · Filters · Export · Production Performance · Cost Analysis · Work Center Utilization · Work in Progress · BOM Costs
- **Tabs seen** Production Performance · Cost Analysis · Work Center Utilization · Work in Progress · BOM Costs
- **Confirmed tab selections** Production Performance · Cost Analysis · Work Center Utilization · Work in Progress · BOM Costs
- **Export attempts** Export → file contents unverified

## W036

`/manufacturing` · Production · Rendered · [Router](../client/src/App.tsx#L592)

- **Visible buttons** Reports · Planned Costs · Check Material Needs · New Production Run
- **Action attempts** New Production Run → /manufacturing/production-runs/new

## W037

`/inventory/procurement-requisitions` · Purchasing · Rendered with request error · [Router](../client/src/App.tsx#L595)

- **Visible buttons** New Requisition · All 0 · Draft 0 · Pending approval 0 · Rejected 0 · Approved 0 · Quote selected 0 · PO pending approval 0 · Converted to PO 0
- **Fields** Search requisition, department...
- **Request exceptions** 401 /api/v1/payroll/departments

## W038

`/inventory/purchase-orders` · Purchasing · Rendered · [Router](../client/src/App.tsx#L598)

- **Visible buttons** New Purchase Order · All 1 · Draft 0 · Sent 0 · Received 1 · Cancelled 0 · View · Print
- **Fields** Search PO number or supplier...
- **Action attempts** New Purchase Order → /auth

## W039

`/inventory/purchase-orders/new` · Purchasing · Rendered with request error · [Router](../client/src/App.tsx#L601)

- **Headings** New Purchase Order · Order Lines · Notes & Instructions · Order Details
- **Visible buttons** Back · Cancel · Create PO · Select product... · New item · Tax · button · Add Line · Select supplier · New supplier · USD - US Dollar · button · — None — · — None — · — None —
- **Fields** checkbox · number · number · Delivery instructions, payment terms, etc. · Auto if blank · date · Defaults to company address if left blank
- **Request exceptions** 401 /api/v1/payroll/departments

## W040

`/inventory/purchase-orders/:id` · Purchasing · Rendered · [Router](../client/src/App.tsx#L604)

- **Headings** Purchase Order Details · PO-20261215-181112 · WORKFLOW STATUS · FINANCIAL SUMMARY · QUICK ACTIONS
- **Visible buttons** Back · Print PDF

## W041

`/inventory/purchase-returns` · Purchasing · Rendered · [Router](../client/src/App.tsx#L607)

- **Visible buttons** New Purchase Return · All 0 · Draft 0 · Approved 0 · Shipped 0 · Completed 0 · Cancelled 0
- **Fields** Search PR number or supplier...
- **Action attempts** New Purchase Return → /inventory/purchase-returns/new

## W042

`/inventory/purchase-returns/new` · Purchasing · Rendered · [Router](../client/src/App.tsx#L610)

- **Headings** New Purchase Return · Return Lines · Notes & Instructions · Document Info
- **Visible buttons** Back · Cancel · Create Return · Select product... · New item · button · Add Line · Select supplier · New supplier · — None (Manual Return) — · — None —
- **Fields** Specific reason (optional) · number · number · Tracking details, extra context... · Auto if blank · e.g. Damaged goods
- **Action attempts** Create Return → no outcome established · New item → dialog opened · Add Line → no outcome established · New supplier → dialog opened
- **Form probes** New item → Create & select → open · New supplier → Save Supplier → closed

## W043

`/inventory/purchase-returns/:id` · Purchasing · Rendered · [Router](../client/src/App.tsx#L613)

- **Headings** Purchase Return Details · RETURN-7 · WORKFLOW STATUS · FINANCIAL SUMMARY · QUICK ACTIONS
- **Visible buttons** Back

## W044

`/inventory` · Stock · Rendered · [Router](../client/src/App.tsx#L616)

- **Visible buttons** Direct GRV
- **Fields** Search transactions...

## W045

`/inventory/adjustments` · Stock · Rendered · [Router](../client/src/App.tsx#L619)

- **Visible buttons** Stock Counts · Past Adjustments · Record Stock Take · All Categories · button · Prev · Next · Reset · Commit Adjustments
- **Fields** Search products by name, SKU, or barcode... · Batch reason required, e.g. monthly stock count
- **Action attempts** Record Stock Take → /inventory/stock-take

## W046

`/inventory/adjustments/report` · Stock · Rendered · [Router](../client/src/App.tsx#L622)

- **Visible buttons** Back to Adjustments · Export CSV
- **Fields** Search product, SKU, reason, user, or reference... · All Types ADJUSTMENT SHRINKAGE CORRECTION DAMAGE EXPIRY · date · date

## W047

`/inventory/stock-counts` · Stock · Rendered · [Router](../client/src/App.tsx#L625)

- **Visible buttons** Stock Adjustments · Record Stock Take · Prev · Next
- **Fields** Search stock counts...
- **Action attempts** Record Stock Take → /inventory/stock-take

## W048

`/inventory/bulk-adjust` · Stock · Redirect → /inventory/adjustments · [Router](../client/src/App.tsx#L628)

- **Visible buttons** Stock Counts · Past Adjustments · Record Stock Take · All Categories · button · Prev · Next · Reset · Commit Adjustments
- **Fields** Search products by name, SKU, or barcode... · Batch reason required, e.g. monthly stock count
- **Action attempts** Record Stock Take → /inventory/stock-take

## W049

`/inventory/stock-take` · Stock · Rendered · [Router](../client/src/App.tsx#L631)

- **Visible buttons** Back · SCOPE · COUNTING · REVIEW · Select All · Clear · Print PDF Count Sheet · CSV Count Sheet · Proceed to Counting
- **Fields** Search products...

## W050

`/inventory/account` · Stock · Rendered · [Router](../client/src/App.tsx#L634)

- **Visible buttons** Direct GRV · Posted GRVs · Pending GDNs · View · Download · Prev · Next
- **Fields** Search GRV number or supplier...
- **Tabs seen** Posted GRVs · Pending GDNs
- **Confirmed tab selections** Posted GRVs · Pending GDNs

## W051

`/inventory/transfers` · Stock · Rendered · [Router](../client/src/App.tsx#L637)

- **Visible buttons** New Transfer · All Transfers 0 · Draft 0 · Pending Approval 0 · Approved 0 · In Transit 0 · Received 0 · Cancelled 0
- **Fields** Search by transfer number or location...
- **Action attempts** New Transfer → /inventory/transfers/new

## W052

`/inventory/transfers/new` · Stock · Rendered · [Router](../client/src/App.tsx#L640)

- **Headings** New Stock Transfer
- **Visible buttons** submit · Save Draft · Dispatch Now · Main Warehouse [Default] · Destination location · Select product... · button · Add Item
- **Fields** e.g. FedEx, Swift Cargo · e.g. AB-1234 · number · number · Additional instructions, gate pass info, delivery details…
- **Action attempts** Add Item → no outcome established

## W053

`/inventory/transfers/:id` · Stock · Rendered · [Router](../client/src/App.tsx#L643)

- **Headings** Transfer Details Incoming · Transfer Route · WORKFLOW STATUS · AUDIT TRAIL · QUICK ACTIONS
- **Visible buttons** Back · Print Voucher

## W054

`/inventory/locations` · Stock · Rendered · [Router](../client/src/App.tsx#L646)

- **Visible buttons** All types · New Location · Deactivate · Edit
- **Fields** Search locations…
- **Action attempts** New Location → dialog opened
- **Form probes** New Location → Cancel → closed

## W055

`/inventory/grvs/new` · Purchasing · Rendered with request error · [Router](../client/src/App.tsx#L649)

- **Headings** Direct Goods Receipt (GRV) · DOCUMENT DETAILS · RECEIVED ITEMS & CHARGES
- **Visible buttons** Back · Create Draft GRV · button · button · Select Supplier · New supplier · Stock Item · Select product... · New item · No Tax · submit · Add Stock Item · Add Freight/Charge
- **Fields** e.g. DEL-2023-01 · Any receiving notes... · number · number
- **Action attempts** Create Draft GRV → no outcome established · New supplier → dialog opened · New item → dialog opened · Add Stock Item → no outcome established · Add Freight/Charge → no outcome established
- **Form probes** New supplier → Save Supplier → open · New item → Create & select → open
- **Request exceptions** 404 /api/accounting/accounts/1

## W056

`/inventory/grvs/:id` · Purchasing · Rendered with request error · [Router](../client/src/App.tsx#L652)

- **Headings** Purchase Receipt Details · Receipt Information · WORKFLOW STATUS · FINANCIAL SUMMARY · QUICK ACTIONS
- **Visible buttons** Back · Manage View · Document View · Create Supplier Invoice · Download PDF
- **Action attempts** Create Supplier Invoice → /supplier-invoices/new
- **Request exceptions** 404 /api/accounting/accounts/1

## W057

`/sales-reports/:reportKey?` · Reporting · Rendered · [Router](../client/src/App.tsx#L655)

- **Headings** Sales Dashboard
- **Visible buttons** Sales Workflows · 01 Dec 2026 – 31 Dec 2026 · Today · 7D · This Month · Last Month · This Quarter · YTD · All Time · Print · Export CSV
- **Fields** checkbox · Search...
- **Export attempts** Export CSV → file contents unverified

## W058

`/reports/inventory` · Reporting · Rendered with request error · [Router](../client/src/App.tsx#L658)

- **Visible buttons** submit · Export Report · Export Adjustments
- **Fields** Search inventory assets... · Search product, note, or user... · All Types ADJUSTMENT SHRINKAGE CORRECTION DAMAGE EXPIRY · date · date
- **Export attempts** Export Report → file contents unverified · Export Adjustments → file contents unverified
- **Request exceptions** 404 /api/inventory/expiring-batches

## W059

`/reports/financial` · Reporting · Redirect → /accounting/reports/financial · [Router](../client/src/App.tsx#L661)

- **Headings** Financial Statements
- **Visible buttons** USD · All Cost Centers · Dec 01 - Dec 31, 2026 · P&L Excel · Print · Profit & Loss · Balance Sheet · Cash Flow
- **Tabs seen** Profit & Loss · Balance Sheet · Cash Flow
- **Confirmed tab selections** Profit & Loss

## W060

`/reports/daily` · Reporting · Rendered · [Router](../client/src/App.tsx#L664)

- **Visible buttons** All Cashiers · All Cost Centers · Consolidated · Original · USD · Dec 01 - Dec 31, 2026 · P&L Excel · Print

## W061

`/products/bulk-adjust` · Stock · Rendered · [Router](../client/src/App.tsx#L667)

- **Headings** Bulk Price Matrix
- **Visible buttons** submit · All Categories · % Increase · Current Selling Price · Filtered (1 items) · CALCULATE DRAFTS
- **Fields** SKU or product name... · 10 · 20.00

## W062

`/products` · Stock · Rendered · [Router](../client/src/App.tsx#L670)

- **Visible buttons** Export CSV · Delete All · Manage Categories · Import Catalog · Import CSV · Bulk Adjust Prices · Add Service · Add Product · All 1 · Products 1 · Services 0 · All Status · All Stock · All Categories · All Taxes · button · 20 · Prev · Next
- **Fields** Search products, services, SKU...
- **Action attempts** Import Catalog → dialog opened · Import CSV → dialog opened · Add Service → /auth
- **Export attempts** Export CSV → file contents unverified
- **Form probes** Import Catalog → Import Catalog → disabled · Import CSV → Download CSV → open

## W063

`/serial-tracking` · Stock · Rendered · [Router](../client/src/App.tsx#L673)

- **Visible buttons** Serial Numbers · Warranty Claims · Lay-bys · Select serial-tracked product · Add · Export CSV · All Products · All Status · From date · To date
- **Fields** Comma separated, or paste one per line · Search serial, product, invoice...
- **Tabs seen** Serial Numbers · Warranty Claims · Lay-bys
- **Confirmed tab selections** Serial Numbers · Warranty Claims · Lay-bys
- **Export attempts** Export CSV → file contents unverified

## W064

`/freight` · Specialist · Rendered · [Router](../client/src/App.tsx#L679)


## W065

`/freight/forwarders` · Specialist · Rendered · [Router](../client/src/App.tsx#L682)

- **Visible buttons** Add Forwarder
- **Fields** Search forwarders...
- **Action attempts** Add Forwarder → dialog opened
- **Form probes** Add Forwarder → Save Forwarder → open / invalid fields 2

## W066

`/freight/consignments` · Specialist · Rendered · [Router](../client/src/App.tsx#L685)

- **Headings** PENDING · BOOKED · IN TRANSIT · CUSTOMS CLEARANCE · RECEIVED
- **Visible buttons** Kanban Board · List View · Create Consignment
- **Fields** Search by reference or supplier...
- **Tabs seen** Kanban Board · List View
- **Confirmed tab selections** Kanban Board · List View
- **Action attempts** Create Consignment → dialog opened
- **Form probes** Create Consignment → Save Consignment → open / invalid fields 2

## W067

`/freight/receiving` · Specialist · Rendered · [Router](../client/src/App.tsx#L688)

- **Visible buttons** Select consignment to receive

## W068

`/freight/reports` · Specialist · Rendered · [Router](../client/src/App.tsx#L691)


## W069

`/crm` · Sales · Rendered · [Router](../client/src/App.tsx#L697)

- **Headings** CRM Pipeline · New · Contacted · Qualified · Proposal · Won · Lost
- **Visible buttons** Stages · New enquiry · Pipeline · Activities · Duplicates · Social · Reporting · My pipeline · Quiet 30d+ (0)
- **Fields** Search name, phone, email or interest
- **Tabs seen** Pipeline · Activities · Duplicates · Social · Reporting
- **Confirmed tab selections** Pipeline · Activities · Duplicates · Social · Reporting
- **Action attempts** New enquiry → dialog opened
- **Form probes** New enquiry → Cancel → closed

## W070

`/crm/enquiries` · Sales · Rendered · [Router](../client/src/App.tsx#L700)

- **Headings** CRM Pipeline · New · Contacted · Qualified · Proposal · Won · Lost
- **Visible buttons** Stages · New enquiry · Pipeline · Activities · Duplicates · Social · Reporting · My pipeline · Quiet 30d+ (0)
- **Fields** Search name, phone, email or interest
- **Tabs seen** Pipeline · Activities · Duplicates · Social · Reporting
- **Confirmed tab selections** Pipeline · Activities · Duplicates · Social · Reporting
- **Action attempts** New enquiry → dialog opened
- **Form probes** New enquiry → Cancel → closed

## W071

`/crm/commissions` · Sales · Rendered · [Router](../client/src/App.tsx#L703)

- **Visible buttons** Commissions · Penalties · Tasks · Settings · All statuses · All salespeople · All periods · Generate · New statement
- **Tabs seen** Commissions · Penalties · Tasks · Settings
- **Confirmed tab selections** Commissions · Penalties · Tasks · Settings
- **Action attempts** New statement → dialog opened
- **Form probes** New statement → Cancel → closed

## W072

`/vehicles` · Specialist · Rendered · [Router](../client/src/App.tsx#L706)

- **Headings** Vehicle Imports
- **Visible buttons** New Vehicle · Overdue balances $0.00 · Vehicles · Outstanding balances · All stages · All sale statuses
- **Fields** Search vehicles
- **Tabs seen** Vehicles · Outstanding balances
- **Confirmed tab selections** Vehicles · Outstanding balances
- **Action attempts** New Vehicle → dialog opened
- **Form probes** New Vehicle → Import for a customer → open / invalid fields 2

## W073

`/vehicles/profitability` · Specialist · Rendered · [Router](../client/src/App.tsx#L709)

- **Headings** Vehicle Profitability
- **Visible buttons** Export CSV · All suppliers · All statuses · All stages · All vehicles · Priced deals · Estimates · All deal types
- **Fields** date · date · Stock, VIN, model…

## W074

`/vehicles/costing` · Specialist · Rendered · [Router](../client/src/App.tsx#L712)

- **Headings** Vehicle Costing
- **Visible buttons** Export CSV · Costing · Consignment allocation · All suppliers · All statuses · All stages
- **Fields** date · date · Stock, VIN, model…
- **Tabs seen** Costing · Consignment allocation
- **Confirmed tab selections** Costing · Consignment allocation

## W075

`/vehicles/statements` · Specialist · Rendered · [Router](../client/src/App.tsx#L715)

- **Headings** Vehicle customer statements
- **Visible buttons** Vehicle statement · Customer ledger
- **Fields** Search customer, stock no…

## W076

`/vehicles/agreements` · Specialist · Rendered · [Router](../client/src/App.tsx#L718)

- **Headings** Sales agreements
- **Visible buttons** All statuses
- **Fields** Search agreements

## W077

`/vehicles/:id` · Specialist · Rendered · [Router](../client/src/App.tsx#L721)

- **Headings** Test Demo · Invoice pending
- **Visible buttons** Overview · Price & payment plan · Customer payments · Costs & suppliers · Import tracking · Vehicle & invoice · Documents & activity · Assign customer
- **Tabs seen** Overview · Price & payment plan · Customer payments · Costs & suppliers · Import tracking · Vehicle & invoice · Documents & activity

## W078

`/services` · Sales · Redirect → /products · [Router](../client/src/App.tsx#L724)

- **Visible buttons** Export CSV · Delete All · Manage Categories · Import Catalog · Import CSV · Bulk Adjust Prices · Add Service · Add Product · All 1 · Products 1 · Services 0 · All Status · All Stock · All Categories · All Taxes · button · 20 · Prev · Next
- **Fields** Search products, services, SKU...
- **Export attempts** Export CSV → file contents unverified

## W079

`/tax-config` · Finance · Rendered · [Router](../client/src/App.tsx#L727)

- **Visible buttons** Save ZIMRA Settings · Add Tax Type · Check Against ZIMRA
- **Fields** 2000000000 · HTML-12345
- **Action attempts** Add Tax Type → dialog opened
- **Form probes** Add Tax Type → Create Tax Type → open

## W080

`/settings` · Platform · Rendered · [Router](../client/src/App.tsx#L730)

- **Headings** Organization Profile
- **Visible buttons** Organization · Finance · Tax & Compliance · Operations · System · Profile · Branches · Approval Settings · Partnerships · Security · Save Changes · Zimbabwe
- **Fields** Official Registered Name · Doing Business As · text · admin@company.com · +263... · https://... · Street Address · City / Region · e.g. Harare CBD / Bulawayo Hub · text · text · text · color

## W081

`/approvals` · Platform · Rendered · [Router](../client/src/App.tsx#L733)

- **Visible buttons** Pending · Approved · Rejected
- **Tabs seen** Pending · Approved · Rejected
- **Confirmed tab selections** Pending · Approved · Rejected

## W082

`/currencies` · Finance · Redirect → /settings · [Router](../client/src/App.tsx#L736)

- **Headings** Currencies · Currency Management
- **Visible buttons** Organization · Finance · Tax & Compliance · Operations · System · Banking · Accounting · Cost Centers · Currencies · Add Currency · submit · button · submit · button

## W083

`/audit-logs` · Platform · Rendered · [Router](../client/src/App.tsx#L739)


## W084

`/team-settings` · Platform · Rendered · [Router](../client/src/App.tsx#L742)

- **Visible buttons** Add Member · Company Users · Roles · Access · submit · Access · submit · Access · submit
- **Tabs seen** Company Users · Roles
- **Confirmed tab selections** Company Users · Roles
- **Action attempts** Add Member → dialog opened
- **Form probes** Add Member → Cancel → closed

## W085

`/system/mx-3f7a` · Platform · Rendered · [Router](../client/src/App.tsx#L745)

- **Headings** Unauthorized Access

## W086

`/reports/pos` · Reporting · Rendered · [Router](../client/src/App.tsx#L748)

- **Headings** $0.00 · 0 · 0.0%
- **Visible buttons** submit · Nov 15, 2026 - Dec 15, 2026 · All Cashiers · Export CSV · Analytics Overview · Daily Sales · Transaction History · Shift Reconciliation
- **Fields** Search invoice or customer...
- **Tabs seen** Analytics Overview · Daily Sales · Transaction History · Shift Reconciliation
- **Confirmed tab selections** Analytics Overview · Daily Sales · Transaction History
- **Export attempts** Export CSV → file contents unverified

## W087

`/reports/tax` · Reporting · Rendered with request error · [Router](../client/src/App.tsx#L751)

- **Headings** $14.00 · 0 / 5 · 0 · Dec 2026
- **Visible buttons** submit · Export Data
- **Export attempts** Export Data → file contents unverified
- **Request exceptions** 404 /api/companies/1/zimra-logs

## W088

`/reports/branches` · Reporting · Rendered · [Router](../client/src/App.tsx#L754)

- **Visible buttons** Refresh · Export
- **Fields** date · date · Search branch or warehouse...
- **Export attempts** Export → file contents unverified

## W089

`/reports/customer-statements` · Reporting · Rendered · [Router](../client/src/App.tsx#L757)

- **Visible buttons** Select a customer… · USD
- **Fields** date · date

## W090

`/reports/supplier-statements` · Reporting · Rendered · [Router](../client/src/App.tsx#L760)

- **Visible buttons** Select a supplier… · USD
- **Fields** date · date

## W091

`/reports/cash-collection` · Reporting · Rendered · [Router](../client/src/App.tsx#L763)

- **Headings** EXPECTED CASH BY CASHIER · CASHIER COLLECTIONS (DROPS)
- **Visible buttons** 01 Dec – 31 Dec 2026 · Print

## W092

`/reports/partnership-sales` · Reporting · Rendered · [Router](../client/src/App.tsx#L766)

- **Headings** Partnership Sales Report
- **Visible buttons** All partners · Export

## W093

`/reports-module` · Reporting · Redirect → /reports · [Router](../client/src/App.tsx#L769)

- **Headings** Reports & Analytics · OPERATIONAL REPORTS · Daily Report · Weekly Report · Monthly Report · Stock Movement · FINANCIALS & ACCOUNTING · Profit & Loss · Balance Sheet
- **Visible buttons** Overview · Operational Reports · Financials & Accounting · Receivables & Payables · Payments & Cash · Expenses · Taxes & Compliance · Stock Management · Retail & Inventory · Audit & Safety · Open Sales Reports · All Categories · Operational Reports · Financials & Accounting · Receivables & Payables · Payments & Cash · Expenses · Taxes & Compliance · Stock Management · Retail & Inventory · Audit & Safety · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report
- **Fields** Search all reports by name or keyword...
- **Action attempts** Open Sales Reports → /sales-reports

## W094

`/reports/sales` · Reporting · Redirect → /sales-reports · [Router](../client/src/App.tsx#L770)

- **Headings** Sales Dashboard
- **Visible buttons** Sales Workflows · 01 Dec 2026 – 31 Dec 2026 · Today · 7D · This Month · Last Month · This Quarter · YTD · All Time · Print · Export CSV
- **Fields** checkbox · Search...
- **Export attempts** Export CSV → file contents unverified

## W095

`/reports/sales-by-customer` · Reporting · Redirect → /sales-reports/customers · [Router](../client/src/App.tsx#L773)

- **Export attempts** Export CSV → file contents unverified

## W096

`/reports/sales-by-item` · Reporting · Redirect → /sales-reports/items · [Router](../client/src/App.tsx#L776)

- **Export attempts** Export CSV → file contents unverified

## W097

`/reports/:reportKey?` · Reporting · Rendered · [Router](../client/src/App.tsx#L779)

- **Headings** Reports & Analytics · OPERATIONAL REPORTS · Daily Report · Weekly Report · Monthly Report · Stock Movement · FINANCIALS & ACCOUNTING · Profit & Loss · Balance Sheet
- **Visible buttons** Overview · Operational Reports · Financials & Accounting · Receivables & Payables · Payments & Cash · Expenses · Taxes & Compliance · Stock Management · Retail & Inventory · Audit & Safety · Open Sales Reports · All Categories · Operational Reports · Financials & Accounting · Receivables & Payables · Payments & Cash · Expenses · Taxes & Compliance · Stock Management · Retail & Inventory · Audit & Safety · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report · Pin report
- **Fields** Search all reports by name or keyword...
- **Action attempts** Open Sales Reports → /sales-reports

## W098

`/payments-received/:id?` · Sales · Rendered · [Router](../client/src/App.tsx#L782)

- **Visible buttons** Export · 01 Oct - 31 Dec 2026 · Clear filters · submit · Download Receipt PDF · submit · Download Receipt PDF
- **Fields** Search invoice, customer, reference, method...
- **Export attempts** Export → file contents unverified

## W099

`/payments/:id/preview` · Sales · Redirect → /pos · [Router](../client/src/App.tsx#L785)

- **Headings** Audit Traders · Current Order
- **Visible buttons** USD · ZWG · Grid View · List View · Fiscal · Holds 0 · submit · ALL · UNCATEGORIZED · submit · submit · submit · submit · Change · Select Walk-in · Add New Customer · Clear Cart · HOLD · CHECKOUT
- **Fields** Search... (F1) · Order Discount...

## W100

`/profile` · Platform · Rendered · [Router](../client/src/App.tsx#L788)

- **Visible buttons** Save Changes · Update Password
- **Fields** text · text · password · password · password

## W101

`/restaurant/layout` · Specialist · Rendered · [Router](../client/src/App.tsx#L791)

- **Headings** Restaurant Mode · Restaurant Features Hidden
- **Visible buttons** submit · button

## W102

`/zimra-settings` · Finance · Rendered · [Router](../client/src/App.tsx#L794)

- **Visible buttons** View Transaction Logs · TEST · PRODUCTION · Manage · 1. Verify Taxpayer · 2. Register Device
- **Fields** Device ID · Activation Key · Device serial number

## W103

`/zimra-logs` · Finance · Rendered · [Router](../client/src/App.tsx#L797)

- **Visible buttons** submit · Refresh · All Logs · Sequence Report · All Endpoints · All Status
- **Fields** Search logs...
- **Tabs seen** All Logs · Sequence Report
- **Confirmed tab selections** All Logs · Sequence Report

## W104

`/jobs` · Platform · Rendered with request error · [Router](../client/src/App.tsx#L800)

- **Headings** Scheduled Jobs
- **Visible buttons** Refresh
- **Fields** checkbox
- **Request exceptions** 400 /api/jobs/logs

## W105

`/api-logs` · Platform · Rendered · [Router](../client/src/App.tsx#L803)

- **Visible buttons** submit · Refresh · All Endpoints · All Status
- **Fields** Search payloads, endpoints or IPs...

## W106

`/fdms-test` · Finance · Rendered · [Router](../client/src/App.tsx#L806)

- **Visible buttons** Get Device Status · Ping Server · Full Connectivity Test · Open Fiscal Day · Close Fiscal Day · Sync Tax Configuration · Get Applicable Taxes · Verify Taxpayer Info · Clear
- **Fields** textarea
- **Action attempts** Open Fiscal Day → no outcome established

## W107

`/quotations` · Sales · Rendered · [Router](../client/src/App.tsx#L812)

- **Visible buttons** Create Quotation · button
- **Fields** Search by quote number...
- **Action attempts** Create Quotation → /quotations/new

## W108

`/sales-orders` · Sales · Rendered · [Router](../client/src/App.tsx#L815)

- **Visible buttons** Create Sales Order · All Orders · Cash & Carry 1 · Preorder 0 · Lay-by 0 · All Statuses · All Time · View
- **Fields** Search orders...
- **Action attempts** Create Sales Order → /sales-orders/new

## W109

`/pick-lists` · Sales · Rendered · [Router](../client/src/App.tsx#L818)

- **Visible buttons** Go to Sales Orders · All statuses · Open Order · Open Order
- **Fields** Search pick #, order, customer, POD...
- **Action attempts** Open Order → /sales-orders/2

## W110

`/sales-orders/new` · Sales · Rendered with request error · [Router](../client/src/App.tsx#L821)

- **Visible buttons** Back · Save Draft · Preview · Download PDF · Save & Send · Cash & Carry · Air Preorder · Sea Preorder · Lay-by · No Department · No Cost Centre · Default Warehouse · Select Customer · New customer · USD · Select Product · New item · submit · Add Item
- **Fields** date · date · Item description... · number · number · checkbox · Terms, conditions, or payment info...
- **Request exceptions** 401 /api/v1/payroll/departments

## W111

`/sales-orders/:id/edit` · Sales · Rendered with request error · [Router](../client/src/App.tsx#L824)

- **Visible buttons** Back · Save Draft · Preview · Download PDF · Save & Send · Cash & Carry · Air Preorder · Sea Preorder · Lay-by · No Department · No Cost Centre · Default Warehouse · Select Customer · New customer · USD · Select Product · New item · submit · Add Item
- **Fields** date · date · Item description... · number · number · checkbox · Terms, conditions, or payment info...
- **Request exceptions** 401 /api/v1/payroll/departments

## W112

`/sales-orders/:id` · Sales · Rendered · [Router](../client/src/App.tsx#L827)

- **Headings** Sales Order SO-1797351072638 · Linked documents and quantities · AUDIT TRADERS · SALES ORDER · CUSTOMER DETAILS
- **Visible buttons** submit · View Customer · View Invoice INV-002 · View Pick List · Print / PDF · Pick list PICK-1797351126930 · Delivery DN-1797351127213

## W113

`/compound-products/new` · Stock · Rendered · [Router](../client/src/App.tsx#L830)

- **Headings** New Compound Product
- **Visible buttons** Back · Create Bundle · Add Component · Select Product · submit
- **Fields** e.g. Home Office Package · e.g. BUNDLE-001 · Brief description of this bundle... · checkbox · number · 0.00
- **Action attempts** Create Bundle → no outcome established · Add Component → no outcome established

## W114

`/compound-products/:id/edit` · Stock · Rendered · [Router](../client/src/App.tsx#L833)

- **Headings** Edit Bundle
- **Visible buttons** Back · Save Changes · Add Component · Select Product · submit
- **Fields** e.g. Home Office Package · e.g. BUNDLE-001 · Brief description of this bundle... · checkbox · number · 0.00
- **Action attempts** Add Component → no outcome established

## W115

`/compound-products` · Stock · Rendered · [Router](../client/src/App.tsx#L836)

- **Visible buttons** New Bundle
- **Fields** Search bundles...
- **Action attempts** New Bundle → /compound-products/new

## W116

`/sales-order-reports` · Reporting · Rendered · [Router](../client/src/App.tsx#L839)

- **Visible buttons** Export CSV · Preorder Reports · Lay-by Reports · Bundle Reports
- **Export attempts** Export CSV → file contents unverified

## W117

`/stock-receipt` · Purchasing · Rendered · [Router](../client/src/App.tsx#L842)

- **Visible buttons** Receive Stock
- **Fields** number · number · number · e.g. boxes, kg · Leave blank for general stock

## W118

`/quotations/new` · Sales · Rendered with request error · [Router](../client/src/App.tsx#L845)

- **Headings** Quotation Setup · Line items · Notes · Banking Details · Invoice Summary
- **Visible buttons** Back · Save Draft · Issue Quotation · Preview PDF · Tax Exclusive · Tax Inclusive · USD ($) · button · button · button · Select customer · Add · Add Item · Scan Barcode · Add Discount · Select Item · submit · Add Line · Save as company default · Preview PDF · Issue Quotation
- **Fields** date · date · Description (optional) · Quantity · Price · Invoice notes, terms and conditions, payment instructions, etc. · e.g. Stanbic, CBZ · Beneficiary Name · Account Number · Sort Code
- **Request exceptions** 401 /api/v1/payroll/departments

## W119

`/quotations/:id` · Sales · Rendered with request error · [Router](../client/src/App.tsx#L848)

- **Headings** Quotation QT-001 · Quotation Setup · Line items · Notes · Banking Details · Invoice Summary
- **Visible buttons** Back · View Sales Order · Preview PDF · Tax Exclusive · Tax Inclusive · USD ($) · button · button · button · Test Buyer · Add · Add Item · Scan Barcode · Add Discount · Test Item · submit · Add Line · Save as company default · Preview PDF
- **Fields** date · date · Description (optional) · Quantity · Price · Invoice notes, terms and conditions, payment instructions, etc. · e.g. Stanbic, CBZ · Beneficiary Name · Account Number · Sort Code
- **Request exceptions** 401 /api/v1/payroll/departments

## W120

`/recurring` · Sales · Rendered · [Router](../client/src/App.tsx#L851)

- **Visible buttons** Go to Invoices
- **Fields** Search templates...

## W121

`/subscription` · Platform · Rendered · [Router](../client/src/App.tsx#L854)

- **Visible buttons** Detect local machine · Pay $150.00 / year for New Device
- **Fields** e.g. FDMS000000 · Click 'Detect' to identify hardware · email@example.com

## W122

`/pos/my-sales` · Sales · Rendered · [Router](../client/src/App.tsx#L857)

- **Visible buttons** submit · Log Out

## W123

`/pos/reports` · Sales · Redirect → /reports/pos · [Router](../client/src/App.tsx#L860)

- **Headings** $0.00 · 0 · 0.0%
- **Visible buttons** submit · Nov 15, 2026 - Dec 15, 2026 · All Cashiers · Export CSV · Analytics Overview · Daily Sales · Transaction History · Shift Reconciliation
- **Fields** Search invoice or customer...
- **Tabs seen** Analytics Overview · Daily Sales · Transaction History · Shift Reconciliation
- **Confirmed tab selections** Analytics Overview
- **Export attempts** Export CSV → file contents unverified

## W124

`/pos/all-sales` · Sales · Rendered · [Router](../client/src/App.tsx#L861)

- **Headings** $0.00 · 0 · 0 · 0
- **Visible buttons** submit · Export CSV · Dec 01 - Dec 15, 2026 · All Statuses · All Cashiers · Reset
- **Fields** Search invoice # or customer...

## W125

`/pos` · Sales · Rendered · [Router](../client/src/App.tsx#L864)

- **Headings** Audit Traders · Current Order
- **Visible buttons** USD · ZWG · Grid View · List View · Fiscal · Holds 0 · submit · ALL · UNCATEGORIZED · submit · submit · submit · Change · Select Walk-in · Add New Customer · Clear Cart · HOLD · CHECKOUT
- **Fields** Search... (F1) · Order Discount...

## W126

`/pos-settings` · Sales · Redirect → /settings · [Router](../client/src/App.tsx#L865)

- **Headings** POS Terminal Settings · Terminal Identity
- **Visible buttons** Organization · Finance · Tax & Compliance · Operations · System · Sales Orders · Inventory · App Mode · POS Terminal · Restaurant · Bus Ticketing · Save Changes · Identity · Receipt Design · Hardware & Printing · Sales & Rules · Barcode Rules · Cashiers · Restaurant Mode · Apps & Client
- **Fields** e.g. T-001, FRONT-DESK-1

## W127

`/bus/fleet` · Specialist · Rendered · [Router](../client/src/App.tsx#L868)


## W128

`/bus/dashboard` · Specialist · Rendered · [Router](../client/src/App.tsx#L871)

- **Visible buttons** Trips · Reports
- **Fields** date

## W129

`/bus/trips` · Specialist · Rendered · [Router](../client/src/App.tsx#L874)


## W130

`/bus/tracking` · Specialist · Rendered · [Router](../client/src/App.tsx#L877)


## W131

`/bus/conductors` · Specialist · Rendered · [Router](../client/src/App.tsx#L880)

- **Visible buttons** Add Conductor
- **Action attempts** Add Conductor → dialog opened
- **Form probes** Add Conductor → Cancel → closed

## W132

`/bus/reports/daily` · Specialist · Rendered · [Router](../client/src/App.tsx#L883)

- **Visible buttons** CSV
- **Fields** date

## W133

`/bus/reports/range` · Specialist · Rendered · [Router](../client/src/App.tsx#L886)

- **Visible buttons** CSV
- **Fields** date · date

## W134

`/bus/reports/conductor` · Specialist · Rendered · [Router](../client/src/App.tsx#L889)

- **Visible buttons** All conductors · CSV
- **Fields** date

## W135

`/bus/reports/cashup` · Specialist · Rendered · [Router](../client/src/App.tsx#L892)

- **Fields** date · date

## W136

`/bus/reports` · Specialist · Redirect → /bus/reports/daily · [Router](../client/src/App.tsx#L895)

- **Visible buttons** CSV
- **Fields** date

## W137

`/bus/trip-performance` · Specialist · Rendered · [Router](../client/src/App.tsx#L898)

- **Visible buttons** CSV · All statuses · All routes · All conductors · All vehicles
- **Fields** date · date · Search trip, route, conductor...

## W138

`/bus/manifest` · Specialist · Redirect → /pos · [Router](../client/src/App.tsx#L901)

- **Headings** Audit Traders · Current Order
- **Visible buttons** USD · ZWG · Grid View · List View · Fiscal · Holds 0 · submit · ALL · UNCATEGORIZED · submit · submit · submit · submit · Change · Select Walk-in · Add New Customer · Clear Cart · HOLD · CHECKOUT
- **Fields** Search... (F1) · Order Discount...

## W139

`/bus/tickets` · Specialist · Rendered · [Router](../client/src/App.tsx#L904)

- **Visible buttons** CSV · All trips · All routes · All conductors · All vehicles · All payments · All accounting
- **Fields** date · date · Search ticket #, trip, route...

## W140

`/restaurant/kds` · Specialist · Rendered · [Router](../client/src/App.tsx#L907)

- **Headings** Kitchen Display System
- **Visible buttons** Start Prep · Start Prep · Start Prep · Start Prep

## W141

`/restaurant/orders` · Specialist · Rendered · [Router](../client/src/App.tsx#L910)

- **Fields** Search by order #, customer or invoice...

## W142

`/order-status` · Specialist · Rendered · [Router](../client/src/App.tsx#L913)

- **Headings** AUDIT TRADERS · PREPARING · READY!

## W143

`/accounting/coa` · Finance · Rendered · [Router](../client/src/App.tsx#L914)

- **Visible buttons** Create Account · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Ledger · Previous page · Next page
- **Fields** Search accounts by name, code or type...
- **Action attempts** Create Account → dialog opened
- **Form probes** Create Account → Create Account → open / invalid fields 2

## W144

`/accounting/segments` · Finance · Rendered · [Router](../client/src/App.tsx#L917)

- **Headings** Accounting Segments (Dimensions)
- **Visible buttons** Create Segment · All Dimensions
- **Fields** Search by code, name or description...
- **Action attempts** Create Segment → dialog opened
- **Form probes** Create Segment → Create Dimension → open

## W145

`/accounting/dashboard` · Finance · Rendered · [Router](../client/src/App.tsx#L920)

- **Headings** Financial position · Accounting operations · General Ledger · Accounts Receivable · Accounts Payable · Cash & Banking · Fixed Assets · Financial Reports
- **Fields** This month Last month

## W146

`/accounting/opening-balances` · Finance · Rendered · [Router](../client/src/App.tsx#L923)

- **Headings** Opening Balances Import
- **Visible buttons** Download Template
- **Fields** date

## W147

`/accounting/journal` · Finance · Rendered · [Router](../client/src/App.tsx#L926)

- **Headings** General Journal
- **Visible buttons** New Journal Voucher
- **Fields** date · date
- **Action attempts** New Journal Voucher → dialog opened
- **Form probes** New Journal Voucher → no named action → disabled

## W148

`/accounting/audit-trail` · Finance · Rendered · [Router](../client/src/App.tsx#L929)

- **Headings** Posting Audit Trail
- **Visible buttons** Reverse · Reverse · Reverse · Reverse · Reverse · Reverse · Reverse · Reverse · Reverse · Reverse · Reverse
- **Fields** date · date

## W149

`/accounting/allocations` · Finance · Rendered · [Router](../client/src/App.tsx#L932)

- **Headings** Payment Allocation
- **Visible buttons** USD · Customer Receipts · Supplier Payments · Select customer · Post Receipt
- **Fields** text · date · text
- **Tabs seen** Customer Receipts · Supplier Payments
- **Confirmed tab selections** Customer Receipts · Supplier Payments

## W150

`/accounting/reports/trial-balance` · Finance · Rendered · [Router](../client/src/App.tsx#L935)

- **Headings** Trial Balance
- **Visible buttons** All Cost Centers · Print Report · Export Excel · LIABILITY 3 Accounts · 2015 Goods Received Not Invoiced - - · 2000 Trade Payables - - · 2200 VAT Output Payable - USD 2.00 · ASSET 3 Accounts · 1000 Cash & Cash Equivalents USD 120.00 - · 1200 Trade Receivables - USD 198.00 · 1300 Inventory - - · REVENUE 1 Accounts · 4000 Revenue - USD 20.00 · EXPENSE 1 Accounts · 5000 Cost of Sales USD 100.00 -
- **Fields** date
- **Export attempts** Export Excel → file contents unverified

## W151

`/accounting/reports/ledger` · Finance · Rendered · [Router](../client/src/App.tsx#L938)

- **Headings** General Ledger
- **Visible buttons** All Accounts · All Cost Centers · 15 Dec 2026 1300 INVENTORY GRV AUD-01 (GDN #1) Ref: GRV AUD-01 USD 100.00 - · 15 Dec 2026 2015 GOODS RECEIVED NOT INVOICED GRV AUD-01 (GDN #1) Ref: GRV AUD-01 - USD · 15 Dec 2026 2015 GOODS RECEIVED NOT INVOICED Supplier Invoice: AP001 Ref: SupplierInvoi · 15 Dec 2026 2000 TRADE PAYABLES Supplier Invoice: AP001 Ref: SupplierInvoice 1 - USD 1 · 15 Dec 2026 1200 TRADE RECEIVABLES Invoice INV-001 Ref: INVOICE 1 USD 132.00 - · 15 Dec 2026 2200 VAT OUTPUT PAYABLE Invoice INV-001 Ref: INVOICE 1 - USD 12.00 · 15 Dec 2026 4000 REVENUE Invoice INV-001 Ref: INVOICE 1 - USD 120.00 · 15 Dec 2026 5000 COST OF SALES COGS for Invoice INV-001 Ref: INVOICE 1 USD 60.00 - · 15 Dec 2026 1300 INVENTORY COGS for Invoice INV-001 Ref: INVOICE 1 - USD 60.00 · 15 Dec 2026 2000 TRADE PAYABLES Supplier Payment: N/A Ref: SupplierPayment 1 USD 100.0 · 15 Dec 2026 1000 CASH & CASH EQUIVALENTS Supplier Payment: N/A Ref: SupplierPayment 1 · 15 Dec 2026 1200 TRADE RECEIVABLES Invoice INV-002 Ref: INVOICE 2 USD 88.00 - · 15 Dec 2026 2200 VAT OUTPUT PAYABLE Invoice INV-002 Ref: INVOICE 2 - USD 8.00 · 15 Dec 2026 4000 REVENUE Invoice INV-002 Ref: INVOICE 2 - USD 80.00 · 15 Dec 2026 5000 COST OF SALES COGS for Invoice INV-002 Ref: INVOICE 2 USD 40.00 - · 15 Dec 2026 1300 INVENTORY COGS for Invoice INV-002 Ref: INVOICE 2 - USD 40.00 · 15 Dec 2026 1200 TRADE RECEIVABLES Customer receipt 1 Ref: CUSTOMER_RECEIPT 1 - USD 13 · 15 Dec 2026 1200 TRADE RECEIVABLES Customer receipt 1 Ref: CUSTOMER_RECEIPT 1 - USD 18 · 15 Dec 2026 1000 CASH & CASH EQUIVALENTS Customer receipt 1 Ref: CUSTOMER_RECEIPT 1 US · 15 Dec 2026 1200 TRADE RECEIVABLES Customer receipt 3 Ref: CUSTOMER_RECEIPT 3 - USD 70 · Previous page · Next page
- **Fields** date · date

## W152

`/accounting/reports/financial` · Finance · Rendered · [Router](../client/src/App.tsx#L941)

- **Headings** Financial Statements
- **Visible buttons** USD · All Cost Centers · Dec 01 - Dec 31, 2026 · P&L Excel · Print · Profit & Loss · Balance Sheet · Cash Flow
- **Tabs seen** Profit & Loss · Balance Sheet · Cash Flow
- **Confirmed tab selections** Profit & Loss · Balance Sheet · Cash Flow

## W153

`/accounting/reports/balance-sheet` · Finance · Rendered · [Router](../client/src/App.tsx#L944)

- **Headings** Financial Statements · Assets · Liabilities · Equity
- **Visible buttons** USD · All Cost Centers · Dec 01 - Dec 31, 2026 · P&L Excel · Print · Profit & Loss · Balance Sheet · Cash Flow
- **Tabs seen** Profit & Loss · Balance Sheet · Cash Flow
- **Confirmed tab selections** Profit & Loss · Balance Sheet · Cash Flow

## W154

`/accounting/reports/cash-flow` · Finance · Rendered · [Router](../client/src/App.tsx#L947)

- **Headings** Financial Statements · OPERATING ACTIVITIES · INVESTING ACTIVITIES · FINANCING ACTIVITIES
- **Visible buttons** USD · All Cost Centers · Dec 01 - Dec 31, 2026 · P&L Excel · Print · Profit & Loss · Balance Sheet · Cash Flow
- **Tabs seen** Profit & Loss · Balance Sheet · Cash Flow
- **Confirmed tab selections** Profit & Loss · Balance Sheet · Cash Flow

## W155

`/accounting/accounts-receivable` · Finance · Rendered · [Router](../client/src/App.tsx#L950)

- **Headings** Aging Reports
- **Visible buttons** Accounts Receivable · Accounts Payable
- **Fields** Consolidated (USD) USD only ZWG only · date
- **Tabs seen** Accounts Receivable · Accounts Payable
- **Confirmed tab selections** Accounts Receivable · Accounts Payable

## W156

`/accounting/accounts-payable` · Finance · Rendered · [Router](../client/src/App.tsx#L953)

- **Headings** Aging Reports
- **Visible buttons** Accounts Receivable · Accounts Payable
- **Fields** Consolidated (USD) USD only ZWG only · date
- **Tabs seen** Accounts Receivable · Accounts Payable
- **Confirmed tab selections** Accounts Receivable

## W157

`/accounting/reports/aging` · Finance · Rendered · [Router](../client/src/App.tsx#L956)

- **Headings** Aging Reports
- **Visible buttons** Accounts Receivable · Accounts Payable
- **Fields** Consolidated (USD) USD only ZWG only · date
- **Tabs seen** Accounts Receivable · Accounts Payable
- **Confirmed tab selections** Accounts Receivable · Accounts Payable

## W158

`/accounting/reports/cost-centers` · Finance · Rendered · [Router](../client/src/App.tsx#L959)

- **Headings** Cost Center Accounting
- **Visible buttons** All Cost Centers
- **Fields** date · date

## W159

`/accounting/reports/vat-return` · Finance · Rendered · [Router](../client/src/App.tsx#L962)

- **Headings** VAT Returns · How is this calculated?
- **Visible buttons** Draft · Review · Submit · Export CSV
- **Fields** date · date
- **Export attempts** Export CSV → file contents unverified

## W160

`/accounting/fixed-assets` · Finance · Rendered · [Router](../client/src/App.tsx#L965)

- **Headings** Fixed Assets
- **Visible buttons** Run Depreciation · Register Asset
- **Action attempts** Register Asset → dialog opened
- **Form probes** Register Asset → Cancel → closed

## W161

`/accounting/fixed-assets/depreciation` · Finance · Rendered · [Router](../client/src/App.tsx#L968)

- **Headings** Depreciation Records

## W162

`/accounting/reconciliation` · Finance · Rendered · [Router](../client/src/App.tsx#L971)

- **Headings** Bank Reconciliation
- **Visible buttons** Choose Bank Account... · Select Statement... · Upload Bank Statement

## W163

`/accounting/periods` · Finance · Rendered · [Router](../client/src/App.tsx#L974)

- **Headings** Financial Periods
- **Visible buttons** Year-End Close · Create Financial Year · Manual Period · Locks
- **Action attempts** Create Financial Year → dialog opened
- **Form probes** Create Financial Year → Create 12 Periods → closed

## W164

`/accounting/ledger/:id` · Finance · Rendered · [Router](../client/src/App.tsx#L977)

- **Headings** Account Ledger: POS Bank Transfer Clearing
- **Visible buttons** Back

## W165

`/accounting/debtors/:id` · Finance · Rendered · [Router](../client/src/App.tsx#L980)

- **Headings** Debtor Analysis: Test Buyer
- **Visible buttons** Back
- **Fields** USD

## W166

`/accounting/creditors/:id` · Finance · Rendered · [Router](../client/src/App.tsx#L983)

- **Headings** Creditor Analysis: Test Supplier
- **Visible buttons** Back · Supplier Statement
- **Fields** USD

## W167

`/accounting/cashbook` · Finance · Rendered · [Router](../client/src/App.tsx#L986)

- **Headings** Cashbook & Banks
- **Visible buttons** All Cash Accounts · Funds Transfer · Previous page · Next page

## W168

`/supplier-invoices` · Purchasing · Rendered · [Router](../client/src/App.tsx#L989)

- **Visible buttons** Create Bill
- **Fields** Search by invoice number or supplier...
- **Action attempts** Create Bill → /supplier-invoices/new

## W169

`/supplier-invoices/new` · Purchasing · Rendered · [Router](../client/src/App.tsx#L992)

- **Headings** New Supplier Bill · Line Items
- **Visible buttons** Back · Cancel · Create Bill · button · Select supplier · New supplier · Optional PO link · USD - US Dollar · Standard Bill · Select account... · No Tax · submit · Add Line
- **Fields** Enter supplier invoice # · date · date · Optional GRV no · What was this bill for? · Leave blank unless approving a price or quantity variance · Description (e.g. Electricity) · checkbox · number · number
- **Action attempts** Create Bill → no outcome established · New supplier → dialog opened · Add Line → no outcome established
- **Form probes** New supplier → Save Supplier → closed

## W170

`/supplier-invoices/:id` · Purchasing · Rendered · [Router](../client/src/App.tsx#L995)

- **Headings** Supplier Bill Details · AP001 · WORKFLOW STATUS · FINANCIAL SUMMARY · QUICK ACTIONS
- **Visible buttons** Back · More Options · Print PDF

## W171

`/supplier-credit-notes` · Purchasing · Rendered · [Router](../client/src/App.tsx#L998)

- **Visible buttons** Create Credit Note
- **Fields** Search by note number or supplier...
- **Action attempts** Create Credit Note → /supplier-credit-notes/new

## W172

`/supplier-credit-notes/new` · Purchasing · Rendered · [Router](../client/src/App.tsx#L1001)

- **Headings** New Supplier Credit Note · Line Items
- **Visible buttons** Back · Cancel · Create Credit Note · button · Select supplier · New supplier · Optional PO link · USD - US Dollar · Credit Note · Select account... · No Tax · submit · Add Line
- **Fields** Enter supplier invoice # · date · date · Optional GRV no · What was this bill for? · Description (e.g. Electricity) · checkbox · number · number
- **Action attempts** Create Credit Note → no outcome established · New supplier → dialog opened · Add Line → no outcome established
- **Form probes** New supplier → Save Supplier → closed

## W174

`/hr` · HR · Rendered · [Router](../client/src/App.tsx#L1007)

- **Headings** HR & Payroll · HR Dashboard
- **Visible buttons** View all
- **Fields** Checklist period

## W175

`/hr/operations` · HR · Rendered · [Router](../client/src/App.tsx#L1010)

- **Headings** HR & Payroll · Activity & Support · Payslip email · Recent payroll activity

## W179

`/hr/employees` · HR · Rendered · [Router](../client/src/App.tsx#L1020)

- **Headings** HR & Payroll · Employee Directory
- **Visible buttons** Create Employee · Export CSV · File & numbering settings · Bulk pay items · Select all employees
- **Fields** Search employees...
- **Action attempts** Create Employee → dialog opened
- **Export attempts** Export CSV → file contents unverified

## W180

`/hr/positions` · HR · Rendered · [Router](../client/src/App.tsx#L1023)

- **Headings** HR & Payroll · Positions & Vacancies
- **Visible buttons** Reload positions · Approve a Post

## W181

`/hr/sop` · HR · Rendered · [Router](../client/src/App.tsx#L1026)

- **Headings** HR & Payroll · Procedures & Sign-offs
- **Visible buttons** My sign-offs · Library · Draft & publish
- **Tabs seen** My sign-offs · Library · Draft & publish

## W182

`/hr/loans` · HR · Rendered · [Router](../client/src/App.tsx#L1029)

- **Headings** HR & Payroll · Loans & Advances · 0 · 0 · $0.00
- **Visible buttons** Issue Loan / Advance

## W183

`/hr/leave` · HR · Rendered · [Router](../client/src/App.tsx#L1032)

- **Headings** HR & Payroll · Leave Management · 0 · 0 · 0
- **Visible buttons** Log Leave Request

## W184

`/hr/setup` · HR · Rendered · [Router](../client/src/App.tsx#L1035)

- **Headings** HR & Payroll · Payroll Settings · Payroll Calendar
- **Visible buttons** Payroll Calendar Pay frequency, pay day and cut-off dates · Tax Tables PAYE brackets, NSSA limits, AIDS levy · Pay Grades Salary bands and structures · Earnings Earning types and income categories · Deductions Company and voluntary deductions · Statutory Statutory rates and logic rules · Monthly · Save calendar
- **Fields** number · number · number

## W185

`/hr/setup/:legacy` · HR · Redirect → /hr/setup · [Router](../client/src/App.tsx#L1038)

- **Headings** HR & Payroll · Payroll Settings · Payroll Calendar
- **Visible buttons** Payroll Calendar Pay frequency, pay day and cut-off dates · Tax Tables PAYE brackets, NSSA limits, AIDS levy · Pay Grades Salary bands and structures · Earnings Earning types and income categories · Deductions Company and voluntary deductions · Statutory Statutory rates and logic rules · Monthly · Save calendar
- **Fields** number · number · number

## W188

`/solutions/pos` · Public · Rendered · [Router](../client/src/App.tsx#L1047)

- **Headings** Point of Sale wherever you sell. · Choose how you’ll sell · A dedicated till for a staffed counter · Try FiscalStack POS
- **Visible buttons** Desktop POS · Web POS · Mobile POS
- **Tabs seen** Desktop POS · Web POS · Mobile POS
- **Confirmed tab selections** Desktop POS · Web POS · Mobile POS

## W189

`/solutions/hardware` · Public · Rendered · [Router](../client/src/App.tsx#L1048)

- **Headings** Build your checkout setup. · All-in-One POS Kit · Tablet POS Kit · Handheld Android POS Terminal · SUNMI V2 · POS accessories · Desktop Thermal Receipt Printers · Bluetooth Thermal Printers · Barcode Scanners

## W190

`/integrations` · Public · Redirect → /integrations/ · [Router](../client/src/App.tsx#L1049)

- **Headings** Fiscalise invoices from the software you already use. · Xero · QuickBooks · Sage Business Cloud · Zoho Books · Microsoft Excel · Palladium Accounting · FiscalStack Fiscalisation API

## W191

`/solutions` · Public · Rendered · [Router](../client/src/App.tsx#L1050)

- **Headings** Find the right tools for your business. · Explore products · Web Accounting · Point of Sale · Virtual Fiscalization · Hardware & POS Kits · Bus Ticketing · Payroll Management · Accounting Integrations

## W192

`/` · Public · Rendered · [Router](../client/src/App.tsx#L1051)

- **Headings** Get Fiscalised and Keep Your Business Compliant · Everything your finance and retail teams run on. · ZIMRA Fiscalization · Double-Entry General Ledger · Offline-Capable Smart POS · ZWG & USD Ready · Multi-Branch Stock Control · Automated Tax & Withholding · Asset Register & Depreciation
- **Visible buttons** Start Free in Test Mode · Fiscal Invoicing · Point of Sale · Accounting · Inventory Management · Reporting & Analytics · Previous module · Next module · button · Start Free · Get Started · Contact Sales
- **Tabs seen** Fiscal Invoicing · Point of Sale · Accounting · Inventory Management · Reporting & Analytics
- **Confirmed tab selections** Fiscal Invoicing · Point of Sale · Accounting · Inventory Management · Reporting & Analytics
