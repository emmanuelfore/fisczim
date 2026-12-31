export type TaxMethod = "NON_FDS"|"AVERAGING"|"FORECASTING";
type Period = {periodStart:string;periodEnd:string;currency:string;payFrequency:string;runType?:string};
export type OpeningYtdTakeOn = {
  monthsCovered: number;
  ytdTaxableIncome: number;
  ytdPayePaid: number;
  ytdAidsLevy?: number;
  rolledOverCredits?: number;
};

export function taxInputs(method:TaxMethod, run:Period, history:any[], openingYtd?: OpeningYtdTakeOn | null) {
  const monthNumber=Number(run.periodEnd.slice(5,7));
  if(method==="NON_FDS") return {useFds:false,monthNumber};
  const year=run.periodEnd.slice(0,4);
  const basis=(currency:string)=>currency==="SPLIT"?"USD":currency;
  if(run.payFrequency!=="MONTHLY" || run.runType!=="REGULAR" || run.periodStart.slice(0,7)!==run.periodEnd.slice(0,7))
    throw Error("FDS requires a monthly regular period in one calendar month.");

  const coveredMonths = openingYtd && Number(openingYtd.monthsCovered) > 0 ? Math.floor(Number(openingYtd.monthsCovered)) : 0;
  if (coveredMonths >= monthNumber) {
    throw Error("Opening YTD months covered must be fewer than the current pay run month.");
  }

  const previous=history.slice().sort((a,b)=>a.end.localeCompare(b.end));
  if(coveredMonths + previous.length !== monthNumber-1) {
    throw Error("FDS requires exactly one locked payroll per previous month since January (or an Opening YTD take-on for prior months). Check gaps, bonuses and open runs.");
  }

  let levy = openingYtd ? Math.round(Number(openingYtd.ytdAidsLevy ?? 0) * 100) : 0;
  let taxable = openingYtd ? Math.round(Number(openingYtd.ytdTaxableIncome ?? 0) * 100) : 0;
  let paid = openingYtd ? Math.round(Number(openingYtd.ytdPayePaid ?? 0) * 100) : 0;
  let credits = 0;
  let rolledOverCredits = openingYtd ? Number(openingYtd.rolledOverCredits ?? 0) : 0;

  for(const [i,row] of previous.entries()){
    const expectedMonth = coveredMonths + i + 1;
    const snapshot=row.snapshot;
    if(row.end.slice(0,7)!==year+"-"+String(expectedMonth).padStart(2,"0")||row.status!=="LOCKED"||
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
  const hasLevyEvidence = (openingYtd ? openingYtd.ytdAidsLevy != null : true) && previous.every(r=>r.levy!=null);
  // The engine estimates gross tax before applying the current period's credits.
  return {useFds:true,fdsMethod:method,monthNumber,ytdTaxableIncome:taxable/100,
    ytdPayePaid:(paid+credits)/100,rolledOverCredits,priorLevy:hasLevyEvidence?levy/100:undefined,priorPaye:paid/100,priorCredits:credits/100};
}
