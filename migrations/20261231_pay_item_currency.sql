BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE payroll_recurring_items ADD COLUMN IF NOT EXISTS currency text;
ALTER TABLE payroll_element_rules ADD COLUMN IF NOT EXISTS currency text;
ALTER TABLE employee_income_history ADD COLUMN IF NOT EXISTS currency text;
ALTER TABLE employee_deduction_history ADD COLUMN IF NOT EXISTS currency text;

-- Only infer an amount's currency when all historical contracts agree.
WITH contracts AS (
  SELECT employee_id, CASE upper(currency) WHEN 'SPLIT' THEN 'USD'
    WHEN 'ZIG' THEN 'ZiG' WHEN 'ZWG' THEN 'ZiG' ELSE upper(currency) END AS base
  FROM employee_contracts
), unambiguous AS (
  SELECT employee_id, min(base) AS base FROM contracts
  GROUP BY employee_id HAVING count(distinct base)=1
)
UPDATE payroll_recurring_items r SET currency=c.base FROM unambiguous c
WHERE r.currency IS NULL AND r.employee_id=c.employee_id;
UPDATE employee_income_history h SET currency=r.currency FROM payroll_recurring_items r
WHERE h.currency IS NULL AND h.recurring_item_id=r.id AND h.employee_id=r.employee_id;
UPDATE employee_deduction_history h SET currency=r.currency FROM payroll_recurring_items r
WHERE h.currency IS NULL AND h.recurring_item_id=r.id AND h.employee_id=r.employee_id;
COMMIT;
