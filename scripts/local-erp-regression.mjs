// node --import tsx scripts/local-erp-regression.mjs
// Requires ERP_TEST_DATABASE_URL for a disposable, empty local database. The data remains for inspection.
import {generateDrizzleJson,generateMigration} from 'drizzle-kit/api'
import * as schema from '../shared/schema.ts'
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import http from 'node:http'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
const target = new URL(process.env.ERP_TEST_DATABASE_URL || 'file:///missing')
assert.ok(['postgres:','postgresql:'].includes(target.protocol) && target.hostname==='127.0.0.1' && /^\/erp_regression_[a-z0-9_]+$/.test(target.pathname) && !target.search,'Provide an empty local erp_regression_* database')
process.env.DATABASE_URL=target.href
process.env.JWT_SECRET=crypto.randomUUID()
process.env.JWT_REFRESH_SECRET=crypto.randomUUID()
process.env.DOTENV_CONFIG_PATH='scripts/.no-env-regression'
const {db,pool:pg}=await import('../server/db.ts')
pg.options.ssl=false
assert.equal((await pg.query("select count(*) from pg_tables where schemaname='public'")).rows[0].count,'0')
const sql=await generateMigration(generateDrizzleJson({}),generateDrizzleJson([...new Set(Object.values(schema))].filter(x=>typeof x==='object'||typeof x==='function').reduce((o,x,i)=>({...o,[i]:x}),{})))
console.log('ddl',sql.length)
for(const statement of sql) await pg.query(statement)
if(process.argv.includes('--with-guards')){
  for(const file of ['0103_accounting_integrity_hardening.sql','20261216_allocation_rules.sql','20261217_posted_journal_guards.sql']){
    await pg.query(fs.readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'))
  }
}

const {storage}=await import('../server/storage.ts')
const {registerRoutes}=await import('../server/routes.ts')
const {generateTokens}=await import('../server/lib/jwt.ts')
const [u]=await db.insert(schema.users).values({name:'Test Owner',email:'audit@example.test',passwordChanged:true}).returning()
// Approvals are opt-in. This scenario requires two distinct owners.
const [c]=await db.insert(schema.companies).values({name:'Audit Traders',city:'Harare',address:'Test',email:u.email,phone:'000',
  approvalSettings:{requisition:{mode:'always',ownerBypass:false,allowSelfApproval:false}}
}).returning()
await db.insert(schema.companyUsers).values({userId:u.id,companyId:1,role:'owner'})
await db.insert(schema.customers).values({companyId:1,name:'Test Buyer'})
await db.insert(schema.suppliers).values({companyId:1,name:'Test Supplier'})
await db.insert(schema.products).values({companyId:1,name:'Test Item',isTracked:true,sku:'TEST1',price:'20',costPrice:'10',taxRate:'10'})
await storage.initializeCompanyAccounts(1)
await storage.seedDefaultRolesForCompany(1)
const app=express(), server=http.createServer(app)
app.use(express.json())
let reviewer
const tokens={fixture:generateTokens({userId:u.id,email:u.email}).accessToken}
for(const role of ['owner','cashier']){
const [person]=await db.insert(schema.users).values({email:role+'@example.test',name:role,passwordChanged:true}).returning()
await db.insert(schema.companyUsers).values({userId:person.id,companyId:1,role})
if(role==='owner') reviewer={user:person,...generateTokens({userId:person.id,email:person.email})}
tokens[role]=generateTokens({userId:person.id,email:person.email}).accessToken
}

await registerRoutes(server,app)
const browserTest = process.argv.includes('--finance-ui')
const returnUI=process.argv.includes('--return-ui')
if (browserTest || returnUI) {
  const site = path.resolve(process.env.ERP_TEST_SITE || 'dist/public')
  assert.ok(fs.existsSync(path.join(site,'index.html')) && process.env.ERP_TEST_CHROME, 'Set ERP_TEST_CHROME and ERP_TEST_SITE to the Chrome executable and a built client folder')
  app.use('/api',(_,res)=>res.sendStatus(404))
  app.use(express.static(site))
  app.use((_,res)=>res.sendFile(path.join(site,'index.html')))
}
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const base='http://127.0.0.1:'+server.address().port
const data=JSON.parse(fs.readFileSync(new URL('./erp-regression-fixture.json',import.meta.url),'utf8'))
try {
if(browserTest){
  const {testFinanceScreens}=await import('./local-finance-browser.mjs')
  await testFinanceScreens(base,{user:u,...generateTokens({userId:u.id,email:u.email})},pg,data)
} else {
const q=async sql=>(await pg.query(sql)).rows
// Resolve the seeded chart by code. Sequence IDs change when accounts are added.
const chart=new Map((await q('select code,id from accounts where company_id=1')).map(a=>[a.code,a.id]))
const account=code=>{assert.ok(chart.has(code),'Missing account '+code);return chart.get(code)}
for(const step of [33,36,41,44])data[step-1].body.accountId=account('1000')
for(const step of [151,152])Object.assign(data[step-1].body,{
  assetAccountId:account('1502'),depreciationExpenseAccountId:account('5019'),
  accumulatedDepreciationAccountId:account('1506'),fundingId:account('1000')
})
async function run(i,patch={},expected){
const {path,body,role,key,status}=typeof i==='string'?{path:i,role:'fixture'}:data[i-1]
const token=tokens[patch.role||role]
const resp=await fetch(base+'/api/'+path,{method:patch.method||([15,22,51,52,71].includes(i)?'PUT':path.endsWith('/status')&&body?'PATCH':body||patch.body?'POST':'GET'),headers:{authorization:'Bearer '+token,'x-company-id':'1','content-type':'application/json',...(key?{'idempotency-key':key}:{})},body:JSON.stringify(patch.body||body)})
const a=await resp.json()
let ok=expected==='createdOrReused'?[200,201].includes(resp.status):expected==='reject'?resp.status>=400&&resp.status<500:resp.status===(expected??status??200)
if(!ok)process.exitCode=1;console.log(i,resp.status,ok?'ok':'FAIL',ok&&resp.status<400?'':JSON.stringify(a).slice(0,180))
return a
}
const seq=async(...ids)=>{for(let id of ids)await run(id)}
const gl=async()=>console.log(await q("select a.code,sum(case when l.type='DEBIT' then l.base_amount else -l.base_amount end) balance from ledger_entries l join accounts a on a.id=l.account_id group by a.code order by a.code"))
await seq(1,2,3,4,5,6,7,8,9,10,11,12,13,15,16)
console.log(await run(72))
await seq(17,18,19)
const second = await run(20,{},201)
assert.equal(Number(second.total),88)
assert.equal(second.sourcePickListId,2)
assert.equal((await run(21,{},200)).id,second.id)
await seq(22,23,24,25,26,27,28,29,30,31,32)
await gl()
await run(49,{},'reject')
const cn=await run(50)
if(cn.id===3)await run(51)
await run(49,{body:{...data[48].body,items:[{productId:1,quantity:5}]}},'reject')
await q("insert into products(company_id,name,sku,price,cost_price,tax_rate,is_tracked) values(1,'Tracked','TEST2',20,10,10,true),(1,'Output','FIN',40,20,10,true)")
await seq(64,65,66,67,68,69,70)
let inv=await run("invoices/4",{method:'PUT',body:{status:'issued'}})
console.log(await run(72))
await seq(73,74,75,76,77,78,79,80)
await gl()
const receiptState=()=>q("select (select count(*) from inventory_transactions) movements,(select count(*) from journal_entries) journals,(select sum(stock_level) from products) stock")
const beforeReceipts=await receiptState()
for(let i of [81,83,84])await run(i,{},'reject')
const singleReceipt="companies/1/inventory/stock-in"
const retry={productId:2,supplierId:1,grvNumber:'TRACK',quantity:10,unitCost:10}
await run(singleReceipt,{body:retry},400)
await run(singleReceipt,{body:{...retry,grvNumber:'INVALID',quantity:'1x'}},400)
assert.deepEqual(await receiptState(),beforeReceipts)
const payload={...data[84].body,allocations:[{invoiceId:inv.id,amount:20}]}
const responses=await Promise.all([85,86].map(i=>run(i,{body:payload})))
assert.ok(responses[0].receipt.id)
assert.equal(responses[0].receipt.id,responses[1].receipt.id)
await run(85,{body:{...payload,amount:30}},'reject')
await seq(89,90,91,92,93)
const [converted, duplicateConversion]=await Promise.all([run(94),run(94)])
assert.equal(converted.status,'issued')
assert.equal(converted.id,duplicateConversion.id)
assert.equal((await q("select id from journal_entries where reference_type='INVOICE' and reference_id='"+converted.id+"'")).length,2)
await seq(98,99)
await run(105,{},200)
await q("insert into departments(company_id,name) values(1,'Test Buying')")
await q("insert into cost_centers(company_id,code,name) values(1,'BUY','Buying')")
await seq(111)
await run(111,{body:{...data[110].body,costCenterId:999999}},'reject')
const withoutCentre=await run(111,{body:{...data[110].body,costCenterId:null}},201)
assert.equal(withoutCentre.costCenterId,null)
assert.ok(withoutCentre.id>1)
const approval=await run(112,{},202)
assert.ok(approval.approval?.id,'Expected a pending independent requisition review')
const approvePath='companies/1/approvals/'+approval.approval.id+'/approve'
await run(approvePath,{body:{}},'reject')
await run(approvePath,{body:{},role:'owner'})
await seq(113,114,115,116,117,118,119)
const drafts=await Promise.all([120,120].map(i=>run(i,{},'createdOrReused')))
assert.equal(drafts[0].gdn.id,drafts[1].gdn.id)
assert.equal(Number(drafts[0].gdn.id),3)
console.log(await q("select gdn_id,quantity_received from goods_delivery_note_items"))
await seq(121,124,125,126,127,128)
await run(133,{},'reject')
await run(133,{body:{...data[132].body,items:[{productId:2,quantity:2,unitCost:10}]}})
await seq(145)
await run(146,{},'reject')
await run(146,{role:'owner'})
await run(147,{role:'cashier'},403)
await run(147)
await run(148,{role:'cashier'},403)
await run(148)
await run(149,{},'reject')
console.log(await q("select total_amount,tax_amount from supplier_invoices where transaction_type='CreditNote'"))
await run(150,{},'reject')
await run(161,{},'reject')
await seq(166)
let job=await run(167,{body:{bomId:1,plannedQuantity:1}})
for(let action of ['release','start','complete'])await run('companies/1/manufacturing/production-runs/'+job.id+'/'+action,{body:{goodQuantity:1}})
await gl()
await seq(41,42,43)
await run(44,{},'reject')
await run(41,{body:{...data[40].body,closingBalance:115,lines:[{amount:-5,date:'2026-12-15',description:'Bank fee'}]}})
await run(47,{body:{statementLineId:4,targetAccountId:account('5504')}},200)
await run(47,{body:{statementLineId:4,targetAccountId:account('5504')}},'reject')
await seq(151,152)
await run(153,{body:{date:'2099-12-31'}},'reject')
await run(153,{body:{date:'2026-12-15'}},200)
const sale={disposalDate:'2026-12-15',disposalType:'SALE',cashAccountId:account('1000'),resultAccountId:account('5019'),proceedsAmount:1100,notes:'test sale'}
await run(60,{body:{...sale,expectedBookValue:1200}},'reject')
await run(60,{body:{...sale,cashAccountId:account('1502')}},'reject')
assert.equal((await run(60,{body:{...sale,expectedBookValue:1190.80}},200)).gainLoss,-90.8)
await run(60,{body:sale},'reject')
const rule={name:'Reclass',sourceAccountId:account('5019'),targets:[{accountId:account('5005'),basisPoints:2500},{accountId:account('5006'),basisPoints:7500}]}
await run('accounting/allocations',{body:rule},201)
await run(61,{},200)
const alloc={ruleId:1,amount:10.03,asOfDate:'2026-12-15'}
await run('accounting/allocations/run',{body:{...alloc,amount:1000}},'reject')
await run('accounting/allocations/run',{body:alloc})
await run('accounting/allocations/run',{body:alloc},'reject')
await run(62,{},200)
await run('companies/1/accounting/consolidated-trial-balance?companyIds=999',{},'reject')
const elim=await run(63,{body:{adjustments:[{debitCode:'4000',creditCode:'1200',amount:5,reason:'contra'}]}},200)
console.log('eliminations',elim.rows?.filter(x=>x.adjustment))
const cutOffDate=new Date().toLocaleDateString('sv-SE')
await run(59,{body:{cutOffDate}},200)
await q("insert into invoices(company_id,customer_id,invoice_number,issue_date,due_date,subtotal,tax_amount,total,paid_amount,status,currency,exchange_rate,transaction_type) values(1,1,'TEST-FX','2026-12-15','2026-12-30',100,0,100,40,'partial','ZAR',4,'FiscalInvoice')")
const fx={cutOffDate,rates:{ZAR:5}}
const past={cutOffDate:'2026-12-15',rates:{ZAR:5}}
const hist=(await q("insert into invoices(company_id,customer_id,invoice_number,issue_date,due_date,subtotal,tax_amount,total,paid_amount,status,currency,exchange_rate,transaction_type) values (1,1,'CUTOFF-FX','2026-12-14','2026-12-14',80,0,80,80,'paid','ZAR',4,'FiscalInvoice') returning id"))[0]
const proof=(await q("insert into payments(company_id,customer_id,invoice_id,payment_date,amount,currency,payment_method) values(1,1,"+hist.id+",'2026-12-16',80,'ZAR','Cash') returning id"))[0]
await q("insert into payment_allocations(company_id,payment_id,invoice_id,amount) values(1,"+proof.id+","+hist.id+",80)")
const pastPreview=await run(59,{body:past},200)
assert.equal(pastPreview.details.find(row=>row.id===hist.id).change,-4)
assert.equal((await storage.getARAgingReport(1,new Date('2026-12-15'),'ZAR'))[0].total,140)
assert.equal((await storage.getARAgingReport(1,new Date(),'ZAR'))[0].total,60)
const preview=await run(59,{body:fx},200)
assert.equal(preview.details[0].change,-3)
await run(59,{body:{...fx,post:true}},'reject')
await run(59,{body:{...fx,post:true,rates:{ZAR:6},previewId:preview.previewId}},'reject')
await run(59,{body:{...fx,post:true,previewId:preview.previewId}},200)
await run(59,{body:{...fx,post:true}},'reject')
console.log(await q("select reference_type,string_agg(a.code||':'||case when l.type='DEBIT' then l.base_amount else -l.base_amount end,',') from journal_entries j join ledger_entries l on l.journal_entry_id=j.id join accounts a on a.id=l.account_id where j.id>29 group by j.id order by j.id"))
const runbase='companies/1/manufacturing/production-runs/'
const manual=await run(167,{body:{bomId:1,type:'SIMPLE',plannedQuantity:1}})
const step=(s,body={},expected=200)=>run(runbase+manual.id+'/'+s,{body},expected)
await step('release')
await step('start')
await step('complete',{goodQuantity:1},'reject')
await step('goods-issues',{productId:2,quantity:999},'reject')
await q("insert into accounts(company_id,code,name,type,normal_balance) values(1,'1399','Custom WIP','ASSET','DEBIT')")
await q(`update companies set accounting_settings='{"workInProgressAccountCode":"1399"}' where id=1`)
await step('goods-issues',{productId:2,quantity:3,unitCost:1},201)
assert.equal(Number((await q("select sum(l.base_amount) amt from ledger_entries l join accounts a on a.id=l.account_id where a.code='1399' and l.type='DEBIT'"))[0].amt),30)
await step('goods-returns',{productId:2,quantity:4},'reject')
await step('goods-returns',{productId:2,quantity:1},201)
await step('complete',{goodQuantity:2},'reject')
await q("update companies set accounting_settings='{}' where id=1")
await step('complete',{goodQuantity:1},'reject')
await q(`update companies set accounting_settings='{"workInProgressAccountCode":"1399"}' where id=1`)
await step('complete',{goodQuantity:1})
await step('complete',{goodQuantity:1},'reject')
await step('goods-issues',{productId:2,quantity:1},'reject')
console.log('finished',await q('select stock_level,cost_price from products where id=3'))
assert.equal(Number((await q("select sum(case when l.type='DEBIT' then l.base_amount else -l.base_amount end) wip from ledger_entries l join accounts a on a.id=l.account_id where a.code in ('1005','1399')"))[0].wip),0)
assert.equal(Number((await q("select stock_level from products where id=3"))[0].stock_level),2)
assert.equal(Number((await q("select cost_price from products where id=3"))[0].cost_price),20)
assert.equal((await q("select journal_entry_id from ledger_entries group by journal_entry_id having sum(case when type='DEBIT' then base_amount else -base_amount end)<>0")).length,0)


assert.equal(Number((await q("select sum(stock_level * cost_price) value from products where company_id=1"))[0].value),110)
assert.equal(Number((await q("select sum(case when l.type='DEBIT' then l.base_amount else -l.base_amount end) value from ledger_entries l join accounts a on a.id=l.account_id where a.code='1300'"))[0].value),110)
const beforeVoid=(await q("select max(id) id from journal_entries"))[0].id
const voidResult = await run("invoices/"+converted.id+"/void",{body:{reason:"Customer returned goods"}},201)
assert.equal(voidResult.action,"credit_note_required")
await run("invoices/"+voidResult.creditNote.id,{method:"PUT",body:{status:"issued"}},200)
const reversed = await q("select sum(case when l.type='DEBIT' then l.base_amount else -l.base_amount end) net from ledger_entries l join journal_entries j on j.id=l.journal_entry_id where j.id>"+beforeVoid+" group by l.account_id order by net")
assert.deepEqual(reversed.map(r=>Number(r.net)),[-44,-20,4,20,40])
const checkLayers=async()=>{
  assert.deepEqual(await q("select p.id from products p left join inventory_transactions t on t.product_id=p.id and t.company_id=p.company_id and t.remaining_quantity>0 where p.is_tracked group by p.id having p.stock_level<>coalesce(sum(t.remaining_quantity),0) or round(p.stock_level*p.cost_price,2)<>coalesce(round(sum(t.remaining_quantity*t.unit_cost),2),0)"),[])
}
await checkLayers()
const pathReturn="purchase-returns/1/reverse"
const undo={role:'owner',body:{stockReceived:true,reason:"Supplier returned shipment intact"}}
await run(pathReturn,{...undo,role:"cashier"},403)
await run(pathReturn,{...undo,role:"fixture"},409)
await run(pathReturn,{...undo,body:{reason:"Missing receipt"}},400)
await q("update supplier_invoices set paid_amount=1 where id=4")
await run(pathReturn,undo,409)
await q("update supplier_invoices set paid_amount=0 where id=4")
await q("insert into financial_periods(company_id,name,start_date,end_date,inventory_locked) values (1,'test freeze',current_date,current_date,true)")
await run(pathReturn,undo,409)
assert.equal((await q("select status from supplier_invoices where id=4"))[0].status,"unpaid")
await q("update financial_periods set inventory_locked=false where name='test freeze'")
const undoResult=returnUI ? await (await import('./local-return-browser.mjs')).reverseInBrowser(base,reviewer,1) : await run(pathReturn,undo,200)
assert.equal(undoResult.reversals.length,2)
await run(pathReturn,undo,409)
assert.equal(Number((await q("select stock_level from products where id=2"))[0].stock_level),9)
assert.equal((await q("select status from supplier_invoices where id=4"))[0].status,"cancelled")
assert.equal((await q("select status from purchase_returns where id=1"))[0].status,"CANCELLED")
assert.deepEqual(await q("select account_id from ledger_entries where journal_entry_id in (select id from journal_entries where reference_type='PURCHASE_RETURN_REVERSAL' union select reversal_of_journal_entry_id from journal_entries where reference_type='PURCHASE_RETURN_REVERSAL') group by account_id having sum(case when type='DEBIT' then base_amount else -base_amount end)<>0"),[])
await checkLayers()
const secondReturn=await run(133,{body:{...data[132].body,returnNumber:"SHIP-ONLY",items:[{productId:2,quantity:1,unitCost:10}]}})
const secondPath="purchase-returns/"+secondReturn.id
await run(secondPath+"/status",{role:"owner",method:"PATCH",body:{status:"APPROVED"}})
await run(secondPath+"/status",{role:"fixture",method:"PATCH",body:{status:"SHIPPED"}})
assert.equal((await run(secondPath+"/reverse",undo)).reversals.length,1)
await checkLayers()
const changeSupplier=(role,phone,expected)=>run('suppliers/1',{role,body:{phone},method:'PATCH'},expected)
await changeSupplier('cashier','000',403)
await changeSupplier('fixture','001',200)
await q(`update companies set approval_settings=approval_settings || '{"payment_execution":{"mode":"always","ownerBypass":false,"allowSelfApproval":false}}'::jsonb where id=1`)
const vendorPay={supplierId:1,amount:'5.00',method:'Bank',currency:'USD',reference:'dual-review'}
const payPath='companies/1/supplier-payments'
const approvePay=(pending,role,expected)=>run('companies/1/approvals/'+pending.approval.id+'/approve',{role,body:{}},expected)
const stale=await run(payPath,{body:vendorPay},202)
await changeSupplier('fixture','002',200)
await approvePay(stale,'owner','reject')
assert.equal((await q("select id from supplier_payments where reference='dual-review'")).length,0)
const valid=await run(payPath,{body:vendorPay},202)
await approvePay(valid,'fixture','reject')
await approvePay(valid,'owner',200)
await approvePay(valid,'owner','reject')
assert.equal((await q("select id from supplier_payments where reference='dual-review'")).length,1)
await run('accounting/payments/supplier',{body:{...vendorPay,amount:5,reference:'allocation-review',allocations:[]}},202)
await run('companies/1/purchase-returns',{role:'cashier',body:data[132].body},403)
await run('companies/999/purchase-returns',{},'reject')
await seq(134,135,136,137,138,139,140,141,142,143,144)
await checkLayers()
const transferRoot='companies/1/inventory/transfers/2/'
await run(137,{body:{fromLocationId:2,toLocationId:1,items:[{productId:2,quantity:2,unitCost:1}]}})
await run(transferRoot+'submit',{body:{}})
await run(transferRoot+'approve',{role:'owner',body:{}})
await run(transferRoot+'dispatch',{body:{}})
await run(transferRoot+'cancel',{body:{}},403)
await run(transferRoot+'cancel',{role:'owner',body:{}})
await run(transferRoot+'cancel',{role:'owner',body:{}},'reject')
await checkLayers()
assert.equal(Number((await q("select sum(s.stock_level) transit from inventory_location_stocks s join inventory_locations l on l.id=s.location_id where l.code='IN-TRANSIT'"))[0].transit),0)
assert.equal(Number((await q("select stock_level from inventory_location_stocks where location_id=2 and product_id=2"))[0].stock_level),2)
// Isolated opening documents for a taxed supplier return with fractional tax per unit.
const taxGdn=(await q("insert into goods_delivery_notes(company_id,supplier_id,gdn_number,status) values(1,1,'TAXED-R','CONFIRMED') returning id"))[0]
await q("insert into goods_delivery_note_items(gdn_id,product_id,quantity_received,quantity_accepted,unit_cost,tax_rate,tax_amount) values("+taxGdn.id+",2,3,3,10,3.33,1)")
const taxBill=(await q("insert into supplier_invoices(company_id,supplier_id,invoice_number,reference_gdn_id,total_amount,subtotal_amount,tax_amount) values(1,1,'TAXED-B',"+taxGdn.id+",31,30,1) returning id"))[0]
await q("insert into supplier_invoice_items(supplier_invoice_id,product_id,description,quantity,unit_price,total_price,tax_rate,tax_amount) values("+taxBill.id+",2,'Taxed input',3,10,30,3.33,1)")
const taxedReturns=[]
for(let i=0;i<3;i++){
 const doc=await run(133,{body:{supplierId:1,goodsDeliveryNoteId:taxGdn.id,returnNumber:'TAXED-'+i,items:[{productId:2,quantity:1,unitCost:10}]}})
 const url='purchase-returns/'+doc.id
 for(const status of ['APPROVED','SHIPPED','COMPLETED'])await run(url+'/status',{role:status==='APPROVED'?'owner':'fixture',method:'PATCH',body:{status}})
 taxedReturns.push(url)
}
const taxResult=await q("select tax_amount from supplier_invoices where reference_invoice_id="+taxBill.id+" order by id")
assert.deepEqual(taxResult.map(r=>Number(r.tax_amount)),[0.33,0.34,0.33])
for(const url of taxedReturns.reverse())await run(url+'/reverse',undo)
assert.equal(Number((await q("select sum(case when type='DEBIT' then base_amount else -base_amount end) net from ledger_entries where account_id=(select id from accounts where company_id=1 and code='1420')"))[0].net),0)
await checkLayers()
for(const query of ['erp-reconciliation.sql','erp-posting-review.sql'])
  assert.deepEqual((await pg.query(fs.readFileSync(new URL('./'+query,import.meta.url),'utf8'),[1])).rows,[])
}
} finally { server.close(); await pg.end() }
console.log("Regression complete")
process.exit(process.exitCode || 0)
