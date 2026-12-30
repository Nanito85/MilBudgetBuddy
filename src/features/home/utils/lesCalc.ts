import { limitsOn } from '@/data/annual-limits';
import { getBahRate, getHigherPriorBah, getPartialBah, PayGrade } from '@/data/bah-rates';
import { getBAS } from '@/data/bas-rates';
import { getBasicPay, getHigh3Average } from '@/data/basic-pay-rates';
import { getConusCola } from '@/data/conus-cola';
import { getDeploymentLocation, IDP_MONTHLY } from '@/data/deployment-locations';
import { estimateAnnualFedTax, ficaMonthly } from '@/data/federal-tax';
import { calcCzteExcludedBasicPay } from '@/features/deployment/utils/deploymentCalc';
import { getGSMonthly } from '@/data/gs-pay-rates';
import { getOconusCola } from '@/data/oconus-cola';
import { getOhaAreaForInstallation, getOhaRate } from '@/data/oha-rates';
import { getInstallationById, getInstallationByZip } from '@/data/installations';
import { getActiveDutyStateTaxRate, getCivilianStateTaxRate, getRetirementExemptAnnual, getRetirementStateTaxRate, getStateTaxInfo, stateTaxesTsp } from '@/data/state-tax';
import { getRetiredPayHistory } from '@/data/pay-history';
import { calcSbpPremium } from '@/features/retirement/utils/sbpCalc';
import { monthlyCompensation } from '@/features/va/utils/vaDisabilityCalc';
import { FsgliChoice, HousingStatus, LESOverrides, ServiceStatus } from '@/types/user.types';

// Family Separation Allowance — flat monthly rate, effective January 1, 2026
// (raised from $250 to $300 by the FY2026 NDAA, signed into law 2025-12-18).
// Applies to a member involuntarily separated from dependents by military
// orders: unaccompanied OCONUS tours (FSA-R, no minimum duration) and
// shipboard/TDY separations exceeding 30 continuous days (FSA-S/FSA-T).
// Source: militarypay.defense.gov/pay/allowances/fsa.aspx
export const FSA_MONTHLY = 300;

// SGLI: $0.05/month per $1,000 × $500,000 coverage = $25.00 + $1.00 TSGLI = $26.00
// Source: DFAS SGLI rates — dfas.mil/MilitaryMembers/payentitlements/SGLI
export const SGLI_MONTHLY = 26;      // $500k coverage (effective July 1, 2025 rate)

// FSGLI spouse coverage, monthly premium for $100,000 (the default amount and
// the maximum) by the spouse's age. A civilian spouse is covered automatically
// and the member pays this; a military spouse married on or after
// Jan 2, 2013 is not covered unless enrolled. Source: VA FSGLI page
// (va.gov/life-insurance/options-eligibility/fsgli), updated Oct 14, 2026.
export const FSGLI_100K: Record<Exclude<FsgliChoice, 'none'>, number> = {
  u35: 4.00, '35_39': 4.70, '40_44': 6.20, '45_49': 8.50, '50_54': 13.50, '55_59': 23.00, '60_plus': 40.00,
};

/**
 * Service TSP contributions under the Blended Retirement System, as a percent
 * of basic pay: 1% automatic, plus (after 2 years of service) a match of
 * dollar-for-dollar on the first 3% the member puts in and 50 cents on the
 * dollar on the next 2% — up to 5% in all. Legacy (High-3) members get none.
 */
export function brsGovernmentTspPct(memberPct: number, yos: number): number {
  const automatic = 1;
  if (yos < 2) return automatic;
  const p = Math.max(0, memberPct);
  return automatic + Math.min(p, 3) + 0.5 * Math.min(Math.max(p - 3, 0), 2);
}

// TDP (TRICARE Dental Program) family premium — TDP has just two sponsor
// tiers, E4-and-below vs E5-and-above (which includes warrant officers and
// officers). This used to be a single flat E5+ number applied to every
// grade, overstating the deduction by ~$7.62/mo (33%) for E1-E4 sponsors —
// exactly the population this app's benchmarks elsewhere are most careful
// about. Source: tricare.mil/Costs/DentalCosts/TDP/Premiums, Mar 2026-Feb 2027.
export const DENTAL_FAMILY_E4_BELOW = 22.85;
export const DENTAL_FAMILY_E5_ABOVE = 30.47;
const DENTAL_LOWER_TIER_GRADES = new Set(['E1', 'E2', 'E3', 'E4']);

export function dentalFamilyRate(grade: string): number {
  return DENTAL_LOWER_TIER_GRADES.has(grade) ? DENTAL_FAMILY_E4_BELOW : DENTAL_FAMILY_E5_ABOVE;
}

// Federal income tax estimate — taxable wages only (allowances not taxable).
// Bracket table lives in data/federal-tax.ts (single source of truth —
// see that file's header for why this used to be its own hand-maintained
// copy of the brackets).
function estimateFedTax(annualTaxable: number, married: boolean, children: number): number {
  return estimateAnnualFedTax(annualTaxable, married, children) / 12;
}

