import { describe, expect, test } from "vitest";
import { ZimbabwePayrollEngine } from "../../shared/payroll-engine";

const STATUTORY = {
  aidsLevyRate: 0.03,
  zimdefRate: 0.01,
  standardsLevyRate: 0.005,
  taxFreeBonusThreshold: 400,
  nssaRateEmployee: 0.045,
  nssaRateEmployer: 0.045,
  nssaCeilingLimit: 700,
  medicalAidCreditMonthly: 75,
  blindPersonCreditAnnual: 900,
  elderlyPersonCreditAnnual: 900,
  maxTaxDeductiblePensionAnnual: 54000,
  hoursPerDay: 8,
  workingDaysPerMonth: 22,
  overtimeMultiplierStandard: 1.5,
  overtimeMultiplierSunday: 2,
};

describe("ZimbabwePayrollEngine", () => {
  test.each([0.5, 1, 5, 100])("pay item rates are entered as percentage points (%s)", rate => {
    const result=ZimbabwePayrollEngine.calculateEmployeeLine({
      baseSalary:1000, pensionEmployeeRate:0,pensionEmployerRate:0,necRate:0,necEmployerRate:0,necFixedAmount:0,
      elements:[
        {type:"EARNING",name:"Travel",calculationMethod:"PERCENTAGE",percentageRate:rate,isTaxable:false},
        {type:"DEDUCTION",name:"Union",calculationMethod:"PERCENTAGE",percentageRate:rate,isTaxDeductible:true}
      ],usdPercentage:100,zigPercentage:0,exchangeRate:1,
      taxConfig:{brackets:[{min:0,max:null,rate:20,deduction:0}]},statutoryConfig:STATUTORY
    });
    expect(result.grossSalary).toBe(1000+10*rate);
    expect(result.processedDeductions[0].amount).toBe(10*rate);
    expect(result.taxableIncome).toBe(Math.max(0,968.5-10*rate));
  });
  test.each([33.33, 50, 70, 0, 100])("allocates %s percent in USD without losing the residual", usdPercentage => {
    const result = ZimbabwePayrollEngine.calculateEmployeeLine({
      baseSalary: 1000, elements: [], pensionEmployeeRate: 0,pensionEmployerRate:0,
      necRate:0,necEmployerRate:0,necFixedAmount:0,usdPercentage,zigPercentage:100-usdPercentage,
      exchangeRate:25,taxConfig:{brackets:[{min:0,max:null,rate:20,deduction:20}]},statutoryConfig:STATUTORY
    });
    expect(result.netSalaryUsd).toEqual(Math.round(result.netSalary*usdPercentage)/100);
    expect(result.netSalaryUsd + result.netSalaryZig/25).toBeCloseTo(result.netSalary, 2);
    if(usdPercentage===33.33) expect(result.netSalaryUsd).toBe(263.17);
  });
  test("applies tax-deductible deductions, NSSA cap and pension/nec rates", () => {
    const result = ZimbabwePayrollEngine.calculateEmployeeLine({
      baseSalary: 1000,
      elements: [
        { type: "EARNING", name: "Allowance", calculationMethod: "FIXED", amount: 100, isTaxable: true },
        { type: "EARNING", name: "NonTax", calculationMethod: "FIXED", amount: 50, isTaxable: false },
        { type: "DEDUCTION", name: "TaxDeductible", calculationMethod: "FIXED", amount: 40, isTaxDeductible: true },
        { type: "DEDUCTION", name: "Other", calculationMethod: "FIXED", amount: 60, isTaxDeductible: false },
      ],
      pensionEmployeeRate: 5,
      pensionEmployerRate: 5,
      necRate: 1,
      necEmployerRate: 1,
      necFixedAmount: 2,
      usdPercentage: 70,
      zigPercentage: 30,
      exchangeRate: 13.5,
      taxConfig: {
        brackets: [{ min: 0, max: null, rate: 20, deduction: 20 }],
      },
      statutoryConfig: STATUTORY,
    });

    expect(result.grossSalary).toBe(1150);
    expect(result.taxableIncome).toBe(978.5);
    expect(result.nssaEmployee).toBe(31.5);
    expect(result.pensionEmployee).toBe(50);
    expect(result.necEmployee).toBe(12);
    expect(result.payeRaw).toBe(175.7);
    expect(result.aidsLevy).toBe(5.27);
    expect(result.totalDeductions).toBe(374.47);
    expect(result.netSalary).toBe(775.53);
    expect(result.netSalaryUsd).toBeCloseTo(542.87, 2);
    expect(result.netSalaryZig).toBeCloseTo(3140.91, 2);
  });

  test("keeps a zero USD leg at zero for a fully ZiG payment", () => {
    const result = ZimbabwePayrollEngine.calculateEmployeeLine({
      baseSalary: 1000,
      elements: [],
      pensionEmployeeRate: 0,
      pensionEmployerRate: 0,
      necRate: 0,
      necEmployerRate: 0,
      necFixedAmount: 0,
      usdPercentage: 0,
      zigPercentage: 100,
      exchangeRate: 13.5,
      taxConfig: { brackets: [{ min: 0, max: null, rate: 0, deduction: 0 }] },
      statutoryConfig: STATUTORY,
    });
    expect(result.netSalaryUsd).toBe(0);
    expect(result.netSalaryZig).toBeCloseTo(result.netSalary * 13.5, 2);
  });

  test("accepts decimal rates without scaling them again", () => {
    const result = ZimbabwePayrollEngine.calculateEmployeeLine({
      baseSalary: 1000,
      elements: [],
      pensionEmployeeRate: 0.05,
      pensionEmployerRate: 0.05,
      necRate: 0.01,
      necEmployerRate: 0.01,
      necFixedAmount: 0,
      usdPercentage: 100,
      zigPercentage: 0,
      exchangeRate: 1,
      taxConfig: {
        brackets: [{ min: 0, max: null, rate: 0.2, deduction: 0 }],
      },
      statutoryConfig: STATUTORY,
    });

    expect(result.nssaEmployee).toBe(31.5);
    expect(result.pensionEmployee).toBe(50);
    expect(result.necEmployee).toBe(10);
    expect(result.payeRaw).toBe(183.7);
    expect(result.aidsLevy).toBe(5.51);
    expect(result.netSalary).toBeCloseTo(719.29, 2);
  });

  test("taxes monthly income on the monthly bracket table (no annualization bug)", () => {
    // ZIMRA 2025/2026 USD monthly table: 40% band starts at 3,000 with a 335 deduction
    const brackets = [
      { min: 0, max: 100, rate: 0, deduction: 0 },
      { min: 100, max: 300, rate: 20, deduction: 20 },
      { min: 300, max: 1000, rate: 25, deduction: 35 },
      { min: 1000, max: 2000, rate: 30, deduction: 85 },
      { min: 2000, max: 3000, rate: 35, deduction: 185 },
      { min: 3000, max: null, rate: 40, deduction: 335 },
    ];

    const at = (baseSalary: number, expectedPaye: number) => {
      const result = ZimbabwePayrollEngine.calculateEmployeeLine({
        baseSalary,
        elements: [],
        pensionEmployeeRate: 0,
        pensionEmployerRate: 0,
        necRate: 0,
        necEmployerRate: 0,
        necFixedAmount: 0,
        usdPercentage: 100,
        zigPercentage: 0,
        exchangeRate: 1,
        taxConfig: { brackets },
        statutoryConfig: STATUTORY,
      });
      expect(result.payeRaw).toBeCloseTo(expectedPaye, 2);
    };

    // tax-free band: $100/mo pays nothing
    at(100, 0);
    // The 35% bracket includes exact half cents. Check both sides of the tie.
    at(2199.99, 573.97);
    at(2200, 573.98);
    at(2200.01, 573.98);
    at(2650, 731.48);
    at(3000, 853.98);
    // $4,000/mo: taxable 3968.5 at 40% − 335 = 1252.40
    at(4000, 1252.4);
  });

  test("uses the published table for the run frequency without dividing monthly bands", () => {
    // A weekly table is loaded for a weekly run. Its bands are separate
    // published figures, not the monthly bands divided by 52/12.
    const weeklyBrackets = [
      { min: 0, max: 25, rate: 0, deduction: 0 },
      { min: 25, max: 75, rate: 20, deduction: 5 },
      { min: 75, max: 250, rate: 25, deduction: 8.75 },
      { min: 250, max: 500, rate: 30, deduction: 21.25 },
      { min: 500, max: 750, rate: 35, deduction: 46.25 },
      { min: 750, max: null, rate: 40, deduction: 83.75 },
    ];
    const base = {
      baseSalary: 1000,
      elements: [],
      pensionEmployeeRate: 0,
      pensionEmployerRate: 0,
      necRate: 0,
      necEmployerRate: 0,
      necFixedAmount: 0,
      usdPercentage: 100,
      zigPercentage: 0,
      exchangeRate: 1,
      taxConfig: { brackets: weeklyBrackets },
      statutoryConfig: STATUTORY,
    } as any;

    // Taxable 968.50 (after the 31.50 NSSA cap) sits in the published top band:
    // 968.50 × 40% − 83.75 = 303.65. Deriving from the monthly table would
    // instead produce about 107.03, which is deliberately not used here.
    const weekly = ZimbabwePayrollEngine.calculateEmployeeLine({ ...base, payFrequency: "WEEKLY" });
    expect(weekly.payeRaw).toBeCloseTo(303.65, 2);
  });
});

