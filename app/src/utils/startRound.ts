import { parsePriceInput } from "@/utils/parsePriceInput";
import type { User } from "@/services/types";
import { hasLifetimeAccess } from "@/services/eventPasses";
import { getEventPricingType } from "@/utils/eventPricing";
import type { PassType } from "@/utils/settings/settingsConstants";

export const DEFAULT_BEER_PRICE_INPUT = "5.00";
/** Upper limit of start_round() on the server. */
const MAX_BEER_PRICE = 1000;

export type RoundPassStatus =
  | { kind: "new_user" }
  | { kind: "lifetime" }
  | { kind: "free"; count: number }
  | { kind: "paid"; count: number }
  | { kind: "needs_pass" }
  | { kind: "unknown" };

/**
 * Summarises how the user can pay for the next round.
 * Returns `unknown` when a partial user object lacks credit columns (e.g.
 * offline/legacy fixtures) so the UI does not falsely block starting.
 */
export function getRoundPassStatus(
  user: Pick<
    User,
    | "free_event_credits"
    | "paid_event_credits_day"
    | "paid_event_credits_weekend"
    | "lifetime_pass"
    | "subscription_tier"
  > | null | undefined,
): RoundPassStatus {
  if (!user) return { kind: "new_user" };
  if (hasLifetimeAccess(user as User)) return { kind: "lifetime" };

  const hasCreditInfo =
    user.free_event_credits !== undefined ||
    user.paid_event_credits_day !== undefined ||
    user.paid_event_credits_weekend !== undefined;
  if (!hasCreditInfo) return { kind: "unknown" };

  const free = user.free_event_credits ?? 0;
  if (free > 0) return { kind: "free", count: free };

  const paid =
    (user.paid_event_credits_day ?? 0) + (user.paid_event_credits_weekend ?? 0);
  if (paid > 0) return { kind: "paid", count: paid };

  return { kind: "needs_pass" };
}

/** Duration preselected for a new round: the weekend from Friday to Sunday. */
export function getDefaultPassType(date: Date = new Date()): PassType {
  return getEventPricingType(date) === "weekend" ? "week" : "day";
}

/** Typed price of one beer; empty means the default, null means invalid. */
export function parseBeerPrice(input: string): number | null {
  const price = parsePriceInput(input.trim() || DEFAULT_BEER_PRICE_INPUT);
  if (price === null) return null;
  const rounded = Math.round(price * 100) / 100;
  return rounded > 0 && rounded <= MAX_BEER_PRICE ? rounded : null;
}

export const INVALID_BEER_PRICE_MESSAGE = `Beer price must be greater than 0 and at most ${MAX_BEER_PRICE}.`;

/** The server's reason for declining a start, or `fallback` for other errors. */
export function getStartFailureMessage(
  error: unknown,
  fallback: string,
): string {
  const { startRejection, message } = (error ?? {}) as {
    startRejection?: string;
    message?: string;
  };
  if (!startRejection || startRejection === "unavailable" || !message) {
    return fallback;
  }
  return /[.!?]$/.test(message) ? message : `${message}.`;
}
