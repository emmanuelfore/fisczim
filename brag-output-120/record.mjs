import puppeteer from '../node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(process.env.FISCALSTACK_DEMO_BUILD || 'brag-output-live-screens/.app-build');
const output = path.resolve('brag-output-120/composition/assets');
await mkdir(output, {recursive:true});
const origin = process.env.FISCALSTACK_DEMO_ORIGIN || 'http://fiscalstack-demo.local';
const company = {id:1, name:'Maple Office Demo', tradingName:'Maple Office Demo', currency:'USD', role:'owner', isActive:true, country:'Zimbabwe', businessType:'retail'};
const user = {id:'demo-user', name:'Demo Accountant', email:'demo@example.test', username:'demo', isSuperAdmin:true};
const today='2026-12-09T09:00:00Z';
const customers = [{id:1, name:'Demo Studio', companyId:1}, {id:2,name:'Sample Workshop', companyId:1}];
const suppliers = [{id:1,name:'Demo Paper Supply', companyId:1}, {id:2,name:'Sample Office Goods', companyId:1}];
const products = [{id:1, name:'A4 Copy Paper', sku:'PAPER-A4', unitPrice:'80', price:'80', stockQuantity:100, taxRate:0, companyId:1, isActive:true}];
const item = {id:1,productId:1,productName:'A4 Copy Paper', description:'A4 Copy Paper',quantity:6,unitPrice:80,price:80,total:480,lineTotal:480};
const invoices = [
  {id:1,companyId:1,customerId:1,customer:customers[0], invoiceNumber:'INV-1042', issueDate:today, dueDate:'2026-12-23',createdAt:today, currency:'USD',status:'issued',transactionType:'Invoice', subtotal:'480',taxAmount:'0',total:'480', amountPaid:'0',items:[item], payments:[]},
  {id:2,companyId:1,customerId:2,customer:customers[1], invoiceNumber:'INV-1041', issueDate:'2026-12-03',dueDate:'2026-12-04',createdAt:today,currency:'USD',status:'partial',transactionType:'Invoice',subtotal:'300',taxAmount:'0',total:'300',amountPaid:'150',items:[item], payments:[]}
];
const orders=[{id:1,companyId:1,supplierId:1,supplierName:suppliers[0].name,poNumber:'PO-0207', status:'RECEIVED',expectedDate:today,createdAt:today,updatedAt:today,currency:'USD',lineCount:1,totalCost:320,items:[{...item,quantity:8,unitCost:40,quantityReceived:8}], grvs:[],bills:[{id:1,invoiceNumber:'BILL-0083',status:'unpaid'}]}];
const bills=[{id:1,invoiceNumber:'BILL-0083',supplier:suppliers[0],supplierId:1,date:today,dueDate:'2026-12-23',currency:'USD',status:'unpaid',transactionType:'Invoice',subtotal:'320',totalAmount:'320',purchaseOrder:orders[0],items:[item]}];
const aging = (kind,id,name,current,days30) => ({[kind+'Id']:id,[kind+'Name']:name,current,days30,days60:0,days90:0,over90:0,total:current+days30});
const fixtures = {
 '/api/user': user, '/api/auth/me': {user}, '/api/companies':[company], '/api/companies/1':company,
 '/api/companies/1/customers':customers, '/api/companies/1/suppliers':suppliers,
 '/api/companies/1/products':products, '/api/companies/1/currencies':[{id:1,code:'USD',name:'US Dollar',isDefault:true,isActive:true}],
 '/api/companies/1/my-permissions':{permissions:[]}, '/api/companies/1/approvals/pending-count':{count:0},
 '/api/companies/1/invoices':{data:invoices,total:2,totalPages:1,page:1}, '/api/invoices/1':invoices[0],
 '/api/companies/1/purchase-orders':orders, '/api/purchase-orders/1':orders[0],
 '/api/companies/1/supplier-invoices':bills, '/api/supplier-invoices/1':bills[0],
 '/api/accounting/reports/ar-aging':[aging('customer',1,customers[0].name,480,0),aging('customer',2,customers[1].name,0,150)],
 '/api/accounting/reports/ap-aging':[aging('supplier',1,suppliers[0].name,320,0),aging('supplier',2,suppliers[1].name,0,110)],
 '/api/accounting/dashboard':{cashBalance:8240,receivables:630,payables:430,vatDue:0,unallocatedReceipts:0,unallocatedSupplierPayments:0,currentPeriod:{name:'December 2026',status:'OPEN'},unreconciledBankLines:0,alerts:[]},
 '/api/accounting/segments':{departments:[],costCenters:[],projects:[],branches:[]}
};
const makeAccount=(id,code,name,type,category,balance)=>({id, code,name,type,category,balance, isActive:true,companyId:1});
const accounts=[
makeAccount(1,'1000','Bank – USD','ASSET','Cash and Bank',8240),
makeAccount(2,'1100','Trade Receivables','ASSET','Current Assets',630),
makeAccount(3,'1200','Inventory','ASSET','Current Assets',4460),
makeAccount(4,'1500','Office Equipment','ASSET','Fixed Assets',5400),
makeAccount(5,'2000','Trade Payables','LIABILITY','Current Liabilities',430),
makeAccount(6,'3000','Owner Capital','EQUITY','Capital',14170),
makeAccount(7,'4000','Sales Revenue','REVENUE','Sales',18400),
makeAccount(8,'5000','Cost of Sales','EXPENSE','Cost of Sales',9660),
makeAccount(9,'6100','Operating Expenses','EXPENSE','Operating Expenses',4610)
];
const leg=(id,accountIndex,type,amount,description,referenceId)=>({id,date:today,description,type,amount,baseAmount:amount,referenceType:'INVOICE',referenceId,accountId:accounts[accountIndex].id,account:accounts[accountIndex]});
const ledgers=[leg(1,6,'CREDIT',480,'Demo Studio invoice','1042'),leg(2,1,'DEBIT',480,'Demo Studio invoice','1042'),leg(3,6,'CREDIT',300,'Sample Workshop invoice','1041'),leg(4,0,'DEBIT',150,'Sample Workshop receipt','1041')];
const line=(index,amount)=>({...accounts[index],accountId:accounts[index].id,amount});
const tb=accounts.map(a=>({accountId:a.id,accountCode:a.code,accountName:a.name,accountType:a.type,debit:['ASSET','EXPENSE'].includes(a.type)?a.balance:0,credit:['LIABILITY','EQUITY','REVENUE'].includes(a.type)?a.balance:0}));
const totalDebit=tb.reduce((n,r)=>n+r.debit,0),totalCredit=tb.reduce((n,r)=>n+r.credit,0);
const assets=[{id:1,name:'Office Printer',serialNumber:'DEMO-1001',purchaseDate:'2026-01-12',depreciationMethod:'STRAIGHT_LINE',usefulLifeYears:5,purchasePrice:2400,accumulatedDepreciation:400,netBookValue:2000},{id:2,name:'Workshop Equipment',serialNumber:'DEMO-1002',purchaseDate:'2026-01-12',depreciationMethod:'STRAIGHT_LINE',usefulLifeYears:5,purchasePrice:4080,accumulatedDepreciation:680,netBookValue:3400}];
const currencies=[{id:1,code:'USD',name:'US Dollar',symbol:'$',exchangeRate:1,isBase:true,isDefault:true,isActive:true},{id:2,code:'ZWG',name:'Zimbabwe Gold (ZiG)',symbol:'ZiG ',exchangeRate:26.5,isActive:true}];
const cfLine=(description,amount,type)=>({date:today,description,amount,type,accountCode:'1000',accountName:'Bank – USD',category:'Operating',referenceType:'PAYMENT',referenceId:'101'});
const bankLines=[{id:91,date:today,description:'Sample Workshop receipt',amount:150,isReconciled:false},{id:92,date:today,description:'Demo bank charges',amount:-12,isReconciled:false}];
const audit=[{id:1,description:'Sales invoice posted',referenceType:'INVOICE',referenceId:'1042',createdByName:'Demo Accountant',entryDate:today,createdAt:today,action:'POST',status:'POSTED',lines:ledgers.slice(0,2)}];
Object.assign(fixtures,{
 '/api/companies/1/currencies':currencies, '/api/accounting/segments':[],
 '/api/accounting/accounts':accounts, '/api/companies/1/accounting/accounts':accounts,
 '/api/accounting/ledger':ledgers,
 '/api/accounting/journal':[{id:201,entryDate:today,description:'Demo Studio sales invoice',referenceType:'INVOICE',referenceId:'1042',createdByName:'Demo Accountant',lines:ledgers.slice(0,2)}],
 '/api/accounting/audit-trail':audit,
 '/api/accounting/trial-balance':{asOfDate:today,lines:tb,totalDebit,totalCredit},
 '/api/accounting/reports/profit-and-loss':{sections:{revenue:[line(6,18400)],costOfSales:[line(7,9660)],otherIncome:[],operatingExpenses:[line(8,4210)],financeCosts:[line(8,400)],otherExpenses:[]},totals:{revenue:18400,costOfSales:9660,grossProfit:8740,otherIncome:0,operatingExpenses:4210,financeCosts:400,otherExpenses:0,netProfit:4130}},
 '/api/accounting/reports/balance-sheet':{assets:accounts.slice(0,4),liabilities:[accounts[4]],equity:[accounts[5]],currentYearEarnings:4130,totals:{assets:18730,liabilities:430,equity:18300,liabilitiesAndEquity:18730,equationDifference:0}},
 '/api/accounting/reports/cash-flow':{operating:{inflows:[cfLine('Customer receipts',17770,'inflow')],outflows:[cfLine('Operating and supplier payments',14720,'outflow')],net:3050},investing:{inflows:[],outflows:[cfLine('Office equipment',2400,'outflow')],net:-2400},financing:{inflows:[],outflows:[],net:0},netCashFlow:650},
 '/api/accounting/reconciliation/statements':[{id:1,statementDate:today,closingBalance:8240}],
 '/api/accounting/reconciliation/statements/1/lines':bankLines,
 '/api/accounting/reconciliation/ledger':[ledgers[3]],
 '/api/companies/1/inventory/stock-overview':[{productId:1,name:'A4 Copy Paper',sku:'PAPER-A4',locationName:'Main Warehouse',globalStock:80,costPrice:40},{productId:2,name:'Desk Organizer',sku:'ORG-DESK',locationName:'Main Warehouse',globalStock:30,costPrice:30},{productId:3,name:'Document Tray',sku:'TRAY-A4',locationName:'Main Warehouse',globalStock:24,costPrice:15}],
 '/api/accounting/fixed-assets':assets,
 '/api/accounting/fixed-assets/depreciation-runs':assets.map((a,i)=>({id:i+1,date:today,assetName:a.name,assetSerialNumber:a.serialNumber,journalEntryId:201+i,amount:i?68:40,notes:'Monthly straight-line depreciation'})),
 '/api/accounting/reports/vat-return':{availableCurrencies:['USD','ZWG'],outputVatByCurrency:{USD:240,ZWG:3180},inputVatByCurrency:{USD:110,ZWG:1325},netVatByCurrency:{USD:130,ZWG:1855},netVat:130,includedInvoiceCount:12,dailyBreakdown:[],inputVatBreakdown:[]},
 '/api/invoices/1/payment-summary':{allocatedTotal:0},
 '/api/invoices/1/payments':[]
});

