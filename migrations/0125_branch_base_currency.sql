ALTER TABLE branches ADD COLUMN IF NOT EXISTS base_currency text;

-- Existing branches inherit the company currency until configured.
-- Branch-specific values are selected in Settings > Branches.

-- Dora's Kitchen branch reporting currencies.
UPDATE branches SET base_currency = 'ZAR' WHERE company_id = 163 AND lower(name) IN ('restaurant', 'pay toilets and bathrooms');
UPDATE branches SET base_currency = 'USD' WHERE company_id = 163 AND lower(name) = 'ranking';
