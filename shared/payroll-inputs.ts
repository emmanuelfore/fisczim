import {z} from "zod";
export const overtimeRows=z.array(z.object({
  number:z.string().trim().min(1).max(80),date:z.string().date(),
  hours:z.number().positive().max(24).multipleOf(0.01),
  rate:z.number().positive().max(100000).multipleOf(0.0001),
  factor:z.number().positive().max(10).multipleOf(0.01)
}).strict()).max(5000);
export function overtimeEntries(rows:z.infer<typeof overtimeRows>,start:string,end:string){
 const seen=new Set<string>();
 return rows.map(row=>{
  const key=row.number.toLowerCase()+"|"+row.date;
  if(seen.has(key))throw Error("Duplicate overtime for "+row.number+" on "+row.date);
  seen.add(key);
  if(row.date<start||row.date>end)throw Error("Overtime date falls outside this run for "+row.number);
  const amount=Math.round(Math.round(row.rate*10000)*Math.round(row.hours*100)*Math.round(row.factor*100)/1000000)/100;
  if(!amount)throw Error("Overtime rounds to zero for "+row.number);
  return {...row,amount};
 });
}
export function reviewRoster(staff:any[],form:any){
 return staff.map(e=>{
  const c=e.contracts?.[0];
  const reason=e.status!=="ACTIVE"?"Inactive":!c?"No active contract":
   c.currency!==form.currency&&!(form.currency==="SPLIT"&&form.splitUsdPercent&&c.currency==="USD")?"Currency":
   c.payFrequency!==form.payFrequency?"Frequency":
   e.joiningDate>form.periodEnd||e.terminationDate&&e.terminationDate<form.periodStart?"Outside period":
   Number(c.baseSalary)<=0?"Review zero salary":"";
  return {id:e.id,number:e.employeeNumber,name:e.firstName+" "+e.lastName,reason};
 });
}
