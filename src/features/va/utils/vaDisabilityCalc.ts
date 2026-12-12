/**
 * VA disability combined rating ("whole person" method).
 * Rates: effective Dec 1, 2026 (3.6% COLA).
 * Source: 38 CFR §4.25 (combined ratings), 38 CFR §4.26 (bilateral factor).
 * Verify at va.gov/disability/compensation-rates.
 */

// When the tables below took effect. VA compensation changes every Dec 1 (the
// Social Security COLA); scripts/rate-check flags this once it's a year old.
export const VA_COMP_EFFECTIVE_DATE = '2026-12-01';

// Monthly compensation — veteran alone (no dependents)
export const VA_RATES_ALONE: Record<number, number> = {
  10:   186.92,
  20:   369.50,
  30:   572.36,
  40:   824.49,
  50:  1173.68,
  60:  1486.68,
  70:  1873.55,
  80:  2177.83,
  90:  2447.34,
 100:  4080.37,
};

// Additional monthly amounts for dependents (30%+ only)
// Format: { rating: { withSpouse, withSpouseAndChild, perChild, ... } }
export interface DependentAdder {
  withSpouse: number;
  withSpouseAndChild: number;
  noSpouseOneChild: number;
  perAdditionalChild: number;
}

export const VA_DEP_ADDERS: Record<number, DependentAdder> = {
  30:  { withSpouse: 68.00, withSpouseAndChild: 118.00, noSpouseOneChild: 45.00, perAdditionalChild: 33.00 },
  40:  { withSpouse: 91.00, withSpouseAndChild: 157.00, noSpouseOneChild: 60.00, perAdditionalChild: 45.00 },
  50:  { withSpouse: 113.00, withSpouseAndChild: 197.00, noSpouseOneChild: 76.00, perAdditionalChild: 56.00 },
  60:  { withSpouse: 136.00, withSpouseAndChild: 236.00, noSpouseOneChild: 91.00, perAdditionalChild: 67.00 },
  70:  { withSpouse: 159.00, withSpouseAndChild: 275.00, noSpouseOneChild: 106.00, perAdditionalChild: 79.00 },
  80:  { withSpouse: 182.00, withSpouseAndChild: 315.00, noSpouseOneChild: 121.00, perAdditionalChild: 90.00 },
  90:  { withSpouse: 204.00, withSpouseAndChild: 354.00, noSpouseOneChild: 136.00, perAdditionalChild: 101.00 },
 100:  { withSpouse: 227.50, withSpouseAndChild: 394.10, noSpouseOneChild: 152.14, perAdditionalChild: 113.04 },
};

// "Added amounts" table — spouse receiving Aid & Attendance, and each
// additional child over 18 in a VA-qualifying school (a materially higher
// rate than a regular additional child under VA_DEP_ADDERS.perAdditionalChild
// — these are NOT the same adder). Only meaningful at 30%+, same as above.
// Source: va.gov/disability/compensation-rates/veteran-rates/ "Added amounts" table.
export const VA_SPOUSE_AA_ADDER: Record<number, number> = {
  30: 62.00, 40: 83.00, 50: 105.00, 60: 125.00,
  70: 146.00, 80: 166.00, 90: 188.00, 100: 208.66,
};
export const VA_SCHOOL_CHILD_ADDER: Record<number, number> = {
  30: 109.00, 40: 146.00, 50: 182.00, 60: 219.00,
  70: 255.00, 80: 292.00, 90: 328.00, 100: 365.14,
};

// Dependent-parent adders — derived from va.gov's published combined
// totals ("veteran with 1 child + 1 parent" / "+ 2 parents") minus the
// veteran-with-1-child total, since va.gov doesn't publish these as a
// standalone line item.
export interface ParentAdder {
  oneParent: number;
  twoParents: number; // total for 2 parents, NOT 2x oneParent (VA tapers it)
}
export const VA_PARENT_ADDERS: Record<number, ParentAdder> = {
  30:  { oneParent: 54.00, twoParents: 108.00 },
  40:  { oneParent: 73.00, twoParents: 146.00 },
  50:  { oneParent: 91.00, twoParents: 182.00 },
  60:  { oneParent: 109.00, twoParents: 218.00 },
  70:  { oneParent: 127.00, twoParents: 254.00 },
  80:  { oneParent: 146.00, twoParents: 292.00 },
  90:  { oneParent: 164.00, twoParents: 328.00 },
 100:  { oneParent: 182.58, twoParents: 365.16 },
};

