const fs = require('fs');
const pg = require('pg');
const env = fs.readFileSync('/var/www/fisczim/.env', 'utf8');
for (const line of env.split(/\r?\n/)) {
  const match = line.match(/^([A-Z_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
}
const client = new pg.Client({connectionString: process.env.DATABASE_URL});
(async () => {
  await client.connect();
  console.log('company', (await client.query('select id,name from companies where id=166')).rows);
  console.log('inactive', (await client.query('select id,name,sku,stock_level,is_active from products where company_id=166 and is_active=false order by id')).rows);
  console.log('welded', (await client.query("select id,name,sku,stock_level,is_active from products where company_id=166 and lower(name) like '%welded mesh%' order by id")).rows);
  console.log('same sku', (await client.query("select sku,array_agg(id order by id) ids,count(*)::int n from products where company_id=166 and sku is not null group by sku having count(*)>1 order by sku")).rows);
  console.log('transactions', (await client.query('select id,product_id,type,quantity,unit_cost,total_cost,reference_type,reference_id,created_at from inventory_transactions where product_id in (30680,30734) order by product_id,id')).rows);
  console.log('location', (await client.query('select * from inventory_location_stocks where product_id=30734')).rows);
  console.log('totals', (await client.query("select is_active,count(*)::int n,sum(stock_level::numeric*coalesce(cost_price::numeric,0)) v from products where company_id=166 and is_tracked=true group by is_active")).rows);
  console.log('references', (await client.query("select table_name,column_name from information_schema.columns where table_schema='public' and column_name='product_id' order by table_name")).rows.map(r=>r.table_name));
  console.log('fk tables', (await client.query("select conrelid::regclass::text as table_name,a.attname as column_name from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey) where c.contype='f' and c.confrelid='products'::regclass order by 1,2")).rows);
  for (const table of ['inventory_transactions','invoice_items','inventory_location_stocks','branch_stocks','purchase_order_items','production_run_items']) {
    try { console.log(table, (await client.query(`select product_id,count(*)::int as n from ${table} where product_id in (30680,30734) group by product_id order by product_id`)).rows); }
    catch (e) { console.log(table, e.code); }
  }
  await client.end();
})().catch(e => { console.error(e.message); process.exit(1); });
