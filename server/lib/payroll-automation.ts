import {sql} from "drizzle-orm";
import {db} from "../db.js";
import {auditLogs} from "../../shared/schema.js";
import {defaults,policySchema,periodPlan,localDay,type Policy} from "../../shared/payroll-automation.js";
import {z} from "zod";
type PolicyRow={company_id:number;actor:string;policy:Policy;revision:number};
type Draft=(company:number,actor:string,input:any,revision:number)=>Promise<number>;
type Authorized=(company:number,actor:string)=>Promise<boolean>;
const rows=async(query:any)=>(await db.execute(query)).rows as any[];
const getPolicy=async(c:number):Promise<PolicyRow> => (await rows(sql`select * from payroll_automation_policy where company_id=${c}`))[0]??{company_id:c,revision:0,policy:defaults()};
async function build(c:number,p:Policy,kind:string){
 const plan=periodPlan(p);
 if(kind==="LEAVE"){
   const staff=await rows(sql`select e.employee_number as number,b.id,b.available_days as balance from leave_balances b
    join employees e on e.id=b.employee_id where e.company_id=${c} and e.status='ACTIVE' and b.leave_type=${p.leaveType}
    and e.joining_date<=${plan.periodEnd} and not exists(select 1 from payroll_leave_events v where v.company_id=e.company_id
     and v.employee_id=e.id and v.leave_type=b.leave_type and v.period=${plan.period}) order by e.id`);
   return {...plan,staff,days:p.days,leaveType:p.leaveType};
 }
 const staff=await rows(sql`select e.employee_number as number,e.id from employees e join employee_contracts k on k.employee_id=e.id
  where e.company_id=${c} and e.status='ACTIVE' and e.joining_date<=${plan.periodEnd} and (e.termination_date is null or e.termination_date>=${plan.periodStart})
  and k.is_active and k.pay_frequency='MONTHLY' and k.base_salary>0 and k.start_date<=${plan.periodEnd}
  and (k.end_date is null or k.end_date>=${plan.periodStart})
  and (k.currency=${p.currency} or (${p.currency}='SPLIT' and k.currency='USD')) order by e.id`);
 return {...plan,staff,currency:p.currency,fx:p.fx,usdShare:p.usdShare};
}
export function registerAutomation(router:any,company:(req:any)=>number,approve:any,authorized:Authorized,draft:Draft){
 const endpoint=(handler:any)=>async(req:any,res:any)=>{
  try{res.json(await handler(req,company(req)))}
  catch(e:any){res.status(e.public?409:500).json({message:e.public?e.message:"Automation unavailable. Review the schedule and retry."})}
 };
 const fail=(message:string):never=>{throw Object.assign(new Error(message),{public:true})};
 const event=(companyId:number,userId:string,action:string,details:any)=>({companyId,userId,action:"PAYROLL_AUTOMATION_"+action,entityType:"payroll_automation",entityId:String(companyId),details});
 async function execute(c:number,id:number,user:string,direct=false){
   const rule=await getPolicy(c),p=rule.policy;
   const [job]=await rows(sql`update payroll_automation_jobs set status='RUNNING',updated_at=now()
     where id=${id} and company_id=${c} and status in ('REVIEW','FAILED') and revision=${rule.revision} and period=${localDay().slice(0,7)} returning *`);
   if(!job)fail("This job is already running, closed or has a newer schedule. Refresh the queue.");
   const data=job.details;
   try{
     if(!await authorized(c,rule.actor))fail("The schedule owner no longer has permission. Save the policy with an authorised user.");
     const latest=await build(c,p,job.kind);
     if(!latest.ready||!data.staff.length||data.staff.map((s:any)=>s.id).join()!==latest.staff.map(s=>s.id).join())fail("No eligible staff or roster changed. Refresh the preview before retrying.");
     let message="";
     if(job.kind==="PAYROLL"){
       if(p.payroll==="OFF"||(direct&&p.payroll!=="DRAFT"))fail("Draft generation disabled.");
       if(latest.needsRate)fail("Set this month's exchange rate and save the policy.");
       const run=await draft(c,rule.actor,{periodStart:data.periodStart,periodEnd:data.periodEnd,runType:"REGULAR",prorate:true,
        payFrequency:"MONTHLY",currency:p.currency,exchangeRate:p.currency==="USD"?1:p.fx,splitUsdPercent:p.currency==="SPLIT"?p.usdShare:undefined,
        employeeIds:data.staff.map((s:any)=>s.id)},rule.revision);
       message="Draft #"+run+" created. Submit from Processing.";
     }else{
       if(direct||!p.leave||user===rule.actor)fail("A second approver must review this leave batch.");
       await db.transaction(async tx=>{
        const policy=await tx.execute(sql`select revision from payroll_automation_policy where company_id=${c} and revision=${rule.revision} for update`);
        if(!policy.rows.length)fail("Policy changed. Review the new batch.");
        const ids=data.staff.map((s:any)=>Number(s.id));
        const posted=await tx.execute(sql`with added as (
         insert into payroll_leave_events(company_id,employee_id,leave_type,period,days,reason,actor)
          select e.company_id,e.id,b.leave_type,${job.period},${p.days},${"Batch #"+id},${user} from employees e join leave_balances b on b.employee_id=e.id
          where e.company_id=${c} and e.status='ACTIVE' and b.leave_type=${p.leaveType} and b.id in (${sql.join(ids.map((n:number)=>sql`${n}`),sql.raw(","))})
          on conflict do nothing returning employee_id,leave_type,days)
          update leave_balances b set accrued_days=b.accrued_days+a.days,available_days=b.available_days+a.days,last_accrued_at=now()
          from added a where b.employee_id=a.employee_id and b.leave_type=a.leave_type returning b.id`);
        if(posted.rows.length!==ids.length)fail("Duplicate accrual or roster change. No days were posted.");
        await tx.insert(auditLogs).values(event(c,user,"LEAVE_APPROVED",{id,period:job.period,count:ids.length}));
       });
       message="Accrued "+p.days+" days for "+data.staff.length+" staff.";
     }
     await db.execute(sql`update payroll_automation_jobs set status='DONE',message=${message},updated_at=now() where id=${id} and company_id=${c}`);
     return {message};
   }catch(e:any){
     const message=e.public?e.message:"Job failed. Verify existing drafts and accruals before retrying.";
     await db.execute(sql`update payroll_automation_jobs set status='FAILED',message=${message},updated_at=now() where id=${id} and company_id=${c}`);
     fail(message);
   }
 }
 async function prepare(rule:PolicyRow,manual=false){
  const {company_id:c,policy:p,revision}=rule;
  const plan=periodPlan(p);
  if(!plan.ready)return;
  for(const kind of ["PAYROLL","LEAVE"]){
    if(kind==="LEAVE"?!p.leave:p.payroll==="OFF")continue;
    const detail=await build(c,p,kind);
    const [job]=await rows(sql`insert into payroll_automation_jobs(company_id,period,kind,status,revision,details)
     values(${c},${plan.period},${kind},'REVIEW',${revision},${JSON.stringify(detail)}::jsonb)
     on conflict(company_id,period,kind) do update set status='REVIEW',revision=excluded.revision,
      details=excluded.details,message=null,updated_at=now()
     where payroll_automation_jobs.status in ('REVIEW','FAILED','CANCELLED') and
       (payroll_automation_jobs.revision<>excluded.revision or ${manual}) returning id`);
    if(job&&!manual&&kind==="PAYROLL"&&p.payroll==="DRAFT")await execute(c,job.id,rule.actor,true);
  }
 }
 router.get("/controls/leave-calendar",endpoint(async(_:any,c:number)=>{
  const {annualWorkingDays,holidays}= (await getPolicy(c)).policy;
  return {annualWorkingDays:!!annualWorkingDays,holidays:holidays??[]};
 }));
 router.get("/controls/automation",approve,endpoint(async(_:any,c:number)=>{
   const rule=await getPolicy(c);
   const jobs=await rows(sql`select id,period,status,kind,message,details,revision from payroll_automation_jobs where company_id=${c} order by id desc limit 12`);
   return {policy:rule.policy,revision:rule.revision,jobs,today:localDay(),plan:periodPlan(rule.policy)};
 }));
 router.post("/controls/automation",approve,endpoint(async(req:any,c:number)=>{
   const valid=policySchema.safeParse(req.body.policy);
   if(!valid.success)return fail("Check the dates, percentages and accrual rate.");
   const p=valid.data,actor=req.user.id,revision=Number(req.body.revision);
   if(!Number.isInteger(revision)||revision<0||!await authorized(c,actor))fail("An authorised payroll approver with preparation access must save the policy.");
   await db.transaction(async tx=>{
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"payroll-run-"+c}))`);
    const current=await getPolicy(c);
    if(current.revision!==revision)fail("Another user updated these settings. Refresh first.");
    await tx.execute(sql`insert into payroll_automation_policy(company_id,policy,actor) values(${c},${JSON.stringify(p)}::jsonb,${actor})
     on conflict(company_id) do update set policy=excluded.policy,actor=excluded.actor,revision=payroll_automation_policy.revision+1,updated_at=now()`);
    await tx.execute(sql`update payroll_automation_jobs set status='CANCELLED',updated_at=now() where company_id=${c} and status in ('REVIEW','FAILED')`);
    await tx.insert(auditLogs).values(event(c,actor,"SETTINGS",{previous:current.policy,next:p,revision:revision+1}));
   });
   return {message:"Policy saved. The scheduler checks every 15 minutes."};
 }));
 router.post("/controls/automation/check",approve,endpoint(async(req:any,c:number)=>{
    const rule=await getPolicy(c);
    if(!periodPlan(rule.policy).ready)fail("The schedule is not due yet.");
    await prepare(rule,true);
    await db.insert(auditLogs).values(event(c,req.user.id,"CHECK",{revision:rule.revision}));
    return {message:"Due jobs prepared for review. Completed periods were skipped."};
 }));
 router.post("/controls/automation/jobs/:id",approve,endpoint(async(req:any,c:number)=>{
   const id=z.coerce.number().int().positive().parse(req.params.id);
   await db.insert(auditLogs).values(event(c,req.user.id,"REVIEW",{id}));
   return execute(c,id,req.user.id);
 }));
 router.get("/controls/fds-demo",endpoint(async(_:any,c:number)=>{
  const [record]=await rows(sql`select results,generated_at from payroll_demo_results where company_id=${c} and scenario='FDS_2026'`);
  return record??{results:[]};
 }));
 return async function tick(){
   await db.execute(sql`update payroll_automation_jobs set status='FAILED',message='Interrupted job. Check existing records before retrying.',updated_at=now() where status='RUNNING' and updated_at < now() - interval '2 hours'`);
   const rules=await rows(sql`select * from payroll_automation_policy where policy->>'payroll'<>'OFF' or policy->>'leave'='true'`);
   for(const rule of rules){
     try{await prepare(rule)}catch{console.error("Check payroll automation queue for company",rule.company_id)}
   }
 };
}