export interface RatingInput {
  id: string;
  pct: number;   // 0–100 in steps of 10
  // Which paired extremity this disability affects, if any. Only set this
  // when the condition is in an arm or leg — the VA bilateral factor (38
  // CFR §4.26) applies when a veteran has at least one rated disability of
  // a LEFT extremity and at least one of a RIGHT extremity (arms and legs
  // both count, in any combination — it isn't limited to "both arms" or
  // "both legs" specifically). Leave unset for a condition that isn't
  // limb-specific (back, hearing, PTSD, etc) — those are never part of the
  // bilateral group.
  limb?: 'left_arm' | 'right_arm' | 'left_leg' | 'right_leg';
}

/**
 * Combines a list of raw percentages using the VA "whole person" method:
 * sort descending, apply each to the remaining "whole person" efficiency.
 * This is the same math 38 CFR §4.25's combined ratings table produces and
 * is associative/commutative, which is what lets the bilateral factor below
 * combine a sub-group first and then fold the result back in with the rest.
 */
function combineExact(pcts: number[]): number {
  if (pcts.length === 0) return 0;
  const sorted = [...pcts].sort((a, b) => b - a);
  // 38 CFR 4.25: the VA combines two ratings at a time, largest first, and
  // rounds each intermediate result to a WHOLE number before the next pairing.
  // Rounding only once at the end (exact math) lands a full 10% step low for
  // some combinations, e.g. 30+20+10+10 is 55 -> 60, not 54.6 -> 50.
  let current = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    current = Math.round(current + (100 - current) * (sorted[i] / 100));
  }
  return Math.min(100, current);
}

/** Exposed for the on-screen walkthrough so it shows the same rounded steps. */
export const combineVaRatings = combineExact;

/**
 * Computes combined VA disability rating, including the bilateral factor
 * (38 CFR §4.26) when applicable.
 *
 * Bilateral factor: applies when BOTH arms, or BOTH legs, are rated. An arm
 * plus a leg does not qualify. The qualifying ratings (all four if both pairs
 * qualify) are combined first, 10% of that value is added once, and the result
 * is combined with everything else. 38 CFR 4.26(d): it is left out when that
 * gives the veteran a higher combined value.
 */
export function bilateralGroup(ratings: RatingInput[]): RatingInput[] {
  const has = (limb: NonNullable<RatingInput['limb']>) => ratings.some((r) => r.limb === limb);
  const arms = has('left_arm') && has('right_arm');
  const legs = has('left_leg') && has('right_leg');
  return ratings.filter((r) =>
    (arms && (r.limb === 'left_arm' || r.limb === 'right_arm'))
    || (legs && (r.limb === 'left_leg' || r.limb === 'right_leg')));
}
export function combinedRating(ratings: RatingInput[]): {
  exact: number;
  rounded: number;
  remaining: number;
  bilateralApplied: boolean;
  // The 10% bilateral add-on amount (percentage points), for display only.
  bilateralBonus: number;
} {
  if (ratings.length === 0) return { exact: 0, rounded: 0, remaining: 100, bilateralApplied: false, bilateralBonus: 0 };

  const limbRatings = bilateralGroup(ratings);
  const otherRatings = ratings.filter((r) => !limbRatings.includes(r));
  const plain = combineExact(ratings.map((r) => r.pct));

  let exact = plain;
  let bilateralBonus = 0;
  let bilateralApplied = false;

  if (limbRatings.length > 0) {
    const bilateralSubtotal = combineExact(limbRatings.map((r) => r.pct));
    // 38 CFR 4.26: add 10% of the combined value, round to a whole number, and
    // treat the result as one disability (never above 100).
    const bilateralValue = Math.min(100, Math.round(bilateralSubtotal * 1.1));
    const withFactor = combineExact([...otherRatings.map((r) => r.pct), bilateralValue]);
    if (withFactor >= plain) {
      exact = withFactor;
      bilateralApplied = true;
      bilateralBonus = bilateralValue - bilateralSubtotal;
    }
  }

  const remaining = Math.max(0, 100 - exact);
  const rounded = Math.min(100, Math.round(exact / 10) * 10);
  return { exact, rounded, remaining, bilateralApplied, bilateralBonus };
}

