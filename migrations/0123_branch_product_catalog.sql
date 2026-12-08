-- Per-branch product catalog.
-- When branches.product_catalog_enabled is true, only products listed in
-- branch_products are shown for that branch. Existing branches default to
-- false so their full company catalogue stays visible.

ALTER TABLE "branches"
  ADD COLUMN IF NOT EXISTS "product_catalog_enabled" boolean DEFAULT false NOT NULL;

CREATE TABLE IF NOT EXISTS "branch_products" (
  "id" serial PRIMARY KEY NOT NULL,
  "branch_id" integer NOT NULL,
  "product_id" integer NOT NULL,
  "is_available" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now(),
  CONSTRAINT "branch_products_branch_id_branches_id_fk"
    FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "branch_products_product_id_products_id_fk"
    FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action
);

CREATE UNIQUE INDEX IF NOT EXISTS "branch_products_branch_product_unique"
  ON "branch_products" USING btree ("branch_id", "product_id");
CREATE INDEX IF NOT EXISTS "branch_products_branch_id_idx"
  ON "branch_products" USING btree ("branch_id");
CREATE INDEX IF NOT EXISTS "branch_products_product_id_idx"
  ON "branch_products" USING btree ("product_id");
