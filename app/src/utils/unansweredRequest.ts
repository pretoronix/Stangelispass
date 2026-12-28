import { isTimeoutError } from "@/utils/timeoutFetch";

/** How long a retry counts as the same beer as the unanswered try before. */
export const UNCONFIRMED_BEER_MS = 5 * 60 * 1000;

/** The database is starting, stopping, full or cut off, and decided nothing. */
const DATABASE_UNAVAILABLE_CODE = /^(PGRST00|08|53|57)/;

const DEFINITIVE_SERVER_ERROR_CODES = new Set([
  "42501",
  "22P02",
  "23503",
  "23505",
]);

/**
 * True when the server never answered (no connection, timeout): what was sent
 * may have been stored or not. False when it answered with a refusal.
 */
export function isUnansweredRequest(error: unknown): boolean {
  if (isTimeoutError(error)) return true;
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && DEFINITIVE_SERVER_ERROR_CODES.has(code)) {
    return false;
  }
  if (error instanceof TypeError) return true;
  const message =
    error instanceof Error
      ? error.message
      : String((error as { message?: unknown } | null)?.message ?? error ?? "");
  return /network|offline|fetch|timeout|abort|econnreset|socket|connection/i.test(
    message,
  );
}

/**
 * True when the database neither accepted nor refused: there was no answer, the
 * database is unavailable, or something else answered (error page of a server
 * that is down, login page of a Wi-Fi). What was sent may have been stored.
 */
export function isUndecidedRequest(error: unknown): boolean {
  if (isUnansweredRequest(error)) return true;
  const { code } = (error ?? {}) as { code?: unknown };
  if (code) return DATABASE_UNAVAILABLE_CODE.test(String(code));
  // supabase-js returns plain objects; what the database refuses has a code.
  return !!error && !(error instanceof Error);
}