export function monthlyCompensation(
  roundedRating: number,
  hasSpouse: boolean,
  numChildren: number,
): number {
  const base = VA_RATES_ALONE[roundedRating] ?? 0;
  if (roundedRating < 30 || (!hasSpouse && numChildren === 0)) return base;

  const adder = VA_DEP_ADDERS[roundedRating];
  if (!adder) return base;

  let add = 0;
  if (hasSpouse && numChildren > 0) {
    add = adder.withSpouseAndChild + (numChildren - 1) * adder.perAdditionalChild;
  } else if (hasSpouse) {
    add = adder.withSpouse;
  } else if (numChildren > 0) {
    add = adder.noSpouseOneChild + (numChildren - 1) * adder.perAdditionalChild;
  }

  return base + add;
}

export interface VaDependentsDetailed {
  hasSpouse: boolean;
  // Spouse requires Aid & Attendance (housebound/needs regular aid) — an
  // additional flat adder on top of the normal spouse amount. Meaningless
  // without hasSpouse.
  spouseAidAttendance?: boolean;
  numChildren: number;        // children under 18 (or 18+ but NOT in qualifying school)
  numSchoolChildren?: number; // children 18-23 in a VA-recognized school program — a higher adder than a regular additional child
  numDependentParents?: 0 | 1 | 2;
}

export interface VaCompensationBreakdown {
  base: number;
  spouseAdd: number;
  spouseAaAdd: number;
  childrenAdd: number;
  schoolChildrenAdd: number;
  parentsAdd: number;
  total: number;
}

/**
 * Full dependent-aware VA compensation, including spouse Aid & Attendance,
 * school-age (18-23) children, and dependent parent(s) — none of which
 * `monthlyCompensation` above covers (kept as-is since 5 other call sites
 * across the app use its simple 3-arg signature for the common case).
 * Returns a line-item breakdown so the UI can show exactly what each
 * dependent added, not just a final number.
 */
export function monthlyCompensationDetailed(
  roundedRating: number,
  deps: VaDependentsDetailed,
): VaCompensationBreakdown {
  const base = VA_RATES_ALONE[roundedRating] ?? 0;
  const zero: VaCompensationBreakdown = { base, spouseAdd: 0, spouseAaAdd: 0, childrenAdd: 0, schoolChildrenAdd: 0, parentsAdd: 0, total: base };
  if (roundedRating < 30) return zero;

  const adder = VA_DEP_ADDERS[roundedRating];
  if (!adder) return zero;

  const { hasSpouse, spouseAidAttendance, numChildren, numSchoolChildren = 0, numDependentParents = 0 } = deps;
  const totalRegularChildren = numChildren; // under-18 / non-school children only

  let spouseAdd = 0;
  let childrenAdd = 0;
  if (hasSpouse && totalRegularChildren > 0) {
    spouseAdd = adder.withSpouseAndChild - adder.perAdditionalChild; // isolate the "spouse" portion of the combined rate
    childrenAdd = adder.perAdditionalChild * totalRegularChildren;
  } else if (hasSpouse) {
    spouseAdd = adder.withSpouse;
  } else if (totalRegularChildren > 0) {
    childrenAdd = adder.noSpouseOneChild + (totalRegularChildren - 1) * adder.perAdditionalChild;
  }

  const spouseAaAdd = (hasSpouse && spouseAidAttendance) ? (VA_SPOUSE_AA_ADDER[roundedRating] ?? 0) : 0;
  const schoolChildrenAdd = numSchoolChildren > 0 ? (VA_SCHOOL_CHILD_ADDER[roundedRating] ?? 0) * numSchoolChildren : 0;
  const parentAdder = VA_PARENT_ADDERS[roundedRating];
  const parentsAdd = !parentAdder ? 0
    : numDependentParents === 1 ? parentAdder.oneParent
    : numDependentParents === 2 ? parentAdder.twoParents
    : 0;

  const total = base + spouseAdd + spouseAaAdd + childrenAdd + schoolChildrenAdd + parentsAdd;
  return { base, spouseAdd, spouseAaAdd, childrenAdd, schoolChildrenAdd, parentsAdd, total };
}

export const VALID_RATINGS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
