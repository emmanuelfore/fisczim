import {ListPagination,useListPagination} from "@/components/hr/pagination";
import {useState} from "react";
import {Link,useSearch} from "wouter";
import {useQuery} from "@tanstack/react-query";
import {apiRequest,queryClient} from "@/lib/queryClient";
import {useActiveCompany} from "@/hooks/use-active-company";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {HRLayout} from "./layout";
const tabs:Record<string,string>={staff:"Staff review",contracts:"Contracts",documents:"Documents",balances:"Leave balances",history:"Leave history",repayments:"Loan repayments"};
const labels:Record<string,string>={archive:"Archive",restore:"Restore",folder:"Move to folder",accrue:"Add accrual",undo:"Reverse accrual",disburse:"Record disbursement",pause:"Pause",resume:"Resume"};
export function StaffAction({companyId,action,row}:{companyId:number;action:string;row:any}){
 const [open,set]=useState(false),[note,setNote]=useState(""),[period,month]=useState(""),[days,amount]=useState("");
 const [busy,saving]=useState(false),[error,show]=useState("");
 const save=async()=>{
  saving(true);show("");
  try{
   const url="/api/companies/"+companyId+"/payroll/";
   await apiRequest("POST",url+"controls/people",{action,id:row.id,reason:note,...(action==="accrue"?{period,days:Number(days)}:{})});
   set(false);setNote("");
   await queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith(url)});
  }catch(e:any){show(e.message)}finally{saving(false)}
 };
 if(!open)return <Button size="sm" variant="outline" onClick={()=>set(true)}>{labels[action]}</Button>;
 return <div className="min-w-56 space-y-2 whitespace-normal rounded-lg border p-3">
 <strong>{labels[action]} · {row.name||"#"+row.id}</strong>
 {action==="disburse"&&<p>Confirm funds were already released. This starts payroll deductions and sends no money.</p>}
 {action==="archive"&&<p>Excludes this employee from future payrolls and keeps existing records.</p>}
 {action==="accrue"&&<><Input type="month" aria-label="Accrual month" value={period} onChange={e=>month(e.target.value)}/><Input type="number" min="0.01" max="31" step="0.01" value={days} onChange={e=>amount(e.target.value)} placeholder="Days"/></>}
 <Input maxLength={150} placeholder={action==="folder"?"Folder name":"Reason or reference"} value={note} onChange={e=>setNote(e.target.value)}/>
 {error&&<p role="alert" className="text-red-700">{error}</p>}
 <Button size="sm" disabled={busy||note.trim().length<2||(action==="accrue"&&(!period||!(+days>0)))} onClick={save}>Confirm</Button> <Button disabled={busy} size="sm" variant="outline" onClick={()=>set(false)}>Cancel</Button></div>
}
export default function People(){
 const {activeCompany}=useActiveCompany();
 const section=new URLSearchParams(useSearch()).get("tab")||"staff";
 return <HRLayout>{activeCompany&&<Records key={activeCompany.id+section} id={activeCompany.id} section={Object.keys(tabs).includes(section)?section:"staff"}/>}</HRLayout>
}
function Records({id,section}:{id:number,section:string}){
 const base="/api/companies/"+id+"/payroll/controls/";
 const {data=[],isError,isLoading}=useQuery<any[]>({queryKey:[base+"people/"+section],staleTime:0});
 const {data:access}=useQuery<any>({queryKey:[base+"access"],staleTime:0});
 const [filter,set]=useState(""),[status,setStatus]=useState("");
 const columns:Record<string,string[]>={
  staff:["status","review"],contracts:["type","start","expiry","state"],documents:["type","file","folder","expiry","state"],
  balances:["type","accrued","taken","pending","available"],history:["type","period","days","reason","recorded","event"],
  repayments:["type","paid","currency","amount","remaining","run"]
 };
 const headers=["employee_number","name",...columns[section]];
 const key=section==="staff"?"review":section==="history"?"event":section==="repayments"?"currency":section==="balances"?"type":"state";
 const options=Array.from(new Set(data.map(r=>r[key]).filter(Boolean)));
 const visible=data.filter(r=>(!status||r[key]===status)&&headers.some(k=>String(r[k]??"").toLowerCase().includes(filter.trim().toLowerCase())));
 const pager=useListPagination(visible,[filter,status,section,id]);
 const action=(row:any)=>section==="staff"?row.archived?"restore":row.status==="ACTIVE"?"archive":"":section==="documents"?"folder":section==="balances"?"accrue":row.event==="Accrual"?"undo":"";
 const actions=access?.approve&&["staff","documents","balances","history"].includes(section);
 return <div className="space-y-5"><h1 className="text-2xl font-bold">Employee records</h1>
 <nav className="flex flex-wrap gap-2">{Object.entries(tabs).map(([k,v])=><Link className={"rounded-lg px-3 py-2 font-medium text-sm "+(section===k?"bg-[#702261] text-white":"bg-muted")} key={k} href={"/hr/people?tab="+k}>{v}</Link>)}</nav>
 <div className="rounded-xl border bg-card p-4 space-y-4"><div className="flex flex-wrap gap-3 items-center justify-between">
 <h2 className="font-semibold">{tabs[section]} · {visible.length}</h2><Input className="max-w-xs" placeholder="Search these records" value={filter} onChange={e=>set(e.target.value)}/>
 <select aria-label={"Filter by "+key} className="rounded-md border bg-background p-2 text-sm" value={status} onChange={e=>setStatus(e.target.value)}>
 <option value="">All · {key}</option>{options.map(o=><option key={o}>{o}</option>)}</select></div>
 {section==="balances"&&<p>Pending days are shown separately. Each manual accrual is recorded once per month and leave type. Reverse mistakes in Leave history.</p>}
 {isLoading?"Loading…":isError?<p role="alert">Unable to load records.</p>:!visible.length?<p>{filter?"No matching records.":"No records yet."}</p>:<>
 <div className="overflow-x-auto"><table className="text-sm w-full text-left whitespace-nowrap"><thead className="bg-muted"><tr>{headers.map(k=><th key={k} className="p-3 capitalize">{k.replaceAll("_"," ")}</th>)}{actions&&<th>Action</th>}</tr></thead>
 <tbody>{pager.rows.map(r=><tr key={r.id} className="border-b">{headers.map(k=><td key={k} className="p-3">{k==="run" && r.run ? <Link href={"/hr/payroll/"+r.run+"/report"} className="underline">#{r.run}</Link> : r[k]??(k==="currency"?"Review":"—")}</td>)}{actions&&<td>{action(r)&&<StaffAction key={action(r)} action={action(r)} companyId={id} row={r}/>}</td>}</tr>)}</tbody></table></div>
 <ListPagination {...pager.controls}/></>}</div></div>
}
