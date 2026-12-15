import dotenv from 'dotenv';
import pg from 'pg';
dotenv.config({ quiet: true });
const items = [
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
  ['TYING WIRE_2MM',2,10],
  ['U-NAILS',2.50,323],
  ['WELDED MESH_1.5M_50X50MMX2.5MM',140,0],
  ['WELDED MESH-1.8M_50x50MMX2MM',130,55],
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
  if(verified.rows.length!==14) throw new Error('Verification count mismatch');
  await client.query('COMMIT');
  console.log(JSON.stringify({inserted,verified:verified.rows},null,2));
} catch(e) {
  await client.query('ROLLBACK').catch(()=>{});
  console.error(e.message); process.exitCode=1;
} finally {await client.end();}