import {taxInputs} from "../lib/payroll-fds";
describe("Annual PAYE evidence",()=>{
  const run={periodStart:"2027-02-01",periodEnd:"2027-02-28",currency:"SPLIT",payFrequency:"MONTHLY",runType:"REGULAR"};
  const jan={end:"2027-01-31",kind:"REGULAR",frequency:"MONTHLY",status:"LOCKED",currency:"USD",paye:80,
    snapshot:{taxMethod:"AVERAGING",taxableIncome:500,taxCreditApplied:20,rolledOverCredits:0}};
  test.each(["AVERAGING","FORECASTING","NON_FDS"] as const)("applies %s to changing income with prior credits",method=>{
    const inputs=taxInputs(method,run,[{...jan,snapshot:{...jan.snapshot,taxMethod:method}}]);
    const line=ZimbabwePayrollEngine.calculateEmployeeLine({...inputs,baseSalary:1000,elements:[],pensionEmployeeRate:0,pensionEmployerRate:0,
      necRate:0,necEmployerRate:0,necFixedAmount:0,usdPercentage:70,zigPercentage:30,exchangeRate:25,
      taxConfig:{brackets:[{min:0,max:null,rate:20,deduction:0}]},statutoryConfig:{...STATUTORY,nssaRateEmployee:0}});
    expect(line.payeRaw).toBe(200);
    expect(inputs.useFds).toBe(method!=="NON_FDS");
  });
  test.each([[],[jan,jan],[{...jan,status:"DRAFT"}],[{...jan,currency:"ZIG"}],[{...jan,snapshot:null}]])("rejects inconsistent periods %#",(...rows)=>{
    expect(()=>taxInputs("AVERAGING",run,rows)).toThrow();
  });
  test("refuses method switches and annualizing a weekly run",()=>{
    expect(()=>taxInputs("FORECASTING",run,[jan])).toThrow();
    expect(()=>taxInputs("AVERAGING",{...run,payFrequency:"WEEKLY"},[jan])).toThrow();
  });
});

