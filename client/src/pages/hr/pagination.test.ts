import {test,expect} from "vitest";
import {pageWindow} from "../../components/hr/page-window";
test.each([10,20,50,100])("all records appear once with page size %i",size=>{
 const input=Array.from({length:123},(_,i)=>i);
 const rows:number[]=[];
 for(let p=1;p<=Math.ceil(input.length/size);p++){
  const {start,end}=pageWindow(input.length,size,p);
  rows.push(...input.slice(start,end));
 }
 expect(rows).toEqual(input);
 expect(pageWindow(0,size,50)).toMatchObject({start:0,end:0,page:1,pageCount:1});
 expect(pageWindow(2,size,50)).toMatchObject({page:1,end:2});
});
