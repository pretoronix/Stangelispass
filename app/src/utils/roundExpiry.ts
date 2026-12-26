import { Alert } from "react-native";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";

type Expiring = { expires_at?: string | null } | null | undefined;

export function isRoundExpired(event: Expiring, now = Date.now()): boolean {
  if (!event?.expires_at) return false;
  const expiresAt = new Date(event.expires_at).getTime();
  return Number.isFinite(expiresAt) && expiresAt <= now;
}

export function showRoundExpired(
  canCloseEvent: boolean,
  drinkMode?: string | null,
) {
  const drinks = drinkWord(getDrinkMode(drinkMode), 0);
  Alert.alert(
    "Round Expired",
    canCloseEvent
      ? `The time of this round is over, so no more ${drinks} can be added. Please end it on the Home tab.`
      : `The time of this round is over, so no more ${drinks} can be added. Please ask the organizer to end it.`,
  );
}
