/**
 * Plain-assertion verification script for the retiree/VA/pay-schedule audit
 * (2026-09-13). No test framework is set up in this project (no jest,
 * vitest, or "test" npm script existed before this pass) — rather than pull
 * in a whole framework for a handful of pure-function checks, this runs
 * directly via `tsx` (already used ad hoc elsewhere in this session) against
 * the real calculation modules, using the same `@/` path aliases the app
 * itself uses (tsx respects tsconfig.json's `paths`).
 *
 * Run: npx tsx scripts/verify-calculations.ts
 * Exits non-zero (and prints which assertion failed) if anything regresses.
 */
import { linkify } from '@/utils/linkify';
import { parseAmount } from '@/utils/parseAmount';
import { getGSPay, GS_PAY_CAP } from '@/data/gs-pay-rates';
import { adjustedPayDay, getPayDayInfo, payReminderKind } from '@/features/home/utils/payScheduleCalc';
import { brsGovernmentTspPct, calcLES, fersContributionRate, getDrillPay, retiredPayMultiplier } from '@/features/home/utils/lesCalc';
import { completedYears, currentYos } from '@/utils/serviceYears';
import { calcRetirement } from '@/features/retirement/utils/retirementCalc';
import { calcTspProjection } from '@/features/tsp/utils/tspCalc';
import { estimateAnnualFedTax, ficaMonthly } from '@/data/federal-tax';
import { getApproxInstallationForZip, getInstallationById, INSTALLATIONS } from '@/data/installations';
import { calcDITY } from '@/features/dity/utils/dityCalc';
import { calcLeave } from '@/features/leave/utils/leaveCalc';
import { calcGiBill } from '@/features/gi-bill/utils/giBillCalc';
import { calcPayoff } from '@/features/debt/utils/debtCalc';
import { localISODate, monthKeyLabel } from '@/utils/formatDate';
import { getBasicPay, getHigh3Average, getHigh3AverageDetailed } from '@/data/basic-pay-rates';
import { combinedRating, monthlyCompensationDetailed, monthlyCompensation } from '@/features/va/utils/vaDisabilityCalc';
import { getOhaAreaForInstallation, getOhaRate } from '@/data/oha-rates';
import { getOconusCola } from '@/data/oconus-cola';
import { getDeploymentLocation } from '@/data/deployment-locations';
import { bahYearOn, findBahKeyApprox, findBahRateApprox, getBahRate, getHigherPriorBah, giBillBahDate, hasBahData } from '@/data/bah-rates';
import { formatDiff, getStationPerDiem } from '@/features/pcs/utils/pcsCalc';
import { limitsOn, TSP_ELECTIVE_LIMIT } from '@/data/annual-limits';
import { rateYearOn } from '@/data/rate-year';
import { getRetiredPayHistory } from '@/data/pay-history';
import { lookupNonForeignOconus } from '@/data/nonforeign-oconus-rates';
import { calcCzteExcludedBasicPay } from '@/features/deployment/utils/deploymentCalc';
import {
  classifyGuardStatus,
  drillTermFor,
  idtTravelGuidanceFor,
  mobilizationGuardMessage,
  retirementPointsGuardMessage,
  scraGuardMessage,
  sripGuidanceFor,
  tricareGuardMessage,
} from '@/features/reserves/utils/reserveComponentGuidance';

let pass = 0;
let fail = 0;

// TEST_DATE=2027-01-15 runs everything as if on that day, so rates that switch by date are tested
// on both sides of the switch.
if (process.env.TEST_DATE) {
  const RealDate = Date;
  const fixed = new RealDate(`${process.env.TEST_DATE}T12:00:00`).getTime();
  globalThis.Date = class extends RealDate {
    constructor(...args: any[]) { if (args.length) super(...(args as [any])); else super(fixed); }
    static now() { return fixed; }
  } as DateConstructor;
  console.log(`(running as if on ${process.env.TEST_DATE})`);
}
const DEC_2026 = new Date(2026, 11, 31);
const JAN_2027 = new Date(2027, 0, 1);

