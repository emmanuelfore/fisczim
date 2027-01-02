import { bookCompany } from "../lib/active-books.js";
import { paidAtCutoff } from "./settlement-cutoff.js";
import { createHash } from "node:crypto";
import { and, eq, inArray, sql, lte } from "drizzle-orm";
import { z } from "zod";
import { accounts, bankStatements, bankStatementLines, costAllocationRules, fixedAssets, ledgerEntries, journalEntries, invoices, supplierInvoices } from "../../shared/schema.js";
import { isCashbookAccount } from "../../shared/accounting-defaults.js";
import { baseCurrencyOf } from "../../shared/currency.js";
import { db } from "../db.js";
import { storage } from "../storage.js";

const id = z.number().int().positive();
const date = z.string().date().transform(s => new Date(s)).refine(d => d <= new Date(), "Future posting is not allowed");
const amount = z.number().finite().positive().multipleOf(.01).max(9999999999);
const title = z.string().trim().min(1).max(200);
const cents = (v: unknown) => Math.round(Number(v) * 100);
function line(accountId: number, value: number) {
  return { accountId, type: value > 0 ? "DEBIT" as const : "CREDIT" as const, amount: Math.abs(value)/100 };
}
async function mapping(tx: any, companyId: number, accountId: number, kinds: string[], control = false) {
  const [a] = await tx.select().from(accounts).where(and(eq(accounts.id,accountId),eq(accounts.companyId,companyId))).for("share");
  if (!a?.isActive || !kinds.includes(a.type) || (!control && a.isControlAccount)) throw new Error("Choose an active, eligible " + kinds.join("/") + " account");
  return a;
}
export async function matchBank(companyId: number, createdBy: string, input: unknown) {
  const { statementLineId, targetAccountId, description } = z.object({statementLineId:id, targetAccountId:id, description:title.optional()}).parse(input);
  const company = await storage.getCompany(companyId);
  const currency = baseCurrencyOf(company);
  return db.transaction(async tx => {
    const [row] = await tx.select({item:bankStatementLines,statement:bankStatements}).from(bankStatementLines)
      .innerJoin(bankStatements,eq(bankStatements.id,bankStatementLines.statementId))
      .where(and(eq(bankStatements.companyId,companyId),eq(bankStatementLines.id,statementLineId))).for("update");
    if (!row || row.item.isReconciled || !cents(row.item.amount)) throw new Error("Choose an unmatched nonzero statement line");
    if (row.statement.currency !== currency) throw new Error("Use a currency-confirmed base currency statement");
    const bank = await mapping(tx,companyId,row.statement.accountId,["ASSET"],true);
    if (!isCashbookAccount(bank,company?.accountingSettings)) throw new Error("Choose a cash or bank statement");
    const value = cents(row.item.amount);
    await mapping(tx,companyId,targetAccountId,[value < 0 ? "EXPENSE" : "REVENUE"]);
    const journal = await storage.postToLedger(companyId,{
      createdBy, currency, entryDate: row.item.date, description:description || row.item.description,
      referenceType:"BANK_MATCH", referenceId:String(statementLineId), postingKey:"bank-match:"+statementLineId,
      lines:[line(row.statement.accountId,value),line(targetAccountId,-value)]
    }, tx);
    const [entry] = await tx.select().from(ledgerEntries).where(and(eq(ledgerEntries.journalEntryId,journal.id),eq(ledgerEntries.accountId,row.statement.accountId)));
    await storage.reconcileBankLine(companyId,statementLineId,entry.id,tx);
    return {journalId:journal.id,matchedLedgerEntryId:entry.id};
  });
}

