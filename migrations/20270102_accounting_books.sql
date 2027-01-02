BEGIN;
CREATE TABLE IF NOT EXISTS accounting_book_archives (
 company_id integer PRIMARY KEY REFERENCES companies(id), starts_on date NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(), recorded_by text NOT NULL, reason text NOT NULL
);
CREATE TABLE IF NOT EXISTS accounting_book_history (
 company_id integer NOT NULL REFERENCES accounting_book_archives(company_id),
 source text NOT NULL CHECK (source IN ('invoices','payments','expenses','journal_entries')),
 source_id integer NOT NULL,
 PRIMARY KEY(company_id,source,source_id)
);
-- A closed book must never receive a new payment or a reversal in the active book.
CREATE OR REPLACE FUNCTION guard_closed_book() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 source_name text;
 source_key integer;
 tenant integer;
BEGIN
 IF TG_OP='INSERT' OR TG_TABLE_NAME='payment_allocations' THEN
   tenant:=NEW.company_id;
   IF TG_TABLE_NAME='journal_entries' THEN
     source_name:='journal_entries'; source_key:=NEW.reversal_of_journal_entry_id;
   ELSE
     source_name:='invoices'; source_key:=NEW.invoice_id;
   END IF;
 ELSE
   tenant:=OLD.company_id; source_name:=TG_TABLE_NAME; source_key:=OLD.id;
 END IF;
 IF source_key IS NOT NULL AND EXISTS (SELECT 1 FROM accounting_book_history
     WHERE company_id=tenant AND source=source_name AND source_id=source_key) THEN
   RAISE EXCEPTION 'Historical book record is read-only. Use the current book.' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgname='fs_archived_invoice' AND tgrelid='invoices'::regclass) THEN
   CREATE TRIGGER fs_archived_invoice BEFORE DELETE OR UPDATE OF paid_amount,total,status,company_id,customer_id,invoice_number ON invoices FOR EACH ROW EXECUTE FUNCTION guard_closed_book();
   CREATE TRIGGER fs_archived_expense BEFORE UPDATE OR DELETE ON expenses FOR EACH ROW EXECUTE FUNCTION guard_closed_book();
   CREATE TRIGGER fs_archived_journal BEFORE INSERT OR UPDATE OR DELETE ON journal_entries FOR EACH ROW EXECUTE FUNCTION guard_closed_book();
   CREATE TRIGGER fs_archived_payment BEFORE INSERT OR UPDATE OR DELETE ON payments FOR EACH ROW EXECUTE FUNCTION guard_closed_book();
   CREATE TRIGGER fs_archived_allocation BEFORE INSERT OR UPDATE OF invoice_id ON payment_allocations FOR EACH ROW EXECUTE FUNCTION guard_closed_book();
 END IF;
END $$;
COMMIT;
