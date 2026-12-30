export type TaxMethod = "NON_FDS"|"AVERAGING"|"FORECASTING";
type Period = {periodStart:string;periodEnd:string;currency:string;payFrequency:string;runType?:string};
export function taxInputs(method:TaxMethod, run:Period, history:any[]) {
  const monthNumber=Number(run.periodEnd.slice(5,7));
  if(method==="NON_FDS") return {useFds:false,monthNumber};
  const year=run.periodEnd.slice(0,4);
  const basis=(currency:string)=>currency==="SPLIT"?"USD":currency;
  if(run.payFrequency!=="MONTHLY" || run.runType!=="REGULAR" || run.periodStart.slice(0,7)!==run.periodEnd.slice(0,7))
    throw Error("FDS requires a monthly regular period in one calendar month.");
  const previous=history.slice().sort((a,b)=>a.end.localeCompare(b.end));
  if(previous.length!==monthNumber-1) throw Error("FDS requires exactly one locked payroll per previous month since January. Check gaps, bonuses and open runs.");
  let levy=0,taxable=0,paid=0,credits=0,rolledOverCredits=0;
  for(const [i,row] of previous.entries()){
    const snapshot=row.snapshot;
    if(row.end.slice(0,7)!==year+"-"+String(i+1).padStart(2,"0")||row.status!=="LOCKED"||
       row.kind!=="REGULAR"||row.frequency!=="MONTHLY"||basis(row.currency)!==basis(run.currency)||
       snapshot?.taxMethod!==method || [snapshot?.taxableIncome,row.paye,snapshot?.taxCreditApplied,snapshot?.rolledOverCredits]
       .some(v=>v==null||!Number.isFinite(Number(v))||Number(v)<0))
      throw Error("FDS history has a gap, changed method, currency basis or incomplete tax evidence.");
    taxable+=Math.round(Number(snapshot.taxableIncome)*100);
    levy+=Math.round(Number(row.levy??0)*100);
    paid+=Math.round(Number(row.paye)*100);
    credits+=Math.round(Number(snapshot.taxCreditApplied)*100);
    rolledOverCredits=Number(snapshot.rolledOverCredits);
  }
  // The engine estimates gross tax before applying the current period's credits.
  return {useFds:true,fdsMethod:method,monthNumber,ytdTaxableIncome:taxable/100,
    ytdPayePaid:(paid+credits)/100,rolledOverCredits,priorLevy:previous.every(r=>r.levy!=null)?levy/100:undefined,priorPaye:paid/100,priorCredits:credits/100};
}