export async function dispose(companyId:number, createdBy:string, assetId:number, input:unknown) {
  const body = z.object({disposalDate:date, disposalType:z.enum(["SALE","WRITE_OFF"]), proceedsAmount:amount.optional(),
    cashAccountId:id.optional(), resultAccountId:id.optional(), expectedBookValue:z.number().nonnegative().optional(), notes:title}).parse(input);
  const company = await storage.getCompany(companyId);
  const currency = baseCurrencyOf(company);
  return db.transaction(async tx => {
    const [asset] = await tx.select().from(fixedAssets).where(and(eq(fixedAssets.id,assetId),eq(fixedAssets.companyId,companyId))).for("update");
    if (asset?.status !== "ACTIVE" || body.disposalDate < (asset.lastDepreciationDate || asset.purchaseDate)) throw new Error("Check asset status and depreciation cutoff");
    if (body.expectedBookValue !== undefined && cents(body.expectedBookValue)!==cents(asset.netBookValue))
      throw new Error("Carrying value changed. Refresh the asset register and review the disposal again.");
    const cost = cents(asset.purchasePrice), accumulated = cents(asset.accumulatedDepreciation);
    const proceeds = cents(body.proceedsAmount ?? 0);
    if (cost-accumulated !== cents(asset.netBookValue) || cost<accumulated || (body.disposalType === "SALE") !== (proceeds>0)) throw new Error("Check asset carrying value and proceeds");
    const lines = [line(asset.assetAccountId,-cost)];
    if (accumulated) lines.push(line(asset.accumulatedDepreciationAccountId,accumulated));
    if (proceeds) {
      const cash = await mapping(tx,companyId,id.parse(body.cashAccountId),["ASSET"],true);
      if (!isCashbookAccount(cash,company?.accountingSettings)) throw new Error("Select a cash or bank account");
      lines.push(line(cash.id,proceeds));
    }
    const loss = cost-accumulated-proceeds;
    if (loss) {
      const result = await mapping(tx,companyId,id.parse(body.resultAccountId),[loss>0?"EXPENSE":"REVENUE"]);
      lines.push(line(result.id,loss));
    }
    const journal = await storage.postToLedger(companyId,{createdBy,currency,branchId:asset.branchId,
      referenceType:"ASSET_DISPOSAL",referenceId:String(assetId),postingKey:"asset-disposal:"+assetId,
      entryDate:body.disposalDate,description:asset.name+" — "+body.notes,lines},tx);
    const [updated] = await tx.update(fixedAssets).set({status:proceeds?"SOLD":"DISPOSED",netBookValue:"0.00",updatedAt:new Date()})
      .where(eq(fixedAssets.id,assetId)).returning();
    return {asset:updated,journalId:journal.id,gainLoss:-loss/100};
  });
}

export function listRules(companyId:number) {
  return db.select().from(costAllocationRules).where(eq(costAllocationRules.companyId,companyId));
}
export function addRule(companyId:number,createdBy:string,input:unknown) {
  const rule = z.object({name:title,sourceAccountId:id,targets:z.array(z.object({accountId:id,basisPoints:id.max(10000)})).min(1).max(100)}).parse(input);
  const ids = new Set([rule.sourceAccountId,...rule.targets.map(t=>t.accountId)]);
  if (ids.size!==rule.targets.length+1 || rule.targets.reduce((sum,t)=>sum+t.basisPoints,0)!==10000) throw new Error("Use distinct accounts and allocate exactly 10,000 basis points");
  return db.transaction(async tx=>{
    for(const accountId of ids) await mapping(tx,companyId,accountId,["EXPENSE"]);
    return (await tx.insert(costAllocationRules).values({...rule,companyId,createdBy}).returning())[0];
  });
}
export async function allocate(companyId:number,createdBy:string,input:unknown) {
  const body = z.object({ruleId:id,asOfDate:date,amount}).parse(input);
  const currency = baseCurrencyOf(await storage.getCompany(companyId));
  return db.transaction(async tx=>{
    const [rule] = await tx.select().from(costAllocationRules).where(and(eq(costAllocationRules.id,body.ruleId),eq(costAllocationRules.companyId,companyId))).for("update");
    if (!rule) throw new Error("Unknown allocation rule");
    const key = "allocation:"+rule.id+":"+body.asOfDate.toISOString().slice(0,10);
    const [prior] = await tx.select().from(journalEntries).where(and(eq(journalEntries.companyId,companyId),eq(journalEntries.postingKey,key)));
    if (prior) throw new Error("Rule already run for this date");
    await mapping(tx,companyId,rule.sourceAccountId,["EXPENSE"]);
    // Rules can share a source. Serialize the balance check across them.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"allocation-source:"+companyId+":"+rule.sourceAccountId}))`);
    const cutoff = new Date(body.asOfDate);
    cutoff.setHours(23,59,59,999);
    const [source] = await tx.select({
      available:sql<string>`coalesce(sum(case when ${ledgerEntries.type}='DEBIT' then ${ledgerEntries.baseAmount} else -${ledgerEntries.baseAmount} end),0)`
    }).from(ledgerEntries).innerJoin(journalEntries,eq(ledgerEntries.journalEntryId,journalEntries.id))
      .where(and(bookCompany(journalEntries, companyId),eq(ledgerEntries.accountId,rule.sourceAccountId),
        inArray(journalEntries.status,["POSTED","REVERSED"]),lte(journalEntries.entryDate,cutoff)));
    const total = cents(body.amount);
    if (total>cents(source.available)) throw new Error("Amount exceeds the source expense balance on the posting date");
    const lines = [line(rule.sourceAccountId,-total)];
    let allocated = 0, weight = 0;
    for(const target of rule.targets) {
      await mapping(tx,companyId,target.accountId,["EXPENSE"]);
      weight += target.basisPoints;
      const cumulative = Math.round(total*(weight/10000));
      if (cumulative>allocated) lines.push(line(target.accountId,cumulative-allocated));
      allocated = cumulative;
    }
    return storage.postToLedger(companyId,{createdBy,currency,entryDate:body.asOfDate,referenceType:"ALLOCATION",
      referenceId:String(rule.id),description:rule.name,postingKey:key,lines},tx);
  });
}