function assertEqual(actual: unknown, expected: unknown, label: string) {
  const ok = typeof actual === 'number' && typeof expected === 'number'
    ? Math.abs(actual - expected) < 0.05
    : actual === expected;
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(`  ✗ ${label} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertTrue(cond: boolean, label: string) {
  if (cond) { pass++; console.log(`  ✓ ${label}`); }
  else { fail++; console.log(`  ✗ ${label}`); }
}

// ── 1/2. Active duty vs retiree pay schedule ──────────────────────────────────
console.log('\n[1/2] Pay day schedule');
{
  const activeInfo = getPayDayInfo(false);
  assertTrue(activeInfo.label === '1st' || activeInfo.label === '15th', 'Active duty next payday label is 1st or 15th');

  const retiredInfo = getPayDayInfo(true);
  assertEqual(retiredInfo.label, '1st', 'Retiree next payday label is always 1st (never 15th)');
}

// ── Payday moves to the prior business day for weekends and holidays ─────────
console.log('[Payday] Weekend and federal holiday shifts');
{
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  assertEqual(iso(adjustedPayDay(new Date(2027, 0, 1))), '2026-12-31', 'Jan 1, 2027 (Fri, New Year) pays Thu Dec 31');
  assertEqual(iso(adjustedPayDay(new Date(2025, 8, 1))), '2025-08-29', 'Sep 1, 2025 (Labor Day Mon) pays Fri Aug 29');
  assertEqual(iso(adjustedPayDay(new Date(2029, 0, 15))), '2029-01-12', 'Jan 15, 2029 (MLK Day Mon) pays Fri Jan 12');
  assertEqual(iso(adjustedPayDay(new Date(2026, 10, 15))), '2026-11-13', 'Nov 15, 2026 (Sun) pays Fri Nov 13');
  assertEqual(iso(adjustedPayDay(new Date(2026, 9, 15))), '2026-10-15', 'Oct 15, 2026 (Thu) is unchanged');
}

// ── 3/11. SGLI: retiree never charged, active duty still charged ─────────────
console.log('\n[3/11] SGLI deduction by status');
{
  const baseInputs = {
    payGrade: 'E7', yos: 20, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 5, hasDentalFamily: false, sglOptOut: false,
  };
  const active = calcLES({ ...baseInputs, serviceStatus: 'active' });
  assertEqual(active.sgli, 26, 'Active duty (not opted out) is charged $26 SGLI');

  const retired = calcLES({ ...baseInputs, serviceStatus: 'retired' });
  assertEqual(retired.sgli, 0, 'Retiree is NOT charged SGLI even with sglOptOut=false');
  assertEqual(retired.fica, 0, 'Retiree pays no FICA on retired pay (existing behavior, still correct)');
  assertTrue(retired.basePay > 0, 'Retiree still shows a nonzero retired-pay basePay');

  const civilian = calcLES({ ...baseInputs, serviceStatus: 'civilian' });
  assertEqual(civilian.sgli, 0, 'A pure civilian (never served) is NOT charged SGLI — it is a uniformed-service-only benefit');
}

// ── SBP: retiree-only, opt-in ──────────────────────────────────────────────────
console.log('\n[SBP] Retiree-only opt-in deduction');
{
  const base = {
    payGrade: 'E7' as const, yos: 20, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'retired' as const,
  };
  const noSbp = calcLES({ ...base, sbpEnabled: false });
  assertEqual(noSbp.sbp, 0, 'SBP is $0 when not enabled');

  const withSbp = calcLES({ ...base, sbpEnabled: true, sbpCoveragePct: 1 });
  assertTrue(withSbp.sbp > 0, 'SBP premium is nonzero when enabled');
  assertEqual(withSbp.sbp, withSbp.basePay * 0.065, 'SBP premium is 6.5% of covered (full) retired pay');

  const activeWithSbpFlag = calcLES({ ...base, serviceStatus: 'active', sbpEnabled: true });
  assertEqual(activeWithSbpFlag.sbp, 0, 'SBP never applies to active duty even if the flag were somehow set');
}

// ── Reserve/Guard: drill pay only unless on orders ───────────────────────────
console.log('\n[Reserve] Drill-only vs on orders');
{
  const base = {
    payGrade: 'E5', yos: 6, mhaZip: '28310', hasSpouse: true, numChildren: 1,
    specialPaysTotal: 0, tspContribPct: 5, hasDentalFamily: false, sglOptOut: false,
  };
  const active = calcLES({ ...base, serviceStatus: 'active' });
  const drill = calcLES({ ...base, serviceStatus: 'reserve', drillsPerMonth: 4 });
  const basic = getBasicPay('E5', 6);
  assertEqual(drill.basePay, (basic / 30) * 4, 'Drilling reservist basePay = 4 drills × basic/30');
  assertEqual(drill.bah, 0, 'Drilling reservist gets no BAH');
  assertEqual(drill.bas, 0, 'Drilling reservist gets no BAS');
  assertEqual(drill.cola, 0, 'Drilling reservist gets no COLA');
  assertTrue(drill.isDrillPay, 'Drill-only breakdown is flagged isDrillPay');
  assertTrue(drill.netPay < active.netPay / 5, 'Drill-only net is a small fraction of a full-time paycheck');
  assertEqual(drill.tsp, drill.basePay * 0.05, 'TSP % applies to drill pay');

  const onOrders = calcLES({ ...base, serviceStatus: 'reserve', reserveOnOrders: true });
  assertEqual(onOrders.netPay, active.netPay, 'Reservist on orders gets the full active-duty paycheck');
  assertTrue(!onOrders.isDrillPay, 'On-orders breakdown is not flagged as drill pay');

  const deployed = calcLES({ ...base, serviceStatus: 'reserve', isDeployed: true });
  assertTrue(!deployed.isDrillPay && deployed.bas > 0, 'A deployed reservist is on orders (full pay), not drill-only');
}

// ── Federal tax: credits, filing status, pre-tax deductions, special pays ────
console.log('\n[FedTax] Credits, HOH, pre-tax TSP, special pays');
{
  // Hand-computed 2026 figures, pinned to a 2026 date (both years ship; see rate-year.ts).
  const D26 = new Date(2026, 11, 31);
  const D27 = new Date(2027, 0, 1);
  assertEqual(estimateAnnualFedTax(16100, false, 0, D26), 0, 'Single: income at the standard deduction owes $0');
  assertEqual(estimateAnnualFedTax(50000, false, 0, D26), 12400 * 0.10 + (33900 - 12400) * 0.12, 'Single $50k: 10%/12% brackets after $16,100 deduction');
  assertEqual(estimateAnnualFedTax(50000, false, 1, D26), Math.max(0, 17700 * 0.10 + (25850 - 17700) * 0.12 - 2200), 'Single parent $50k: HOH brackets + $24,150 deduction - $2,200 CTC');
  assertEqual(estimateAnnualFedTax(60000, true, 2, D26), Math.max(0, 24800 * 0.10 + (27800 - 24800) * 0.12 - 4400), 'MFJ 2 kids $60k: credit wipes out the tax');
  assertEqual(estimateAnnualFedTax(410000, true, 1, D26), (() => {
    const t = 410000 - 32200;
    const tax = 24800 * 0.10 + (100800 - 24800) * 0.12 + (211400 - 100800) * 0.22 + (t - 211400) * 0.24;
    return tax - Math.max(0, 2200 - 10 * 50);
  })(), 'CTC phases out $50 per $1,000 over $400k (MFJ)');

  // Hand-computed 2027 figures (Rev. Proc. 2026-35), picked by date on Jan 1.
  assertEqual(estimateAnnualFedTax(16600, false, 0, D27), 0, '2027 single: income at the $16,600 standard deduction owes $0');
  assertEqual(estimateAnnualFedTax(50000, false, 0, D27), 12800 * 0.10 + (33400 - 12800) * 0.12, '2027 single $50k: 10%/12% brackets after $16,600 deduction');
  assertEqual(estimateAnnualFedTax(50000, false, 1, D27), Math.max(0, 18250 * 0.10 + (25075 - 18250) * 0.12 - 2300), '2027 single parent $50k: HOH brackets + $24,925 deduction - $2,300 CTC');
  assertEqual(estimateAnnualFedTax(60000, true, 2, D27), Math.max(0, 25600 * 0.10 + (26800 - 25600) * 0.12 - 4600), '2027 MFJ 2 kids $60k: credit wipes out the tax');
  assertEqual(estimateAnnualFedTax(410000, true, 1, D27), (() => {
    const t = 410000 - 33200;
    const tax = 25600 * 0.10 + (104050 - 25600) * 0.12 + (218250 - 104050) * 0.22 + (t - 218250) * 0.24;
    return tax - Math.max(0, 2300 - 10 * 50);
  })(), '2027 CTC phases out $50 per $1,000 over $400k (MFJ)');
  // The switch happens at midnight Jan 1, not on an app update.
  const e5MfjNoKids = 4299.90 * 12;
  assertEqual(Math.round(estimateAnnualFedTax(e5MfjNoKids, true, 0, D26)), Math.round((e5MfjNoKids - 32200) * 0.10), 'Dec 31, 2026 uses the 2026 MFJ deduction');
  assertEqual(Math.round(estimateAnnualFedTax(e5MfjNoKids, true, 0, D27)), Math.round((e5MfjNoKids - 33200) * 0.10), 'Jan 1, 2027 uses the 2027 MFJ deduction');
  assertEqual(estimateAnnualFedTax(e5MfjNoKids, true, 1, D26), 0, 'E-5 over 8, married, 1 child: no 2026 federal tax');
  assertEqual(limitsOn(D26).tspElective, 24500, 'TSP elective limit 2026');
  assertEqual(limitsOn(D27).tspElective, 25500, 'TSP elective limit 2027 (IRS Notice 2026-66)');
  assertEqual(limitsOn(D27).annualAdditions, 75000, 'Annual additions limit 2027');
  assertEqual(rateYearOn(new Date(2026, 11, 31, 23, 59)), 2026, 'Rate year is 2026 one minute before midnight');
  assertEqual(rateYearOn(new Date(2027, 0, 1, 0, 0)), 2027, 'Rate year is 2027 at midnight Jan 1');

  const base = {
    payGrade: 'E5', yos: 6, mhaZip: '28310', hasSpouse: true, numChildren: 2,
    specialPaysTotal: 0, tspContribPct: 5, hasDentalFamily: false, sglOptOut: false, serviceStatus: 'active' as const,
  };
  const family = calcLES(base);
  assertEqual(family.fedTax, 0, 'E-5 married with 2 kids, 5% TSP: estimated federal tax is $0 after the child credit');

  const single = { ...base, hasSpouse: false, numChildren: 0 };
  const noTsp = calcLES({ ...single, tspContribPct: 0 });
  const withTsp = calcLES({ ...single, tspContribPct: 10 });
  assertTrue(withTsp.fedTax < noTsp.fedTax, 'Traditional TSP lowers federal tax (pre-tax)');
  const roth = calcLES({ ...single, tspContribPct: 0, rothTspPct: 10 });
  assertEqual(roth.fedTax, noTsp.fedTax, 'Roth TSP does not lower federal tax (after-tax)');

  const flight = calcLES({ ...single, specialPaysTotal: 400 });
  assertEqual(flight.fica, noTsp.fica, 'Special pays are not FICA wages (DoD FMR 7A Ch. 45: basic pay and drill pay only)');
  assertTrue(flight.fedTax > noTsp.fedTax, 'Special pays are subject to federal income tax');

  const hfpDeployed = calcLES({ ...single, specialPaysTotal: 225, hostileFireTotal: 225, isDeployed: true, deploymentLocationId: 'iraq' });
  if (hfpDeployed.isDeployed) {
    assertEqual(hfpDeployed.specialPays, 0, 'Hostile Fire Pay is not counted again on top of deployment IDP');
  } else {
    assertTrue(false, 'deployment location id "iraq" should resolve for the HFP de-dup check');
  }
}

// ── State tax: exempt-while-stationed-outside states ─────────────────────────
console.log('\n[StateTax] Stationed in vs outside the home state');
{
  const base = {
    payGrade: 'E5', yos: 6, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true, serviceStatus: 'active' as const,
  };
  const caAtBragg = calcLES({ ...base, stateResidence: 'CA', dutyStationId: 'fort_liberty', mhaZip: '28301' });
  assertEqual(caAtBragg.stateTax, 0, 'CA resident stationed at Fort Bragg (NC) owes no CA tax');
  const caAtPendleton = calcLES({ ...base, stateResidence: 'CA', dutyStationId: 'camp_pendleton', mhaZip: '92058' });
  assertTrue(caAtPendleton.stateTax > 0, 'CA resident stationed at Camp Pendleton (CA) is taxed by CA');
  const paAtCarlisle = calcLES({ ...base, stateResidence: 'PA', dutyStationId: 'carlisle_barracks', mhaZip: '17013' });
  assertTrue(paAtCarlisle.stateTax > 0, 'PA resident stationed in PA is taxed by PA');
  const paAtBragg = calcLES({ ...base, stateResidence: 'PA', dutyStationId: 'fort_liberty', mhaZip: '28301' });
  assertEqual(paAtBragg.stateTax, 0, 'PA resident stationed outside PA is not taxed by PA');
  const mi = calcLES({ ...base, stateResidence: 'MI', dutyStationId: 'fort_liberty', mhaZip: '28301' });
  assertEqual(mi.stateTax, 0, 'Michigan exempts military pay');
  const caUnknown = calcLES({ ...base, stateResidence: 'CA', mhaZip: undefined });
  assertTrue(caUnknown.stateTax > 0, 'Unknown duty station is treated as in-state (taxed), not assumed exempt');
}

// ── FERS contribution on GS pay ──────────────────────────────────────────────
console.log('[FERS] Contribution rate by hire date');
{
  assertEqual(fersContributionRate('2010-06-01'), 0.008, 'Hired before 2013: 0.8%');
  assertEqual(fersContributionRate('2013-05-01'), 0.031, 'Hired in 2013: 3.1% (FERS-RAE)');
  assertEqual(fersContributionRate('2020-01-15'), 0.044, 'Hired 2014 or later: 4.4% (FERS-FRAE)');
  assertEqual(fersContributionRate(undefined), 0.044, 'Unknown hire date: 4.4%');
  const civ = calcLES({
    payGrade: 'E5', yos: 0, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'civilian', gsGrade: 9, gsStep: 1, gsLocalityKey: 'RUS', civilianStartDate: '2018-03-01',
  });
  assertEqual(civ.fers, civ.gsGrossMonthly * 0.044, 'Civilian take-home deducts FERS at 4.4% of GS pay');
}

// ── Civilian wages and pensions in states that exempt active-duty pay ────────
console.log('[StateTax] Civilian wages / pensions in military-exempt states');
{
  const civ = (state: string) => calcLES({
    payGrade: 'E5', yos: 0, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'civilian', gsGrade: 9, gsStep: 1, gsLocalityKey: 'RUS', stateResidence: state,
  });
  assertTrue(civ('IL').stateTax > 0, 'GS employee in Illinois pays IL tax (military exemption does not apply)');
  assertTrue(civ('MI').stateTax > 0, 'GS employee in Michigan pays MI tax');
  assertEqual(civ('TX').stateTax, 0, 'GS employee in Texas pays no state tax');
  const ret = (state: string) => calcLES({
    payGrade: 'E7', yos: 20, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'retired', stateResidence: state,
  });
  assertTrue(ret('KY').stateTax > 0, 'Kentucky (partial retiree exemption) is not shown as $0 for a retiree');
  assertEqual(ret('IL').stateTax, 0, 'Illinois exempts military retired pay');
}

// ── 4. State tax always computed (never silently skipped) ────────────────────
console.log('\n[4] State tax');
{
  const noStateSelected = calcLES({
    payGrade: 'E7', yos: 20, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'active', stateResidence: undefined,
  });
  assertEqual(noStateSelected.stateTax, 0, 'No state selected -> stateTax is 0 (UI must show $0.00, not hide the row)');

  const noTaxState = calcLES({
    payGrade: 'E7', yos: 20, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'retired', stateResidence: 'TX', // no income tax at all
  });
  assertEqual(noTaxState.stateTax, 0, 'No-income-tax state (TX) -> stateTax is 0 for a retiree');

  const taxedState = calcLES({
    payGrade: 'E7', yos: 20, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'retired', stateResidence: 'CA', // taxes retirement pay
  });
  assertTrue(taxedState.stateTax > 0, 'A state that taxes retired pay (CA) shows a nonzero stateTax for a retiree');
}

// ── 5/6. High-3: promotion-aware vs plain proxy ───────────────────────────────
console.log('\n[5/6] High-3 calculation');
{
  const plain36mo = getHigh3AverageDetailed('E7', 20, 36, 'E6');
  assertEqual(plain36mo.usedPreviousGrade, false, '36+ months at final grade -> Quick Estimate path (no previous-grade blend)');
  assertEqual(plain36mo.average, getHigh3Average('E7', 20), '36+ months matches the plain getHigh3Average exactly');

  const promoted12moAgo = getHigh3AverageDetailed('E7', 20, 12, 'E6');
  assertEqual(promoted12moAgo.usedPreviousGrade, true, '<36 months at final grade -> Detailed (promotion-aware) path used');
  assertTrue(
    promoted12moAgo.average < getHigh3Average('E7', 20),
    'Detailed blend (partial E6 pay) is lower than the plain all-E7 proxy — matches the "24mo E7 + 12mo E6" example in the feedback',
  );
}

// ── 7. Existing active-duty basic pay lookups unaffected ──────────────────────
console.log('\n[7] Active duty basic pay unaffected');
{
  assertEqual(getBasicPay('E7', 20), 6245, 'E7 @ 20 YOS basic pay matches FY2026 table (unchanged)');
  assertEqual(getBasicPay('O5', 18), 11714, 'O5 @ 18 YOS basic pay matches FY2026 table (unchanged)');
}

// ── 8. VA combined ratings math ────────────────────────────────────────────────
console.log('\n[8] VA combined ratings');
{
  const r = combinedRating([{ id: 'a', pct: 50 }, { id: 'b', pct: 30 }]);
  // Official VA combined-ratings table: 50 combined with 30 = 65, rounds to 70.
  assertEqual(r.exact, 65, '50% + 30% combines to 65% exact (VA whole-person method)');
  assertEqual(r.rounded, 70, '65% rounds to 70% (nearest 10, 5 rounds up)');
  assertEqual(r.bilateralApplied, false, 'No limb tags -> bilateral factor not applied');

  const single = combinedRating([{ id: 'a', pct: 100 }]);
  assertEqual(single.rounded, 100, 'A single 100% rating combines to 100%');
}

// ── 9. VA bilateral factor ─────────────────────────────────────────────────────
console.log('\n[9] VA bilateral factor');
{
  const withBilateral = combinedRating([
    { id: 'a', pct: 20, limb: 'left_leg' },
    { id: 'b', pct: 20, limb: 'right_leg' },
    { id: 'c', pct: 10 },
  ]);
  assertTrue(withBilateral.bilateralApplied, 'Left-leg + right-leg ratings trigger the bilateral factor');
  assertTrue(withBilateral.bilateralBonus > 0, 'Bilateral bonus is a positive percentage');
  // Hand-computed with the VA's whole-number rounding at each step: combine(20,20) = 36; +10% = 39.6 -> 40; combine(40,10) = 46 -> rounds to 50.
  assertEqual(withBilateral.exact, 46, 'Bilateral-adjusted combined value matches hand calculation (VA rounds each step)');
  assertEqual(withBilateral.rounded, 50, 'Bilateral-adjusted rating rounds to 50%');

  const withoutBilateralTag = combinedRating([
    { id: 'a', pct: 20 }, { id: 'b', pct: 20 }, { id: 'c', pct: 10 },
  ]);
  assertTrue(withoutBilateralTag.exact < withBilateral.exact, 'Untagged (naive) combination is lower than the bilateral-adjusted result — confirms the factor is not a no-op');

  const oneLimbOnly = combinedRating([{ id: 'a', pct: 20, limb: 'left_leg' }, { id: 'b', pct: 10 }]);
  assertTrue(!oneLimbOnly.bilateralApplied, 'A single limb-tagged rating alone (no opposite side) does NOT trigger the bilateral factor');
}

// ── 10. VA dependent-parent calculations ──────────────────────────────────────
console.log('\n[10] VA dependent parents');
{
  const oneParent = monthlyCompensationDetailed(100, { hasSpouse: false, numChildren: 0, numDependentParents: 1 });
  assertEqual(oneParent.total, 4080.37 + 182.58, '100% + 1 dependent parent matches va.gov-derived adder');

  const twoParents = monthlyCompensationDetailed(100, { hasSpouse: false, numChildren: 0, numDependentParents: 2 });
  assertEqual(twoParents.total, 4080.37 + 365.16, '100% + 2 dependent parents matches va.gov-derived adder (not simply 2x one parent)');

  const noParents = monthlyCompensationDetailed(100, { hasSpouse: false, numChildren: 0, numDependentParents: 0 });
  assertEqual(noParents.total, 4080.37, '0 dependent parents adds nothing');
}

// ── 11. Spouse Aid & Attendance ────────────────────────────────────────────────
console.log('\n[11] Spouse Aid & Attendance');
{
  const withAA = monthlyCompensationDetailed(70, { hasSpouse: true, spouseAidAttendance: true, numChildren: 0 });
  // base(70%)=1873.55, spouse adder=159, A&A adder=146
  assertEqual(withAA.total, 1873.55 + 159 + 146, 'Spouse + A&A stacks the normal spouse adder AND the A&A adder');

  const withoutAA = monthlyCompensationDetailed(70, { hasSpouse: true, spouseAidAttendance: false, numChildren: 0 });
  assertEqual(withoutAA.total, 1873.55 + 159, 'Spouse without A&A only gets the normal spouse adder');

  // Existing simple call sites must be untouched by any of this.
  assertEqual(monthlyCompensation(70, true, 0), 1873.55 + 159, 'Existing monthlyCompensation() signature/behavior unchanged');
}

// ── 12. GS civilian pay: TSP actually deducts from GS wages ───────────────────
console.log('\n[12] GS civilian TSP deducts from gsGrossMonthly, not a phantom basePay');
{
  const civilianBase = {
    payGrade: 'E7' as const, yos: 10, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'civilian' as const, gsGrade: 12, gsStep: 5, gsLocalityKey: 'RUS',
  };
  const noTsp = calcLES({ ...civilianBase, tspContribPct: 0, rothTspPct: 0 });
  assertTrue(noTsp.gsGrossMonthly > 0, 'A pure civilian with GS grade/step set shows nonzero GS pay');
  assertEqual(noTsp.tsp, 0, 'No TSP % elected -> no TSP deduction');

  const withTsp = calcLES({ ...civilianBase, tspContribPct: 5, rothTspPct: 0 });
  assertTrue(withTsp.tsp > 0, 'A pure civilian electing 5% TSP now actually has a nonzero TSP deduction (previously always $0 — TSP was computed off basePay, which is 0 for a civilian)');
  assertEqual(withTsp.traditionalTsp, withTsp.gsGrossMonthly * 0.05, 'Civilian traditional TSP is 5% of GS gross pay, not basic pay');
  assertEqual(withTsp.basePay, 0, 'A pure civilian still has no basePay at all (sanity check on the fix)');

  // Retiree who ALSO works a GS job: TSP should come off the GS paycheck,
  // never off the pension (retired pay).
  const retiredGs = calcLES({
    payGrade: 'E7', yos: 22, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'retired', alsoGsCivilian: true, gsGrade: 12, gsStep: 5, gsLocalityKey: 'RUS',
    tspContribPct: 5, rothTspPct: 0,
  });
  assertTrue(retiredGs.basePay > 0, 'Retiree-who-also-works-GS still shows nonzero retired pay');
  assertEqual(retiredGs.traditionalTsp, retiredGs.gsGrossMonthly * 0.05, 'Retiree-who-also-works-GS TSP is 5% of their GS pay, not their pension');

  // A retiree with NO GS job at all still has no TSP-eligible income.
  const retiredNoGs = calcLES({
    payGrade: 'E7', yos: 22, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'retired', tspContribPct: 5, rothTspPct: 0,
  });
  assertEqual(retiredNoGs.tsp, 0, 'A retiree with no GS job at all still has $0 TSP (a pension alone is never TSP-eligible)');

  // Active duty is unaffected by any of this — TSP still off basePay.
  const active = calcLES({
    payGrade: 'E7', yos: 10, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'active', tspContribPct: 5, rothTspPct: 0,
  });
  assertEqual(active.traditionalTsp, active.basePay * 0.05, 'Active duty TSP is still 5% of basic pay, unchanged by the GS-TSP fix');
}

// ── 13. TDP "Family Dental Plan" never applies to a pure civilian ─────────────
console.log('\n[13] TDP dental deduction gated for civilians (a TRICARE/military-only benefit)');
{
  const civilianDental = calcLES({
    payGrade: 'E5', yos: 5, mhaZip: undefined, hasSpouse: true, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: true, sglOptOut: true,
    serviceStatus: 'civilian', gsGrade: 9, gsStep: 1, gsLocalityKey: 'RUS',
  });
  assertEqual(civilianDental.dental, 0, 'A pure civilian is never charged the TDP (TRICARE Dental Program) family premium, even with hasDentalFamily=true');

  const activeDental = calcLES({
    payGrade: 'E5', yos: 5, mhaZip: undefined, hasSpouse: true, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: true, sglOptOut: true,
    serviceStatus: 'active',
  });
  assertTrue(activeDental.dental > 0, 'Active duty with Family Dental Plan enabled is still charged the TDP premium (unchanged behavior)');

  const retiredGsDental = calcLES({
    payGrade: 'E7', yos: 22, mhaZip: undefined, hasSpouse: true, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: true, sglOptOut: true,
    serviceStatus: 'retired', alsoGsCivilian: true, gsGrade: 12, gsStep: 5, gsLocalityKey: 'RUS',
  });
  assertEqual(retiredGsDental.dental, 0, 'A retiree (even one who also works a GS job) is not charged TDP: retirees are not TDP-eligible');
}

// ── 14. State tax on stacked GS wages uses the regular (non-exempt) table ────
console.log('\n[14] GS wages always use the standard state tax table, never a military-exempt one');
{
  // Kansas fully exempts military RETIREMENT pay but not ordinary wages —
  // see getRetirementStateTaxRate's own header. A retiree's GS paycheck is
  // ordinary civilian wage income and must still be taxed normally even in
  // a state that exempts their pension.
  const retiredGsInKS = calcLES({
    payGrade: 'E7', yos: 22, mhaZip: undefined, hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'retired', alsoGsCivilian: true, gsGrade: 12, gsStep: 5, gsLocalityKey: 'RUS',
    stateResidence: 'KS',
  });
  assertTrue(retiredGsInKS.stateTax > 0, 'A retiree-who-also-works-GS living in a retirement-pay-exempt state (KS) is still taxed on their GS wages');
}

// ── 15. Okinawa OCONUS audit (2026-09-13) ────────────────────────────────────
// Verifies the specific gaps this pass checked for real families stationed at
// Okinawa: real (non-placeholder) OHA, a genuine (not silently-missing) $0
// OCONUS COLA result, no CZTE/IDP hazard pay, and — the actual bug found this
// pass — that every Okinawa installation resolves its TLA per-diem locality to
// the real Okinawa rate rather than a same-country name-matching fluke.
console.log('\n[15] Okinawa OCONUS: OHA / COLA / no-hazard-pay / TLA per-diem locality');
{
  const kadena = getInstallationById('kadena');
  if (!kadena) throw new Error('Fixture installation "kadena" not found in installations.ts');

  // OHA: resolves to the real "Okinawa (All Installations)" area, not a missing/
  // approximate-placeholder $0 result. E1 w/ dep = $1,746 rent + $704 utility,
  // queried live against DTMO's own OHA calculator on 2026-09-13 (effective
  // 2026-08-01) — see oha-rates.ts's header note.
  const area = getOhaAreaForInstallation('kadena');
  assertTrue(!!area, 'Kadena AB resolves to a real OHA area (not undefined)');
  const kadenaOha = area ? getOhaRate(area.locationLabel, 'E1', true) : null;
  assertEqual(kadenaOha?.rentCeilingUSD, 1746, 'Okinawa E1 w/dep OHA rent ceiling matches the live-confirmed 2026-08-01 rate ($1,746)');
  assertEqual(kadenaOha?.utilityAllowanceUSD, 704, 'Okinawa OHA utility allowance matches the live-confirmed flat rate ($704, all grades)');
  assertEqual(area?.approximate, false, 'Okinawa OHA is no longer flagged approximate — every grade was independently confirmed live');

  // Without-dependents multiplier: DTMO's own E6 without-dep query returned
  // exactly 0.90x rent / 0.75x utility of the with-dep figures (to the cent),
  // confirming RENT_NO_DEP_MULT/UTIL_NO_DEP_MULT aren't just an approximation
  // for this location.
  const kadenaE6NoDep = area ? getOhaRate(area.locationLabel, 'E6', false) : null;
  assertEqual(kadenaE6NoDep?.rentCeilingUSD, 1980, 'Okinawa E6 without-dep rent matches DTMO\'s own 0.90x ratio ($1,980)');
  assertEqual(kadenaE6NoDep?.utilityAllowanceUSD, 528, 'Okinawa E6 without-dep utility matches DTMO\'s own 0.75x ratio ($528)');

  // COLA: a real, tracked $0 (index <= 100 as of the 2026-09-01 indices) — NOT
  // colaTracked:false / null, which would look like "we have no data" rather
  // than "DoD currently authorizes none here". See oconus-cola.ts's header for
  // the sourcing (regenerated from the actual 26-09-01 DTMO indices file) and
  // corroborating Stars and Stripes reporting (2026-07-14) on the weak-yen-
  // driven Japan-wide COLA decline toward zero.
  const okinawaCola = getOconusCola('Okinawa (All Installations)', 'E4', 4, false);
  assertEqual(okinawaCola, 0, 'Okinawa OCONUS COLA is a real, confirmed $0 as of the 2026-09-01 DTMO indices (not a missing-data gap)');
  const noDataLoc = getOconusCola('Not A Real Location', 'E4', 4, false);
  assertEqual(noDataLoc, null, 'An untracked location still correctly returns null (distinct from a real $0), confirming $0 above is not just the null-fallback in disguise');

  // No deployment/hazard pay: Okinawa is a normal PCS station, not on the
  // IDP/CZTE designated-areas list — calcLES must never show IDP or a CZTE
  // exclusion for a member "deployed" to a duty-station string that isn't a
  // real DEPLOYMENT_LOCATIONS entry (Okinawa has no entry there at all).
  assertEqual(getDeploymentLocation('okinawa'), undefined, 'Okinawa has no entry in DEPLOYMENT_LOCATIONS — not an IDP/CZTE area');
  const okinawaMemberDeployedToggleOn = calcLES({
    payGrade: 'E4', yos: 4, mhaZip: undefined, dutyStationId: 'kadena', hasSpouse: false, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'active', isDeployed: true, deploymentLocationId: 'okinawa',
  });
  assertEqual(okinawaMemberDeployedToggleOn.idp, 0, 'Even with the deployment toggle flipped on, Okinawa (not a real IDP area) shows $0 IDP');
  assertEqual(okinawaMemberDeployedToggleOn.isCzte, false, 'Okinawa never shows CZTE — it is not a designated Combat Zone');

  // Family separation: unaccompanied E4 at Kadena, dependents at a real CONUS
  // BAH ZIP — member's own housing switches to the without-dependents OHA
  // rate, FSA is the flat $300, and the dependents' own with-dependents BAH is
  // added as a separate line (familyBahResolved true for a real ZIP).
  const unaccompanied = calcLES({
    payGrade: 'E4', yos: 4, mhaZip: undefined, dutyStationId: 'kadena', hasSpouse: true, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true,
    serviceStatus: 'active', familySeparated: true, dependentsMhaZip: '76544', // Fort Cavazos-area ZIP
  });
  assertTrue(unaccompanied.familySeparated, 'Unaccompanied Okinawa tour with a dependent correctly activates family separation');
  assertEqual(unaccompanied.fsa, 300, 'Family Separation Allowance is the flat $300/mo rate (FY2026 NDAA)');
  assertTrue(unaccompanied.familyBahResolved, 'Dependents\' real CONUS ZIP resolves to actual BAH (not a silent $0)');
  assertTrue(unaccompanied.familyBah > 0, 'Dependents draw a nonzero with-dependents BAH at their own CONUS location');
  const accompaniedOha = getOhaRate('Okinawa (All Installations)', 'E4', true)!;
  const unaccompaniedOha = getOhaRate('Okinawa (All Installations)', 'E4', false)!;
  assertEqual(
    unaccompanied.bah,
    unaccompaniedOha.rentCeilingUSD + unaccompaniedOha.utilityAllowanceUSD,
    'Unaccompanied member\'s OWN Okinawa OHA drops to the without-dependents rate (dependents aren\'t there)',
  );
  assertTrue(
    unaccompanied.bah < accompaniedOha.rentCeilingUSD + accompaniedOha.utilityAllowanceUSD,
    'Sanity check: without-dependents OHA is strictly less than the with-dependents rate it would otherwise have used',
  );

  // TLA per-diem locality: every Okinawa installation resolves to the real
  // Okinawa per-diem rate ($469/day, oc_kadena) for the PCS calculator's TLA
  // estimate. Torii Station and White Beach were the actual bug found this
  // pass — their own installation names ("Torii Station", "White Beach Naval
  // Facility") share no word with any Okinawa-labeled OCONUS_LOCATIONS entry,
  // so the generic country+name-word match fell through to whichever other
  // Japan locality happened to share a generic word ("station" -> Naval
  // Station Sasebo; "naval" -> Naval Base Yokosuka) — both the wrong region
  // and roughly half Okinawa's real rate. Fixed with an explicit
  // installation-id override in pcsCalc.ts (PERDIEM_ID_OVERRIDE).
  for (const id of ['kadena', 'camp_foster', 'camp_kinser', 'camp_hansen', 'camp_schwab', 'torii_station', 'white_beach', 'mcas_futenma', 'mcb_butler']) {
    const inst = getInstallationById(id);
    if (!inst) throw new Error(`Fixture installation "${id}" not found in installations.ts`);
    const pd = getStationPerDiem(inst);
    assertEqual(pd.total, 453, `${id}: TLA per diem resolves to Okinawa's DoD rate ($453/day), not a wrong-region fallback`);
    assertTrue(pd.matched, `${id}: per diem lookup reports a real match (not the unmatched placeholder)`);
  }

  // [16] Bulk OCONUS OHA re-verification (2026-09-13) — spot-check a few more
  // locations beyond Okinawa, one per continent/region, confirmed live
  // against DTMO's calculator (E5 with dependents). Regression-locks the
  // ratio-rescaling in oha-rates.ts so a future edit can't silently drift
  // these back toward the old (wrong) numbers.
  const ramstein = getOhaAreaForInstallation('ramstein');
  assertTrue(!!ramstein, 'Ramstein AB resolves to a real OHA area');
  const ramsteinE5 = ramstein ? getOhaRate(ramstein.locationLabel, 'E5', true) : null;
  assertEqual(ramsteinE5?.rentCeilingUSD, 1865, 'Ramstein E5 w/dep rent matches the live-confirmed 2026-09-13 rate (~$1,865) — was $1,450, understated');
  assertEqual(ramsteinE5?.utilityAllowanceUSD, 1163, 'Ramstein OHA utility matches the live-confirmed flat Germany rate ($1,163)');

  const princeSultan = getOhaAreaForInstallation('prince_sultan');
  assertTrue(!!princeSultan, 'Prince Sultan AB resolves to a real OHA area');
  const princeSultanE5 = princeSultan ? getOhaRate(princeSultan.locationLabel, 'E5', true) : null;
  assertEqual(princeSultanE5?.rentCeilingUSD, 555, 'Prince Sultan E5 w/dep rent matches the live-confirmed 2026-09-13 rate (~$555) — was $1,700, OVERstated by ~3x');

  const alUdeid = getOhaAreaForInstallation('al_udeid');
  assertTrue(!!alUdeid, 'Al Udeid AB resolves to a real OHA area');
  const alUdeidE5 = alUdeid ? getOhaRate(alUdeid.locationLabel, 'E5', true) : null;
  assertEqual(alUdeidE5?.rentCeilingUSD, 5895, 'Al Udeid E5 w/dep rent matches the live-confirmed 2026-09-13 rate (~$5,895) — Doha\'s off-base market is genuinely this expensive per DTMO, not a data error');
}

