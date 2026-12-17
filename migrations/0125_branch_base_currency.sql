ALTER TABLE branches ADD COLUMN IF NOT EXISTS base_currency text;

-- Existing branches inherit the company currency until configured.
-- Configure only the known Dora's Kitchen company and branch names.
UPDATE branches b SET base_currency = 'ZAR' FROM companies c WHERE b.company_id = c.id AND c.id = 163 AND lower(c.name) LIKE '%dora%' AND lower(b.name) IN ('restaurant', 'pay toilets and bathrooms') AND b.base_currency IS NULL;
UPDATE branches b SET base_currency = 'USD' FROM companies c WHERE b.company_id = c.id AND c.id = 163 AND lower(c.name) LIKE '%dora%' AND lower(b.name) = 'ranking' AND b.base_currency IS NULL;
