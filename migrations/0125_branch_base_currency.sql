ALTER TABLE branches ADD COLUMN IF NOT EXISTS base_currency text;

-- Existing branches inherit the company currency until configured.
-- Branch-specific values are selected in Settings > Branches.
