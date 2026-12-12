/**
 * Reads a typed money or number field. Accepts "5,000", "$5000" and "5 000".
 * Returns NaN for anything else, so callers can reject it instead of silently
 * saving the digits before the first comma.
 */
export function parseAmount(text: string): number {
  const clean = text.replace(/[$,\s]/g, '');
  return /^(\d+\.?\d*|\.\d+)$/.test(clean) ? Number(clean) : NaN;
}