test.each(["AVERAGING","FORECASTING"] as const)("reconciles 12 changing monthly incomes to annual tax for %s",method=>{
 const history:any[]=[];
 let taxable=0,paid=0;
 for(let m=1;m<=12;m++){
   const month="2027-"+String(m).padStart(2,"0");
   const args=taxInputs(method,{periodStart:month+"-01",periodEnd:month+"-28",currency:"USD",payFrequency:"MONTHLY",runType:"REGULAR"},history);
   const line=ZimbabwePayrollEngine.calculateEmployeeLine({...args,baseSalary:m===1?300:1200,
    elements:m===2?[{type:"EARNING",name:"Overtime",amount:37.5,calculationMethod:"FIXED",isTaxable:true,isRecurring:false}]:[],
    pensionEmployeeRate:0,pensionEmployerRate:0,necRate:0,necEmployerRate:0,necFixedAmount:0,
    usdPercentage:100,zigPercentage:0,exchangeRate:1,taxConfig:{brackets:[{min:0,max:500,rate:0,deduction:0},{min:500.01,max:null,rate:20,deduction:100}]},statutoryConfig:{...STATUTORY,nssaRateEmployee:0}});
   if(m===2) expect(line.payeRaw).toBeCloseTo(method==="AVERAGING"?107.50:137.05,2);
   taxable+=line.taxableIncome;
   paid+=line.payeAfterCredit;
   history.push({end:month+"-28",status:"LOCKED",currency:"USD",kind:"REGULAR",frequency:"MONTHLY",paye:line.payeAfterCredit,snapshot:{...line,taxMethod:method}});
 }
 expect(paid).toBeCloseTo(taxable*0.2-1200,2);
});
test("December FDS refunds previously withheld PAYE and levy below threshold",()=>{
 const line=ZimbabwePayrollEngine.calculateEmployeeLine({useFds:true,fdsMethod:"AVERAGING",monthNumber:12,
  priorPaye:4.46,ytdPayePaid:4.46,priorLevy:0.13,ytdTaxableIncome:1050,baseSalary:100,elements:[],
  pensionEmployeeRate:0,pensionEmployerRate:0,necRate:0,necEmployerRate:0,necFixedAmount:0,
  usdPercentage:70,zigPercentage:30,exchangeRate:25,taxConfig:{brackets:[{min:0,max:100,rate:0,deduction:0}]},
  statutoryConfig:STATUTORY});
 expect(line.payeAfterCredit).toBe(-4.46);
 expect(line.aidsLevy).toBe(-.13);
 expect(line.netSalary).toBe(100.09);
});
