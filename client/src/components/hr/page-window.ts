export function pageWindow(total:number,size:number,requested:number){
 const pageCount=Math.max(1,Math.ceil(total/size));
 const page=Math.max(1,Math.min(requested,pageCount));
 const start=(page-1)*size;
 return {pageCount,page,start,end:Math.min(start+size,total)};
}
