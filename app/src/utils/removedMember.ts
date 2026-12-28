import { Alert } from "react-native";
import { getEventMembership } from "@/services/supabase";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";

/**
 * Whether somebody was removed from the round; explains it if so. The server
 * takes no drinks for them, from nobody, until an organizer adds them again.
 * False also if the check fails: then the server decides.
 */
export async function refuseRemovedMember(
  eventId: string,
  userId: string,
  userName?: string,
  drinkMode?: string | null,
): Promise<boolean> {
  try {
    const { membership } = await getEventMembership(eventId, userId);
    if (membership?.status !== "removed") return false;
  } catch {
    return false;
  }
  const drinks = drinkWord(getDrinkMode(drinkMode), 0);
  Alert.alert(
    "Not in This Round",
    `${userName || "This member"} was removed from the round, so no ${drinks} can be added. The organizer can add them again in Settings, under "Event Administration".`,
  );
  return true;
}
