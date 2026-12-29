/**
 * Reads a typed money or number field. Accepts "5,000", "$5000", "5 000", and
 * a decimal comma ("12,50"), which is what some phone regions put on the keypad.
 * Returns NaN for anything else, so callers can reject it instead of silently
 * saving the digits before the first comma.
 */
export function parseAmount(text: string): number {
  const clean = text.replace(/^([^.,]*),(\d{1,2})$/, '$1.$2').replace(/[$,\s]/g, '');
  return /^(\d+\.?\d*|\.\d+)$/.test(clean) ? Number(clean) : NaN;
}
