-- Split payroll amounts are denominated in different units. Guard each
-- conversion as well as the net. Keep original units for other journals.
CREATE OR REPLACE FUNCTION assert_journal_balances_fn() RETURNS trigger AS $$
DECLARE
  target_id integer;
  net numeric;
  line_count integer;
  payroll_rate numeric;
  valid_lines boolean;
BEGIN
  target_id := COALESCE(NEW.journal_entry_id, OLD.journal_entry_id);
  IF target_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT (
    SELECT p.exchange_rate FROM journal_entries j
    JOIN payroll_runs p ON p.company_id = j.company_id AND p.id::text = j.reference_id
    WHERE j.id = target_id AND j.reference_type IN ('PAYROLL','PAYROLL_REVERSAL')
      AND p.currency = 'SPLIT'
  ) INTO payroll_rate;

  IF payroll_rate IS NOT NULL THEN
    SELECT count(*),
           sum(CASE WHEN type = 'DEBIT' THEN base_amount ELSE -base_amount END),
           bool_and(coalesce(type IN ('DEBIT','CREDIT') AND amount >= 0
             AND currency IN ('USD','ZIG') AND exchange_rate > 0
             AND exchange_rate = CASE WHEN currency = 'USD' THEN 1 ELSE payroll_rate END
             AND base_amount = round(amount / nullif(exchange_rate,0), 2), false))
      INTO line_count, net, valid_lines
      FROM ledger_entries WHERE journal_entry_id = target_id;
    IF valid_lines IS NOT TRUE THEN
      RAISE EXCEPTION 'Invalid split payroll conversion in journal %', target_id;
    END IF;
  ELSE
    SELECT count(*), coalesce(sum(CASE type WHEN 'DEBIT' THEN amount
                         WHEN 'CREDIT' THEN -amount ELSE 0 END),0)
      INTO line_count, net FROM ledger_entries WHERE journal_entry_id = target_id;
  END IF;

  IF line_count < 2 OR abs(net) > 0.005 THEN
    RAISE EXCEPTION 'Journal % is not balanced at commit (lines: %, net: %)', target_id, line_count, net;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
