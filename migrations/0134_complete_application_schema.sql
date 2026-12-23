-- Additive reconciliation of schema gaps against the recovered application.
-- Existing records remain unchanged. Historical FX fields stay NULL.
ALTER TABLE public.goods_delivery_notes
  ADD COLUMN IF NOT EXISTS exchange_rate numeric(16,6);
ALTER TABLE public.bank_statements
  ADD COLUMN IF NOT EXISTS currency text;
ALTER TABLE public.supplier_payments
  ADD COLUMN IF NOT EXISTS exchange_rate numeric(16,6);
CREATE TABLE IF NOT EXISTS public.cost_allocation_rules (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES public.companies(id),
  name text NOT NULL,
  source_account_id integer NOT NULL REFERENCES public.accounts(id),
  targets jsonb NOT NULL,
  created_by text NOT NULL,
  created_at timestamp DEFAULT now() NOT NULL,
  CONSTRAINT cost_allocation_rules_company_id_name_unique UNIQUE (company_id, name)
);