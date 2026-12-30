import {z} from "zod";
export const policySchema=z.object({
  annualWorkingDays:z.boolean().optional(),
  holidays:z.array(z.string().date()).max(366).optional(),
  payroll:z.enum(["OFF","REVIEW","DRAFT"]),
  leave:z.boolean(),
  day:z.number().int().min(1).max(31),
  cutoff:z.number().int().min(1).max(31),
  start:z.string().regex(/^20\d\d-(0[1-9]|1[012])$/),
  currency:z.enum(["USD","ZiG","SPLIT"]),
  usdShare:z.number().min(0.01).max(99.99).multipleOf(0.01),
  fx:z.number().min(0).max(9999.999999),
  fxMonth:z.union([z.literal(""),z.string().regex(/^20\d\d-(0[1-9]|1[012])$/)]),
  days:z.number().min(0).max(31).multipleOf(.01),
  leaveType:z.string().regex(/^[A-Z_]{2,40}$/)
}).strict().refine(p=>!p.leave||p.days>0,"An accrual needs a positive rate");
export type Policy=z.infer<typeof policySchema>;
export const localDay=(now=new Date())=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Africa/Harare",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
export function defaults():Policy{return {payroll:"OFF",leave:false,day:25,cutoff:31,start:localDay().slice(0,7),currency:"USD",usdShare:70,fx:0,fxMonth:"",leaveType:"ANNUAL",days:0}}
export function periodPlan(p:Policy,today=localDay()){
 const period=today.slice(0,7);
 const [y,m]=period.split("-").map(Number);
 const date=(month:number,d:number)=>new Date(Date.UTC(y,month-1,Math.min(d,new Date(Date.UTC(y,month,0)).getUTCDate())));
 const iso=(date:Date)=>date.toISOString().slice(0,10);
 const prev=date(m-1,p.cutoff);
 prev.setUTCDate(prev.getUTCDate()+1);
 const due=iso(date(m,p.day));
 return {period,periodStart:iso(prev),periodEnd:iso(date(m,p.cutoff)),due,ready:period>=p.start&&today>=due,
    needsRate:p.currency!=="USD"&&(!(p.fx>0)||p.fxMonth!==period)};
}

export function countLeaveDays(start:string,end:string,kind:string,p?:Pick<Policy,"annualWorkingDays"|"holidays">){
 if(!z.string().date().safeParse(start).success||!z.string().date().safeParse(end).success||start>end)return 0;
 const span=(Date.parse(end)-Date.parse(start))/86400000+1;
 if(span>3660)return 0;
 if(!p?.annualWorkingDays||kind!=="ANNUAL")return span;
 const off=new Set(p.holidays??[]);
 let days=0;
 for(let d=Date.parse(start);d<=Date.parse(end);d+=86400000){
  const date=new Date(d);
  if(date.getUTCDay()%6!==0&&!off.has(date.toISOString().slice(0,10)))days++;
 }
 return days;
}
