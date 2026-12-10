import puppeteer from '../node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(process.env.FISCALSTACK_DEMO_BUILD || 'brag-output-live-screens/.app-build');
const output = path.resolve('brag-output-live-screens/composition/assets');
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
     if(url.origin!==origin) return await request.abort();
     if(p.startsWith('/api/')){
       if (p==='/api/health') return await request.respond({status:200,body:'ok'}); if(request.method()!=='GET') return await request.respond({status:405,contentType:'application/json',body:'{"message":"Read-only local demo"}'});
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
 const hasText=text=>page.waitForFunction(text=>document.body.innerText.includes(text),{timeout:8500},text);
 async function record(name, route, expected) {
   if(route) await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   try { await hasText(expected); } catch {}
   await pause(650);
   const text=await page.evaluate(()=>document.body.innerText); if(page.url().endsWith('/auth')) throw Error('Demo session redirected to sign-in; storage keys '+await page.evaluate(()=>Object.keys(localStorage).join(',')));
   console.log(name,page.url(),text.split('\n').slice(-23).join(' | '));
   await page.screenshot({path:path.join(output,name+'.png')});
 }
 async function clickText(label) {
   const target=await page.evaluateHandle(label=>[...document.querySelectorAll('button,a,[role="tab"]')].find(el=>el.innerText.trim()===label && el.getBoundingClientRect().width>0),label);
   const element=target.asElement();
   if(!element) throw Error('Control not found: '+label);
   await element.click();
 }
 await record('invoices','/invoices','INV-1042');
 await clickText('Create Invoice');
 await record('invoice-form',null,'Select a client or search...');
 await clickText('Select a client or search...');
 await hasText('Demo Studio');
 await page.locator('[role="option"]').filter(el=>el.innerText.includes('Demo Studio')).click();
 page.once('dialog',dialog=>void dialog.accept('PAPER-A4'));
 await clickText('Scan Barcode');
 await hasText('A4 Copy Paper');
 const quantity=(await page.$$('tbody input[type="number"][min="1"]')).at(-1);
 if(quantity){
   await quantity.focus();
   await page.keyboard.down('Control');
   await page.keyboard.press('a');
   await page.keyboard.up('Control');
   await page.keyboard.type('6'); await page.keyboard.press('Tab');
 }
 await pause(650);
 await record('invoice-filled',null,'480.00');
 await record('receivables','/accounting/accounts-receivable','Demo Studio');
 await record('purchasing','/inventory/purchase-orders','PO-0207');
 await clickText('View');
 await record('order-detail',null,'A4 Copy Paper');
 await record('bills','/supplier-invoices','BILL-0083');
 await record('payables','/accounting/accounts-payable','Demo Paper Supply');
 await record('dashboard','/accounting/dashboard','8,240');
 await record('reports','/reports','Trial Balance');
 await page.evaluate(() => [...document.querySelectorAll('button')].filter(el => el.innerText.trim()==='Financials & Accounting').at(-1)?.click());
 await record('financial-reports',null,'Trial Balance');
 console.log('OTHER LOCAL API PATHS', [...unknown].sort().join(' '));
} finally {await browser.close();}





