ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS source_pick_list_item_id integer REFERENCES sales_pick_list_items(id);

CREATE UNIQUE INDEX IF NOT EXISTS sales_pick_lists_one_open_per_order_idx
  ON sales_pick_lists (company_id, sales_order_id) WHERE status IN ('DRAFT', 'PICKED');
DROP INDEX IF EXISTS sales_pick_lists_one_active_per_sales_order_idx;

CREATE UNIQUE INDEX IF NOT EXISTS invoices_one_active_per_delivery_idx
  ON invoices (company_id, source_pick_list_id)
  WHERE source_pick_list_id IS NOT NULL AND COALESCE(status, '') <> 'cancelled';
CREATE UNIQUE INDEX IF NOT EXISTS invoices_one_active_legacy_per_order_idx
  ON invoices (company_id, sales_order_id)
  WHERE sales_order_id IS NOT NULL AND source_pick_list_id IS NULL AND COALESCE(status, '') <> 'cancelled';
DROP INDEX IF EXISTS invoices_one_active_per_sales_order_idx;
