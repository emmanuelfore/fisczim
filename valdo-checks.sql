-- psql -v company_id=123 -f valdo-checks.sql   (replace 123 with verified ID)
\set ON_ERROR_STOP on
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '60s';
SELECT id, name FROM companies WHERE id=:'company_id'::int AND lower(trim(name)) IN ('valdo investments','valdo investment') \gset tenant_
\echo Checking :tenant_name
SELECT tgname,tgenabled FROM pg_trigger WHERE tgrelid IN ('journal_entries'::regclass,'ledger_entries'::regclass) AND NOT tgisinternal;
WITH j AS (
 SELECT h.id,h.status,h.reference_type,h.reference_id,count(l.id) AS lines,
 coalesce(sum(l.base_amount) FILTER(WHERE l.type='DEBIT'),0) AS dr,
 coalesce(sum(l.base_amount) FILTER(WHERE l.type='CREDIT'),0) AS cr,
 count(distinct l.currency) AS currencies,
 sum(CASE WHEN l.type='DEBIT' THEN l.amount ELSE -l.amount END) AS native_net,
 count(*) FILTER(WHERE l.type NOT IN ('DEBIT','CREDIT') OR l.amount<=0 OR l.base_amount IS NULL OR l.base_amount<=0 OR a.id IS NULL) AS suspect
 FROM journal_entries h LEFT JOIN ledger_entries l ON l.journal_entry_id=h.id
 LEFT JOIN accounts a ON a.id=l.account_id AND a.company_id=h.company_id
 WHERE h.company_id=:tenant_id AND h.status IN ('POSTED','REVERSED')
 GROUP BY h.id
), checks AS (
 SELECT *, lines<2 OR dr<>cr OR suspect>0 OR (currencies=1 AND native_net<>0) AS review FROM j
)
SELECT count(*) AS checked,count(*) FILTER(WHERE review) AS exceptions,sum(dr) AS debits,sum(cr) AS credits,
 array_agg(id ORDER BY id) FILTER(WHERE review) AS review_ids FROM checks;
-- All-time account movement in base currency. Credit balances are negative.
WITH gl AS (
 SELECT l.account_id,sum(CASE WHEN l.type='DEBIT' THEN l.base_amount ELSE -l.base_amount END) AS net
 FROM journal_entries h JOIN ledger_entries l ON l.journal_entry_id=h.id
 WHERE h.company_id=:tenant_id AND h.status IN ('POSTED','REVERSED') GROUP BY l.account_id
)
SELECT a.code,a.name,a.type,a.sub_type,a.category,a.normal_balance,a.is_control_account,p.code AS parent,
 a.parent_id IS NOT NULL AND p.id IS NULL AS broken_parent,coalesce(gl.net,0) AS net
FROM accounts a LEFT JOIN accounts p ON p.id=a.parent_id AND p.company_id=a.company_id
LEFT JOIN gl ON gl.account_id=a.id WHERE a.company_id=:tenant_id ORDER BY a.code;
SELECT asset_account_id,accumulated_depreciation_account_id,depreciation_expense_account_id,
 count(*) AS active_assets,sum(purchase_price) AS cost,sum(accumulated_depreciation) AS accumulated,sum(net_book_value) AS nbv
FROM fixed_assets WHERE company_id=:tenant_id AND status='ACTIVE' GROUP BY 1,2,3;
-- Product master is a triage list only. Verify quantities against warehouse movements.
SELECT id,sku,name,is_tracked,stock_level,cost_price FROM products
WHERE company_id=:tenant_id AND stock_level<>0 AND (coalesce(cost_price,0)<=0 OR stock_level<0 OR is_tracked IS NOT TRUE);
SELECT e.id,e.status,e.amount,e.currency,count(h.id) AS matching_active_headers
FROM expenses e LEFT JOIN journal_entries h ON h.company_id=e.company_id AND h.reference_type='EXPENSE'
 AND h.reference_id=e.id::text AND h.status='POSTED'
WHERE e.company_id=:tenant_id GROUP BY e.id HAVING count(h.id)<>1;
ROLLBACK;
