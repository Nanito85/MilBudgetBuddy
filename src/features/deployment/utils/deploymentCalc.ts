/**
 * Deployment Pay Estimator — calculation logic.
 *
 * References:
 *  - IDP: DoD FMR Vol 7A Ch 10 — $275 for a full month (from 2026-10-01). HFP is $450.
 *  - CZTE: 26 U.S.C. §112 — Enlisted & WO: all basic pay excluded; Officers: capped at
 *    highest enlisted (E9) pay + danger pay.
 *  - FSA: DoD FMR Vol 7A Ch 27 — $300/month once separation passes 30 days, with dependents.
 *  - HDP-L: DoD FMR Vol 7A Ch 17 — $50/$100/$150/month by location designation.
 *  - SDP: DoD FMR Vol 7A Ch 51 — 10% APR on deposits up to $10,000 while in combat zone.
 *  - BAH continues to a member's dependent household during deployment (DoD FMR Vol 7A Ch 26).
 */

import { BASIC_PAY_DATA_YEAR, getBasicPay } from '@/data/basic-pay-rates';
import { BAS_DATA_YEAR, getBAS } from '@/data/bas-rates';
import { PayGrade } from '@/data/bah-rates';
import { estimateAnnualFedTax, ficaMonthly } from '@/data/federal-tax';
import { IDP_MONTHLY } from '@/data/deployment-locations';

export { BASIC_PAY_DATA_YEAR, BAS_DATA_YEAR, IDP_MONTHLY };

export type ZoneType =
  | 'czte'       // Combat Zone — IDP + federal tax exclusion
  | 'idp_only'   // IDP-designated area (no CZTE)
  | 'hdp_only';  // Hardship Duty Pay location only

export type HdpLevel = 0 | 50 | 100 | 150;

export interface DeploymentInputs {
  grade: PayGrade;
  yos: number;
  months: number;
  zoneType: ZoneType;
  hasDependents: boolean;
  hasBAH: boolean;
  monthlyBAH: number;
  hdpLevel: HdpLevel;
  married: boolean;     // tax filing status
  sdpDeposit: number;   // amount deposited to SDP (0–10000)
}

export interface MonthlyBreakdown {
  basicPay: number;
  bah: number;
  bas: number;
  idp: number;
  fsa: number;
  hdp: number;
  grossTotal: number;
  federalTaxNormal: number;   // estimated tax without CZTE
  czteSavings: number;        // tax saved by CZTE exclusion
  netTotal: number;           // gross − federal tax after CZTE
}

export interface DeploymentResult {
  monthly: MonthlyBreakdown;
  totalGross: number;
  totalTaxSavings: number;
  totalExtraVsHome: number;   // extra money vs a normal non-deployment month
  sdpInterest: number;        // estimated SDP interest earned
  normalMonthNet: number;     // estimated normal take-home for comparison
  dataYear: { pay: number; bas: number };
}

// CZTE officer cap = highest enlisted (E9) basic pay + IDP (26 U.S.C. §112).
// Derived from the canonical basic-pay-rates.ts table rather than duplicated
// here, so it can't drift out of sync with the real E9 pay chart.
const E9_MAX_PAY = getBasicPay('E9', 40);
const FSA_MONTHLY = 300;
const SDP_APR = 0.10;

/**
 * The actual CZTE math (26 U.S.C. §112): in a designated Combat Zone,
 * enlisted/warrant officers exclude ALL basic pay from federal income tax;
 * commissioned officers are capped at the E-9 max basic pay + IDP. Shared
 * with lesCalc.ts (the Home Pay Statement's deployment/hazard-pay section)
 * so the two can't drift apart on this formula.
 */
