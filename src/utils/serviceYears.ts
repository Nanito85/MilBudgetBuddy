/**
 * Years of service that keep up with the calendar.
 *
 * The profile stores YOS as a number, worked out from the enlistment date
 * once during onboarding (or typed by hand). Left alone it never changed, so
 * a member's pay step froze: an E-5 who passed 10 years still saw "over 8".
 * yosAsOf records the day that number was last right; each later launch adds
 * the anniversaries passed since then, which keeps any hand-entered
 * adjustment (prior service, a break) intact.
 */

/** Whole years from `fromIso` (YYYY-MM-DD) to `to`, counting a year once its anniversary has passed. */
export function completedYears(fromIso: string, to: Date): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fromIso);
  if (!m) return NaN;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let years = to.getFullYear() - y;
  const beforeAnniversary = to.getMonth() + 1 < mo || (to.getMonth() + 1 === mo && to.getDate() <= d);
  if (beforeAnniversary) years -= 1;
  return Math.max(0, years);
}

export function isoDay(on: Date): string {
  return `${on.getFullYear()}-${String(on.getMonth() + 1).padStart(2, '0')}-${String(on.getDate()).padStart(2, '0')}`;
}

/**
 * YOS today for a member on active duty or in the reserve. Returns the stored
 * value unchanged when there's no enlistment date or no yosAsOf to measure
 * from, or for anyone else (a retiree's YOS is fixed at retirement).
 */
export function currentYos(
  storedYos: number,
  enlistmentDate: string | undefined,
  yosAsOf: string | undefined,
  serviceStatus: string | undefined,
  today: Date = new Date(),
): number {
  if (serviceStatus !== 'active' && serviceStatus !== 'reserve') return storedYos;
  if (!enlistmentDate || !yosAsOf) return storedYos;
  const then = completedYears(enlistmentDate, new Date(`${yosAsOf}T12:00:00`));
  const now = completedYears(enlistmentDate, today);
  if (isNaN(then) || isNaN(now)) return storedYos;
  const advanced = storedYos + (now - then);
  return Math.min(40, Math.max(storedYos, advanced));
}
