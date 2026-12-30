CREATE TABLE IF NOT EXISTS payroll_tax_elections (
  company_id int NOT NULL REFERENCES companies(id),
  employee_id int NOT NULL REFERENCES employees(id),
  tax_year int NOT NULL CHECK(tax_year BETWEEN 2000 AND 2100),
  method text NOT NULL CHECK(method IN ('NON_FDS','AVERAGING','FORECASTING')),
  reason text NOT NULL,
  actor uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id,employee_id,tax_year)
);
CREATE INDEX IF NOT EXISTS payroll_audit_lookup ON audit_logs(company_id,id DESC) WHERE action LIKE 'PAYROLL%';
CREATE TABLE IF NOT EXISTS payroll_leave_events (
 id serial PRIMARY KEY,company_id int NOT NULL REFERENCES companies(id),employee_id int NOT NULL REFERENCES employees(id),
 leave_type text NOT NULL,period text NOT NULL,days numeric(5,2) NOT NULL,reason text NOT NULL,
 actor uuid NOT NULL REFERENCES users(id),reverses int UNIQUE REFERENCES payroll_leave_events(id),
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(company_id,employee_id,leave_type,period,reverses)
);
CREATE UNIQUE INDEX IF NOT EXISTS payroll_leave_month_once ON payroll_leave_events(company_id, employee_id,leave_type,period) WHERE reverses IS NULL;
ALTER TABLE employee_documents ADD COLUMN IF NOT EXISTS payroll_folder text;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS payroll_archived_at timestamptz;
ALTER TABLE employee_loans ADD COLUMN IF NOT EXISTS payroll_currency text;
ALTER TABLE employee_loans ADD COLUMN IF NOT EXISTS payroll_requested_by uuid REFERENCES users(id);