export interface LESBreakdown {
  // Gross
  basePay: number;
  bah: number;
  bas: number;
  specialPays: number;
  extraIncome: number;
  grossPay: number;
  // Deductions
  fica: number;
  fedTax: number;
  stateTax: number;
  tsp: number;           // total TSP (traditional + roth)
  tspCapped: boolean;    // the chosen % passes the yearly IRS limit, so tsp is held to it
  traditionalTsp: number;
  // Blended Retirement System: the service's own TSP contribution (1% plus
  // match). Not a deduction and not in grossPay; shown for information.
  tspGovernment: number;
  // BRS member showing 0% TSP: they were most likely auto-enrolled at 3% or
  // 5%, so the UI asks them to check.
  tspBrsZeroHint: boolean;
  rothTsp: number;
  sgli: number;
  fsgli: number;
  // Married, SGLI-covered member who hasn't said whether the spouse has
  // FSGLI — the UI asks instead of guessing an age band.
  fsgliNotSet: boolean;
  sbp: number;
  dental: number;
  extraDeductions: number;
  totalDeductions: number;
  // Net
  netPay: number;
  // Override flags (for display)
  bahOverridden: boolean;
  basOverridden: boolean;
  basePayOverridden: boolean;
  extraIncomeItems: { id: string; label: string; amount: number }[];
  extraDeductionItems: { id: string; label: string; amount: number }[];
  // True when `bah` is actually an OHA estimate (OCONUS duty station with no
  // BAH-eligible mhaZip). Lets the UI relabel the line item accordingly.
  isOha: boolean;
  ohaApproximate: boolean;
  // False when BAH/OHA should apply but no rate was found for the location
  // (and none was entered by hand) — the UI must say so rather than let a
  // silent $0 read as "no housing allowance".
  housingResolved: boolean;
  // Last year's BAH when it was higher than this year's: what a member who has
  // not moved keeps under rate protection. Null when the rate did not drop.
  bahProtectedRate: number | null;
  // COLA (Cost-of-Living Allowance) at the member's own duty station — CONUS
  // COLA (ZIP-based, only ~18 high-cost metro areas nationwide qualify) or
  // OCONUS COLA (installation-based), whichever applies. colaTracked is
  // false when this app has no COLA data for the given location at all
  // (most CONUS locations, and some OCONUS ones this app doesn't track);
  // when true but cola is 0, that's a real "not currently authorized" result
  // (e.g. Okinawa) rather than missing data — the UI should distinguish these.
  cola: number;
  colaTracked: boolean;
  colaTaxable: boolean; // stateside COLA is taxed, overseas COLA is not
  // True when `basePay` is retired pay (High-3 legacy formula) rather than
  // active-duty basic pay — lets the UI relabel "BASE PAY" and hide the
  // (always-zero, unless overridden) BAH/BAS rows for a retired member.
  isRetiredPay: boolean;
  retiredPayPct: number; // 0-100, e.g. 50 at exactly 20 YOS — for display only
  // True when retired pay was built from the member's actual retirement date
  // (pay tables of that era + retiree COLAs since) rather than today's table.
  retiredPayFromHistory: boolean;
  // The retired-pay formula pieces, for the "see the math" display (all 0/1
  // for a non-retiree). retiredInitialMonthly is High-3 × % before COLAs.
  retiredHigh3: number;
  retiredAccrualRate: number;
  retiredColaFactor: number;
  retiredInitialMonthly: number;
  retiredFromReserve: boolean;
  // VA disability compensation (tax-free). vaDisability is the monthly amount
  // received and is part of grossPay. vaWaiver is the retired pay a retiree
  // under 50% must give up to receive it (dollar-for-dollar, no CRDP) — it is
  // included in totalDeductions and removed from taxable retired pay.
  vaDisability: number;
  vaWaiver: number;
  vaRatingPct: number;
  // True when family-separation pay applies (member stationed unaccompanied,
  // e.g. an OCONUS tour or sea duty, with dependents living elsewhere).
  familySeparated: boolean;
  familyBah: number;       // with-dependents BAH at the dependents' actual location
  familyBahResolved: boolean; // false if dependentsMhaZip didn't resolve to real BAH data
  fsa: number;              // Family Separation Allowance, flat rate
  // GS civilian pay stacked onto this budget — either a pure civilian
  // (serviceStatus === 'civilian') or a retiree who also currently works a
  // GS job. Both cases use the same fields.
  alsoGsCivilian: boolean;
  gsGrossMonthly: number;
  gsFica: number;
  // FERS employee retirement contribution on GS pay (after-tax), 0 if none.
  fers: number;
  fersRatePct: number;
  // Deployment / hazard pay — see data/deployment-locations.ts. isDeployed
  // reflects whether it actually applied (false for a retiree/civilian or
  // an unrecognized location, even if the member toggled the switch on).
  // idp is the monthly danger pay (IDP, or HFP if that is higher); czteExcluded is the amount
  // of basePay excluded from federal (and state) income tax this month
  // because the location is an actual Combat Zone, not just IDP-only.
  isDeployed: boolean;
  deploymentLocationLabel: string | undefined;
  isCzte: boolean;
  idp: number;
  czteExcluded: number;
  // True for a traditional drilling reservist (not on orders): basePay is
  // drill pay only and there's no BAH/BAS/COLA. drillsPerMonth is what that
  // drill pay was computed from, for display.
  isDrillPay: boolean;
  drillsPerMonth: number;
}

