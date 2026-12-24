import { User } from "./types";
import { ELIMINATION_PER_MILLE_PER_HOUR } from "@/utils/bacCore";
import { estimateBacFromTimestamps } from "@/utils/bacCalculator";

/**
 * Blood alcohol estimate for a user, expressed in per mille (‰). Used by both
 * the home card and the profile card (which renders it in %).
 */

export interface BACStats {
  bac: number;
  canDrive: boolean;
  clearInHours: number;
}

// Swiss legal driving limit (‰).
const LEGAL_LIMIT_PER_MILLE = 0.5;

/**
 * `beerTimestamps` is null while the user's beers are not reliably known. The
 * same goes for an undefined weight: null means "not set" and uses the default,
 * undefined means the private fields have not been loaded yet.
 */
export const estimateBAC = (
  beerTimestamps: string[] | null,
  user: User | null,
): BACStats => {
  if (!user || !beerTimestamps || user.weight_kg === undefined)
    return { bac: 0, canDrive: false, clearInHours: 0 };

  const rawBac = estimateBacFromTimestamps(
    beerTimestamps,
    user.weight_kg,
    user.gender,
  );
  if (!Number.isFinite(rawBac)) {
    return { bac: 0, canDrive: false, clearInHours: 0 };
  }

  const bac = Number(rawBac.toFixed(2));

  return {
    bac,
    canDrive: bac < LEGAL_LIMIT_PER_MILLE,
    // Rounded up, so the time shown is never too short.
    clearInHours: Math.ceil((rawBac / ELIMINATION_PER_MILLE_PER_HOUR) * 10) / 10,
  };
};