export function groupIds(companyId:number, raw:unknown) {
  const list = raw == null ? [] : Array.isArray(raw) ? raw : String(raw).split(",");
  return [...new Set([companyId,...z.array(z.coerce.number().int().positive()).max(20).parse(list)])];
}

// Group-only worksheet. Never write eliminations to a member's books.
export async function groupTrial(ids:number[], asOf:unknown, adjustments?:unknown) {
  const cutoff = asOf ? date.parse(asOf) : new Date();
  cutoff.setHours(23,59,59,999);
  const currencies = new Set(await Promise.all(ids.map(async i=>baseCurrencyOf(await storage.getCompany(i)))));
  if (currencies.size!==1) throw new Error("Translate different base currencies before consolidation");
  const rows = await db.select({code:accounts.code,name:accounts.name,type:accounts.type,
    balance:sql<string>`sum(case when ${ledgerEntries.type}='DEBIT' then ${ledgerEntries.baseAmount} else -${ledgerEntries.baseAmount} end)`})
    .from(journalEntries).innerJoin(ledgerEntries,eq(ledgerEntries.journalEntryId,journalEntries.id))
    .innerJoin(accounts,and(eq(accounts.id,ledgerEntries.accountId),eq(accounts.companyId,journalEntries.companyId)))
    .where(and(inArray(journalEntries.companyId,ids),sql`${journalEntries.id} not in (select source_id from accounting_book_history where source='journal_entries')`,inArray(journalEntries.status,["POSTED","REVERSED"]),lte(journalEntries.entryDate,cutoff)))
    .groupBy(accounts.code,accounts.name,accounts.type).orderBy(accounts.code);
  const balances = new Map(rows.map(r=>[r.code,{...r,balance:cents(r.balance),adjustment:0}]));
  if (balances.size!==rows.length) throw new Error("Align group account names and types before consolidation");
  if (adjustments!==undefined) {
    const pairs = z.array(z.object({debitCode:title,creditCode:title,amount,reason:title})).min(1).max(500).parse(adjustments);
    for (const pair of pairs) {
      const dr=balances.get(pair.debitCode), cr=balances.get(pair.creditCode), value=cents(pair.amount);
      if (!dr || !cr || dr===cr || dr.balance+dr.adjustment > -value || cr.balance+cr.adjustment < value)
        throw new Error("Eliminate only opposing balances within the remaining amount");
      dr.adjustment += value;
      cr.adjustment -= value;
    }
  }
  return {companyIds:ids,asOfDate:cutoff,currency:[...currencies][0],posted:false,rows:[...balances.values()].map(r=>({
    ...r,balance:r.balance/100,adjustment:r.adjustment/100,adjustedBalance:(r.balance+r.adjustment)/100
  }))};
}

