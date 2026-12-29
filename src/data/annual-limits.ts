/**
 * IRS retirement-account limits — the single source for every screen and tip
 * that quotes them (they used to be typed into ~8 strings separately, so next
 * year's update would have missed some).
 *
 * Both tax years ship and the one in force is picked by date (rateYearOn), so
 * the new limits apply on Jan 1 without a timed release.
 *  - 2026: IRS Notice 2025-67.
 *  - 2027: IRS Notice 2026-66 (IR-2026-136).
 * The IRS publishes the next year's limits around November.
 */
import { RateYear, rateYearOn } from './rate-year';

export interface AnnualLimits {
  year: RateYear;
  tspElective: number;       // employee deferrals, traditional + Roth combined
  tspCatchup50: number;      // age 50+ (and 64+)
  tspSuperCatchup60to63: number; // ages 60–63 (SECURE 2.0)
  annualAdditions: number;   // all contributions incl. tax-exempt combat-zone pay (IRC 415(c))
  ira: number;
  iraCatchup50: number;
}

const LIMITS: Record<RateYear, AnnualLimits> = {
  2026: { year: 2026, tspElective: 24_500, tspCatchup50: 8_000, tspSuperCatchup60to63: 11_250, annualAdditions: 72_000, ira: 7_500, iraCatchup50: 1_100 },
  2027: { year: 2027, tspElective: 25_500, tspCatchup50: 8_500, tspSuperCatchup60to63: 11_750, annualAdditions: 75_000, ira: 7_500, iraCatchup50: 1_100 },
};

export function limitsOn(on: Date = new Date()): AnnualLimits {
  return LIMITS[rateYearOn(on)];
}

// Values in force when the app loaded — for display text. Calculations should
// call limitsOn() so they follow the date they are computing for.
const current = limitsOn();
export const LIMITS_YEAR             = current.year;
export const TSP_ELECTIVE_LIMIT      = current.tspElective;
export const TSP_CATCHUP_50          = current.tspCatchup50;
export const TSP_SUPER_CATCHUP_60_63 = current.tspSuperCatchup60to63;
export const ANNUAL_ADDITIONS_LIMIT  = current.annualAdditions;
export const IRA_LIMIT               = current.ira;
export const IRA_CATCHUP_50          = current.iraCatchup50;

export const usd = (n: number) => `$${n.toLocaleString('en-US')}`;
