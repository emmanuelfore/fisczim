import {useState,type ReactNode} from "react";
import {ChevronLeft,ChevronRight,ChevronsLeft,ChevronsRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {isHrOnly} from "@/lib/product-scope";
import {ListPagination as MainPager} from "@/components/ui/list-pagination";
import {pageWindow} from "./page-window";

export function useListPagination<T>(items:readonly T[]|null|undefined,filters:readonly unknown[]=[]){
 const filterKey=JSON.stringify(filters);
 const [size,resize]=useState(20);
 const [state,change]=useState({filterKey,page:1});
 const total=items?.length??0;
 const {page,pageCount,start,end}=pageWindow(total,size,state.filterKey===filterKey?state.page:1);
 if(state.filterKey!==filterKey||state.page!==page)change({filterKey,page});
 return {rows:items?.slice(start,end)??[],controls:{start,total,pageCount,page,size,end,
   onPageChange:(page:number)=>change({filterKey,page}),onSize:(n:number)=>{resize(n);change({filterKey,page:1})}}};
}
type Controls=ReturnType<typeof useListPagination>["controls"];
export function ListPagination(props:Controls){
 if(!isHrOnly)return <MainPager {...props}/>;
 const {page,pageCount,total,start,end,size,onSize,onPageChange}=props;
 if(!total)return null;
 const arrow=(label:string,to:number,icon:ReactNode)=><Button type="button" aria-label={label} title={label} size="icon" variant="outline"
     className="h-10 w-10 sm:h-8 sm:w-8" disabled={to<1||to>pageCount||to===page} onClick={()=>onPageChange(to)}>{icon}</Button>;
 return <nav aria-label="Table pagination" className="flex flex-wrap gap-3 items-center justify-between border-t px-3 py-3 text-xs tabular-nums text-muted-foreground print:hidden">
  <span aria-live="polite">{start+1}–{end} of {total}</span>
  {total>10&&<><label>Rows <select className="rounded-md border bg-background p-1.5" value={size} onChange={e=>onSize(Number(e.target.value))}>{[10,20,50,100].map(n=><option key={n}>{n}</option>)}</select></label>
  <div className="flex flex-wrap items-center justify-center gap-1">
    {arrow("First page",1,<ChevronsLeft size={15}/>)}{arrow("Previous page",page-1,<ChevronLeft size={15}/>)}
    <span className="px-1 sm:px-2">Page {page} of {pageCount}</span>
    {arrow("Next page",page+1,<ChevronRight size={15}/>)}{arrow("Last page",pageCount,<ChevronsRight size={15}/>)}
  </div></>}
 </nav>
}
export function PagedRows<T>({items,children,reset}:{items:readonly T[]|null|undefined;children:(rows:readonly T[])=>ReactNode;reset?:unknown}){
 const key=items?.map((r:any)=>r?.id??r?.runData?.id??r?.userId??r?.code??r?.name);
 const page=useListPagination(items,[reset,key]);
 if(!isHrOnly)return <>{children(items??[])}</>;
 return <div className="min-w-0 w-full"><div className="overflow-x-auto">{children(page.rows)}</div><ListPagination {...page.controls}/></div>
}
