-- Apply after 0103. Validate the final state of each touched posted journal.
-- Existing rows are not rewritten. Review historical exceptions separately.
CREATE OR REPLACE FUNCTION check_posted_journal_integrity() RETURNS trigger AS $$
DECLARE
  target integer;
  tenant integer;
  lines integer;
  net numeric;
  foreign_lines integer;
BEGIN
  IF TG_TABLE_NAME = 'journal_entries' THEN
    target := NEW.id;
  ELSE
    target := NEW.journal_entry_id;
  END IF;

  SELECT company_id INTO tenant FROM journal_entries WHERE id = target AND status IN ('POSTED','REVERSED');
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT count(*), sum(CASE WHEN l.type='DEBIT' THEN l.base_amount ELSE -l.base_amount END),
         count(*) FILTER (WHERE a.company_id IS DISTINCT FROM tenant)
    INTO lines, net, foreign_lines
    FROM ledger_entries l LEFT JOIN accounts a ON a.id=l.account_id
    WHERE l.journal_entry_id=target;
  IF lines < 2 OR abs(net) > 0.005 OR foreign_lines > 0 THEN
    RAISE EXCEPTION 'Invalid journal % (lines %, base difference %, foreign accounts %)',
      target, lines, net, foreign_lines USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS posted_journal_header_check ON journal_entries;
CREATE CONSTRAINT TRIGGER posted_journal_header_check
  AFTER INSERT OR UPDATE ON journal_entries DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_posted_journal_integrity();

-- Migration 0103 already disallows editing or deleting posted lines.
DROP TRIGGER IF EXISTS posted_journal_line_check ON ledger_entries;
CREATE CONSTRAINT TRIGGER posted_journal_line_check
  AFTER INSERT OR UPDATE ON ledger_entries DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_posted_journal_integrity();
