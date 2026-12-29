/**
 * Which calendar year's tables apply on a given day. Jan 1 tables (tax
 * brackets, IRS limits) ship for BOTH years and are picked by date, the same
 * way bahYearOn() picks BAH, so the 2027 figures take effect on the phone's
 * own clock on Jan 1 instead of waiting for an update to be published and
 * opened. Add a year here when its tables are added to the data files.
 */
export type RateYear = 2026 | 2027;

// Plain literals so scripts/rate-check can read LATEST_RATE_YEAR.
export const FIRST_RATE_YEAR = 2026;
export const LATEST_RATE_YEAR = 2027;

export function rateYearOn(on: Date = new Date()): RateYear {
  const y = on.getFullYear();
  if (y >= LATEST_RATE_YEAR) return LATEST_RATE_YEAR as RateYear;
  return FIRST_RATE_YEAR as RateYear;
}
