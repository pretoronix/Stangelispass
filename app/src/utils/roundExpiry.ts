import { Alert } from "react-native";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import { PASS_TYPE_DURATIONS_DAYS } from "@/utils/settings/settingsConstants";

type Expiring = { expires_at?: string | null } | null | undefined;
type Round =
  | {
      id?: string;
      pass_type?: string;
      expires_at?: string | null;
      drink_mode?: string | null;
    }
  | null
  | undefined;

const EXTENSION_MS =
  (PASS_TYPE_DURATIONS_DAYS.week - PASS_TYPE_DURATIONS_DAYS.day) * 86_400_000;

export function isRoundExpired(event: Expiring, now = Date.now()): boolean {
  if (!event?.expires_at) return false;
  const expiresAt = new Date(event.expires_at).getTime();
  return Number.isFinite(expiresAt) && expiresAt <= now;
}

/**
 * New end of a one-day round that is extended to 3 days (`extend_round` on the
 * server), or null when it cannot be extended.
 */
export function getExtendedEnd(event: Round, now = Date.now()): Date | null {
  // The offline placeholder round ("local") exists only on this phone.
  if (!event?.expires_at || event.id === "local" || event.pass_type !== "day") {
    return null;
  }
  const end = new Date(event.expires_at).getTime() + EXTENSION_MS;
  return end > now ? new Date(end) : null;
}

export function showRoundExpired(event: Round, canCloseEvent: boolean) {
  const drinks = drinkWord(getDrinkMode(event?.drink_mode), 0);
  const action = getExtendedEnd(event) ? "extend or end" : "end";
  Alert.alert(
    "Round Expired",
    canCloseEvent
      ? `The time of this round is over, so no more ${drinks} can be added. Please ${action} it on the Home tab.`
      : `The time of this round is over, so no more ${drinks} can be added. Please ask the organizer to ${action} it.`,
  );
}
