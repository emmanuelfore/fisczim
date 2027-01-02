BEGIN;
SET LOCAL lock_timeout='4s';
ALTER TABLE business_plans ADD COLUMN IF NOT EXISTS minimum numeric(15,2),
 ADD COLUMN IF NOT EXISTS stretch numeric(15,2),
 ADD COLUMN IF NOT EXISTS recurring boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS business_target_versions ON business_plans(company_id,period,metric,starts DESC,id DESC) WHERE kind='target';
COMMIT;
