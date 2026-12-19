CREATE TABLE IF NOT EXISTS payroll_payment_matches (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id),
  payroll_run_id integer NOT NULL REFERENCES payroll_runs(id),
  bank_statement_line_id integer NOT NULL REFERENCES bank_statement_lines(id),
  currency text NOT NULL,
  amount numeric(15,2) NOT NULL,
  matched_by uuid REFERENCES users(id),
  matched_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT payroll_payment_matches_amount_positive CHECK (amount > 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS payroll_payment_matches_bank_line_key ON payroll_payment_matches (bank_statement_line_id);
CREATE INDEX IF NOT EXISTS payroll_payment_matches_run_idx ON payroll_payment_matches (company_id, payroll_run_id);
