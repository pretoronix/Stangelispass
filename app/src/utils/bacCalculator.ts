/**
 * Blood alcohol estimate from logged drinks (Widmark, see `./bacCore`).
 * Both BAC cards use it and show per mille (‰).
 */

import {
  ELIMINATION_PER_MILLE_PER_HOUR,
  alcoholGramsFor,
  bacPerMille,
} from "./bacCore";
import { resolveWeightKg } from "./parseWeightKg";

const MS_PER_HOUR = 60 * 60 * 1000;

export type LoggedDrink = {
  loggedAt: string;
  /** Drink mode of the round the drink belongs to. */
  drinkMode?: string | null;
};

/**
 * Current estimate in per mille (‰). Walks from drink to drink: elimination
 * stops at 0, so a break never counts against drinks after it (ADR 0012).
 * Unclear input errs on the high side: an unreadable or future timestamp counts
 * as a drink just now, and equal timestamps are separate drinks.
 */
export const estimateBacFromTimestamps = (
  drinks: LoggedDrink[],
  weightKg: number | null | undefined,
  gender: string | null | undefined,
  now: number = Date.now(),
): number => {
  const resolvedWeightKg = resolveWeightKg(weightKg);
  const doses = drinks
    .map(({ loggedAt, drinkMode }) => {
      const time = Date.parse(loggedAt);
      return {
        time: Number.isNaN(time) ? now : Math.min(time, now),
        bac: bacPerMille(alcoholGramsFor(drinkMode), resolvedWeightKg, gender, 0),
      };
    })
    .sort((a, b) => a.time - b.time);

  const eliminate = (bac: number, from: number, to: number) =>
    Math.max(
      0,
      bac - (ELIMINATION_PER_MILLE_PER_HOUR * (to - from)) / MS_PER_HOUR,
    );

  let bac = 0;
  let last = doses[0]?.time ?? now;
  for (const dose of doses) {
    bac = eliminate(bac, last, dose.time) + dose.bac;
    last = dose.time;
  }
  return eliminate(bac, last, now);
};

/** Shown instead of a value of 0, which could be read as "sober" (ADR 0012). */
export const NO_BAC_ESTIMATE = "No estimate";

/** Higher values come from absurd data; the cards only say "more than this". */
const MAX_SHOWN_PER_MILLE = 5;

export const exceedsShownPerMille = (bac: number): boolean =>
  bac > MAX_SHOWN_PER_MILLE;

/** Text of the estimate on the BAC cards, e.g. "0.33‰". */
export const formatPerMille = (bac: number): string => {
  if (exceedsShownPerMille(bac)) return `> ${MAX_SHOWN_PER_MILLE}‰`;
  return bac > 0 ? `${bac}‰` : NO_BAC_ESTIMATE;
};

/**
 * Formats BAC as a percentage string (e.g. "0.050%")
 */
export const formatBAC = (bac: number): string => {
  return bac > 0 ? bac.toFixed(3) + "%" : NO_BAC_ESTIMATE;
};