export interface LESInputs {
  payGrade: string;
  yos: number;
  mhaZip: string | undefined;
  dutyStationId?: string; // used to resolve OHA when mhaZip is unset (OCONUS station)
  hasSpouse: boolean;
  // With-dependents BAH/OHA/COLA/FSA eligibility is driven by hasSpouse OR
  // this — a single member with children but no spouse still qualifies for
  // the with-dependents rate on all of those (BAH-II eligibility is "any
  // dependent," not spouse-specific). Only hasSpouse (not this) affects
  // filing-status-based federal tax estimation below, since that's genuinely
  // about marital status.
  numChildren?: number;
  housingStatus?: HousingStatus; // defaults to 'off_base' (full BAH) if omitted
  specialPaysTotal: number;
  // The part of specialPaysTotal that is Hostile Fire Pay — dropped while
  // deployed to an IDP area, where the flat IDP replaces it.
  hostileFireTotal?: number;
  tspContribPct: number;   // Traditional TSP %
  rothTspPct?: number;     // Roth TSP % (optional, defaults to 0)
  hasDentalFamily: boolean;
  sglOptOut: boolean;
  // Spouse life insurance premium band (undefined = not answered).
  fsgliChoice?: FsgliChoice | null;
  // True for a member on the Blended Retirement System (entered on or after
  // 2018-01-01). Shows the service's TSP contribution.
  isBrs?: boolean;
  stateResidence?: string;
  overrides?: LESOverrides;
  // 'retired' switches basePay from active-duty basic pay to retired pay
  // (see retiredPayMultiplier) and zeroes BAH/BAS/FICA — a retiree draws a
  // pension, not an active-duty paycheck. Omitted/other statuses behave
  // exactly as before.
  serviceStatus?: ServiceStatus;
  // Family separation: member's own housing switches to the without-dependents
  // rate, and a second with-dependents BAH is added at the dependents' actual
  // location, plus flat FSA. Only meaningful with a dependent (spouse or
  // child) — there's no one to be "separated from" otherwise. Never applies
  // to a retiree (retirees draw no BAH/OHA/FSA at all).
  familySeparated?: boolean;
  dependentsMhaZip?: string;
  // GS civilian pay stacks onto this budget for a pure civilian
  // (serviceStatus === 'civilian') or a retiree who's ALSO currently working
  // a GS job (alsoGsCivilian). Both paths use the same three fields.
  alsoGsCivilian?: boolean;
  gsGrade?: number;
  gsStep?: number;
  gsLocalityKey?: string;
  // First day of federal civilian service (the profile stores it in
  // dateOfEnlistment for civilians). Sets the FERS contribution rate.
  civilianStartDate?: string;
  // Retirees only: the date they entered military service (profile
  // dateOfEnlistment). Entering on/after 2018-01-01 means BRS (2.0%/yr).
  militaryEntryDate?: string;
  // Retirees only: the date they retired. Retired pay is the High-3 average of
  // the 36 months BEFORE this date (that era's pay tables) grown by every
  // retiree COLA since — not today's pay table. Omitted → today's table.
  retirementDate?: string;
  // Retired from the Reserve/Guard: retired pay is (total retirement points ÷
  // 360) × accrual rate × High-3, instead of years of service × rate.
  // reserveRetirementPoints of 0/undefined falls back to the years formula.
  retiredFromReserve?: boolean;
  reserveRetirementPoints?: number;
  // VA disability rating (10-100). Tax-free income for a retiree, civilian or
  // reservist; ignored for someone on active duty (VA pay is waived then).
  vaDisabilityPercent?: number;
  // Deployment / hazard pay — independent of familySeparated above (a
  // single deployed member has no one to be "separated" from but still
  // draws IDP/CZTE; a member on an unaccompanied OCONUS tour draws FSA but
  // may not be in a hazard-pay area at all). Never applies to a retiree or
  // pure civilian. deploymentLocationId must match an entry in
  // data/deployment-locations.ts to have any effect.
  isDeployed?: boolean;
  deploymentLocationId?: string;
  // SBP (Survivor Benefit Plan) is a retiree-only, opt-in premium deducted
  // from retired pay — it has no active-duty equivalent and is never
  // deducted unless serviceStatus is 'retired' AND the member has actually
  // elected coverage (sbpEnabled). sbpCoveragePct is the % of retired pay
  // elected as the covered base (0-1, e.g. 1.0 = full retired pay); ignored
  // when sbpEnabled is false/omitted.
  sbpEnabled?: boolean;
  sbpCoveragePct?: number;
  // Reserve/Guard only. A drilling reservist who is NOT on full-time orders
  // is paid per drill period (1/30 of monthly basic pay each) with no BAH,
  // BAS or COLA — previously the reserve status fell through to the full
  // active-duty paycheck, roughly 10x a typical drilling member's real pay.
  // reserveOnOrders (mobilized, ADOS, AGR, Title 10) switches back to full
  // active-duty pay, as does being deployed.
  drillsPerMonth?: number;
  reserveOnOrders?: boolean;
}

interface HousingResult {
  amount: number;
  isOha: boolean;
  approximate: boolean;
  // False when the member should draw BAH/OHA here but no rate could be
  // found (ZIP not in the BAH table, unknown OCONUS station, or no duty
  // station set) — so the $0 is "unknown", not "not entitled".
  resolved: boolean;
}

