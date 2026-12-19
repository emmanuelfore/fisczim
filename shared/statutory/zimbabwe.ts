/**
 * Zimbabwe statutory reference data — the only place these numbers are written
 * down in this codebase. Everything else (seeding, the demo company script, the
 * payroll run inputs, the HR tax tab) reads from here.
 *
 * Source of the PAYE table: ZIMRA "USD Jan-Dec 2025 Tax Tables", PAYE monthly
 * column. Income Tax Act [Chapter 11:06] Second Schedule supplies the structure;
 * the National Assembly's annual Finance Act sets the figures.
 */

import type { TaxBracketRow } from "./brackets.js";
export {
  VERIFIED_ZW_2026_STATUTORY_RULES,
  STATUTORY_RULE_CODES_2026,
  payPeriodsPerYear,
} from "./statutory-config.js";
export type {
  StatutoryCategory,
  StatutoryResponsibleParty,
  StatutoryCalculationType,
  StatutoryCeilingPeriod,
  StatutoryRuleSeed,
} from "./statutory-config.js";

export interface StatutoryTaxTable {
  countryCode: string;
  currency: string;
  payFrequency: string;
  taxYear: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  sourceReference: string;
  brackets: TaxBracketRow[];
}

/**
 * ZIMRA USD monthly PAYE for 2025, retained for historical/replayed periods.
 * The 2026 fallback below carries these published bands until a newer USD
 * table is available; payroll runs select the matching frequency and period.
 */
export const ZIMRA_USD_PAYE_2025: StatutoryTaxTable = {
  countryCode: "ZW",
  currency: "USD",
  payFrequency: "MONTHLY",
  taxYear: 2025,
  effectiveFrom: "2025-01-01",
  effectiveTo: null,
  sourceReference: "ZIMRA USD Jan-Dec 2025 Tax Tables — PAYE monthly table",
  brackets: [
    { min: 0, max: 100, rate: 0, deduction: 0 },
    { min: 100, max: 300, rate: 20, deduction: 20 },
    { min: 300, max: 1000, rate: 25, deduction: 35 },
    { min: 1000, max: 2000, rate: 30, deduction: 85 },
    { min: 2000, max: 3000, rate: 35, deduction: 185 },
    { min: 3000, max: null, rate: 40, deduction: 335 },
  ],
};

/**
 * USD monthly PAYE fallback for 2026. The latest ZIMRA USD table available
 * here is the 2025 publication. Published weekly and fortnightly bands below
 * are used directly rather than dividing monthly thresholds.
 */
export const ZIMRA_USD_PAYE_2026: StatutoryTaxTable = {
  countryCode: "ZW",
  currency: "USD",
  payFrequency: "MONTHLY",
  taxYear: 2026,
  effectiveFrom: "2026-01-01",
  effectiveTo: "2026-12-31",
  sourceReference: "ZIMRA USD Jan-Dec 2025 PAYE table, continued for 2026 pending a newer USD publication",
  brackets: [
    { min: 0, max: 100, rate: 0, deduction: 0 },
    { min: 100, max: 300, rate: 20, deduction: 20 },
    { min: 300, max: 1000, rate: 25, deduction: 35 },
    { min: 1000, max: 2000, rate: 30, deduction: 85 },
    { min: 2000, max: 3000, rate: 35, deduction: 185 },
    { min: 3000, max: null, rate: 40, deduction: 335 },
  ],
};

/** Published USD frequency tables; 2025 ZIMRA bands continued for 2026. */
export const ZIMRA_USD_PAYE_2026_WEEKLY: StatutoryTaxTable = {
  ...ZIMRA_USD_PAYE_2026,
  payFrequency: "WEEKLY",
  sourceReference: "ZIMRA USD Jan-Dec 2025 PAYE weekly table, continued for 2026",
  brackets: [
    { min: 0, max: 23.08, rate: 0, deduction: 0 },
    { min: 23.08, max: 69.23, rate: 20, deduction: 4.62 },
    { min: 69.23, max: 230.77, rate: 25, deduction: 8.08 },
    { min: 230.77, max: 461.54, rate: 30, deduction: 19.62 },
    { min: 461.54, max: 692.31, rate: 35, deduction: 42.69 },
    { min: 692.31, max: null, rate: 40, deduction: 77.31 },
  ],
};

export const ZIMRA_USD_PAYE_2026_FORTNIGHTLY: StatutoryTaxTable = {
  ...ZIMRA_USD_PAYE_2026,
  payFrequency: "FORTNIGHTLY",
  sourceReference: "ZIMRA USD Jan-Dec 2025 PAYE fortnightly table, continued for 2026",
  brackets: [
    { min: 0, max: 46.15, rate: 0, deduction: 0 },
    { min: 46.15, max: 138.46, rate: 20, deduction: 9.23 },
    { min: 138.46, max: 461.54, rate: 25, deduction: 16.15 },
    { min: 461.54, max: 923.08, rate: 30, deduction: 39.23 },
    { min: 923.08, max: 1384.62, rate: 35, deduction: 85.38 },
    { min: 1384.62, max: null, rate: 40, deduction: 154.62 },
  ],
};