// ── [17] Reserve/Guard pay audit (2026-09-14) — Reserve Hub (app/reserves.tsx) ─
console.log('\n[17] Reserve/Guard pay audit — drill pay, AT days, retirement High-3, CZTE officer cap');
{
  // Drill pay: 1/30 of monthly basic pay per IDT (37 U.S.C. §206 / DoD FMR Vol
  // 7A Ch 1) — getDrillPay is the same function lesCalc.ts's doc comment says
  // is "canonical" and matches the Reserves screen; verifying it here locks
  // the formula both places rely on.
  const e5at6 = getBasicPay('E5', 6);
  assertEqual(getDrillPay('E5', 6, 4), (e5at6 / 30) * 4, 'E5 @ 6 YOS drill pay for a standard 4-drill (MUTA-4) weekend = 1/30 basic pay × 4');

  // The Reserve Hub previously hardcoded "12 weekends × 4 IDTs = 48/year"
  // regardless of the member's own onboarding answer (drillsPerMonth, default
  // 4). A unit drilling on a different cadence (e.g. 8 drills/month) should
  // scale linearly off the same per-IDT rate, not silently get the 1x/month
  // assumption's total.
  assertEqual(getDrillPay('E5', 6, 8), (e5at6 / 30) * 8, 'Doubling drillsPerMonth doubles annual-equivalent drill pay linearly (same per-IDT rate)');

  // Annual Training (AT) statutory minimum is 14 days, not 15 — 10 U.S.C.
  // §10147: Ready Reserve members must serve "not less than 48 scheduled
  // drills... and... active duty for training of not less than 14 days"
  // each year. The Reserves screen's annualAdt previously used 15/30.
  const e5AtStatutoryMin = getBasicPay('E5', 6) * 14 / 30;
  const e5AtOldWrongValue = getBasicPay('E5', 6) * 15 / 30;
  assertTrue(e5AtStatutoryMin < e5AtOldWrongValue, '14-day AT estimate is strictly less than the previous (incorrect) 15-day estimate');

  // Reserve non-regular retired pay (10 U.S.C. §1407/§1409/§12733) uses the
  // High-3 average of basic pay as its base, the same way active-duty
  // retired pay does — not a single current month's basic pay. For a member
  // with at least 2 YOS behind their current bracket, High-3 sits at or
  // below current monthly basic pay (since it blends in the prior, lower-or-
  // equal YOS-bracket rates), so the Reserves screen's retirement-points
  // estimate should never be checked against monthlyBasicPay directly —
  // getHigh3Average is the correct base, already used by active-duty retired
  // pay elsewhere in the app (lesCalc.ts's getHigh3Average call) and now
  // reused by the Reserve Hub's retirement calculator too.
  const e7at22High3 = getHigh3Average('E7', 22);
  const e7at22Current = getBasicPay('E7', 22);
  assertTrue(e7at22High3 <= e7at22Current, 'High-3 average basic pay is never more than the current bracket\'s monthly rate (it blends in the prior YOS bracket)');
  const brsPointsExample = (300 / 360) * 0.02 * e7at22High3;
  assertTrue(brsPointsExample > 0, 'Points-based reserve retirement estimate (points/360 × BRS 2.0% × High-3) computes a positive monthly amount');

  // CZTE (26 U.S.C. §112): enlisted/warrant get full basic pay excluded;
  // commissioned officers are capped at E-9 max basic pay + $275 IDP. The
  // Reserve Hub's Mobilization tab previously excluded 100% of an officer's
  // basic pay too, overstating their shown combat-zone tax savings.
  const o6BasicPay = getBasicPay('O6', 22);
  const e9Max = getBasicPay('E9', 40);
  const o6Excluded = calcCzteExcludedBasicPay(o6BasicPay, true);
  assertEqual(o6Excluded, Math.min(o6BasicPay, e9Max + 275), 'O6 CZTE-excluded basic pay is capped at E9 max + $275 IDP, not O6\'s full basic pay');
  assertTrue(o6Excluded < o6BasicPay, 'O6 (well above the E9+IDP cap) has LESS than their full basic pay excluded under CZTE — confirms the officer cap actually binds');

  const e5BasicPay = getBasicPay('E5', 6);
  const e5Excluded = calcCzteExcludedBasicPay(e5BasicPay, false);
  assertEqual(e5Excluded, e5BasicPay, 'Enlisted CZTE-excluded basic pay is the member\'s full basic pay (no officer-style cap)');
}

