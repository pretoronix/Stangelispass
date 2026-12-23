import { parsePriceInput } from "@/utils/parsePriceInput";

export const DEFAULT_BEER_PRICE_INPUT = "5.00";
/** Upper limit of start_round() on the server. */
const MAX_BEER_PRICE = 1000;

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
