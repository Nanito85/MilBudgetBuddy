/**
 * Federal income tax brackets — tax years 2026 and 2027, inflation-adjusted.
 *
 * Single source of truth for every tool that needs a rough federal tax
 * estimate. Previously this table existed as two independently
 * hand-maintained copies — lesCalc.ts (the main pay engine) and
 * gs-pay-calculator.tsx each had their own — currently identical by
 * coincidence, but exactly the kind of duplication that broke OHA location
 * lookups earlier: update one copy next tax year (brackets are
 * inflation-adjusted annually) and forget the other, and the two tools
 * silently disagree with no error, no warning, nothing.
 *
 * Both tax years ship and the one in force is picked by date (rateYearOn),
 * so the 2027 figures apply on Jan 1 on the phone's own clock instead of
 * waiting for a timed release to be published and opened.
 */
import { RateYear, rateYearOn } from './rate-year';

// Social Security (6.2%) + Medicare (1.45%) employee share — statutory
// rate, essentially never changes, but kept here alongside the bracket
// table anyway since it was also duplicated across the same 3 files as a
// literal 0.0765 with no shared source.
export const FICA_RATE = 0.0765;
const SS_RATE = 0.062;
const MEDICARE_RATE = 0.0145;

type Brackets = [ceiling: number, rate: number][];

interface TaxYearTable {
  year: RateYear;
  // Social Security wage base: the 6.2% Social Security part stops once a
  // year's wages pass this; the 1.45% Medicare part has no cap. (The extra 0.9%
  // Medicare tax above $200k is not modeled.) Matters only to the highest-paid
  // officers; everyone else is under the base all year.
  ssWageBase: number;
  stdDeduction: { single: number; mfj: number; hoh: number };
  brackets: { single: Brackets; mfj: Brackets; hoh: Brackets };
  // Child Tax Credit per qualifying child under 17, phased out by $50 per
  // $1,000 (or part) of income over $400k joint / $200k otherwise.
  childTaxCredit: number;
}

const TAX_YEARS: Record<RateYear, TaxYearTable> = {
  // Tax year 2026, Rev. Proc. 2025-32 (as amended by the 2025 reconciliation act).
  2026: {
    year: 2026,
    ssWageBase: 184_500,
    stdDeduction: { single: 16100, mfj: 32200, hoh: 24150 },
    brackets: {
      single: [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37]],
      mfj:    [[24800, 0.10], [100800, 0.12], [211400, 0.22], [403550, 0.24], [512450, 0.32], [768700, 0.35], [Infinity, 0.37]],
      hoh:    [[17700, 0.10], [67450, 0.12], [105700, 0.22], [201750, 0.24], [256200, 0.32], [640600, 0.35], [Infinity, 0.37]],
    },
    childTaxCredit: 2200,
  },
  // Tax year 2027, Rev. Proc. 2026-35 (IR-2026-133). 2027 Social Security wage base: SSA.
  2027: {
    year: 2027,
    ssWageBase: 192_300,
    stdDeduction: { single: 16600, mfj: 33200, hoh: 24925 },
    brackets: {
      single: [[12800, 0.10], [52025, 0.12], [109125, 0.22], [208325, 0.24], [264550, 0.32], [661375, 0.35], [Infinity, 0.37]],
      mfj:    [[25600, 0.10], [104050, 0.12], [218250, 0.22], [416650, 0.24], [529100, 0.32], [793650, 0.35], [Infinity, 0.37]],
      hoh:    [[18250, 0.10], [69650, 0.12], [109100, 0.22], [208300, 0.24], [264550, 0.32], [661350, 0.35], [Infinity, 0.37]],
    },
    childTaxCredit: 2300,
  },
};

export function taxYearOn(on: Date = new Date()): TaxYearTable {
  return TAX_YEARS[rateYearOn(on)];
}

// Values in force when the app loaded — for display text. Calculations take
// an optional date and look the year up themselves.
const current = taxYearOn();
export const FEDERAL_TAX_DATA_YEAR = current.year;
export const SS_WAGE_BASE = current.ssWageBase;
export const CHILD_TAX_CREDIT = current.childTaxCredit;
const CTC_PHASEOUT_MFJ = 400000;
const CTC_PHASEOUT_OTHER = 200000;

/**
 * Monthly FICA on `monthlyWages`, with the Social Security part capped at the
 * annual wage base for the year in force on `on` (spread evenly over 12
 * months, like the rest of this app's monthly estimates).
 */
export function ficaMonthly(monthlyWages: number, on: Date = new Date()): number {
  if (monthlyWages <= 0) return 0;
  const annual = monthlyWages * 12;
  const ssAnnual = Math.min(annual, taxYearOn(on).ssWageBase) * SS_RATE;
  return (ssAnnual + annual * MEDICARE_RATE) / 12;
}

export type FilingStatus = 'single' | 'mfj' | 'hoh';

/**
 * Filing status from the profile: married → joint; unmarried with a child →
 * head of household (the usual case for a single parent who pays most of
 * the household's costs); otherwise single.
 */
export function filingStatusFor(married: boolean, numChildren = 0): FilingStatus {
  if (married) return 'mfj';
  return numChildren > 0 ? 'hoh' : 'single';
}

function bracketTax(taxable: number, brackets: Brackets): number {
  let tax = 0;
  let prev = 0;
  for (const [ceiling, rate] of brackets) {
    if (taxable <= prev) break;
    const slice = Math.min(taxable, ceiling) - prev;
    tax += slice * rate;
    prev = ceiling;
  }
  return tax;
}

/**
 * Estimated ANNUAL federal income tax on `annualIncome` (already net of
 * pre-tax deductions like traditional TSP), after the standard deduction,
 * using the tax year in force on `on` (today by default).
 * `married` selects joint brackets. Pass `children` to apply the Child Tax
 * Credit and, for an unmarried filer, head-of-household brackets.
 *
 * The credit is applied only against tax owed (never below $0): the
 * refundable part is paid as a refund at filing, not in a paycheck, so this
 * is the year's liability, not a refund estimate.
 */
export function estimateAnnualFedTax(annualIncome: number, married: boolean, children = 0, on: Date = new Date()): number {
  const t = taxYearOn(on);
  const status = filingStatusFor(married, children);
  const taxable = Math.max(0, annualIncome - t.stdDeduction[status]);
  const tax = bracketTax(taxable, t.brackets[status]);

  if (children <= 0) return tax;
  const threshold = status === 'mfj' ? CTC_PHASEOUT_MFJ : CTC_PHASEOUT_OTHER;
  const over = Math.max(0, annualIncome - threshold);
  const credit = Math.max(0, children * t.childTaxCredit - Math.ceil(over / 1000) * 50);
  return Math.max(0, tax - credit);
}