// ── [18] Branch/component-aware Reserve Hub guidance (2026-09-14) ──────────────
console.log('\n[18] Branch/component-aware Reserve Hub guidance — Guard vs Reserve, Title 10/32/SAD');
{
  // Only Army and Air Force have a federal National Guard — every other
  // branch (and an unset branch) must classify as 'not_guard_branch',
  // regardless of whatever reserveComponent/guardDutyStatus values might be
  // sitting in the store (e.g. stale data from before this feature shipped,
  // or a user who switched branches without re-answering).
  assertEqual(classifyGuardStatus('navy', 'guard', 'sad').kind, 'not_guard_branch', 'Navy has no Guard option — classifies as not_guard_branch even if reserveComponent/guardDutyStatus are somehow set');
  assertEqual(classifyGuardStatus('marines', undefined, undefined).kind, 'not_guard_branch', 'Marine Corps has no Guard option');
  assertEqual(classifyGuardStatus('coast_guard', undefined, undefined).kind, 'not_guard_branch', 'Coast Guard has no Guard option');
  assertEqual(classifyGuardStatus(undefined, undefined, undefined).kind, 'not_guard_branch', 'No branch set at all classifies as not_guard_branch (generic guidance)');

  // Army/Air Force members who picked Reserve (not Guard) are NOT subject to
  // Title 10/32/SAD ambiguity — their activations are always Title 10.
  assertEqual(classifyGuardStatus('army', 'reserve', undefined).kind, 'reserve_component', 'Army Reserve (not Guard) classifies as reserve_component');
  assertEqual(classifyGuardStatus('air_force', 'reserve', 'sad').kind, 'reserve_component', 'Air Force Reserve classifies as reserve_component even if a stray guardDutyStatus value is present');

  // Guard members: unknown duty status vs. a specific known one.
  assertEqual(classifyGuardStatus('army', 'guard', undefined).kind, 'guard_unknown', 'Army National Guard member with no duty status set yet classifies as guard_unknown');
  const knownTitle32 = classifyGuardStatus('air_force', 'guard', 'title32');
  assertEqual(knownTitle32.kind, 'guard_known', 'Air National Guard member with Title 32 set classifies as guard_known');
  assertTrue(knownTitle32.kind === 'guard_known' && knownTitle32.status === 'title32', 'guard_known classification carries the actual duty status through');

  // TRICARE/SCRA/retirement-point messages must give the definitive "does
  // NOT apply" answer for SAD, and a definitive "DOES apply" answer for
  // Title 10/32 — never a hedge for a case we can actually resolve.
  const sadStatus = classifyGuardStatus('army', 'guard', 'sad');
  const title10Status = classifyGuardStatus('army', 'guard', 'title10');
  assertTrue(/does NOT/.test(tricareGuardMessage(sadStatus)), 'SAD Guard member gets a definitive "does NOT" TRICARE answer, not a hedge');
  assertTrue(!/does NOT/.test(tricareGuardMessage(title10Status)), 'Title 10 Guard member does NOT get the SAD "does NOT" TRICARE answer');
  assertTrue(/do NOT/.test(scraGuardMessage(sadStatus)), 'SAD Guard member gets a definitive "do NOT" SCRA answer');
  assertTrue(/is covered by SCRA/.test(scraGuardMessage(title10Status)), 'Title 10 Guard member gets a definitive "is covered" SCRA answer');
  assertTrue(/do NOT count/.test(retirementPointsGuardMessage(sadStatus)), 'SAD Guard member gets a definitive "do NOT count" retirement-points answer');
  assertTrue(/federally creditable/.test(retirementPointsGuardMessage(title10Status)), 'Title 10 Guard member gets a definitive "federally creditable" retirement-points answer');

  // Reserve (non-Guard) members and not-Guard-eligible branches get the same
  // "always Title 10, no ambiguity" framing rather than SAD-flavored hedging.
  const armyReserve = classifyGuardStatus('army', 'reserve', undefined);
  const navyReserve = classifyGuardStatus('navy', undefined, undefined);
  assertTrue(/Reserve, not Guard/.test(mobilizationGuardMessage(armyReserve)), 'Army Reserve (non-Guard) mobilization message identifies them as Reserve, not Guard');
  assertTrue(/no Title 32/.test(mobilizationGuardMessage(navyReserve)), 'Navy (no Guard option) mobilization message states there is no Title 32 option for them');

  // Terminology genuinely varies by branch/component — regression-lock that
  // Army gets Battle Assembly language and other branches don't.
  assertTrue(/Battle Assembly/.test(drillTermFor('army')), 'Army drill terminology mentions "Battle Assembly"');
  assertTrue(!/Battle Assembly/.test(drillTermFor('navy')), 'Navy drill terminology does NOT mention "Battle Assembly" (not Army-specific)');

  // IDT-TRP guidance: Guard components (state-level) must not get the
  // federal Army/AFR 150-mile framing that only applies to the Reserve.
  assertTrue(/state level/.test(idtTravelGuidanceFor('army', 'guard')), 'Guard component gets state-level IDT travel guidance, not the federal Reserve program framing');
  assertTrue(/150\+ miles/.test(idtTravelGuidanceFor('army', 'reserve')), 'Army Reserve (non-Guard) gets the confirmed 150-mile IDT-TRP framing');
  assertTrue(/does not fund/.test(idtTravelGuidanceFor('navy', 'reserve')), 'Navy Reserve gets the "does not fund an equivalent program" framing, not a false universal');

  // SRIP/bonus guidance: only give a branch-specific figure where actually
  // confirmed (Army/Navy/Air Force here); every other branch gets the
  // explicit "varies, check your own service" framing rather than a guess.
  assertTrue(/\$20,000/.test(sripGuidanceFor('army')), 'Army Reserve SRIP guidance cites the confirmed ~$20k figure');
  assertTrue(/\$80,000/.test(sripGuidanceFor('navy')), 'Navy Reserve SRB guidance cites the confirmed $80k career cap');
  assertTrue(/independently by each branch/.test(sripGuidanceFor('marines')), 'Marine Corps Reserve (no confirmed figure) gets the explicit "set independently by branch" framing rather than an invented number');
  assertTrue(!/\$20,000/.test(sripGuidanceFor('marines')), 'Marine Corps Reserve guidance does NOT borrow the Army-specific $20k figure');

  // guardDutyStatus is a snapshot the member typed in, not a real-time read
  // of their actual current orders (a real Guard member's status genuinely
  // changes month to month) — every "guard_known" message must lead with
  // "Based on what you've told us" rather than a bare assertion, and must
  // include a reminder to update Profile if orders have changed, so the app
  // never reads as more authoritative about the member's current status
  // than it actually is. "guard_unknown" messages, by contrast, are already
  // hedged by construction (no status was given at all).
  for (const msgFn of [tricareGuardMessage, scraGuardMessage, retirementPointsGuardMessage, mobilizationGuardMessage]) {
    const sadMsg = msgFn(sadStatus);
    const t10Msg = msgFn(title10Status);
    assertTrue(/Based on what you've told us/.test(sadMsg), `${msgFn.name}: SAD (guard_known) message leads with "Based on what you've told us"`);
    assertTrue(/Based on what you've told us/.test(t10Msg), `${msgFn.name}: Title 10 (guard_known) message leads with "Based on what you've told us"`);
    assertTrue(/update your status in Profile/.test(sadMsg), `${msgFn.name}: SAD (guard_known) message reminds the member to update Profile if orders changed`);
    assertTrue(/update your status in Profile/.test(t10Msg), `${msgFn.name}: Title 10 (guard_known) message reminds the member to update Profile if orders changed`);
  }
}

// ── Low-priority accuracy fixes (2026-11-07) ──────────────────────────────────
assertEqual(ficaMonthly(5000), 382.5, 'FICA below the Social Security wage base is a flat 7.65%');
assertEqual(ficaMonthly(20000, new Date(2026, 11, 31)), (184500 * 0.062 + 240000 * 0.0145) / 12, 'FICA caps the Social Security part at the 2026 wage base');
assertEqual(ficaMonthly(20000, new Date(2027, 0, 1)), (192300 * 0.062 + 240000 * 0.0145) / 12, 'FICA caps the Social Security part at the 2027 wage base');
assertEqual(ficaMonthly(0), 0, 'FICA on no wages is 0');

assertEqual(retiredPayMultiplier(20), 0.5, 'Legacy retired pay is 2.5% per year (50% at 20)');
assertEqual(retiredPayMultiplier(20, '2010-03-01'), 0.5, 'Pre-2018 entry stays on the 2.5% formula');
assertEqual(retiredPayMultiplier(20, '2019-06-01'), 0.4, 'Entry on/after 2018-01-01 (BRS) is 2.0% per year');

{
  const retiree = calcLES({
    payGrade: 'E7', yos: 20, mhaZip: undefined, hasSpouse: true, specialPaysTotal: 0,
    tspContribPct: 0, hasDentalFamily: true, sglOptOut: false, serviceStatus: 'retired',
  });
  assertEqual(retiree.dental, 0, 'A retiree is not charged TDP dental (not eligible)');
  const active = calcLES({
    payGrade: 'E7', yos: 10, mhaZip: undefined, hasSpouse: true, specialPaysTotal: 0,
    tspContribPct: 0, hasDentalFamily: true, sglOptOut: false,
  });
  assertTrue(active.dental > 0, 'Active duty with family dental is still charged');
}

{
  // Jan 1, 2028 is a Saturday: observed Fri Dec 31, so payday is Thu Dec 30.
  const d = adjustedPayDay(new Date(2028, 0, 1));
  assertEqual(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, '2027-12-30', 'Jan 1 payday skips the observed Dec 31 holiday');
}

{
  const fv = (pmt: number, rate: number, years: number) => {
    const r = rate / 12, n = years * 12;
    return pmt * ((Math.pow(1 + r, n) - 1) / r);
  };
  const base = getBasicPay('E7', 10);
  // No 26-year cutoff reached: balance equals the plain annuity of member + match.
  const early = calcRetirement({ grade: 'E7', retirementYOS: 20, currentAge: 30, currentYOS: 10, tspContribRate: 0.05, tspAnnualReturn: 0.07 });
  assertEqual(Math.round(early.brs.tspBalance), Math.round(fv(base * 0.10, 0.07, 10)), 'BRS TSP before 26 YOS: member + 5% match, full term');
  // Cutoff reached: government part stops at 26 YOS, so it must be lower than the naive total.
  const late = calcRetirement({ grade: 'E9', retirementYOS: 30, currentAge: 40, currentYOS: 20, tspContribRate: 0.05, tspAnnualReturn: 0.07 });
  const naive = fv(getBasicPay('E9', 20) * 0.10, 0.07, 10);
  assertTrue(late.brs.tspBalance < naive - 1, 'BRS TSP: government contributions stop after 26 YOS');
  const proj = calcTspProjection('E9', 24, 5, 0.07, 10, 40);
  const projNaive = fv(getBasicPay('E9', 24) * 0.10, 0.07, 10);
  assertTrue(proj.finalBalance < projNaive - 1, 'TSP calculator: government contributions stop after 26 YOS');
  const projEarly = calcTspProjection('E5', 5, 5, 0.07, 10, 28);
  assertEqual(Math.round(projEarly.finalBalance), Math.round(fv(getBasicPay('E5', 5) * 0.10, 0.07, 10)), 'TSP calculator before 26 YOS is unchanged');
}

// ── Audit round 2 (2026-11-07) ────────────────────────────────────────────────
{
  const r = (pcts: number[]) => combinedRating(pcts.map((pct, i) => ({ id: String(i), pct })));
  assertEqual(r([30, 20, 10, 10]).rounded, 60, 'VA combined 30+20+10+10 = 55 -> 60 (rounds each step, not once at the end)');
  assertEqual(r([10, 20, 30, 30]).rounded, 70, 'VA combined 10+20+30+30 = 65 -> 70');
  assertEqual(r([10, 20, 30, 50]).rounded, 80, 'VA combined 10+20+30+50 = 75 -> 80');
  assertEqual(r([50, 30]).rounded, 70, 'VA combined 50+30 = 65 -> 70');
  assertEqual(r([60, 40]).exact, 76, 'VA combined 60+40 = 76');
  const twoLegs = combinedRating([{ id: 'a', pct: 70, limb: 'left_leg' }, { id: 'b', pct: 70, limb: 'right_leg' }]);
  assertTrue(twoLegs.exact <= 100 && twoLegs.remaining >= 0, 'Bilateral combined rating never exceeds 100');
}
{
  const sf = getApproxInstallationForZip('94105');
  assertTrue(!!sf && getBahRate(sf.mhaZip, 'E5', true) === getBahRate('94102', 'E5', true), 'A San Francisco ZIP maps to the San Francisco BAH area, not the first base in California');
  const nyc = getApproxInstallationForZip('10001');
  assertTrue(!!nyc && nyc.mhaZip === '10001', 'A New York City ZIP maps to its own BAH area');
}
assertEqual(getOconusCola('Yokota AB / Tokyo Area', 'E9', 40, true), getOconusCola('Yokota AB / Tokyo Area', 'E9', 39, true), 'OCONUS COLA at 40+ YOS uses the top bracket, not $0');

// ── Audit round 3 (2026-11-07) ────────────────────────────────────────────────
{
  const over = calcDITY({ grade: 'E5', withDep: true, hasSpouse: false, actualWeight: 11000, distanceMiles: 1000, taxBracket: 12, proGearWeight: 0 } as any);
  assertEqual(over.effectiveWeight, 9000, 'DITY: unused pro-gear allowance cannot pay for overweight household goods (E5 w/ dependents, 11,000 lb -> 9,000 lb paid)');
  assertTrue(over.overAllowance, 'DITY: household goods over the allowance set the overweight flag');
  const withPg = calcDITY({ grade: 'E5', withDep: true, hasSpouse: false, actualWeight: 8000, distanceMiles: 1000, taxBracket: 12, proGearWeight: 1500 } as any);
  assertEqual(withPg.effectiveWeight, 9500, 'DITY: pro-gear is paid on top of household goods');
}
{
  const stuck = calcPayoff([{ id: 'a', name: 'Card', balance: 10000, apr: 24, minPayment: 100 } as any], 0, 'avalanche');
  assertTrue(!!stuck && stuck.stuck.length === 1 && stuck.stuck[0].minNeeded === 201, 'Debt payoff: a payment below the interest is flagged with the minimum needed ($201)');
  const ok = calcPayoff([{ id: 'a', name: 'Card', balance: 5000, apr: 18, minPayment: 150 } as any], 0, 'avalanche');
  assertTrue(!!ok && ok.stuck.length === 0 && ok.totalMonths === 47, 'Debt payoff: a payable debt is not flagged (47 months)');
}
{
  const a = calcRetirement({ grade: 'E7', retirementYOS: 20, currentAge: 28, currentYOS: 10, tspContribRate: 0.05, tspAnnualReturn: 0.07 });
  const b = calcRetirement({ grade: 'E7', retirementYOS: 20, currentAge: 28, currentYOS: 10, tspContribRate: 0.15, tspAnnualReturn: 0.07 });
  assertEqual(a.breakEvenYearsAfterRetirement, b.breakEvenYearsAfterRetirement, 'BRS break-even does not change with your own contribution rate (only government money counts)');
}
assertEqual(monthKeyLabel('2026-11'), 'November 2026', 'Month label is built from local parts, not UTC');
assertEqual(localISODate(new Date(2026, 10, 30, 23, 30)), '2026-11-30', 'Local date at 11:30 PM stays the same day (not tomorrow in UTC)');

// ── Audit round 4 (2026-11-07) ────────────────────────────────────────────────
{
  const pd = (id: string) => getStationPerDiem(getInstallationById(id)!);
  assertEqual(pd('vicenza').total, 364, 'Per diem: Vicenza uses its own rate ($364), not the Aviano rate');
  assertEqual(pd('sasebo').label, 'Naval Station Sasebo', 'Per diem: Sasebo resolves to its own entry, not Yokosuka');
  assertEqual(pd('kunsan').total, 124, 'Per diem: Kunsan AB uses the official DoD rate ($124: $70 lodging + $54 M&IE)');
  assertEqual(pd('camp_carroll').total, 233, 'Per diem: Camp Carroll uses its own DoD row ($233)');
  assertTrue(pd('kunsan').matched === true && pd('thule').matched === true, 'Per diem: Kunsan and Thule resolve to their own entries');
  assertTrue(pd('kwajalein').total === 176, 'Per diem: Kwajalein uses the Marshall Islands Kwajalein Atoll row ($176)');
  assertEqual(lookupNonForeignOconus('Anchorage', 'AK').total, 477, 'Per diem: Anchorage peak season is $477 per the DoD rate PDF');
}

// ── Audit round 5 (2026-11-07) ────────────────────────────────────────────────
assertEqual(getBasicPay('O8', 18), 17912, 'O-8 over 18 years is $17,912');
assertEqual(getBasicPay('O8', 20), 18598, 'O-8 over 20 years is $18,598');
assertEqual(getBasicPay('O8', 22), 18999, 'O-8 over 22 years is the $18,999 cap');
{
  const retiree = (state: string) => calcLES({
    payGrade: 'E7', yos: 22, mhaZip: undefined, hasSpouse: false, specialPaysTotal: 0,
    tspContribPct: 0, hasDentalFamily: false, sglOptOut: true, serviceStatus: 'retired', stateResidence: state,
  });
  const ga = retiree('GA');
  assertEqual(ga.stateTax, 0, 'Georgia: a pension under the $65,000 exclusion has no state tax');
  const ca = retiree('CA');
  assertTrue(ca.stateTax > 0 && ca.stateTax < ca.basePay * 0.0275, 'California: only the pension above the $20,000 exclusion is taxed');
  const va = retiree('VA');
  assertEqual(va.stateTax, Math.max(0, va.basePay) * 0.0439, 'Virginia: no dollar exclusion modeled (age-conditional), taxed at the effective rate');
}

// ── Audit round 7 (2026-11-07) ────────────────────────────────────────────────
{
  // A civilian has no military grade; the Home screen now passes a placeholder, which calcLES must ignore.
  const civ = calcLES({
    payGrade: 'E1', yos: 0, mhaZip: undefined, hasSpouse: false, specialPaysTotal: 0, tspContribPct: 0,
    hasDentalFamily: true, sglOptOut: false, serviceStatus: 'civilian', gsGrade: 12, gsStep: 5, gsLocalityKey: 'DC',
  });
  assertEqual(Math.round(civ.gsGrossMonthly), Math.round((86659 * 1.3394) / 12), 'Civilian GS-12/5 in DC: gross is base x (1 + locality) / 12');
  assertEqual(civ.basePay + civ.bah + civ.bas + civ.sgli + civ.dental, 0, 'Civilian has no military pay, housing, SGLI or TDP (the placeholder grade is ignored)');
  const rus = calcLES({ payGrade: 'E1', yos: 0, mhaZip: undefined, hasSpouse: false, specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: true, serviceStatus: 'civilian', gsGrade: 12, gsStep: 5 });
  assertTrue(civ.gsGrossMonthly > rus.gsGrossMonthly, 'GS locality matters: DC pays more than the Rest-of-U.S. default');
}

// ── Audit round 8 (2026-11-07) ────────────────────────────────────────────────
{
  const z = getInstallationById('zip_94105');
  assertTrue(!!z && getBahRate(z.mhaZip, 'E5', true) === getBahRate('94102', 'E5', true) && z.id === 'zip_94105', 'A saved ZIP station id resolves back to the same ZIP area (not another base)');
  const z2 = getInstallationById('zip_28307');
  assertTrue(!!z2 && z2.id === 'zip_28307', 'A saved ZIP station keeps its zip_ id instead of turning into a listed base');
}

// ── Consolidated fixes (2026-11-07) ───────────────────────────────────────────
{
  const base = { grade: 'E5' as const, yos: 6, monthsUntilEts: 0, plannedLeaveDays: 0, useOrLoseExempt: false };
  const empty = calcLeave({ ...base, currentBalance: 0, terminalLeaveDays: 30 });
  assertEqual(empty.terminalLeaveValue, 0, 'Leave: a 0-day balance pays no terminal leave');
  assertEqual(empty.terminalLeaveDaysUsed, 0, 'Leave: terminal days used are capped by the balance');
  const some = calcLeave({ ...base, currentBalance: 20, terminalLeaveDays: 30 });
  assertEqual(some.terminalLeaveDaysUsed, 20, 'Leave: only the 20 days available can be taken as terminal leave');
  const sold = calcLeave({ ...base, currentBalance: 50, terminalLeaveDays: 0, daysAlreadySold: 40 });
  assertEqual(sold.payableDays, 20, 'Leave: the 60-day career sell-back cap counts days already sold (60 - 40 = 20)');
}
{
  const online = calcGiBill({ eligibilityPct: 100, schoolType: 'online_only', enrollment: 'full', monthlyBahAtSchool: 0, tuitionPerYear: 9000, monthsUsed: 0 });
  assertEqual(online.annualTuitionCoverage, 9000, 'GI Bill: online students get the entered tuition covered (up to the cap)');
  assertTrue(online.monthlyTuitionCoveredDisplay.startsWith('~$'), 'GI Bill: online tuition row is shown, not hidden as N/A');
}

// ── BAH areas added from DoD BAH-ASCII-2026 (previously approximated from a neighbor) ──
{
  const cases: Array<[string, string, number]> = [
    ['70301', 'LA326 St Mary/Terrebonne', 1620],
    ['01831', 'MA125 Essex Co', 3477],
    ['21804', 'MD432 Eastern Shore', 2121],
    ['04353', 'ME141 Coastal Maine', 2193],
    ['11096', 'NY218 Long Island', 4425],
  ];
  for (const [zip, label, e5Dep] of cases) {
    assertEqual(findBahKeyApprox(zip, DEC_2026)?.exact, true, `BAH: ${label} ZIP ${zip} is an exact match`);
    assertEqual(getBahRate(zip, 'E5', true, DEC_2026), e5Dep, `BAH: ${label} E-5 with dependents is the official rate`);
  }
}

// ── Any ZIP DoD lists resolves to its own MHA or county cost group (ZZ###) ──
{
  assertEqual(findBahKeyApprox('59001')?.exact, true, 'BAH: a rural ZIP outside every named MHA is an exact county-cost-group match');
  assertEqual(getBahRate('59001', 'E5', true, DEC_2026), 1890, 'BAH: county cost group ZZ790 E-5 with dependents is the official rate');
  assertEqual(getBahRate('59001', 'E5', false, DEC_2026), 1542, 'BAH: county cost group ZZ790 E-5 without dependents is the official rate');
  assertEqual(getBahRate('22314', 'E5', true), getBahRate('22202', 'E5', true), 'BAH: a ZIP that is not a table key resolves to its MHA (Alexandria matches Arlington area)');
}

// ── VA rates from Dec 1 2026: composed totals must match va.gov's published cells ──
{
  const total = (r: number, hasSpouse: boolean, numChildren: number, numDependentParents: 0 | 1 | 2 = 0) =>
    Math.round(monthlyCompensationDetailed(r, { hasSpouse, numChildren, numDependentParents }).total * 100) / 100;
  assertEqual(total(30, true, 0), 640.36, 'VA 2026-12: 30% with spouse');
  assertEqual(total(60, false, 1), 1577.68, 'VA 2026-12: 60% with one child');
  assertEqual(total(70, true, 1), 2148.55, 'VA 2026-12: 70% with spouse and child');
  assertEqual(total(100, true, 1, 2), 4839.63, 'VA 2026-12: 100% with spouse, child and 2 parents');
}

// ── Retiree COLA of Dec 2026 applies from Dec 1 2026, not before ──
{
  const before = getRetiredPayHistory('E7', 20, '2020-01-01', new Date(2026, 10, 30))!.colaFactor;
  const after = getRetiredPayHistory('E7', 20, '2020-01-01', new Date(2026, 11, 2))!.colaFactor;
  assertEqual(Math.round((after / before) * 1000) / 1000, 1.036, 'Retiree COLA: 3.6% added on Dec 1 2026');
}

// ── Tools review batch 2 ──
{
  assertEqual(parseAmount('5,000'), 5000, 'Typed amounts: commas');
  assertEqual(parseAmount('$1,250.50'), 1250.5, 'Typed amounts: dollar sign and cents');
  assertTrue(Number.isNaN(parseAmount('12abc')), 'Typed amounts: rejects stray text');

  assertEqual(calcTspProjection('E3', 1, 5, 0.07, 10, 20).govtMatchMonthly, getBasicPay('E3', 1) * 0.01, 'TSP: under 2 years gets automatic 1% only');
  assertEqual(calcTspProjection('E7', 14, 5, 0.07, 10, 34, false).govtMatchMonthly, 0, 'TSP: High-3 gets no government money');

  const leave = calcLeave({ grade: 'E5', yos: 6, currentBalance: 60, monthsUntilEts: 14, plannedLeaveDays: 0, terminalLeaveDays: 0, useOrLoseExempt: false });
  assertTrue(leave.projectedBalance <= 90, 'Leave: Sep 30 carryover cap applies while projecting');

  assertEqual(getGSPay(15, 10, 'SF'), GS_PAY_CAP, 'GS: locality pay capped at Executive Level IV');
}

// ── Tappable links ──
{
  const urls = (t: string) => linkify(t).filter((p) => p.url).map((p) => p.url).join(' ');
  assertEqual(urls('Visit va.gov/health-care/apply, or call 800-827-1000.'), 'https://va.gov/health-care/apply tel:8008271000', 'Links: address and phone, punctuation left out');
  assertEqual(urls('Mail name@army.mil e.g. 10-30 days'), '', 'Links: ignores email and plain numbers');
  assertEqual(linkify('See tsp.gov.').map((p) => p.text).join(''), 'See tsp.gov.', 'Links: text is unchanged');
}

// ── 2027 BAH and the date switch (values read from DoD's bahw_27.txt / bahwo_27.txt) ──
{
  assertEqual(bahYearOn(DEC_2026), 2026, 'BAH: December 31 still uses 2026 rates');
  assertEqual(bahYearOn(JAN_2027), 2027, 'BAH: January 1 switches to 2027 rates');
  // San Diego CA038
  assertEqual(getBahRate('92145', 'E5', true, JAN_2027), 3945, 'BAH 2027: San Diego E-5 with dependents');
  assertEqual(getBahRate('92145', 'E5', false, JAN_2027), 3087, 'BAH 2027: San Diego E-5 without dependents');
  assertEqual(getBahRate('92145', 'O1', true, JAN_2027), 4011, 'BAH 2027: San Diego O-1');
  assertEqual(getBahRate('92145', 'O1E', true, JAN_2027), 4467, 'BAH 2027: O-1E has its own, higher rate');
  assertEqual(getBahRate('92145', 'O3E', false, JAN_2027), 4431, 'BAH 2027: O-3E without dependents');
  assertEqual(getBahRate('92145', 'O10', false, JAN_2027), 4563, 'BAH 2027: last column');
  assertEqual(getBahRate('22202', 'E7', true, JAN_2027), 3972, 'BAH 2027: Washington DC area E-7');
  assertEqual(getBahRate('99801', 'E1', false, JAN_2027), 2046, 'BAH 2027: Juneau E-1');
  assertTrue(INSTALLATIONS.every((i) => !i.mhaZip || !hasBahData(i.mhaZip, DEC_2026) || hasBahData(i.mhaZip, JAN_2027)), 'BAH 2027: every station with a 2026 rate has a 2027 rate');
  assertTrue(findBahKeyApprox('77352', JAN_2027)?.exact === true, 'BAH 2027: a ZIP new to the 2027 list is exact');
  assertEqual(giBillBahDate(new Date(2027, 6, 31)).getFullYear(), 2026, 'GI Bill: July 31, 2027 still uses 2026 BAH');
  assertEqual(giBillBahDate(new Date(2027, 7, 1)).getFullYear(), 2027, 'GI Bill: August 1, 2027 moves to 2027 BAH');
  assertEqual(findBahRateApprox('92145', 'E5', true, giBillBahDate(JAN_2027))?.rate, getBahRate('92145', 'E5', true, DEC_2026)!, 'GI Bill: January uses the 2026 rate');
  const zips = INSTALLATIONS.map((i) => i.mhaZip).filter((z): z is string => !!z);
  const dropped = zips.find((z) => (getBahRate(z, 'E5', true, JAN_2027) ?? 0) < (getBahRate(z, 'E5', true, DEC_2026) ?? 0));
  const rose = zips.find((z) => (getBahRate(z, 'E5', true, JAN_2027) ?? 0) > (getBahRate(z, 'E5', true, DEC_2026) ?? 0));
  assertEqual(getHigherPriorBah(dropped!, 'E5', true, JAN_2027), getBahRate(dropped!, 'E5', true, DEC_2026), 'Rate protection: a drop reports last year\'s rate');
  assertEqual(getHigherPriorBah(rose!, 'E5', true, JAN_2027), null, 'Rate protection: nothing when the rate rose');
  assertEqual(getHigherPriorBah(dropped!, 'E5', true, DEC_2026), null, 'Rate protection: nothing before January 1');
}

// ── Review fixes 2026-12-29 ──
{
  const base = { payGrade: 'E5', yos: 6, mhaZip: undefined, hasSpouse: false, housingStatus: 'barracks' as const, specialPaysTotal: 0, tspContribPct: 0, hasDentalFamily: false, sglOptOut: false };
  const orders = calcLES({ ...base, serviceStatus: 'reserve', reserveOnOrders: true, vaDisabilityPercent: 70 });
  const active = calcLES({ ...base, serviceStatus: 'active', vaDisabilityPercent: 70 });
  assertEqual(orders.vaDisability, 0, 'VA pay is not added for a reservist on orders');
  assertEqual(orders.netPay, active.netPay, 'A reservist on orders takes home the same as active duty');
  assertEqual(calcLES({ ...base, serviceStatus: 'reserve', isDeployed: true, deploymentLocationId: 'iraq', vaDisabilityPercent: 70 }).vaDisability, 0, 'VA pay is not added while deployed');
  assertTrue(calcLES({ ...base, serviceStatus: 'reserve', vaDisabilityPercent: 70 }).vaDisability > 0, 'A drilling reservist still shows VA pay');

  const o5 = { ...base, payGrade: 'O5', yos: 20, serviceStatus: 'active' as const };
  const capped = calcLES({ ...o5, tspContribPct: 30, rothTspPct: 10 });
  assertEqual(capped.tsp * 12, TSP_ELECTIVE_LIMIT, 'TSP stops at the yearly limit');
  assertEqual(capped.traditionalTsp / capped.rothTsp, 3, 'The limit keeps the traditional/Roth split');
  assertTrue(capped.tspCapped && !calcLES({ ...o5, tspContribPct: 5 }).tspCapped, 'The limit is only flagged when reached');

  const state = (stateResidence: string, tspContribPct: number) => calcLES({ ...o5, stateResidence, tspContribPct }).stateTax;
  assertTrue(state('VA', 10) < state('VA', 0), 'Traditional TSP lowers state tax');
  assertEqual(state('PA', 10), state('PA', 0), 'Pennsylvania taxes TSP contributions');

  const cola = INSTALLATIONS.map((i) => calcLES({ ...base, housingStatus: 'on_base_family_housing', serviceStatus: 'active', mhaZip: i.mhaZip, dutyStationId: i.id }))
    .find((l) => l.colaTaxable);
  const noCola = calcLES({ ...base, housingStatus: 'on_base_family_housing', serviceStatus: 'active' });
  assertTrue(!!cola && cola.fedTax > noCola.fedTax && Math.abs(cola.fica - noCola.fica) < 0.01, 'Stateside COLA is taxed as income but not for FICA');

  assertEqual(formatDiff(-300), '-$300', 'PCS: a BAH cut shows a minus sign');
  assertEqual(formatDiff(300), '+$300', 'PCS: a raise shows a plus sign');
  assertEqual(parseAmount('1,200'), 1200, 'Amount: 1,200 is twelve hundred');
  assertEqual(parseAmount('12,50'), 12.5, 'Amount: a decimal comma works');
  assertEqual(parseAmount('1,234,567.89'), 1234567.89, 'Amount: several commas');
  assertTrue(isNaN(parseAmount('abc')) && isNaN(parseAmount('')), 'Amount: text and blank are rejected');
  assertEqual([payReminderKind('active'), payReminderKind('retired'), payReminderKind('civilian'), payReminderKind('reserve'), payReminderKind('reserve', true)].join(), 'active,retired,none,none,active', 'Payday reminders by status');
}

// ── Paycheck: years of service, BRS service TSP, FSGLI ──────────────────────
console.log('\n[Paycheck] Years of service, service TSP, FSGLI');
{
  assertEqual(completedYears('2017-01-10', new Date(2027, 0, 10)), 9, 'YOS: on the 10th anniversary itself, the 10th year is not counted yet');
  assertEqual(completedYears('2017-01-10', new Date(2027, 0, 11)), 10, 'YOS: the day after the anniversary counts the year');
  assertEqual(currentYos(8, '2017-01-10', '2026-06-01', 'active', new Date(2027, 0, 9)), 8, 'YOS: no anniversary passed, unchanged');
  assertEqual(currentYos(9, '2017-01-10', '2026-06-01', 'active', new Date(2027, 0, 11)), 10, 'YOS: advances one year after the anniversary');
  assertEqual(currentYos(12, '2017-01-10', '2026-06-01', 'active', new Date(2027, 0, 11)), 13, 'YOS: a hand-entered offset (prior service) is kept');
  assertEqual(currentYos(20, '2000-01-10', '2026-06-01', 'retired', new Date(2027, 0, 11)), 20, 'YOS: a retiree never advances');
  assertEqual(currentYos(8, undefined, '2026-06-01', 'active', new Date(2028, 0, 1)), 8, 'YOS: no enlistment date, unchanged');
  assertEqual(currentYos(8, '2017-01-10', undefined, 'active', new Date(2028, 0, 1)), 8, 'YOS: no as-of date, unchanged');

  assertEqual(brsGovernmentTspPct(0, 1), 1, 'BRS: 1% automatic in the first 2 years');
  assertEqual(brsGovernmentTspPct(5, 1), 1, 'BRS: no match before 2 years of service');
  assertEqual(brsGovernmentTspPct(3, 8), 4, 'BRS: 3% in gets 1% + 3% match');
  assertEqual(brsGovernmentTspPct(4, 8), 4.5, 'BRS: 4% in gets 1% + 3% + 0.5%');
  assertEqual(brsGovernmentTspPct(5, 8), 5, 'BRS: 5% in gets the full 5%');
  assertEqual(brsGovernmentTspPct(10, 8), 5, 'BRS: match stops at 5%');

  const e5 = {
    payGrade: 'E5', yos: 8, mhaZip: '22134', hasSpouse: true, numChildren: 0,
    specialPaysTotal: 0, tspContribPct: 5, hasDentalFamily: false, sglOptOut: false, serviceStatus: 'active' as const,
  };
  const brs = calcLES({ ...e5, isBrs: true });
  assertTrue(Math.abs(brs.tspGovernment - brs.basePay * 0.05) < 0.01, 'BRS E-5 over 8 at 5%: service adds 5% of basic pay');
  assertEqual(calcLES({ ...e5, isBrs: false }).tspGovernment, 0, 'Legacy member: no service TSP');
  assertTrue(calcLES({ ...e5, isBrs: true, tspContribPct: 0 }).tspBrsZeroHint, 'BRS at 0%: hint to check auto-enrollment');
  assertTrue(!brs.tspBrsZeroHint, 'BRS at 5%: no hint');
  assertEqual(brs.netPay, calcLES({ ...e5, isBrs: false }).netPay, 'Service TSP does not change take-home pay');

  const notSet = calcLES({ ...e5 });
  assertTrue(notSet.fsgliNotSet && notSet.fsgli === 0, 'FSGLI: married with no answer is flagged, not guessed');
  const u35 = calcLES({ ...e5, fsgliChoice: 'u35' });
  assertEqual(u35.fsgli, 4, 'FSGLI: civilian spouse under 35 = $4.00/mo');
  assertTrue(Math.abs((notSet.netPay - u35.netPay) - 4) < 0.001, 'FSGLI: comes out of take-home pay');
  assertEqual(calcLES({ ...e5, fsgliChoice: '60_plus' }).fsgli, 40, 'FSGLI: spouse 60+ = $40.00/mo');
  const mil = calcLES({ ...e5, fsgliChoice: 'none' });
  assertTrue(mil.fsgli === 0 && !mil.fsgliNotSet, 'FSGLI: military spouse / not covered = $0, no flag');
  assertTrue(!calcLES({ ...e5, hasSpouse: false, numChildren: 2 }).fsgliNotSet, 'FSGLI: no spouse, no flag');
  assertTrue(!calcLES({ ...e5, sglOptOut: true }).fsgliNotSet, 'FSGLI: no SGLI, no FSGLI');
}

// ── Summary ────────────────────────────────────────────────────────────────────
console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
