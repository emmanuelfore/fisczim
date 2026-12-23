import fs from 'node:fs';
import pg from 'pg';
const url = new URL(process.env.ERP_TEST_DATABASE_URL);
if(!['postgres:','postgresql:'].includes(url.protocol)||url.hostname!=='127.0.0.1'||!/^\/erp_regression_[a-z0-9_]+$/.test(url.pathname)||url.search) throw Error('Synthetic local database required');
const c=new pg.Client({connectionString:url.href,ssl:false});
const report={revision:'audit branch local verification',scope:'Existing migrations on schema-generated synthetic database; not a production upgrade rehearsal',migrations:[],checks:[]};
await c.connect();
const query=async(sql,p=[]) => (await c.query(sql,p)).rows;
try {
 for(const file of ['0008_idempotency_keys.sql','0103_accounting_integrity_hardening.sql','0130_invoice_fulfilment_links.sql','0132_inventory_transaction_unit_cost_precision.sql','0133_company_negative_stock_setting.sql','20261216_allocation_rules.sql','20261217_posted_journal_guards.sql']) {
  for(let run=1;run<=2;run++) {
   await query('begin');
   try{await query(fs.readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));await query('commit');report.migrations.push({file,run,result:'PASS'});}
   catch(e){await query('rollback');report.migrations.push({file,run,result:'FAIL',error:e.message});break;}
  }
 }
 report.triggers=await query("select tgname,relname from pg_trigger join pg_class on tgrelid=pg_class.oid where not tgisinternal order by relname,tgname");
 report.indexes=await query("select indexname,indexdef from pg_indexes where tablename in ('journal_entries','idempotency_keys','invoices') and (indexname like '%posting%' or indexname like '%idempot%' or indexname like '%source%') order by indexname");
 const [company]=await query("insert into companies(name,city,address,email,phone) values('Migration audit','Harare','Synthetic','migration@example.test','000') returning id");
 await query('begin');
 try {
  const [journal]=await query("insert into journal_entries(company_id,description,status,approval_status) values($1,'Empty posted journal test','POSTED','APPROVED') returning id",[company.id]);
  await query('set constraints all immediate');
  report.checks.push({id:'EMPTY-POSTED-JOURNAL',expected:'Reject a posted journal with no lines',result:'FAIL',journalId:journal.id,actual:'Database accepted POSTED header with no lines'});
 }catch(e){report.checks.push({id:'EMPTY-POSTED-JOURNAL',result:'PASS',error:e.message});}
 finally{await query('rollback');}
 const [cash]=await query("insert into accounts(company_id,code,name,type) values($1,'1000','Synthetic cash','ASSET') returning id",[company.id]);
 const [equity]=await query("insert into accounts(company_id,code,name,type) values($1,'3105','Synthetic equity','EQUITY') returning id",[company.id]);
 const [other]=await query("insert into companies(name,city,address,email,phone) values('Other tenant','Harare','Synthetic','other@example.test','000') returning id");
 const [foreignAccount]=await query("insert into accounts(company_id,code,name,type) values($1,'1000','Other cash','ASSET') returning id",[other.id]);
 const attempt=async(id,lines,expectedRejected=true,mutation=null)=>{
  await query('begin');
  let rejected=false,error=null;
  try{
   const [j]=await query("insert into journal_entries(company_id,description,status,posting_key) values($1,$2,'POSTED',$2) returning id",[company.id,id]);
   for(let i=0;i<lines.length;i++){
    const l=lines[i];
    await query('insert into ledger_entries(journal_entry_id,account_id,type,amount,base_amount,currency,exchange_rate,line_ordinal) values($1,$2,$3,$4,$5,$6,$7,$8)',[j.id,l.accountId,l.type,l.amount,l.base,l.currency||'USD',l.rate||1,i+1]);
   }
   if(mutation==='edit')await query("update ledger_entries set amount=11 where journal_entry_id=$1",[j.id]);
   if(mutation==='duplicate')await query("insert into journal_entries(company_id,description,status,posting_key) values($1,'duplicate','POSTED',$2)",[company.id,id]);
   await query('set constraints all immediate');
  }catch(e){rejected=true;error=e.message;}
  finally{await query('rollback');}
  report.checks.push({id,expectedRejected,rejected,result:rejected===expectedRejected?'PASS':'FAIL',error});
 };
 const pair=[{accountId:cash.id,type:'DEBIT',amount:10,base:10},{accountId:equity.id,type:'CREDIT',amount:10,base:10}];
 await attempt('BALANCED-JOURNAL',pair,false);
 await attempt('UNBALANCED-AMOUNT',[pair[0],{...pair[1],amount:9,base:10}]);
 await attempt('UNBALANCED-BASE',[{...pair[0],base:5,currency:'ZAR',rate:2},{...pair[1],base:4,currency:'ZAR',rate:2.5}]);
 await attempt('CROSS-TENANT-ACCOUNT',[pair[0],{...pair[1],accountId:foreignAccount.id}]);
 await attempt('POSTED-LINE-EDIT',pair,true,'edit');
 await attempt('DUPLICATE-POSTING-KEY',pair,true,'duplicate');
}finally{await c.end();}
console.log(JSON.stringify(report,null,2));
if(report.migrations.length!==14 || report.checks.length!==7 ||
   [...report.migrations,...report.checks].some(test=>test.result!=='PASS')) process.exitCode=1;
