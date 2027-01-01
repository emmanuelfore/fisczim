BEGIN;
CREATE TABLE IF NOT EXISTS business_plans (
 id bigserial PRIMARY KEY, company_id int NOT NULL REFERENCES companies(id),
 actor uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
 kind text NOT NULL CHECK(kind IN ('target','reserve')), metric text NOT NULL,
 period text NOT NULL, starts date NOT NULL, amount numeric(15,2) NOT NULL,
 note text NOT NULL DEFAULT '', request_id uuid NOT NULL, UNIQUE(company_id,request_id)
);
CREATE INDEX IF NOT EXISTS business_period ON business_plans(company_id,kind,starts,period,metric);
CREATE TABLE IF NOT EXISTS business_evidence (
 id uuid PRIMARY KEY, company_id int NOT NULL REFERENCES companies(id), actor uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(), mime text NOT NULL, data bytea NOT NULL
);
COMMIT;