// Full BAH only applies off base. Barracks residents (no dependents, government
// single-type quarters) get flat Partial BAH; on-base family housing residents
// get no BAH — housing is provided in-kind. Per JTR Ch. 10. OCONUS stations have
// no mhaZip (BAH doesn't apply overseas) — they draw OHA instead, resolved from
// the duty station's installation id. On-base family housing OCONUS also gets no
// OHA (government housing provided in-kind); OCONUS "barracks"/unaccompanied
// government quarters get no OHA either — Partial OHA is a distinct, much
// smaller stipend this app doesn't have data for, so 0 is shown rather than a
// wrong number borrowed from the CONUS Partial BAH table.
function resolveHousing(
  mhaZip: string | undefined,
  dutyStationId: string | undefined,
  payGrade: string,
  hasDependents: boolean,
  housingStatus: HousingStatus,
): HousingResult {
  if (housingStatus === 'on_base_family_housing') return { amount: 0, isOha: false, approximate: false, resolved: true };

  if (mhaZip) {
    if (housingStatus === 'barracks') return { amount: getPartialBah(payGrade as PayGrade), isOha: false, approximate: false, resolved: true };
    const rate = getBahRate(mhaZip, payGrade as PayGrade, hasDependents);
    return { amount: rate ?? 0, isOha: false, approximate: false, resolved: rate != null };
  }

  if (housingStatus === 'barracks') return { amount: 0, isOha: false, approximate: false, resolved: true };

  const area = dutyStationId ? getOhaAreaForInstallation(dutyStationId) : undefined;
  if (!area) return { amount: 0, isOha: false, approximate: false, resolved: false };
  const rate = getOhaRate(area.locationLabel, payGrade as PayGrade, hasDependents);
  if (!rate) return { amount: 0, isOha: true, approximate: area.approximate, resolved: false };
  return { amount: rate.rentCeilingUSD + rate.utilityAllowanceUSD, isOha: true, approximate: area.approximate, resolved: true };
}

/**
 * FERS employee contribution rate by date first hired into federal service:
 * 0.8% before 2013, 3.1% (FERS-RAE) for 2013 hires, 4.4% (FERS-FRAE) from
 * 2014 on. With no start date, 4.4% — the rate for anyone hired in the last
 * decade, and it errs toward a lower (safer) take-home. Deducted after tax:
 * unlike traditional TSP, FERS contributions aren't pre-tax.
 */
export function fersContributionRate(startDate: string | undefined): number {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return 0.044;
  if (startDate < '2013-01-01') return 0.008;
  if (startDate < '2014-01-01') return 0.031;
  return 0.044;
}

/**
 * Legacy High-3 retired-pay multiplier: 2.5% of the High-3 average basic pay
 * per year of service — exactly 50% at the 20-year minimum-retirement point,
 * +2.5% for every year served beyond that (e.g. 30 YOS = 75%). Clamped to
 * [0, 1] since DoD never pays out more than 100% of High-3 pay.
 */
export function retiredPayMultiplier(yos: number, militaryEntryDate?: string, reservePoints?: number): number {
  // Blended Retirement System: 2.0% per year instead of 2.5%, for anyone who
  // entered service on/after Jan 1, 2018 (members who opted in during 2018 have
  // an earlier entry date and are not detected — they can use the override).
  const rate = isBlendedRetirement(militaryEntryDate) ? 0.02 : 0.025;
  // Reserve/Guard retirement counts retirement POINTS, not calendar years:
  // years-equivalent = total points ÷ 360 (DoD's "creditable service").
  const years = reservePoints && reservePoints > 0 ? reservePoints / 360 : yos;
  return Math.min(1, Math.max(0, years * rate));
}

export interface RetiredPayMath {
  /** 36-month average basic pay (in the pay-table dollars of the retirement era). */
  high3: number;
  /** Multiplier as a fraction (0.5 = 50%). */
  multiplier: number;
  /** Per-year accrual rate: 0.025 legacy, 0.02 BRS. */
  accrualRate: number;
  /** Cumulative retiree COLA growth since retirement (1 = none). */
  colaFactor: number;
  /** High-3 × multiplier, before COLAs — what the first check looked like. */
  initialMonthly: number;
  /** Today's monthly retired pay (initial × COLAs). */
  monthly: number;
  fromHistory: boolean;
}

/**
 * Full breakdown of the retired-pay formula so the UI can show the math.
 * With a retirement date it uses the pay tables in effect for the 36 months
 * before retiring plus the retiree COLAs since; with none it falls back to
 * today's pay table.
 */
export function retiredPayBreakdown(
  grade: PayGrade,
  yos: number,
  militaryEntryDate?: string,
  retirementDate?: string,
  reservePoints?: number,
): RetiredPayMath {
  const multiplier = retiredPayMultiplier(yos, militaryEntryDate, reservePoints);
  const accrualRate = isBlendedRetirement(militaryEntryDate) ? 0.02 : 0.025;
  const hist = getRetiredPayHistory(grade, yos, retirementDate);
  const high3 = hist ? hist.high3 : getHigh3Average(grade, yos);
  const colaFactor = hist ? hist.colaFactor : 1;
  const initialMonthly = high3 * multiplier;
  return { high3, multiplier, accrualRate, colaFactor, initialMonthly, monthly: initialMonthly * colaFactor, fromHistory: !!hist };
}

/** Monthly retired pay today (see retiredPayBreakdown). */
export function retiredPayMonthly(
  grade: PayGrade,
  yos: number,
  militaryEntryDate?: string,
  retirementDate?: string,
  reservePoints?: number,
): number {
  return retiredPayBreakdown(grade, yos, militaryEntryDate, retirementDate, reservePoints).monthly;
}

export function isBlendedRetirement(militaryEntryDate: string | undefined): boolean {
  return !!militaryEntryDate && /^\d{4}-\d{2}-\d{2}/.test(militaryEntryDate) && militaryEntryDate.slice(0, 10) >= '2018-01-01';
}

