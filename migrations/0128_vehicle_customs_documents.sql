CREATE TABLE IF NOT EXISTS vehicle_customs_documents (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vehicle_id integer REFERENCES vehicles(id) ON DELETE CASCADE,
  consignment_id integer REFERENCES consignments(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  document_number text NOT NULL,
  document_date date,
  supplier_id integer REFERENCES suppliers(id),
  currency text NOT NULL DEFAULT 'USD',
  amount numeric(15, 2) NOT NULL DEFAULT 0.00,
  vat_amount numeric(15, 2) NOT NULL DEFAULT 0.00,
  vat_reclaim_status text NOT NULL DEFAULT 'not_submitted',
  reclaim_reference text,
  reclaimed_at timestamp,
  cost_id integer REFERENCES vehicle_costs(id) ON DELETE SET NULL,
  journal_entry_id integer REFERENCES journal_entries(id),
  notes text,
  file_url text,
  created_by uuid REFERENCES users(id),
  created_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vehicle_customs_documents_vehicle_idx
  ON vehicle_customs_documents (vehicle_id);
CREATE INDEX IF NOT EXISTS vehicle_customs_documents_consignment_idx
  ON vehicle_customs_documents (consignment_id);
CREATE INDEX IF NOT EXISTS vehicle_customs_documents_company_idx
  ON vehicle_customs_documents (company_id);
CREATE INDEX IF NOT EXISTS vehicle_customs_documents_reclaim_idx
  ON vehicle_customs_documents (company_id, vat_reclaim_status);
