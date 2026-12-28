import { useEffect, useState } from "react";
import { isRoundExpired } from "@/utils/roundExpiry";

/** Longest delay setTimeout can count; beyond it the timer fires at once. */
const MAX_DELAY_MS = 2 ** 31 - 1;

/** Whether the time of the round is over; renders again at the moment it runs out. */
export function useRoundExpired(
  event: { expires_at?: string | null } | null | undefined,
): boolean {
  const [now, setNow] = useState(() => Date.now());
  const expiresAt = event?.expires_at;
  const expired = isRoundExpired(event);

  useEffect(() => {
    const left = expiresAt ? new Date(expiresAt).getTime() - Date.now() : NaN;
    if (!(left > 0)) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(left, MAX_DELAY_MS),
    );
    return () => clearTimeout(timer);
  }, [expiresAt, now]);

  return expired;
}
