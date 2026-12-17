-- SELECT only. Bind $1 to the authorized company ID using a read-only role.
-- Investigation candidates, not automatic correction instructions.
-- Supplements scripts/erp-reconciliation.sql; does not replace subledger tie-outs.
WITH scope AS (SELECT $1::integer company_id),
location_totals AS (
 SELECT p.id,p.stock_level,coalesce(sum(s.stock_level),0) warehouse
 FROM products p JOIN scope USING(company_id)
 LEFT JOIN inventory_locations w ON w.company_id=p.company_id AND w.code IS DISTINCT FROM 'IN-TRANSIT'
 LEFT JOIN inventory_location_stocks s ON s.location_id=w.id AND s.product_id=p.id
 WHERE p.is_tracked GROUP BY p.id
), journals AS (
 SELECT j.id,count(l.id) line_count,
 coalesce(sum(CASE l.type WHEN 'DEBIT' THEN l.base_amount WHEN 'CREDIT' THEN -l.base_amount ELSE 0 END),0) base_net
 FROM journal_entries j JOIN scope USING(company_id)
 LEFT JOIN ledger_entries l ON l.journal_entry_id=j.id
 WHERE j.status IN ('POSTED','REVERSED') GROUP BY j.id
)
SELECT 'Product vs locations including missing rows' issue,id::text document,stock_level actual,warehouse expected
 FROM location_totals WHERE stock_level<>warehouse
UNION ALL
SELECT 'Posted journal has fewer than two lines',id::text,line_count::numeric,2::numeric
 FROM journals WHERE line_count<2
UNION ALL
SELECT 'Journal base-currency imbalance',id::text,base_net,0::numeric
 FROM journals WHERE abs(base_net)>0.005
UNION ALL
SELECT 'Journal uses another company account',concat(j.id,'/',l.account_id),a.company_id::numeric,j.company_id::numeric
 FROM journal_entries j JOIN scope USING(company_id)
 JOIN ledger_entries l ON l.journal_entry_id=j.id JOIN accounts a ON a.id=l.account_id
 WHERE a.company_id<>j.company_id
UNION ALL
SELECT 'Completed valued count has no STOCK_TAKE journal',s.id::text,0::numeric,
 sum(abs((i.physical_count-i.system_count)*i.unit_cost))
 FROM stock_takes s JOIN scope USING(company_id)
 JOIN stock_take_items i ON i.stock_take_id=s.id
 WHERE s.status='completed'
 AND NOT EXISTS(SELECT 1 FROM journal_entries j WHERE j.company_id=s.company_id
  AND upper(j.reference_type)='STOCK_TAKE' AND j.reference_id=s.id::text AND j.status IN ('POSTED','REVERSED'))
 GROUP BY s.id HAVING sum(abs((i.physical_count-i.system_count)*i.unit_cost))>0
ORDER BY 1,2;
