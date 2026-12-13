export const workspaceSections = {
  manufacturingSetup: { label: "Production Setup", pages: [
    ["Bills of Materials", "/manufacturing/bom"],
    ["Work Centers", "/manufacturing/work-centers"],
    ["Routings", "/manufacturing/routings"],
  ] },
  manufacturingReports: { label: "Costing & Reports", pages: [
    ["Production Reports", "/manufacturing/reports"],
    ["Standard Costs", "/manufacturing/standard-costs"],
  ] },
  quickProduction: { label: "Quick Production", pages: [
    ["Quick Production", "/inventory/production"],
    ["Quick Production Report", "/inventory/reports/production"],
  ] },
  orders: { label: "Sales Orders", pages: [
    ["Sales Orders", "/sales-orders"],
    ["Pick Lists", "/pick-lists"],
  ] },
  invoices: { label: "Invoices", pages: [
    ["Invoices", "/invoices"],
    ["Quotations", "/quotations"],
    ["Recurring Invoices", "/recurring"],
    ["Payments Received", "/payments-received"],
    ["Invoice Settings", "/invoice-templates"],
  ] },
  salesReports: { label: "Sales Reports", pages: [
    ["Sales Dashboard", "/sales-reports"],
    ["Daily Sales Ledger", "/reports/daily"],
    ["Order Reports", "/sales-order-reports"],
    ["POS Reports", "/reports/pos"],
  ] },
  receiving: { label: "Goods Received", pages: [
    ["Goods Received", "/inventory/account"],
    ["Purchase Returns", "/inventory/purchase-returns"],
  ] },
  products: { label: "Products & Services", pages: [
    ["Products & Services", "/products"],
    ["Compound Products", "/compound-products"],
    ["Serial & Warranty Items", "/serial-tracking"],
  ] },
  movements: { label: "Stock Movements", pages: [
    ["Stock Receipts", "/stock-receipt"],
    ["Stock Transfers", "/inventory/transfers"],
    ["Stock Adjustments", "/inventory/adjustments"],
    ["Locations", "/inventory/locations"],
  ] },
  counts: { label: "Stock Counts", pages: [
    ["Stock Counts", "/inventory/stock-counts"],
    ["Stock Take", "/inventory/stock-take"],
  ] },
  inventoryReports: { label: "Inventory Reports", pages: [
    ["Valuation & Summary", "/reports/inventory"],
    ["Projected Sales", "/inventory/reports/projected-sales"],
    ["Replenishment", "/inventory/reports/replenishment"],
    ["Stock Take Reports", "/inventory/reports/stock-takes"],
    ["Transfer Reports", "/inventory/reports/transfers"],
    ["Stock Overview", "/inventory/reports/overview"],
    ["Transaction Ledger", "/inventory/reports/ledger"],
    ["Past Adjustments", "/inventory/adjustments/report"],
    ["Historical Stock Balance", "/inventory/reports/historical"],
    ["Dead Stock Report", "/inventory/reports/dead-stock"],
  ] },
} as const;

export type WorkspaceSection = keyof typeof workspaceSections;

export function getWorkspacePage(location: string) {
  let match: { section: WorkspaceSection; href: string } | undefined;
  for (const [section, { pages }] of Object.entries(workspaceSections)) {
    for (const [, href] of pages) {
      if ((location === href || location.startsWith(`${href}/`)) && href.length > (match?.href.length ?? 0)) {
        match = { section: section as WorkspaceSection, href };
      }
    }
  }
  return match;
}
