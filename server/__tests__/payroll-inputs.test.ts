import {describe,test,expect} from "vitest";
import {overtimeRows,overtimeEntries,reviewRoster} from "../../shared/payroll-inputs";
describe("Roster and variable earnings",()=>{
 const row={number:"DEMO-001",date:"2026-12-28",hours:4,rate:6.25,factor:1.5};
 const calculate=(rows:unknown[])=>overtimeEntries(overtimeRows.parse(rows),"2026-12-01","2026-12-31");
 test("4h at 6.25 and 1.5",()=>expect(calculate([row])[0].amount).toBe(37.5));
 test("reject same day duplicates",()=>expect(()=>calculate([row,row])).toThrow());
 test.each([{hours:25},{date:"2026-12-32"},{date:"2026-11-30"},{hours:-1},{rate:0},{factor:0}])("invalid row %#",patch=>expect(()=>calculate([{...row,...patch}])).toThrow());
 test("exclude wrong frequencies, inactive and unpriced records",()=>{
  const emp={id:1,status:"ACTIVE",contracts:[{payFrequency:"MONTHLY",currency:"USD",baseSalary:800}]};
  const run={currency:"SPLIT",payFrequency:"MONTHLY",splitUsdPercent:70};
  expect(reviewRoster([emp,{...emp,status:"INACTIVE"},{...emp,contracts:[]}],run).map(e=>e.reason)).toEqual(["","Inactive","No active contract"]);
  expect(reviewRoster([emp],{...run,payFrequency:"WEEKLY"})[0].reason).toBe("Frequency");
 });
});
