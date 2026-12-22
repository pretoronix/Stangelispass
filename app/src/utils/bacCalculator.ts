/**
 * Blood alcohol estimate from beer timestamps (Widmark, see `./bacCore`).
 * Both BAC cards use it; one shows per mille (‰), the other percent (%).
 */

import {
  ALCOHOL_GRAMS_PER_STANDARD_BEER,
  ELIMINATION_PER_MILLE_PER_HOUR,
  bacPerMille,
} from "./bacCore";
import { resolveWeightKg } from "./parseWeightKg";

const MS_PER_HOUR = 60 * 60 * 1000;

/**
 * Current estimate in per mille (‰). Walks from beer to beer: elimination stops
 * at 0, so a break never counts against beers drunk after it (ADR 0012).
 * Unclear input errs on the high side: an unreadable or future timestamp counts
 * as a beer drunk just now, and equal timestamps are separate beers.
 */
export const estimateBacFromTimestamps = (
  beerTimestamps: string[],
  weightKg: number | null | undefined,
  gender: string | null | undefined,
  now: number = Date.now(),
): number => {
  const times = beerTimestamps
    .map((timestamp) => {
      const time = Date.parse(timestamp);
      return Number.isNaN(time) ? now : Math.min(time, now);
    })
    .sort((a, b) => a - b);

  const perBeer = bacPerMille(
    ALCOHOL_GRAMS_PER_STANDARD_BEER,
    resolveWeightKg(weightKg),
    gender,
    0,
  );
  const eliminate = (bac: number, from: number, to: number) =>
    Math.max(
      0,
      bac - (ELIMINATION_PER_MILLE_PER_HOUR * (to - from)) / MS_PER_HOUR,
    );

  let bac = 0;
  let last = times[0] ?? now;
  for (const time of times) {
    bac = eliminate(bac, last, time) + perBeer;
    last = time;
  }
  return eliminate(bac, last, now);
};

/** Shown instead of a value of 0, which could be read as "sober" (ADR 0012). */
export const NO_BAC_ESTIMATE = "No estimate";

/**
 * Formats BAC as a percentage string (e.g. "0.050%")
 */
export const formatBAC = (bac: number): string => {
  return bac > 0 ? bac.toFixed(3) + "%" : NO_BAC_ESTIMATE;
};
