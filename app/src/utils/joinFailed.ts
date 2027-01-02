import { Alert } from "react-native";
import { getEventMembership } from "@/services/supabase";
import { isRefusedByServer } from "@/utils/joinFirst";

/** Answer of the server when a round was ended or its time is over. */
const isRoundOver = (error: unknown): boolean =>
  (error as { message?: unknown } | null)?.message === "round_over";

const wasRemoved = async (eventId: string, userId: string) => {
  try {
    const { membership } = await getEventMembership(eventId, userId);
    return membership?.status === "removed";
  } catch {
    return false;
  }
};

/** Says why joining a round failed. */
export async function showJoinFailed(
  error: unknown,
  eventId: string,
  userId: string,
): Promise<void> {
  if (isRoundOver(error)) {
    Alert.alert(
      "Round Over",
      "This round has ended or its time is over, so nobody can join any more.",
    );
  } else if (isRefusedByServer(error) && (await wasRemoved(eventId, userId))) {
    Alert.alert(
      "Not in This Round",
      "You were removed from this round. Only an organizer can add you again.",
    );
  } else {
    Alert.alert("Error", "Failed to join the round. Please try again.");
  }
}
