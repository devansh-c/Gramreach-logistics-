export const DEFAULT_FLAT_RATE_PER_KG = 20;

/**
 * Formats an INR amount using Indian numbering (e.g. ₹20, ₹1,000, ₹15.50).
 */
export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const rounded = Math.round(safe * 100) / 100;
  const hasDecimals = Math.abs(rounded - Math.trunc(rounded)) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

/**
 * Calculates delivery charge strictly using flat per-KG rate (default ₹20/KG).
 * No distance-based charges, hidden fees, or volumetric surcharges.
 */
export function calculateFlatDeliveryCharge(
  weightKg: number,
  ratePerKg: number = DEFAULT_FLAT_RATE_PER_KG
): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  const rate = Number.isFinite(ratePerKg) && ratePerKg > 0 ? ratePerKg : DEFAULT_FLAT_RATE_PER_KG;
  return Math.round(weightKg * rate * 100) / 100;
}

export function formatWeightKg(weightKg: number): string {
  if (!Number.isFinite(weightKg)) return '0';
  const rounded = Math.round(weightKg * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}
