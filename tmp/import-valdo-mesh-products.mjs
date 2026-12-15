import dotenv from 'dotenv';
import pg from 'pg';
dotenv.config({ quiet: true });
const items = [
  ['DIAMOND MESH_2.0MMX2.1MX75X75MM',95,0],
  ['DIAMOND MESH_2.0MMX2.5MX75X75MM',110,0],
  ['DIAMOND MESH_2.0MMX3.0MX75X75MM',130,0],
  ['DIAMOND MESH_2.5MMX1.0MMX75X75MM',55,0],
  ['DIAMOND MESH_2.5MMX1.0MX30X30MM',110,0],
  ['DIAMOND MESH_2.5MMX1.2MX30X30MM',133,0],
  ['DIAMOND MESH_2.5MMX1.2MX50X50MM',105,0],
  ['DIAMOND MESH_2.5MMX1.2MX75X75MM',72,0],
  ['DIAMOND MESH_2.5MMX1.5MX30X30MM',165,0],
  ['DIAMOND MESH_2.5MMX1.5MX50X50MM',140,1],
  ['DIAMOND MESH_2.5MMX1.5MX70X70MM',90,0],
  ['DIAMOND MESH_2.5MMX1.8MX30X30MM',185,0],
  ['DIAMOND MESH_2.5MMX1.8MX50X50MM',170,4],
  ['DIAMOND MESH_2.5MMX1.8MX75X75MM',105,8.5],
  ['DIAMOND MESH_2.5MMX1.8MX80X80MM',93,3.5],
  ['DIAMOND MESH_2.5MMX2.0MX30X30MM',205,0],
  ['DIAMOND MESH_2.5MMX2.0MX50X50MM',170,0],
  ['DIAMOND MESH_2.5MMX2.0MX75X75MM',110,0],
  ['DIAMOND MESH_2.5MMX2.1MX30X30MM',223,0],
  ['DIAMOND MESH_2.5MMX2.1MX50X50MM',230,5],
  ['DIAMOND MESH_2.5MMX2.1MX75X75MM',120,0],
  ['DIAMOND MESH_2.5MMX2.4MX75X75MM',135,0],
  ['DIAMOND MESH_2.5MMX2.5MX30X30MM',270,0],
  ['DIAMOND MESH_2.5MMX2.5MX50X50MM',290,0],
  ['DIAMOND MESH_2.5MMX2.5MX75X75MM',140,0],
  ['DIAMOND MESH_2.5MMX3.0MX30X30MM',350,0],
  ['DIAMOND MESH_2.5MMX3.0MX75X75MM',190,0],
  ['DIAMOND MESH_2MMX1.2MX80X80MM',45,1],
  ['DIAMOND MESH_2MMX1.5MX80X80MM',56,0],
  ['DIAMOND MESH_2MMX1.8MX80X80MM',70,0],
  ['DIAMOND MESH_2MMX2.0MX80X80MM',83,0],
  ['DIAMOND MESH_2MMX2.1MX80X80MM',88,0],
  ['DIAMOND MESH_2MMX2.4MX80X80MM',95,0],
  ['DIAMOND MESH_2MMX2.5MX80X80MM',100,0],
  ['DIAMOND MESH_2MMX3.0X80X80MM',145,0],
  ['DIAMOND MESH_3.15MMX1.0MX75X75MM',100,0],
  ['DIAMOND MESH_3.15MMX1.2MX75X75MM',140,0],
  ['DIAMOND MESH_3.15MMX1.5MX75X75MM',165,0],
  ['DIAMOND MESH_3.15MMX1.8MX75X75MM',180,0],
  ['DIAMOND MESH_2.0MMX2.4MX75X75MM',100,0],
  ['DIAMOND MESH_3.15MMX2.0MX75X75MM',220,0],
  ['DIAMOND MESH_3.15MMX2.1MX75X75MM',240,0],
  ['DIAMOND MESH_3.15MMX2.4MX75X75MM',260,0],
  ['DIAMOND MESH_3.15MMX2.5MX75X75MM',270,0],
  ['DIAMOND MESH_3.15MMX3.0MX75X75MM',355,0],
  ['DIAMOND MESH_3.15MX2.1MX70X70MM',0,0],
  ['GALVANISED ROUND POLE_32MMX2MMX6000MM',25,0],
  ['GALVANISED ROUND POLE_38MMX2MMX6000MM',28,0],
  ['GALVANISED ROUND POLE_75MMX2MMX6000MM',36,0],
];
const client = new pg.Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:15000});
try {
  await client.connect();
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock($1)',[166]);
  const company = await client.query('SELECT name FROM companies WHERE id=166');
  if(company.rows[0]?.name !== 'Valdo Investments') throw new Error('Company mismatch');
  const tax = await client.query('SELECT rate FROM tax_types WHERE id=546 AND company_id=166 AND is_active=true');
  if(tax.rows[0]?.rate !== '15.50') throw new Error('VAT configuration changed');
  let inserted=0;
  for (const [name,price,qty] of items) {
    const existing = await client.query('SELECT id,price,stock_level,tax_type_id,tax_rate FROM products WHERE company_id=166 AND lower(trim(name))=lower($1)',[name]);
    if(existing.rows.length) {
      const p=existing.rows[0];
      if(existing.rows.length!==1 || Number(p.price)!==price || Number(p.stock_level)!==qty || p.tax_type_id!==546 || Number(p.tax_rate)!==15.5) throw new Error('Existing product differs: '+name);
      continue;
    }
    const result=await client.query(`INSERT INTO products(company_id,name,price,stock_level,tax_type_id,tax_rate,is_tracked,is_active,product_type,is_for_sale) VALUES (166,$1,$2,$3,546,15.50,true,true,'good',true) RETURNING id`,[name,price,qty]);
    if(qty>0) await client.query(`INSERT INTO inventory_transactions(company_id,product_id,type,quantity,remaining_quantity,reference_type,notes) VALUES (166,$1,'STOCK_IN',$2,$2,'MANUAL','Initial stock from requested product import')`,[result.rows[0].id,qty]);
    inserted++;
  }
  const verified=await client.query('SELECT id,name,price,stock_level,tax_type_id,tax_rate FROM products WHERE company_id=166 AND name=ANY($1::text[]) ORDER BY id',[items.map(i=>i[0])]);
  if(verified.rows.length!==items.length) throw new Error('Verification count mismatch');
  await client.query('COMMIT');
  console.log(JSON.stringify({inserted,verified:verified.rows},null,2));
} catch(e) {
  await client.query('ROLLBACK').catch(()=>{});
  console.error(e.message); process.exitCode=1;
} finally {await client.end();}
