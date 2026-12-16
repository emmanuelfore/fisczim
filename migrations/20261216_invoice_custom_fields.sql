BEGIN;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS custom_fields jsonb DEFAULT '[]'::jsonb;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS custom_fields jsonb DEFAULT '[]'::jsonb;
-- Configure only the uniquely identified tenant; preserve all other settings.
DO $$
DECLARE target_id integer; matches integer;
BEGIN
  SELECT count(*), min(id) INTO matches, target_id FROM companies
  WHERE lower(trim(name)) IN ('glorious tire services', 'glorious tyre services')
     OR lower(trim(trading_name)) IN ('glorious tire services', 'glorious tyre services');
  IF matches > 1 THEN RAISE EXCEPTION 'Multiple Glorious Tire Services companies; select the intended tenant'; END IF;
  IF matches = 1 THEN
    UPDATE companies SET feature_settings = jsonb_set(COALESCE(feature_settings, '{}'::jsonb), '{invoiceCustomFields}',
      COALESCE(feature_settings->'invoiceCustomFields', '[]'::jsonb) || '[{"key":"vehicle_number","label":"Vehicle Number"}]'::jsonb)
    WHERE id = target_id AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(feature_settings->'invoiceCustomFields', '[]'::jsonb)) field
      WHERE field->>'key' = 'vehicle_number');
  ELSE RAISE NOTICE 'Glorious Tire Services not found; configure Vehicle Number in company settings'; END IF;
END $$;
COMMIT;
