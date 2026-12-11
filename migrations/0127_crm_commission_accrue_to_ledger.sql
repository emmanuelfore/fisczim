ALTER TABLE crm_commission_settings
  ADD COLUMN IF NOT EXISTS accrue_to_ledger boolean DEFAULT false NOT NULL;
