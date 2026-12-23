import { Alert } from "react-native";
import { getEventMembership } from "@/services/supabase";

/**
 * Asks before logging a beer for someone who was removed from the round.
 * Resolves to true when the beer may be logged, also if the check fails.
 */
export async function confirmBeerForMember(
  eventId: string,
  userId: string,
  userName?: string,
): Promise<boolean> {
  try {
    const { membership } = await getEventMembership(eventId, userId);
    if (membership?.status !== "removed") return true;
  } catch {
    return true;
  }
  return new Promise((resolve) =>
    Alert.alert(
      "Not in This Round",
      `${userName || "This member"} was removed from the round. Add the beer anyway?`,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Add Beer", onPress: () => resolve(true) },
      ],
    ),
  );
}
