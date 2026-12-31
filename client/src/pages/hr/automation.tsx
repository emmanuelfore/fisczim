import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {periodPlan,policySchema,type Policy} from "@shared/payroll-automation";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Link} from "wouter";
export function Automation({companyId}:{companyId:number}){
 const key="/api/companies/"+companyId+"/payroll/controls/automation";
 const q=useQuery<any>({queryKey:[key],staleTime:0});
 const [editing,edit]=useState<Policy>();
 const [busy,setBusy]=useState(false),[notice,tell]=useState("");
 const [revision,rev]=useState<number>();
 if(q.isError)return <p role="alert">Payroll approval access is required. <button className="underline" onClick={()=>q.refetch()}>Retry</button></p>;
 if(!q.data)return <p>Loading automation policy…</p>;
 const p:Policy=editing??q.data.policy;
 const plan=periodPlan(p,q.data.today);
 const change=(patch:Partial<Policy>)=>{if(!editing)rev(q.data.revision);edit({...p,...patch});tell("")};
 const valid=policySchema.safeParse(p);
 const act=async(path:string,body:any={})=>{
  setBusy(true);tell("");
  try{
   const r=await apiRequest("POST",key+path,body);
   tell((await r.json()).message);edit(undefined);
   await queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith("/api/companies/"+companyId+"/payroll/")});
  }catch(e:any){tell(e.message)}finally{await q.refetch();setBusy(false)}
 };
 const select="block w-full mt-1 bg-background border rounded-md p-2";
 const number=(k:"day"|"cutoff"|"days"|"fx"|"usdShare",title:string,min:number,max:number,step=1)=><label>{title}<Input type="number" min={min} max={max} step={step} required value={p[k]||""} onChange={e=>change({[k]:Number(e.target.value)})}/></label>;
 return <div className="space-y-5">
 <h2 className="text-lg font-semibold">Monthly automation</h2>
 <p className="text-sm text-muted-foreground">Applies to this company only. The scheduler checks every 15 minutes in Harare time. Drafts still require the normal approval and locking process. No payments, filings or emails are sent.</p>
 <form className="space-y-4" onSubmit={e=>{e.preventDefault();if(valid.success)void act("",{policy:p,revision})}}>
 <fieldset disabled={busy} className="grid gap-4 text-sm sm:grid-cols-3">
 <label>First month<Input type="month" required value={p.start} onChange={e=>change({start:e.target.value})}/></label>
 {number("day","Prepare on day",1,31)}{number("cutoff","Pay period ends on day",1,31)}
 <label>Regular payroll<select className={select} value={p.payroll} onChange={e=>change({payroll:e.target.value as Policy["payroll"]})}><option value="OFF">Off</option><option value="REVIEW">Queue for review</option><option value="DRAFT">Automatically create draft</option></select></label>
 <label>Monthly contracts<select className={select} value={p.currency} onChange={e=>change({currency:e.target.value as Policy["currency"]})}><option>USD</option><option>ZiG</option><option value="SPLIT">Split USD and ZiG</option></select></label>
 {p.currency==="SPLIT"&&number("usdShare","USD share (%)",.01,99.99,.01)}
 {p.currency!=="USD"&&p.payroll!=="OFF"&&<><label>Rate month<Input type="month" value={p.fxMonth} onChange={e=>change({fxMonth:e.target.value})} required/></label>{number("fx","ZiG per USD",.000001,9999.999999,.000001)}</>}
 <label>Leave accruals<select className={select} value={p.leave?"yes":"no"} onChange={e=>change({leave:e.target.value==="yes"})}><option value="no">Off</option><option value="yes">Queue for second approval</option></select></label>
 {p.leave&&<><label>Existing leave type<Input value={p.leaveType} onChange={e=>change({leaveType:e.target.value.toUpperCase()})}/></label>{number("days","Days per eligible balance",.01,31,.01)}</>}
 <label className="col-span-full"><input type="checkbox" className="mr-2 accent-purple-800" checked={!!p.annualWorkingDays} onChange={e=>change({annualWorkingDays:e.target.checked})}/>Count annual leave Monday to Friday and exclude listed holidays. Other leave types use calendar days.</label>
 {p.annualWorkingDays&&<label className="col-span-full">Company holidays · one YYYY-MM-DD date per line
 <textarea defaultValue={p.holidays?.join("\n")} className={select} placeholder="2026-12-25" onChange={e=>change({holidays:Array.from(new Set(e.target.value.split(/\s+/).filter(Boolean)))})}/></label>}
 </fieldset>
 <div className="space-y-1 bg-purple-50 text-[#541949] p-4 rounded-lg text-sm">
 <strong>Current month · {plan.due} · {plan.ready?"Due":"Upcoming or before start"}</strong><p>Period {plan.periodStart} to {plan.periodEnd}. Day 31 uses the last day of shorter months.</p>
 {p.payroll!=="OFF"&&<p>Uses active, positive-salary monthly contracts across all branches. Split mode includes USD and split contracts. FDS requires a calendar-month period.</p>}
 {p.payroll!=="OFF"&&plan.needsRate&&<p>A fresh rate for this month is required before a draft can run.</p>}
 {p.leave&&<p>Applies the full rate to existing active balances only. A second approver must confirm each batch.</p>}
 </div>
 <div className="flex flex-wrap gap-2 [&>button]:max-w-full [&>button]:whitespace-normal [&>button]:h-auto"><Button disabled={!editing||busy||!valid.success}>Save company policy</Button>
 {editing?<Button type="button" variant="outline" onClick={()=>edit(undefined)}>Discard</Button>:<Button type="button" variant="outline" disabled={busy||!plan.ready||(!p.leave&&p.payroll==="OFF")} onClick={()=>act("/check")}>Review due jobs</Button>}</div>
 {!valid.success&&<p role="alert">{valid.error.issues[0].message}</p>}</form>
 {notice&&<p role="status" className="rounded-lg border p-3">{notice}</p>}
 <div className="flex justify-between"><h3 className="font-semibold">Recent jobs</h3><Link href="/hr/payroll" className="underline">Processing</Link></div>
 {!q.data.jobs.length&&<p className="text-sm text-muted-foreground">No scheduled jobs yet.</p>}
 {q.data.jobs.map((j:any)=><details key={j.id} className="border p-3 rounded-lg text-sm"><summary className="cursor-pointer font-medium">{j.period} · {j.kind} · {j.status} · {j.details.staff.length} staff</summary>
 <p className="my-2">{j.message||"Review before continuing."}</p>
 <p>{j.kind==="LEAVE"?j.details.leaveType+" · "+j.details.days+" days per employee":j.details.currency+" · "+j.details.periodStart+" to "+j.details.periodEnd}</p>
 <div className="my-3 max-h-36 overflow-auto">{j.details.staff.map((r:any)=>r.number+(r.balance!=null?" ("+r.balance+" days)":"")).join(", ")}</div>
 {["REVIEW","FAILED"].includes(j.status)&&j.revision===q.data.revision&&j.period===plan.period&&<Button disabled={busy||!!editing||!j.details.staff.length} onClick={()=>act("/jobs/"+j.id)}>{j.kind==="LEAVE"?"Approve accruals":"Create draft"}</Button>}</details>)}
 </div>
}
