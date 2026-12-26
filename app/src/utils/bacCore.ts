import { normalizeDrinkMode, type DrinkMode } from "./eventPresets";

/**
 * Shared Widmark BAC core.
 *
 * Single source of truth for the physiological constants and elimination math
 * used by the per-drink estimate in `utils/bacCalculator.ts`.
 */

export const ALCOHOL_GRAMS_PER_STANDARD_BEER = 13; // ~330ml @ 5% ABV
export const ELIMINATION_PER_MILLE_PER_HOUR = 0.15;

// Deliberately rough values: the app knows what a round serves, not what is in
// the glass. A mode may count more than a standard beer, never less.
export const ALCOHOL_GRAMS_PER_DRINK: Record<DrinkMode, number> = {
  beer: ALCOHOL_GRAMS_PER_STANDARD_BEER,
  prosecco: ALCOHOL_GRAMS_PER_STANDARD_BEER,
  all_drinks: ALCOHOL_GRAMS_PER_STANDARD_BEER,
  cocktails: 20,
};

/** Unknown or missing drink modes count as a standard beer. */
export const alcoholGramsFor = (drinkMode?: string | null): number =>
  ALCOHOL_GRAMS_PER_DRINK[normalizeDrinkMode(drinkMode)];

// Widmark distribution ratio (r) by gender. Anything else (neutral / other /
// unknown) uses the lower ratio, so a missing value gives the higher estimate.
const DISTRIBUTION_RATIO: Record<string, number> = {
  male: 0.68,
  female: 0.55,
};
const DEFAULT_DISTRIBUTION_RATIO = 0.55;

export const distributionRatioFor = (gender?: string | null): number =>
  (gender ? DISTRIBUTION_RATIO[gender] : undefined) ??
  DEFAULT_DISTRIBUTION_RATIO;

/**
 * Core Widmark estimate in per mille (‰):
 *   BAC(‰) = alcoholGrams / (weightKg * r) - elimination * hoursSinceStart
 * Clamped at 0, and returns 0 for non-positive weight or no alcohol. Negative
 * elapsed time (e.g. clock skew) is treated as 0 so it can never inflate the
 * estimate.
 */
export const bacPerMille = (
  alcoholGrams: number,
  weightKg: number,
  gender: string | null | undefined,
  hoursSinceStart: number,
): number => {
  if (
    !Number.isFinite(weightKg) ||
    !Number.isFinite(alcoholGrams) ||
    !Number.isFinite(hoursSinceStart) ||
    weightKg <= 0 ||
    alcoholGrams <= 0
  ) {
    return 0;
  }
  const r = distributionRatioFor(gender);
  const eliminated =
    ELIMINATION_PER_MILLE_PER_HOUR * Math.max(0, hoursSinceStart);
  const raw = alcoholGrams / (weightKg * r) - eliminated;
  return Number.isFinite(raw) ? Math.max(0, raw) : 0;
};