const fiscal={...invoices[0],id:3,invoiceNumber:'DEMO-FISC-1043',status:'fiscalized',fiscalCode:'DEMO-VERIFY-1043',qrCodeData:'https://example.test/fiscalstack/demo/1043',syncedWithFdms:true,fiscalDayNo:42,receiptGlobalNo:1043};
fixtures['/api/invoices/3']=fiscal;
fixtures['/api/invoices/3/payments']=[];
fixtures['/api/invoices/3/payment-summary']={allocatedTotal:0};

const html=await readFile(path.join(root,'index.html'));
const types={'.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2','.json':'application/json'};
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--disable-crash-reporter','--disable-background-networking']});
try {
 const page=await browser.newPage();
 await page.setViewport({width:1440,height:900,deviceScaleFactor:1});
 await page.evaluateOnNewDocument((demo,user)=>{
   if(location.origin!==demo) return;
   localStorage.setItem('access_token','eyJhbGciOiJub25lIn0.eyJleHAiOjIxNDc0ODM2NDd9.demo');
   localStorage.setItem('refresh_token','local-demo-refresh'); localStorage.setItem('auth_user',JSON.stringify(user));
   localStorage.setItem('selectedCompanyId','1');
 },origin,user);
 const unknown=new Set();
 page.on('pageerror', error=>console.log('PAGE ERROR',error.message));
 await page.setRequestInterception(true);
 page.on('request', async request=>{
   try {
     const url=new URL(request.url());
     const p=url.pathname;
     if(url.protocol==='blob:' || url.protocol==='data:') return await request.continue(); if(url.origin!==origin) return await request.abort();
     if(p.startsWith('/api/')){
       if (p==='/api/health') return await request.respond({status:200,body:'ok'}); if(request.method()==='POST' && p==='/api/accounting/reconciliation/match'){
       const payload=JSON.parse(request.postData()||'{}');
       const line=bankLines.find(line=>line.id===payload.lineId);
       if(line) line.isReconciled=true;
       return await request.respond({status:200,contentType:'application/json',body:JSON.stringify({matched:true})});
     }
     if(request.method()==='POST' && p==='/api/accounting/receipts/customer'){
       const payload=JSON.parse(request.postData()||'{}');
       const payment={id:101,receiptNumber:'REC-DEMO-101',amount:payload.amount,allocatedToThisInvoice:payload.amount,currency:'USD',paymentDate:today,createdAt:today,paymentMethod:'CASH'};
       fixtures['/api/invoices/1/payments']=[payment];
       fixtures['/api/invoices/1/payment-summary']={allocatedTotal:payload.amount};
       fixtures['/api/accounting/reports/ar-aging'][0]=aging('customer',1,customers[0].name,480-payload.amount,0);
       return await request.respond({status:201,contentType:'application/json',body:JSON.stringify({receipt:payment,payment})});
     }
     if(request.method()!=='GET') return await request.respond({status:405,contentType:'application/json',body:'{"message":"Read-only local demo"}'});
       if(!(p in fixtures)) unknown.add(p);
       return await request.respond({status:200,contentType:'application/json',body:JSON.stringify(fixtures[p]??[])});
     }
     const ext=path.extname(p);
     if(!ext) return await request.respond({status:200,contentType:'text/html',body:html});
     const asset=path.resolve(root,'.'+decodeURIComponent(p));
     if(!asset.startsWith(root+path.sep)) return await request.abort();
     return await request.respond({status:200,contentType:types[ext]??'application/octet-stream',body:await readFile(asset)});
   } catch { if(!request.isInterceptResolutionHandled()) await request.abort(); }
 });
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const hasText=text=>page.waitForFunction(text=>document.body.innerText.includes(text),{timeout:3000},text);
 async function record(name, route, expected) {
   if(route) await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   try { await hasText(expected); } catch {}
   await pause(650);
   const text=await page.evaluate(()=>document.body.innerText); if(page.url().endsWith('/auth')) throw Error('Demo session redirected to sign-in; storage keys '+await page.evaluate(()=>Object.keys(localStorage).join(',')));
   console.log(name,page.url(),text.split('\n').slice(-10).join(' | '));
   await page.screenshot({path:path.join(output,name+'.png')});
 }
 async function clickText(label) {
   const target=await page.evaluateHandle(label=>[...document.querySelectorAll('button,a,[role="tab"]')].find(el=>el.innerText.trim()===label && el.getBoundingClientRect().width>0),label);
   const element=target.asElement();
   if(!element) throw Error('Control not found: '+label);
   await element.click();
 }
 const capture=async(name,route,expected)=>{try{await record(name,route,expected);}catch(e){console.log('CAPTURE ERROR',name,e.message);}};
 const action=async(label,fn)=>{try{await fn();}catch(e){console.log('ACTION ERROR',label,e.message);}};
 const clickContains=async(selector,label)=>{
   const handle=await page.evaluateHandle((selector,label)=>[...document.querySelectorAll(selector)].find(el=>el.innerText.includes(label)&&el.getBoundingClientRect().width>0),selector,label);
   const el=handle.asElement();
   if(!el) throw Error('Missing '+label);
   await el.click();
 };
 const ffmpegPath=path.resolve('brag-output/toolchain/node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe');
 const footage=path.resolve('brag-output-120/footage');
 await mkdir(footage,{recursive:true});
 const pointer=await page.evaluateOnNewDocument(()=>{
   addEventListener('mousemove',event=>{
      if(!document.body) return;
      let marker=document.querySelector('#capture-pointer');
      if(!marker){
         marker=document.createElement('i');
         marker.id='capture-pointer';
         marker.style.cssText='position:fixed;z-index:2147483647;width:19px;height:24px;pointer-events:none;background:#0f172a;filter:drop-shadow(0 0 1px #fff);clip-path:polygon(0 0,100% 65%,65% 68%,75% 100%,48% 100%,32% 72%,0 96%)';
         document.body.append(marker);
      }
      marker.style.left=event.clientX+'px';marker.style.top=event.clientY+'px';
   },{capture:true});
 });
 const goto=async(route,text)=>{await page.goto(origin+route,{waitUntil:'domcontentloaded'});await hasText(text);await pause(400);};
 const pointAt=async(el)=>{
   await el.scrollIntoView();
   const b=await el.boundingBox();
   if(!b) throw Error('Not visible');
   const x=b.x+b.width*.5,y=b.y+b.height*.5;
   await page.mouse.move(x,y,{steps:17}); await pause(130); await page.mouse.click(x,y);
 };
 const selectText=async(selector,label)=>{
   const handle=await page.evaluateHandle((selector,label)=>[...document.querySelectorAll(selector)].find(el=>el.textContent.includes(label)&&el.getBoundingClientRect().width>0),selector,label);
   const el=handle.asElement();if(!el)throw Error('Missing '+label);await pointAt(el);
 };
 const film=async(name,fn)=>{
   console.log('Recording',name);
   const recorder=await page.screencast({path:path.join(footage,name+'.webm'),format:'webm',quality:18,fps:30,ffmpegPath});
   try{await fn();}finally{await recorder.stop();}
 };
 await action('P&L chart footage',async()=>{
   await goto('/accounting/reports/financial','Gross Revenue');
   await film('overview-chart',async()=>{
     await pause(850);
     await page.evaluate(()=>[...document.querySelectorAll('h3,h4,div')].filter(e=>e.children.length===0 && e.textContent.trim()==='Expense Distribution').at(-1)?.scrollIntoView({block:'center',behavior:'smooth'}));
     await pause(3600);
   });
 });
 await action('Invoice footage',async()=>{
   await goto('/invoices','INV-1042');
   await film('open-invoice',async()=>{
     await pause(600);
     await selectText('button,a','Create Invoice');
     await hasText('Select a client or search...');
     await pause(1200);
   });
 });
 await action('Bank reconciliation footage',async()=>{
   await goto('/accounting/reconciliation','Choose Bank Account');
   await selectText('button','Choose Bank Account');
   await selectText('[role="option"]','Bank – USD');
   await selectText('button','Select Statement');
   await selectText('[role="option"]','Balance:');
   await hasText('Sample Workshop receipt');
   await film('bank-match',async()=>{
     await pause(1400);
     const rows=await page.$$('tr');
     for(const row of rows){const text=await row.evaluate(e=>e.textContent);if(text.includes('Sample Workshop receipt')){await pointAt(row);await pause(1350);}}
     await pause(1800);
     await selectText('button','Confirm Match');
     await hasText('Matched successfully');
     await pause(4300);
   });
 });
 await action('Trial balance drill-down footage',async()=>{
   await goto('/accounting/reports/trial-balance','Sales Revenue');
   await page.evaluate(()=>[...document.querySelectorAll('td')].find(e=>e.innerText==='TOTAL COMPANY BALANCES')?.scrollIntoView({block:'end'}));
   await pause(350);
   await film('trial-drill',async()=>{
     await pause(2100);
     await selectText('tr[role="button"]','Sales Revenue');
     await hasText('Demo Studio invoice');
     await pause(5000);
   });
 });

 console.log('OTHER LOCAL API PATHS', [...unknown].sort().join(' '));
} finally {await browser.close();}









