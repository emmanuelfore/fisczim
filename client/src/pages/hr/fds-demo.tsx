import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";

const fmt=(n:number)=>n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const sum=(rows:any[],field:string)=>rows.reduce((n,r)=>n+Math.round(100*Number(r[field])),0)/100;
const metrics=[["Gross","gross"],["Taxable","taxable"],["PAYE","paye"],["AIDS levy","levy"],["Net USD","usd"],["Net ZiG","zig"]];
export function FdsDemo({companyId}:{companyId:number}){
 const [open,toggle]=useState(false);
 const [method,set]=useState("");
 const [month,choose]=useState("2026-12");
 const [page,go]=useState(0);
 const {data}=useQuery<any>({queryKey:["/api/companies/"+companyId+"/payroll/controls/fds-demo"],staleTime:60000});
 if(!data?.results?.length)return null;
 const months=data.results.map((m:any)=>({...m,lines:m.lines.filter((l:any)=>!method||l.method===method)}));
 const all=months.flatMap((m:any)=>m.lines);
 const current=months.find((m:any)=>m.month===month);
 const isMonth=!!current;
 const viewed=isMonth?current.lines:months;
 return <section className="rounded-2xl border border-[#702261]/25 bg-card p-4 sm:p-6 space-y-4">
  <div className="flex flex-wrap gap-3 items-center justify-between">
   <div><p className="text-xs font-semibold uppercase tracking-wide text-[#702261]">Simulation · excluded from the books</p>
   <h2 className="font-semibold text-lg">2026 FDS payroll demo</h2>
   <p className="text-sm text-muted-foreground">24 demo staff · 12 monthly runs · 288 payslips · 12 balanced journals</p></div>
   <Button className="bg-[#702261] hover:bg-purple-950" aria-expanded={open} onClick={()=>toggle(!open)}>{open?"Close demo":"Explore results"}</Button></div>
  {open&&<>
   <p className="text-sm">This exercise used January start dates, a 70% USD share and 25 ZiG per USD. March includes four hours of overtime per employee at USD 6.25 × 1.5. A separate approver approved each run before locking and posting in isolation. No transfers or filings were made.</p>
   <div className="flex flex-wrap gap-2">
    <select aria-label="FDS method" className="border rounded-lg p-2 bg-background" value={method} onChange={e=>{set(e.target.value);go(0)}}><option value="">Both methods</option><option value="AVERAGING">Averaging · 12 staff</option><option value="FORECASTING">Forecasting · 12 staff</option></select>
    <select aria-label="Demo period" className="border rounded-lg p-2 bg-background" value={month} onChange={e=>{choose(e.target.value);go(0)}}><option value="">Annual summary</option>{months.map((m:any)=><option key={m.month}>{m.month}</option>)}</select>
   </div>
   <div className="grid gap-3 sm:grid-cols-3">{[["PAYE · USD","paye"],["Net · USD","usd"],["Net · ZiG","zig"]].map(([label,key])=><div key={key} className="bg-purple-50 text-[#541949] p-4 rounded-lg"><div className="text-xs">{month||"Full year"} · {label}</div><div className="text-xl font-bold tabular-nums">{fmt(sum(isMonth?current.lines:all,key))}</div></div>)}</div>
   <div className="overflow-x-auto"><table className="text-sm w-full text-right tabular-nums whitespace-nowrap">
    <caption className="text-left pb-2">Amounts in USD except Net ZiG. A negative tax amount represents a refund.</caption>
    <thead className="bg-muted"><tr><th className="text-left p-2">{isMonth?"Staff":"Period"}</th>{isMonth&&<th>Method</th>}{metrics.map(([label])=><th className="p-2" key={label}>{label}</th>)}</tr></thead>
    <tbody>{viewed.slice(page*12,page*12+12).map((row:any)=><tr className="border-b" key={row.staff||row.month}>
    <td className="text-left p-2">{isMonth?row.staff:<button className="underline text-[#702261]" onClick={()=>{choose(row.month);go(0)}}>{row.month}</button>}</td>
    {isMonth&&<td className="capitalize">{row.method.toLowerCase()}</td>}
    {metrics.map(([,k])=><td className="p-2" key={k}>{fmt(isMonth?Number(row[k]):sum(row.lines,k))}</td>)}</tr>)}</tbody></table></div>
   {viewed.length>12&&<div className="flex justify-between items-center"><Button size="sm" variant="outline" disabled={!page} onClick={()=>go(page-1)}>Previous</Button>{page+1} / {Math.ceil(viewed.length/12)}<Button size="sm" variant="outline" disabled={(page+1)*12>=viewed.length} onClick={()=>go(page+1)}>Next</Button></div>}
   <p className="text-sm text-muted-foreground">Whole demo journal · {month||"2026"} · Debits USD {fmt(isMonth?+current.debit:sum(months,"debit"))} · Credits USD {fmt(isMonth?+current.credit:sum(months,"credit"))}</p>
  </>}
 </section>
}
