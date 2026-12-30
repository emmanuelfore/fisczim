import {test,expect} from "vitest";
import {defaults,periodPlan,policySchema,localDay} from "../../shared/payroll-automation";
import {buildPayrollJournal} from "../lib/payroll-journal";
test("policies default to manual processing",()=>{
 expect(defaults()).toMatchObject({payroll:"OFF",leave:false});
 expect(policySchema.safeParse({...defaults(),leave:true,days:0}).success).toBe(false);
 expect(policySchema.safeParse({...defaults(),payroll:"POST"}).success).toBe(false);
});
test("month end and leap years clamp independently in Harare",()=>{
 expect(localDay(new Date("2028-02-28T22:30:00Z"))).toBe("2028-02-29");
 const p={...defaults(),start:"2028-02",day:31};
 expect(periodPlan(p,"2028-02-29")).toMatchObject({periodStart:"2028-02-01",periodEnd:"2028-02-29",ready:true});
 expect(periodPlan(p,"2028-03-30")).toMatchObject({periodStart:"2028-03-01",ready:false});
});
test("new period requires a refreshed FX rate",()=>{
 const p={...defaults(),currency:"SPLIT" as const,fxMonth:"2026-12",fx:25,cutoff:20};
 expect(periodPlan(p,"2026-12-25").needsRate).toBe(false);
 expect(periodPlan(p,"2027-01-25")).toMatchObject({periodStart:"2026-12-21",needsRate:true});
});
test("a net employee tax refund debits the tax liability",()=>{
 const j=buildPayrollJournal({lines:[{runEmployeeId:1,grossSalary:100,netSalary:104.59}],deductions:[{runEmployeeId:1,deductionType:"PAYE",amount:-4.46},{runEmployeeId:1,deductionType:"AIDS_LEVY",amount:-0.13}]});
 expect(j.lines).toContainEqual(expect.objectContaining({accountKey:"payrollTaxPayableAccountCode",type:"DEBIT",amount:4.59}));
});
import {countLeaveDays} from "../../shared/payroll-automation";
test("company leave policy handles weekends, holidays and reversed dates",()=>{
 const opts={annualWorkingDays:true,holidays:["2027-01-05","2027-01-09"]};
 expect(countLeaveDays("2027-01-04","2027-01-10","ANNUAL",opts)).toBe(4);
 expect(countLeaveDays("2027-01-04","2027-01-10","ANNUAL")).toBe(7);
 expect(countLeaveDays("2027-01-04","2027-01-10","MATERNITY",opts)).toBe(7);
 expect(countLeaveDays("2027-01-10","2027-01-04","ANNUAL",opts)).toBe(0);
});