// Use the same as-of settlement logic as AR and AP aging.
export async function revalue(companyId:number,createdBy:string,input:unknown) {
  const body = z.object({cutOffDate:date,rates:z.record(z.string(),z.number().finite().positive()).default({}),post:z.boolean().default(false),previewId:z.string().optional()}).parse(input);
  const day = body.cutOffDate.toISOString().slice(0,10);
  const currency = baseCurrencyOf(await storage.getCompany(companyId));
  const cutoff = new Date(body.cutOffDate);
  cutoff.setHours(23,59,59,999);
  return db.transaction(async tx=>{
    const key = "fx-revaluation:"+day;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${companyId+key}))`);
    const [prior]=await tx.select().from(journalEntries).where(and(eq(journalEntries.companyId,companyId),eq(journalEntries.postingKey,key)));
    if(prior) throw new Error("Already revalued for this date");
    const [arCode,apCode,gainCode,lossCode] = await Promise.all(
      (["accountsReceivableCode","accountsPayableCode","fxGainAccountCode","fxLossAccountCode"] as const)
        .map(key=>storage.getSystemAccountCode(companyId,key,tx)));
    const changes = new Map<string,number>();
    const details: any[] = [];
    for(const side of ["AR","AP"]) {
      const ar=side==="AR", table=ar?invoices:supplierInvoices;
      const rows=await tx.select({id:table.id,currency:table.currency,rate:table.exchangeRate,total:ar?invoices.total:supplierInvoices.totalAmount,
        paid:paidAtCutoff(ar?"AR":"AP",cutoff),kind:table.transactionType}).from(table).where(and(ar?bookCompany(invoices,companyId):eq(table.companyId,companyId),
          lte(ar?invoices.issueDate:supplierInvoices.date,cutoff),sql`upper(${table.currency}) <> ${currency}`,
          sql`lower(${table.status}) not in ('cancelled','canceled','void','voided','pending_approval','rejected','draft','quote')`,
          ar?inArray(invoices.transactionType,["FiscalInvoice","CreditNote","OpeningBalance","DebitNote"]):undefined)).orderBy(table.id).for("update");
      for(const item of rows){
        const open=(Math.abs(cents(item.total))-cents(item.paid??0))*(item.kind==="CreditNote"?-1:1)*(ar?1:-1);
        if(!open) continue;
        const closing=body.rates[String(item.currency).toUpperCase()];
        if(!(closing>0 && Number(item.rate)>0)) throw new Error("Supply a positive closing and original rate for "+item.currency);
        const delta=Math.round(open/closing)-Math.round(open/Number(item.rate));
        details.push({side,id:item.id,currency:item.currency,closing,original:item.rate,open:open/100,change:delta/100});
        const code=ar?arCode:apCode;
        changes.set(code,(changes.get(code)||0)+delta);
        const offset=delta>0?gainCode:lossCode;
        changes.set(offset,(changes.get(offset)||0)-delta);
      }
    }
    const lines=[];
    for(const [code,value] of changes) {
      if (!value) continue;
      const [account]=await tx.select().from(accounts).where(and(eq(accounts.companyId,companyId),eq(accounts.code,code),eq(accounts.isActive,true)));
      if (!account) throw new Error("Missing posting account "+code);
      lines.push(line(account.id,value));
    }
    const previewId = createHash("sha256").update(JSON.stringify([companyId,day,currency,details,lines])).digest("hex");
    if(body.post && body.previewId !== previewId) throw new Error("Preview the current rates and open balances before posting");
    if(!body.post || !lines.length) return {posted:false,details,lines,previewId};
    const header={currency,createdBy,description:"Open AR/AP revaluation "+day,referenceType:"FX_REVALUATION",referenceId:day};
    const journal=await storage.postToLedger(companyId,{...header,entryDate:body.cutOffDate,postingKey:key,lines},tx);
    const reversal=await storage.postToLedger(companyId,{...header,entryDate:new Date(body.cutOffDate.getTime()+86400000),
      postingKey:key+":reverse",description:"Reverse "+header.description,
      lines:lines.map(l=>({...l,type:l.type==="DEBIT"?"CREDIT":"DEBIT"}))},tx);
    return {posted:true,details,journalId:journal.id,reversalId:reversal.id};
  });
}
