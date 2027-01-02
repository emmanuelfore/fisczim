-- Which platform company or person each customer of the platform owner stands for.
-- A row without a customer means: leave this one out.
CREATE TABLE IF NOT EXISTS platform_customer_links (
  id serial PRIMARY KEY,
  source_company_id integer UNIQUE REFERENCES companies(id) ON DELETE CASCADE,
  source_user_id uuid UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  customer_id integer REFERENCES customers(id) ON DELETE SET NULL,
  synced jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(source_company_id, source_user_id) = 1)
);
CREATE INDEX IF NOT EXISTS platform_customer_links_customer_id_idx ON platform_customer_links (customer_id);
