ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS source_pick_list_id integer REFERENCES sales_pick_lists(id),
  ADD COLUMN IF NOT EXISTS source_quotation_id integer REFERENCES quotations(id);

CREATE INDEX IF NOT EXISTS invoices_source_quotation_idx ON invoices (company_id, source_quotation_id)
  WHERE source_quotation_id IS NOT NULL;
