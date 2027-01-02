import { Alert } from "react-native";
import { extendRoundInSupabase } from "@/services/events/lifecycle";
import type { Event } from "@/services/types";
import { reportError } from "@/utils/logger";
import { getExtendedEnd } from "@/utils/roundExpiry";

interface UseExtendRoundParams {
  activeEvent: Event | null;
  /** Whoever may end the round may also extend it. */
  canCloseEvent: boolean;
  /** Loads the round again; never rejects. */
  onExtended: () => void | Promise<unknown>;
}

/**
 * Asks and then extends the round to 3 days. Undefined when this person cannot
 * extend it.
 */
export function useExtendRound({
  activeEvent,
  canCloseEvent,
  onExtended,
}: UseExtendRoundParams): (() => void) | undefined {
  const end = canCloseEvent ? getExtendedEnd(activeEvent) : null;
  if (!activeEvent || !end) return undefined;

  const extend = async () => {
    try {
      if (!(await extendRoundInSupabase(activeEvent.id))) {
        Alert.alert(
          "Not Extended",
          "This round has ended or its 3 days are over.",
        );
      }
    } catch (e) {
      reportError(new Error("Failed to extend the round"), {
        scope: "useExtendRound",
        action: "extend_round",
        // A refusal by the server is a plain object, not an Error.
        metadata: { cause: (e as Error | null)?.message ?? String(e) },
      });
      Alert.alert(
        "Error",
        "Could not extend the round. Please check your connection and try again.",
      );
      return;
    }
    await onExtended();
  };

  const until = end.toLocaleString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
  return () =>
    Alert.alert(
      "Extend Round?",
      `"${activeEvent.name}" goes on until ${until}. This needs no extra pass.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Extend", onPress: () => void extend() },
      ],
    );
}
