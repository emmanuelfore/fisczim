CREATE TABLE IF NOT EXISTS payroll_automation_policy (
 company_id integer PRIMARY KEY REFERENCES companies(id),
 policy jsonb NOT NULL,
 actor uuid NOT NULL REFERENCES users(id),
 revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS payroll_automation_jobs (
 id serial PRIMARY KEY,company_id integer NOT NULL REFERENCES companies(id),
 period text NOT NULL,kind text NOT NULL CHECK(kind IN ('PAYROLL','LEAVE')),
 status text NOT NULL CHECK(status IN ('REVIEW','RUNNING','DONE','FAILED','CANCELLED')),
 revision integer NOT NULL,details jsonb NOT NULL,
 message text, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,period,kind)
);
CREATE TABLE IF NOT EXISTS payroll_demo_results (
 company_id integer NOT NULL REFERENCES companies(id),
 scenario text NOT NULL,
 results jsonb NOT NULL,
 generated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,scenario)
);
