import { parsePriceInput } from "@/utils/parsePriceInput";

export const MIN_WEIGHT_KG = 30;
export const MAX_WEIGHT_KG = 300;

/** Used by the BAC estimate, and shown in Settings, while no weight is set. */
export const DEFAULT_WEIGHT_KG = 75;

const isPlausibleWeightKg = (value: number) =>
  value >= MIN_WEIGHT_KG && value <= MAX_WEIGHT_KG;

/** The stored weight, or the default when it is missing or implausible. */
export const resolveWeightKg = (stored: number | null | undefined): number => {
  const value = Number(stored);
  return isPlausibleWeightKg(value) ? value : DEFAULT_WEIGHT_KG;
};

/**
 * Parses a typed body weight. Accepts a comma or a dot as decimal separator and
 * returns null for anything else or for a value outside the plausible range.
 */
export function parseWeightKg(input: string): number | null {
  // Same number syntax as prices, hence the shared parser.
  const value = parsePriceInput(input);
  if (value === null) return null;
  return isPlausibleWeightKg(value) ? value : null;
}
