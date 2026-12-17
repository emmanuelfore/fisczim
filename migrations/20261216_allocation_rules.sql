-- Reconstructed locally on 17 December 2026 from recovered shared/schema.ts.
-- The original migration was not found. This is a review candidate, not an
-- assertion about production migration history. Tested only locally.
CREATE TABLE IF NOT EXISTS "cost_allocation_rules" (
 "id" serial PRIMARY KEY,
 "company_id" integer NOT NULL REFERENCES "companies"("id"),
 "name" text NOT NULL,
 "source_account_id" integer NOT NULL REFERENCES "accounts"("id"),
 "targets" jsonb NOT NULL,
 "created_by" text NOT NULL,
 "created_at" timestamp DEFAULT now() NOT NULL,
 CONSTRAINT "cost_allocation_rules_company_id_name_unique" UNIQUE("company_id","name")
);