export function calcCzteExcludedBasicPay(basicPay: number, isOfficer: boolean): number {
  return isOfficer ? Math.min(basicPay, E9_MAX_PAY + IDP_MONTHLY) : basicPay;
}
// FICA_RATE now comes from data/federal-tax.ts, the same source calcLES
// uses (src/features/home/utils/lesCalc.ts) — this used to be its own
// hand-copied `const FICA_RATE = 0.0765` with a comment promising it was
// "kept in sync" with lesCalc.ts's copy, which is exactly the kind of
// duplication that can silently drift. CZTE exempts basic pay from federal
// INCOME tax only; FICA still applies in a combat zone, so it can't be
// dropped from either side of this comparison without both "take-home"
// figures below silently overstating actual net pay by ~7.65% of basic pay.

export function calcDeployment(inputs: DeploymentInputs): DeploymentResult {
  const {
    grade,
    yos,
    months,
    zoneType,
    hasDependents,
    hasBAH,
    monthlyBAH,
    hdpLevel,
    married,
    sdpDeposit,
  } = inputs;

  const basicPay = getBasicPay(grade, yos);
  const bas = getBAS(grade);
  const bah = hasBAH ? monthlyBAH : 0;

  const isOfficer = grade.startsWith('O');
  const idp = zoneType === 'czte' || zoneType === 'idp_only' ? IDP_MONTHLY : 0;
  // Family separation allowance depends on being away more than 30 days, not on the zone.
  const fsa = hasDependents && months > 1 ? FSA_MONTHLY : 0;
  const hdp = hdpLevel;

  const grossTotal = basicPay + bah + bas + idp + fsa + hdp;

  // Federal tax is estimated on a whole year of pay, not a flat bracket times
  // monthly pay: the standard deduction and low brackets mean excluding some
  // months saves far less than "bracket x basic pay". Allowances (BAH, BAS,
  // FSA) are never taxable. In a combat zone danger and hardship pay are
  // excluded along with basic pay (officers: basic pay exclusion is capped).
  const specialPay = idp + hdp;
  const annualBasic = basicPay * 12;
  const annualTax = (income: number) => estimateAnnualFedTax(Math.max(0, income), married);
  const normalAnnualTax = annualTax(annualBasic);

  // Change in one tax year's bill when k months of that year are deployed.
  const yearChange = (k: number) =>
    zoneType === 'czte'
      ? annualTax(annualBasic - k * calcCzteExcludedBasicPay(basicPay, isOfficer)) - normalAnnualTax
      : annualTax(annualBasic + k * specialPay) - normalAnnualTax;

  const taxChange = Math.floor(months / 12) * yearChange(12) + yearChange(months % 12);
  const federalTaxNormal = normalAnnualTax / 12;
  const federalTaxDeployed = Math.max(0, federalTaxNormal + taxChange / months);
  const czteSavings = zoneType === 'czte' ? federalTaxNormal - federalTaxDeployed : 0;

  // FICA applies to basic and special pays even in a combat zone.
  const fica = ficaMonthly(basicPay); // special pays are not FICA wages for the military
  const netTotal = grossTotal - federalTaxDeployed - fica;

  // Comparison: normal month at home (no deployment pays)
  const normalMonthGross = basicPay + bah + bas;
  const normalMonthNet = normalMonthGross - federalTaxNormal - ficaMonthly(basicPay);

  // Extra per month vs home
  const extraPerMonth = netTotal - normalMonthNet;

  // SDP interest — simple interest at 10% APR over the deployment months
  const sdpInterest = sdpDeposit > 0 ? sdpDeposit * SDP_APR * (months / 12) : 0;

  return {
    monthly: {
      basicPay,
      bah,
      bas,
      idp,
      fsa,
      hdp,
      grossTotal,
      federalTaxNormal,
      czteSavings,
      netTotal,
    },
    totalGross: grossTotal * months,
    totalTaxSavings: czteSavings * months,
    totalExtraVsHome: extraPerMonth * months + sdpInterest,
    sdpInterest,
    normalMonthNet,
    dataYear: { pay: BASIC_PAY_DATA_YEAR, bas: BAS_DATA_YEAR },
  };
}

export function fmtMoney(n: number): string {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}
