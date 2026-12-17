ALTER TABLE inventory_transactions
  ALTER COLUMN unit_cost TYPE numeric(16,6)
  USING unit_cost::numeric(16,6);
