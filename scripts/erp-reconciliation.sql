-- Run with a read-only database role. Bind $1 to the company ID.
-- Candidates for investigation only. No automatic corrections.
WITH scope AS (SELECT $1::integer AS company_id),
credits AS (
  SELECT i.id, i.total, sum(c.total) credited
  FROM invoices i JOIN scope USING (company_id)
  JOIN invoices c ON c.company_id=i.company_id AND c.related_invoice_id=i.id
  WHERE c.transaction_type='CreditNote' AND c.status NOT IN
    ('draft','pending_approval','cancelled','void','voided','rejected')
  GROUP BY i.id HAVING sum(c.total)>i.total
), stock AS (
  SELECT p.id,p.stock_level,coalesce(sum(s.stock_level),0) warehouse
  FROM products p JOIN scope USING(company_id)
  LEFT JOIN (inventory_location_stocks s JOIN inventory_locations w ON w.id=s.location_id)
    ON s.product_id=p.id AND w.company_id=p.company_id AND w.code IS DISTINCT FROM 'IN-TRANSIT'
  WHERE p.is_tracked GROUP BY p.id HAVING p.stock_level<>coalesce(sum(s.stock_level),0)
), layers AS (
  SELECT p.id,p.stock_level,coalesce(sum(t.remaining_quantity),0) remaining
  FROM products p JOIN scope USING(company_id)
  LEFT JOIN inventory_transactions t ON t.product_id=p.id AND t.company_id=p.company_id
    AND t.type IN ('STOCK_IN','ADJUSTMENT','TRANSFER_IN') AND t.remaining_quantity>0
  WHERE p.is_tracked GROUP BY p.id
), returned AS (
  SELECT r.goods_delivery_note_id receipt,l.product_id,sum(l.quantity) qty
  FROM purchase_returns r JOIN scope USING(company_id)
  JOIN purchase_return_items l ON l.purchase_return_id=r.id
  WHERE r.status IN ('SHIPPED','COMPLETED')
  GROUP BY r.goods_delivery_note_id,l.product_id
), accepted AS (
  SELECT l.gdn_id,l.product_id,sum(coalesce(l.quantity_accepted,l.quantity_received)) qty
  FROM goods_delivery_note_items l JOIN goods_delivery_notes g ON g.id=l.gdn_id
  JOIN scope USING(company_id) GROUP BY l.gdn_id,l.product_id
), postings AS (
  SELECT j.reference_id, l.account_id,
    sum(CASE WHEN l.type='DEBIT' THEN l.base_amount ELSE -l.base_amount END) net
  FROM journal_entries j JOIN scope USING(company_id)
  JOIN ledger_entries l ON l.journal_entry_id=j.id
  WHERE upper(j.reference_type)='INVOICE' AND j.status IN ('POSTED','REVERSED')
  GROUP BY j.reference_id,l.account_id
)
SELECT 'Excess credit' issue,id::text document,credited actual,total expected FROM credits
UNION ALL SELECT 'Cost layer quantity',id::text,remaining,stock_level FROM layers WHERE remaining<>stock_level
UNION ALL SELECT 'Product vs locations',id::text,stock_level,warehouse FROM stock
UNION ALL SELECT 'Supplier return vs accepted',concat(receipt,'/',r.product_id),r.qty,coalesce(a.qty,0)
  FROM returned r LEFT JOIN accepted a ON a.gdn_id=r.receipt AND a.product_id=r.product_id WHERE r.qty>coalesce(a.qty,0)
UNION ALL SELECT 'Inactive invoice with postings',concat(i.id,'/',p.account_id),p.net,0
  FROM invoices i JOIN scope USING(company_id) JOIN postings p ON p.reference_id=i.id::text
  WHERE i.status IN ('draft','cancelled','void','voided') AND p.net<>0
UNION ALL SELECT 'Future depreciation',id::text,NULL,NULL FROM fixed_assets JOIN scope USING(company_id)
  WHERE last_depreciation_date::date>current_date
ORDER BY 1,2;