/** ZIMRA 2026 ZWG (ZiG) monthly PAYE table, 1 January – 31 December 2026. */
export const ZIMRA_ZIG_PAYE_2026: StatutoryTaxTable = {
  countryCode: "ZW",
  currency: "ZiG",
  payFrequency: "MONTHLY",
  taxYear: 2026,
  effectiveFrom: "2026-01-01",
  effectiveTo: "2026-12-31",
  sourceReference: "ZIMRA ZWG PAYE Tax Tables 2026 — monthly table",
  brackets: [
    { min: 0, max: 2800, rate: 0, deduction: 0 },
    { min: 2800, max: 8400, rate: 20, deduction: 560 },
    { min: 8400, max: 28000, rate: 25, deduction: 980 },
    { min: 28000, max: 56000, rate: 30, deduction: 2380 },
    { min: 56000, max: 84000, rate: 35, deduction: 5180 },
    { min: 84000, max: null, rate: 40, deduction: 9380 },
  ],
};

export const ZIMRA_ZIG_PAYE_2026_WEEKLY: StatutoryTaxTable = {
  ...ZIMRA_ZIG_PAYE_2026,
  payFrequency: "WEEKLY",
  sourceReference: "ZIMRA ZWG PAYE Tax Tables 2026 — weekly table",
  brackets: [
    { min: 0, max: 646.15, rate: 0, deduction: 0 },
    { min: 646.15, max: 1938.46, rate: 20, deduction: 129.23 },
    { min: 1938.46, max: 6461.54, rate: 25, deduction: 226.15 },
    { min: 6461.54, max: 12923.08, rate: 30, deduction: 549.23 },
    { min: 12923.08, max: 19384.62, rate: 35, deduction: 1195.38 },
    { min: 19384.62, max: null, rate: 40, deduction: 2164.62 },
  ],
};

export const ZIMRA_ZIG_PAYE_2026_FORTNIGHTLY: StatutoryTaxTable = {
  ...ZIMRA_ZIG_PAYE_2026,
  payFrequency: "FORTNIGHTLY",
  sourceReference: "ZIMRA ZWG PAYE Tax Tables 2026 — fortnightly table",
  brackets: [
    { min: 0, max: 1292.31, rate: 0, deduction: 0 },
    { min: 1292.31, max: 3876.92, rate: 20, deduction: 258.46 },
    { min: 3876.92, max: 12923.08, rate: 25, deduction: 452.31 },
    { min: 12923.08, max: 25846.15, rate: 30, deduction: 1098.46 },
    { min: 25846.15, max: 38769.23, rate: 35, deduction: 2390.77 },
    { min: 38769.23, max: null, rate: 40, deduction: 4329.23 },
  ],
};

/**
 * Legacy engine constants kept for backwards compatibility with older runs.
 * New tenants are seeded from VERIFIED_ZW_2026_STATUTORY_RULES instead.
 */
export const ZIMBABWE_STATUTORY_DEFAULTS = {
  aidsLevyRate: 0.03, // 3% of PAYE
  zimdefRate: 0.01, // 1% of gross, employer only
  standardsLevyRate: 0.005, // 0.5% of gross, employer only
  taxFreeBonusThreshold: 400, // USD 400 per employee per year
  nssaRateEmployee: 0.045,
  nssaRateEmployer: 0.045,
  medicalAidCreditMonthly: 75,
  blindPersonCreditAnnual: 900,
  elderlyPersonCreditAnnual: 900,
  disabledPersonCreditAnnual: 900,
  medicalCreditRate: 0.5,
  maxTaxDeductiblePensionAnnual: 54000,
  hoursPerDay: 8,
  workingDaysPerMonth: 22,
  overtimeMultiplierStandard: 1.5,
  overtimeMultiplierSunday: 2.0,
} as const;

/**
 * Statutory rule rows. NSSA's insurable-earnings ceiling lives here rather than
 * in the engine defaults because a payroll run reads it from the tenant's
 * NSSA_POBS rule, and a missing ceiling must keep meaning "no ceiling applied".
 */
export const ZIMBABWE_STATUTORY_RULE_SEED = {
  nssaCeilingLimitUsd: 700,
  aidsLevy: {
    ruleCode: "AIDS_LEVY",
    name: "AIDS Levy",
    employeeRate: "0.030000",
    employerRate: "0.000000",
    calculationBasis: "PAYE",
    effectiveFrom: "2023-01-01",
  },
  nssaPobs: {
    ruleCode: "NSSA_POBS",
    name: "NSSA POBS",
    employeeRate: "0.045000",
    employerRate: "0.045000",
    ceilingAmount: "700.00",
    calculationBasis: "TAXABLE_INCOME",
    effectiveFrom: "2023-01-01",
  },
} as const;

/**
 * True when the table predates the tax year the period falls in, i.e. ZIMRA has
 * almost certainly published a newer table that nobody has loaded yet.
 */
export function isTaxTableStale(taxYear: number, onOrCovering: Date = new Date()): boolean {
  return taxYear < onOrCovering.getFullYear();
}
