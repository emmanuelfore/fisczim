import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const target = new URL(process.env.ERP_TEST_DATABASE_URL);
if (!['postgres:','postgresql:'].includes(target.protocol) || target.hostname !== '127.0.0.1' || !/^\/erp_regression_[a-z0-9_]+$/.test(target.pathname) || target.search) throw Error('Local synthetic database required');
process.env.DATABASE_URL = target.href;
const {pool} = await import('../server/db.ts');
pool.options.ssl = false;
const {processStockTake} = await import('../server/lib/inventory.ts');
const q = async (sql, params=[]) => (await pool.query(sql, params)).rows;
const evidence = {date: new Date().toISOString(), revision:'audit branch local verification', environment:'Local synthetic database, direct service execution', cases:[]};
try {
 const [reviewer] = await q('insert into users(name,email) values($1,$2) returning id',['Audit reviewer','reviewer-'+crypto.randomUUID()+'@example.test']);
 const [company] = await q("insert into companies(name,city,address,email,phone) values('Count Audit','Harare','Synthetic','audit@example.test','000') returning id");
 const companyId = company.id;
 const {storage}=await import("../server/storage.ts"); await storage.initializeCompanyAccounts(companyId);
 const [location] = await q("insert into inventory_locations(company_id,type,name,code,is_default_receiving,is_default_dispatch) values($1,'WAREHOUSE','Audit warehouse','AUDIT',true,true) returning id",[companyId]);
 const seed = async name => {
  const [product] = await q("insert into products(company_id,name,sku,price,cost_price,stock_level,is_tracked) values($1,$2,$2,20,10,10,true) returning id",[companyId,name]);
  await q('insert into inventory_location_stocks(location_id,product_id,stock_level,available_quantity,reserved_quantity) values($1,$2,10,10,0)',[location.id,product.id]);
  await q("insert into inventory_transactions(company_id,location_id,product_id,type,quantity,unit_cost,total_cost,remaining_quantity,reference_type,reference_id) values($1,$2,$3,'STOCK_IN',10,10,100,10,'AUDIT','opening')",[companyId,location.id,product.id]);
  const [count] = await q('insert into stock_takes(company_id,user_id) values($1,$2) returning id',[companyId,crypto.randomUUID()]);
  await q('insert into stock_take_items(stock_take_id,product_id,system_count,physical_count,unit_cost) values($1,$2,10,9,10)',[count.id,product.id]);
  return {productId:product.id,countId:count.id};
 };
 const snapshot = async x => ({
  ...(await q('select stock_level,cost_price from products where id=$1',[x.productId]))[0],
  countStatus:(await q('select status from stock_takes where id=$1',[x.countId]))[0].status,
  movements:await q("select type,quantity,unit_cost,total_cost,remaining_quantity from inventory_transactions where product_id=$1 order by id",[x.productId]),
  journals:await q('select id,reference_type,reference_id from journal_entries where company_id=$1',[companyId]),
 });
 for (const mode of ['open','inventory_locked','account_failure','posting_failure']) {
  await q("update financial_periods set status='OPEN',inventory_locked=false,gl_locked=false where company_id=$1",[companyId]);
  await q("update accounts set is_active=true where company_id=$1 and code='5001'",[companyId]);
  const x = await seed('COUNT-'+mode);
  if(mode==='account_failure') await q("update accounts set is_active=false where company_id=$1 and code='5001'",[companyId]);
  if(mode==='inventory_locked') await q("insert into financial_periods(company_id,name,start_date,end_date,inventory_locked,gl_locked,status) values($1,'Locked audit',current_date-1,current_date+1,true,true,'LOCKED')",[companyId]);
  const originalPost=storage.postToLedger;
  if(mode==='posting_failure') storage.postToLedger=async()=>{throw new Error('Forced posting failure');};
  const before=await snapshot(x);
  let error=null; try {await processStockTake(x.countId,companyId,reviewer.id);}catch(e){error=e.message;}
  storage.postToLedger=originalPost;
  const after=await snapshot(x);
  if (mode === 'open') {
    assert.equal(after.stock_level,'9.00');
    assert.equal(after.countStatus,'completed');
    assert.equal(after.journals.length,before.journals.length+1);
    const entries=await q("select a.code,l.type,l.base_amount from ledger_entries l join accounts a on a.id=l.account_id join journal_entries j on j.id=l.journal_entry_id where j.company_id=$1 and j.reference_type='STOCK_TAKE' and j.reference_id=$2 order by a.code",[companyId,String(x.countId)]);
    assert.deepEqual(entries,[{code:'1300',type:'CREDIT',base_amount:'10.00'},{code:'5001',type:'DEBIT',base_amount:'10.00'}]);
  } else assert.deepEqual(after,before);
  evidence.cases.push({id:mode==='open'?'B5-OPEN':mode==='inventory_locked'?'B5-LOCKED':mode==='account_failure'?'B5-ACCOUNT-FAILURE':'B5-POSTING-FAILURE',...x,before,after,error,expected:mode==='open'?'One $10 stock loss journal and completed count':'Reject; preserve draft, quantity 10 and original layers',result:mode==='open'?(after.journals.length>before.journals.length?'PASS':'FAIL'):(error&&/lock|closed|period|account|settings|posting/i.test(error)&&after.countStatus==='draft'&&after.stock_level==='10.00'?'PASS':'FAIL')});
 }
 await q("update accounts set is_active=true where company_id=$1",[companyId]);
 const concurrent=await seed('COUNT-CONCURRENT');
 const races=await Promise.allSettled([1,2].map(()=>processStockTake(concurrent.countId,companyId,reviewer.id)));
 const raceAfter=await snapshot(concurrent);
 evidence.cases.push({id:'B5-CONCURRENT',result:races.filter(r=>r.status==='fulfilled').length===1&&raceAfter.stock_level==='9.00'?'PASS':'FAIL',outcomes:races.map(r=>r.status),after:raceAfter});
 const client=await pool.connect();
 try {
  await client.query('begin read only');
  evidence.reviewQuery={companyId,rows:(await client.query(fs.readFileSync(new URL('./erp-reconciliation.sql',import.meta.url),'utf8'),[companyId])).rows};
 }finally{await client.query('rollback');client.release();}
 // A tracked item with opening stock but no location or layer history must be visible to reconciliation.
 const [orphan] = await q("insert into products(company_id,name,sku,price,cost_price,stock_level,is_tracked) values($1,'No warehouse row','NO-LOC',20,10,5,true) returning id",[companyId]);
 const rows=await q(fs.readFileSync(new URL('./erp-reconciliation.sql',import.meta.url),'utf8'),[companyId]);
 evidence.queryCoverage={productId:orphan.id,expectedLocationIssue:true,locationIssueFound:rows.some(r=>r.issue==='Product vs locations'&&r.document===String(orphan.id)),allIssues:rows};
 evidence.schemaChecks=await q("select (select count(*) from pg_trigger where not tgisinternal) as noninternal_triggers, to_regclass('public.cost_allocation_rules')::text as allocation_table");
} finally {

 await pool.end();
}
console.log(JSON.stringify(evidence,null,2));
assert.ok(evidence.cases.every(test=>test.result==='PASS'));
assert.ok(evidence.queryCoverage.locationIssueFound);
