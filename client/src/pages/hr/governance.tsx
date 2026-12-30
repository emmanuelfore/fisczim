import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {apiRequest} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Link} from "wouter";

const labels:Record<string,string>={NON_FDS:"Non-FDS",FORECASTING:"FDS · Forecasting",AVERAGING:"FDS · Averaging"};
const rights:Record<string,string>={write:"Prepare payroll",approve:"Approve and configure",bank:"Banking and matching",export:"Download files",audit:"Audit history"};
export function Governance({companyId,tab}:{companyId:number,tab:string}){
 const base="/api/companies/"+companyId+"/payroll/controls/";
 const [year,setYear]=useState(new Date().getFullYear());
 const [search,setSearch]=useState("");
 const [page,setPage]=useState(0);
 const [cursors,setCursors]=useState<number[]>([]);
 const [staff,select]=useState<any>();
 const [reason,setReason]=useState("");
 const [method,setMethod]=useState("");
 const [pending,setPending]=useState(false);
 const [message,notify]=useState("");
 const {data:access,isError}=useQuery<any>({queryKey:[base+"access"],staleTime:0});
 const audit=tab==="audit";
 const query=useQuery<any[]>({queryKey:[base+(audit?"audit?before="+(cursors.at(-1)||2147483647):"methods?year="+year)],enabled:audit?!!access?.audit:tab==="methods",staleTime:0});
 const list=(query.data||[]).filter(r=>audit||[r.name,r.number,labels[r.method||"NON_FDS"]].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 const rows=audit?list.slice(0,50):list.slice(page*15,page*15+15);
 async function save(){
  setPending(true);notify("");
  try{
   await apiRequest("POST",base+"methods",{employeeId:staff.id,year,method,reason});
   notify("Recorded "+labels[method]+" for "+staff.name+" · "+year);select(null);await query.refetch();
  }catch(e:any){notify(e.message)}finally{setPending(false)}
 }
 const alerts=useQuery<{days:number}>({queryKey:[base+"alerts"],enabled:tab==="alerts",staleTime:0});
 if(isError)return <p role="alert">Could not check permissions.</p>;
 if(!access)return <p>Checking access…</p>;
 if(tab==="alerts")return <form className="space-y-3" onSubmit={async e=>{
   e.preventDefault();const days=Number(new FormData(e.currentTarget).get("days"));setPending(true);
   try{await apiRequest("POST",base+"alerts",{days});await alerts.refetch();notify("Dashboard alerts updated.")}
   catch(e:any){notify(e.message)}finally{setPending(false)}
 }}><h2 className="font-semibold">Dashboard alerts</h2>
 <p>Show overdue and upcoming employee contract and document expiries, pending leave, loans and missing registrations. These notices appear in payroll only.</p>
 {alerts.data?<label>Days before expiry<Input type="number" name="days" defaultValue={alerts.data.days} min="1" max="180" required disabled={!access.approve}/></label>:alerts.isError?"Unable to load policy.":"Loading…"}
 {access.approve&&alerts.data&&<Button disabled={pending}>Save alert window</Button>}<p role="status">{message}</p></form>
 if(tab==="access")return <><h2 className="text-lg font-semibold">My payroll permissions</h2>
 <div className="divide-y">{Object.entries(rights).map(([k,v])=><div key={k} className="flex justify-between py-3">{v}<strong className={access[k]?"text-emerald-700":"text-muted-foreground"}>{access[k]?"Allowed":"Restricted"}</strong></div>)}</div>
 <Link className="underline text-[#702261]" href="/team-settings">Manage team roles</Link></>;
 if(audit&&!access.audit)return <p>Ask an administrator for payroll audit access.</p>;
 return <div className="space-y-4"><h2 className="text-lg font-semibold">{audit?"Payroll audit trail":"Employee PAYE methods"}</h2>
 {audit?<p className="text-sm text-muted-foreground">Access requests show who requested a resource. They do not confirm file delivery.</p>:<>
 <p className="text-sm text-muted-foreground">Non-FDS applies by default. Assign a method before the first run of the tax year. FDS requires a complete monthly history from January in one tax currency. Confirm eligibility and the calculation with your tax reviewer before use.</p>
 <div className="flex gap-3"><Input placeholder="Search name, number or method" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/>
 <select aria-label="Tax year" className="rounded-md border bg-background px-3" value={year} disabled={pending} onChange={e=>{setYear(+e.target.value);setPage(0);select(null);notify("")}}>{[-1,0,1].map(n=><option key={n}>{new Date().getFullYear()+n}</option>)}</select></div>
 {staff&&<div className="space-y-3 rounded-lg border border-purple-200 p-4">
 <strong>{staff.name} · {year}</strong>
 <select aria-label="Tax method" className="block w-full rounded border p-2 bg-background" value={method} onChange={e=>setMethod(e.target.value)}><option value="">Select method</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
 <Input value={reason} maxLength={300} onChange={e=>setReason(e.target.value)} placeholder="Eligibility review or decision reference"/>
 <p className="text-sm">Saving fixes this choice for {year}. It cannot be changed here.</p>
 <Button disabled={pending||!method||reason.trim().length<5} onClick={save}>Confirm annual method</Button> <Button variant="outline" disabled={pending} onClick={()=>select(null)}>Cancel</Button></div>}
 {message&&<p role="status">{message}</p>}</>}
 {query.isError?<p role="alert">Unable to load records.</p>:query.isLoading?<p>Loading…</p>:!rows.length?<p>No matching records.</p>:<>
 <div className="overflow-auto"><table className="w-full text-left text-sm"><thead className="bg-muted"><tr>{(audit?["Date","Actor","Event","Reference"]:["Employee","Number","Method","Assignment"]).map(k=><th className="p-3" key={k}>{k}</th>)}</tr></thead>
 <tbody>{rows.map(r=><tr className="border-b" key={r.id}>{audit?<><td className="p-3">{new Date(r.stamp).toLocaleString()}</td><td>{r.actor}</td><td>{r.action.replace(/^PAYROLL_/,"").replaceAll("_"," ").toLowerCase()}<div>{r.method}</div></td><td>{r.entity} {r.reference}</td></>:<><td className="p-3 font-medium">{r.name}</td><td>{r.number}</td><td>{labels[r.method||"NON_FDS"]}</td><td>{r.assigned?"Assigned":r.started?"Payroll started":access.approve?<Button size="sm" variant="outline" disabled={pending} onClick={()=>{select(r);setMethod("");setReason("");notify("")}}>Assign</Button>:"Default"}</td></>}</tr>)}</tbody></table></div>
 <div className="flex items-center justify-between"><Button variant="outline" disabled={audit?!cursors.length:page===0} onClick={()=>audit?setCursors(cursors.slice(0,-1)):setPage(page-1)}>Previous</Button>
 {audit?"Page "+(cursors.length+1):list.length+" employees · Page "+(page+1)}
 <Button variant="outline" disabled={audit?list.length<=50:(page+1)*15>=list.length} onClick={()=>audit?setCursors([...cursors,rows[49].id]):setPage(page+1)}>Next</Button></div></>}</div>
}
