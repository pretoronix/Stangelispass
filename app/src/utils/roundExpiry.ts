import { Alert } from "react-native";

type Expiring = { expires_at?: string | null } | null | undefined;

export function isRoundExpired(event: Expiring, now = Date.now()): boolean {
  if (!event?.expires_at) return false;
  const expiresAt = new Date(event.expires_at).getTime();
  return Number.isFinite(expiresAt) && expiresAt <= now;
}

export function showRoundExpired(canCloseEvent: boolean) {
  Alert.alert(
    "Round Expired",
    canCloseEvent
      ? "The time of this round is over, so no more beers can be added. Please end it on the Home tab."
      : "The time of this round is over, so no more beers can be added. Please ask the organizer to end it.",
  );
}