export function calcLES(inputs: LESInputs): LESBreakdown {
  const {
    payGrade, yos, mhaZip, dutyStationId, hasSpouse, numChildren = 0, housingStatus = 'off_base', specialPaysTotal, hostileFireTotal = 0,
    tspContribPct, rothTspPct = 0, hasDentalFamily, sglOptOut, fsgliChoice, isBrs, stateResidence, overrides, serviceStatus,
    familySeparated, dependentsMhaZip, alsoGsCivilian, gsGrade, gsStep, gsLocalityKey,
    isDeployed, deploymentLocationId, sbpEnabled, sbpCoveragePct = 1,
    drillsPerMonth = 4, reserveOnOrders, civilianStartDate, retirementDate, vaDisabilityPercent = 0,
  } = inputs;

  const isRetired = serviceStatus === 'retired';
  // With-dependents BAH/OHA/COLA/FSA eligibility — any dependent qualifies,
  // not just a spouse (see LESInputs.numChildren doc comment). hasSpouse
  // alone is kept for the federal tax filing-status estimate further below,
  // which is genuinely marital-status-specific.
  const hasDependents = hasSpouse || numChildren > 0;
  // A pure civilian (never served, or no longer tracked as active/reserve/
  // retired) draws no military pay at all — basic pay, BAH, and BAS are all
  // active-duty/retiree entitlements, not things a civilian has. Previously
  // this case fell through to the active-duty branch below and computed a
  // bogus military paycheck off whatever payGrade happened to be selected.
  const isCivilianOnly = serviceStatus === 'civilian';
  // Drill-only reservist: paid per drill, no allowances (see LESInputs).
  const isDrillOnly = serviceStatus === 'reserve' && !reserveOnOrders && !isDeployed;
  // Pays that only exist for someone on full-time active duty.
  const noActiveAllowances = isRetired || isCivilianOnly || isDrillOnly;
  const reservePts = inputs.retiredFromReserve ? inputs.reserveRetirementPoints : undefined;
  const retiredMath = isRetired
    ? retiredPayBreakdown(payGrade as PayGrade, yos, inputs.militaryEntryDate, retirementDate, reservePts)
    : null;
  const retiredPct = retiredMath?.multiplier ?? 0;

  // Family separation: a member stationed unaccompanied (OCONUS tour, sea
  // duty, etc.) with dependents living elsewhere draws BAH at the DEPENDENTS'
  // actual location (with-dependents rate) in addition to their own OHA/BAH
  // at their own duty station (now at the without-dependents rate, since the
  // member isn't housing a family there), plus flat FSA. Doesn't apply to a
  // retiree or pure civilian — neither draws BAH/OHA/FSA at all — and
  // requires an actual dependent to be separated from.
  const familySepActive = !noActiveAllowances && !!familySeparated && hasDependents;

  // A retiree draws retired pay (a percentage of High-3 average basic pay),
  // not an active-duty paycheck — no BAH, no BAS, and retired pay isn't
  // subject to FICA (it's a pension, not wages). VA disability compensation
  // is handled entirely separately (see monthlyCompensation in va-disability
  // utils) and is unaffected by any of this.
  const calcBasePay = retiredMath
    ? retiredMath.monthly
    : isCivilianOnly
      ? 0
      : isDrillOnly
        ? getDrillPay(payGrade, yos, drillsPerMonth)
        : getBasicPay(payGrade as any, yos);
  const housing = noActiveAllowances
    ? { amount: 0, isOha: false, approximate: false, resolved: true }
    // When separated, the member's OWN housing is at the without-dependents
    // rate — the with-dependents rate now belongs to the dependents' actual
    // location (familyBah below), not the member's empty household.
    : resolveHousing(mhaZip, dutyStationId, payGrade, familySepActive ? false : hasDependents, housingStatus);
  const calcBah = housing.amount;
  const calcBas = noActiveAllowances ? 0 : getBAS(payGrade);

  const basePay = overrides?.basePayOverride ?? calcBasePay;
  const bah     = overrides?.bahOverride     ?? calcBah;
  const bas     = overrides?.basOverride     ?? calcBas;

  // VA disability compensation: tax-free, paid on top of everything else for a
  // retiree, civilian or drilling reservist. (Someone on active duty can't draw
  // it — it's waived against active pay — and that includes a reservist on
  // orders or deployed, so it's left out for them.) A retiree
  // only keeps retired pay AND VA together (CRDP) with 20+ years and a 50%+
  // rating; otherwise the VA amount is deducted from retired pay dollar for
  // dollar (the "VA waiver"), which also lowers the taxable retired pay.
  const vaEligible = isRetired || isCivilianOnly || isDrillOnly;
  const vaDisability = (vaEligible && vaDisabilityPercent > 0)
    ? monthlyCompensation(vaDisabilityPercent, hasSpouse, numChildren)
    : 0;
  const crdp = vaDisabilityPercent >= 50 && yos >= 20;
  const vaWaiver = (isRetired && !crdp) ? Math.min(vaDisability, basePay) : 0;

  // Family BAH — with-dependents rate at the dependents' actual home, looked
  // up the same way the member's own BAH is. A ZIP that doesn't resolve to
  // real BAH data (typo, unsupported area) correctly yields $0 rather than a
  // guess — familyBahResolved lets the UI say so instead of silently hiding
  // a real entitlement the member is missing out on.
  let familyBah = 0;
  let familyBahResolved = true;
  if (familySepActive) {
    const rate = dependentsMhaZip ? getBahRate(dependentsMhaZip, payGrade as PayGrade, true) : null;
    if (rate != null) {
      familyBah = rate;
    } else {
      familyBahResolved = false;
    }
  }
  const fsa = familySepActive ? FSA_MONTHLY : 0;

  // COLA — computed at the member's own duty station, same dependents rate
  // as their own housing (i.e. the without-dependents rate while family-
  // separated, since dependents aren't at this location either). Retirees
  // and pure civilians draw neither. CONUS COLA is ZIP-keyed; OCONUS COLA is
  // keyed off the same OHA locationLabel that resolveHousing() uses.
  let cola = 0;
  let taxableCola = 0; // CONUS COLA is taxable income; overseas COLA is not
  let colaTracked = false;
  if (!noActiveAllowances) {
    const colaHasDep = familySepActive ? false : hasDependents;
    if (mhaZip) {
      const conus = getConusCola(mhaZip, payGrade as PayGrade, yos, colaHasDep);
      if (conus != null) { cola = conus; taxableCola = conus; colaTracked = true; }
    } else if (dutyStationId) {
      const area = getOhaAreaForInstallation(dutyStationId);
      if (area) {
        const oconus = getOconusCola(area.locationLabel, payGrade as PayGrade, yos, colaHasDep);
        if (oconus != null) { cola = oconus; colaTracked = true; }
      }
    }
  }

  // Deployment / hazard pay — monthly IDP for any DoD-designated
  // Imminent Danger Pay area, plus (for the subset of those areas that are
  // actual Combat Zones under 26 U.S.C. §112) a federal — and, following
  // the same treatment, state — income tax exclusion on basic pay: all of
  // it for enlisted/warrant officers, capped at the E-9 max + IDP for
  // commissioned officers. Independent of family separation — applies the
  // same whether or not the member has dependents. Never applies to a
  // retiree or pure civilian, or to a location this app doesn't recognize.
  const deploymentActive = !isRetired && !isCivilianOnly && !!isDeployed;
  const deploymentLoc = deploymentActive ? getDeploymentLocation(deploymentLocationId) : undefined;
  // A member who listed Hostile Fire Pay gets the higher of the two, not both.
  const idp = deploymentLoc ? Math.max(IDP_MONTHLY, hostileFireTotal) : 0;
  const isCzte = deploymentLoc?.zoneType === 'czte';
  const czteExcluded = isCzte ? calcCzteExcludedBasicPay(basePay, payGrade.startsWith('O')) : 0;

  // GS civilian pay — either a pure civilian, or a retiree who's ALSO
  // currently working a GS job (retired pay + VA disability + a GS paycheck
  // are three separate, simultaneously-stacking income sources for the same
  // person, not mutually exclusive statuses).
  const gsActive = isCivilianOnly || (isRetired && !!alsoGsCivilian);
  const gsGrossMonthly = (gsActive && gsGrade && gsStep)
    ? getGSMonthly(gsGrade, gsStep, gsLocalityKey ?? 'RUS')
    : 0;

  const extraIncomeItems  = overrides?.extraIncome      ?? [];
  const extraDeductionItems = overrides?.extraDeductions ?? [];
  const extraIncome     = extraIncomeItems.reduce((s, i) => s + i.amount, 0);
  const extraDeductions = extraDeductionItems.reduce((s, i) => s + i.amount, 0);

  // Hostile Fire Pay and IDP are the same entitlement (only one is paid), so
  // a member who also listed hostile_fire as a special pay would otherwise
  // be credited twice once the deployment toggle adds IDP.
  const specialPays = deploymentLoc ? Math.max(0, specialPaysTotal - hostileFireTotal) : specialPaysTotal;

  const grossPay = basePay + bah + bas + cola + specialPays + extraIncome + familyBah + fsa + gsGrossMonthly + idp + vaDisability;

  // TSP is only ever deducted from actual PAYROLL wages, never from a
  // pension — so which paycheck it comes off of depends on which one the
  // person actually has: active-duty basePay for a serving member, or GS
  // wages (gsGrossMonthly) for a pure civilian OR a retiree who's also
  // currently working a GS job (both are FERS TSP, off their GS salary —
  // retired pay itself is never TSP-eligible, matching the "Retired pay is
  // a pension" reasoning below). Previously this was hardcoded to
  // `basePay * pct` unconditionally (just zeroed for isRetired) — basePay is
  // always 0 for a pure civilian (see calcBasePay above), so a civilian's
  // tspContribPct/rothTspPct silently multiplied against 0 and NEVER
  // deducted anything, even though gsGrossMonthly (their actual paycheck)
  // was sitting right there. Using gsGrossMonthly here also means a retiree
  // who separately elects TSP % against their GS civilian job now actually
  // sees that deduction, instead of the flat "not tracked" gap noted in
  // EditPayModal before this fix.
  const tspEligiblePay = gsActive ? gsGrossMonthly : (isRetired ? 0 : basePay);
  // Payroll stops contributions at the yearly IRS limit, shown here spread over 12 months. Tax-exempt
  // combat-zone pay counts toward the higher total-additions limit instead. (Age-50+ catch-up isn't
  // modeled: the profile has no birth date.)
  const tspWanted = tspEligiblePay * ((tspContribPct + rothTspPct) / 100);
  const limits    = limitsOn();
  const tspMax    = (isCzte ? limits.annualAdditions : limits.tspElective) / 12;
  const tspCapped = tspWanted > tspMax;
  const tspScale  = tspCapped ? tspMax / tspWanted : 1;
  const traditionalTsp = tspEligiblePay * (tspContribPct / 100) * tspScale;
  const rothTsp        = tspEligiblePay * (rothTspPct / 100) * tspScale;
  const tsp            = traditionalTsp + rothTsp;
  // SGLI (Servicemembers' Group Life Insurance) only covers members while
  // actively serving — it terminates at separation/retirement (with a 120-
  // day free extension, then an option to convert to VGLI, an entirely
  // separate policy this app doesn't model as a payroll deduction). A
  // retiree was previously charged the active-duty SGLI premium every
  // month with no way to remove it apart from the unrelated sglOptOut
  // toggle, which most retirees would have no reason to know to flip.
  // Also never applies to a pure civilian (serviceStatus === 'civilian',
  // never served) — SGLI is a uniformed-service-only benefit, and unlike
  // TSP/BAH/BAS above (which zero out naturally because they're computed
  // off `basePay`, itself 0 for a civilian), SGLI is a flat dollar amount
  // that doesn't zero out on its own. A pure civilian was being charged
  // the same $26/mo as an active-duty member with no military affiliation
  // at all to justify it.
  const sgli = (!isRetired && !isCivilianOnly && !sglOptOut) ? SGLI_MONTHLY : 0;
  // FSGLI rides on the member's own SGLI and is only for a spouse.
  const fsgliEligible = sgli > 0 && hasSpouse;
  const fsgli = fsgliEligible && fsgliChoice && fsgliChoice !== 'none' ? FSGLI_100K[fsgliChoice] : 0;
  const fsgliNotSet = fsgliEligible && fsgliChoice == null;
  // BRS service contribution on military pay only (never GS or retired pay).
  const militaryTspPay = (!gsActive && !isRetired && !isCivilianOnly) ? basePay : 0;
  const memberTspPct = militaryTspPay > 0 ? (tsp / militaryTspPay) * 100 : 0;
  const tspGovernment = isBrs && militaryTspPay > 0 ? militaryTspPay * brsGovernmentTspPct(memberTspPct, yos) / 100 : 0;
  const tspBrsZeroHint = !!isBrs && militaryTspPay > 0 && tsp === 0;
  // SBP (Survivor Benefit Plan) is the retiree-side analog: an opt-in
  // premium against retired pay, never active-duty pay. See sbpCalc.ts.
  const sbp = (isRetired && sbpEnabled) ? calcSbpPremium(basePay, sbpCoveragePct) : 0;

  // Combined federal tax on basePay + GS wages together (not two separate
  // brackets) — stacking GS income on top of retired pay pushes the whole
  // household into a higher marginal bracket, and computing each source's
  // tax independently would understate that. czteExcluded (see above) comes
  // off basePay first — FICA still applies to it (CZTE only excludes
  // INCOME tax, federal and state; Social Security/Medicare are unaffected).
  //
  // Special pays, IDP and CONUS COLA are taxable income except in a combat-zone
  // month, when CZTE excludes the pays. Traditional TSP and the SBP premium are
  // pre-tax, so they come off taxable income — leaving them in overstated tax
  // for anyone contributing. BAH, BAS, FSA and overseas COLA are untaxed.
  const taxablePays = (isCzte ? 0 : specialPays + idp) + taxableCola;
  // FICA is on combined wages (the Social Security cap applies to the person,
  // not each paycheck). For the military only basic pay and drill pay are FICA
  // wages, not special pays, bonuses or IDP (26 USC 3121(i)(2); DoD FMR 7A
  // Ch. 45). Retired pay is not wages.
  const milWages = isRetired ? 0 : basePay;
  const fica    = ficaMonthly(milWages + gsGrossMonthly);
  const taxableBasePay = basePay - czteExcluded - vaWaiver;
  const fedTaxableMonthly = Math.max(0, taxableBasePay + taxablePays + gsGrossMonthly - traditionalTsp - sbp);
  // Children feed the Child Tax Credit and, for an unmarried parent, head-
  // of-household filing. Every child is counted; one 17 or older doesn't
  // actually qualify for the credit, so this can understate tax for them.
  const fedTax  = estimateFedTax(fedTaxableMonthly * 12, hasSpouse, numChildren);
  // Military retirement pay exemptions are a materially different (and
  // generally more generous) list than active-duty exemptions — see
  // getRetirementStateTaxRate's own comment in data/state-tax.ts. Using the
  // active-duty table here would show retirees in e.g. Kansas or Utah a
  // state tax deduction on their pension that doesn't actually apply. A
  // stacked GS paycheck is ordinary civilian wage income, though — it always
  // uses the regular rate even when basePay (the pension portion) doesn't.
  //
  // Several states (CA, NY, NJ, PA, OH, ...) exempt active-duty pay only
  // while the member is stationed outside the state, so the duty station's
  // state matters too. A deployed member is outside every state.
  const dutyStationState = deploymentLoc
    ? 'DEPLOYED'
    : (getInstallationById(dutyStationId) ?? getInstallationByZip(mhaZip))?.state;
  const stateRate      = isRetired
    ? getRetirementStateTaxRate(stateResidence)
    : isCivilianOnly ? 0 : getActiveDutyStateTaxRate(stateResidence, dutyStationState);
  const gsStateRate     = getCivilianStateTaxRate(stateResidence);
  const drillExemptMonthly = isDrillOnly ? (getStateTaxInfo(stateResidence)?.drillPayExemptAnnual ?? 0) / 12 : 0;
  // A few states exclude a dollar amount of retired pay (GA $65k, CA $20k, KY $31,110): taxed above it.
  const retireExemptMonthly = isRetired ? getRetirementExemptAnnual(stateResidence) / 12 : 0;
  // Traditional TSP is pre-tax for state tax too, except in the states that tax it. It comes off
  // whichever paycheck it is deducted from.
  const stateTsp = stateTaxesTsp(stateResidence) ? 0 : traditionalTsp;
  const stateTaxableMil = Math.max(0, taxableBasePay + taxablePays - drillExemptMonthly - retireExemptMonthly - (gsActive ? 0 : stateTsp));
  const stateTax       = stateTaxableMil * stateRate + Math.max(0, gsGrossMonthly - (gsActive ? stateTsp : 0)) * gsStateRate;
  // TDP (TRICARE Dental Program) is a uniformed-services-only benefit — it
  // has no equivalent for someone who has never served, so `hasDentalFamily`
  // is meaningless for a pure civilian. (A retiree who's alsoGsCivilian can
  // still enroll in TDP as a retiree, same as any other retiree — this only
  // excludes serviceStatus === 'civilian'.) Federal civilians get dental
  // through FEDVIP instead, an entirely different enrollee-pays-full-premium
  // plan this app doesn't model — see the civilian-only gating of the
  // "Family Dental Plan" toggle itself in EditPayModal for the matching fix.
  // Retirees are NOT eligible for TDP (they use FEDVIP, paid in full and not
  // modeled here) — matches the TRICARE estimator, which already charges
  // retirees $0 for TDP. This used to bill a retiree the active-duty family rate.
  const dental   = (hasDentalFamily && !isCivilianOnly && !isRetired) ? dentalFamilyRate(payGrade) : 0;
  // The GS paycheck's share of the (possibly capped) FICA total above.
  const gsFica = milWages + gsGrossMonthly > 0 ? fica * (gsGrossMonthly / (milWages + gsGrossMonthly)) : 0;
  const fersRate = gsGrossMonthly > 0 ? fersContributionRate(civilianStartDate) : 0;
  const fers = gsGrossMonthly * fersRate;

  const totalDeductions = fica + fedTax + stateTax + tsp + sgli + fsgli + sbp + dental + fers + vaWaiver + extraDeductions;
  const netPay = grossPay - totalDeductions;

  return {
    basePay, bah, bas,
    cola, colaTracked, colaTaxable: taxableCola > 0,
    specialPays,
    extraIncome, grossPay,
    fica, fedTax, stateTax, tsp, tspCapped, traditionalTsp, rothTsp, tspGovernment, tspBrsZeroHint, sgli, fsgli, fsgliNotSet, sbp, dental,
    extraDeductions, totalDeductions, netPay,
    bahOverridden: overrides?.bahOverride != null,
    basOverridden: overrides?.basOverride != null,
    basePayOverridden: overrides?.basePayOverride != null,
    extraIncomeItems,
    extraDeductionItems,
    isOha: housing.isOha,
    ohaApproximate: housing.approximate,
    housingResolved: housing.resolved || overrides?.bahOverride != null,
    bahProtectedRate: mhaZip && !noActiveAllowances && housingStatus === 'off_base' && overrides?.bahOverride == null
      ? getHigherPriorBah(mhaZip, payGrade as PayGrade, familySepActive ? false : hasDependents)
      : null,
    isRetiredPay: isRetired,
    familySeparated: familySepActive,
    familyBah, familyBahResolved, fsa,
    alsoGsCivilian: gsActive,
    gsGrossMonthly, gsFica,
    fers, fersRatePct: Math.round(fersRate * 1000) / 10,
    isDeployed: !!deploymentLoc,
    deploymentLocationLabel: deploymentLoc?.label,
    isCzte,
    idp,
    czteExcluded,
    isDrillPay: isDrillOnly,
    drillsPerMonth,
    retiredPayPct: Math.round(retiredPct * 100),
    retiredPayFromHistory: !!retiredMath?.fromHistory,
    retiredHigh3: retiredMath?.high3 ?? 0,
    retiredAccrualRate: retiredMath?.accrualRate ?? 0,
    retiredColaFactor: retiredMath?.colaFactor ?? 1,
    retiredInitialMonthly: retiredMath?.initialMonthly ?? 0,
    retiredFromReserve: !!reservePts && reservePts > 0,
    vaDisability, vaWaiver, vaRatingPct: vaDisability > 0 ? vaDisabilityPercent : 0,
  };
}

export function fmtPay(n: number): string {
  return `$${Math.round(n).toLocaleString()}`;
}

/**
 * Estimated monthly drill pay for Reserve/Guard members.
 * Each drill period (UTA/IDT) = 1/30 of monthly basic pay — matching the
 * canonical calculation used in the Reserves screen (app/reserves.tsx).
 * A standard battle assembly weekend = 4 drill periods.
 */
export function getDrillPay(payGrade: string, yos: number, drillsPerMonth: number): number {
  const monthlyBasicPay = getBasicPay(payGrade as any, yos);
  const perDrill = monthlyBasicPay / 30;
  return perDrill * drillsPerMonth;
}
