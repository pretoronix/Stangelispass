import { useCallback } from "react";
import { Alert, Platform, Share } from "react-native";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import { reportError } from "@/utils/logger";
import { buildRankingText, type RankingTextInput } from "@/utils/rankingText";

type SharedRound = { name: string; drink_mode?: string | null };

/**
 * Shares the ranking of a round as text (copies it on web). Not as a link: only
 * people in the round could open it, and messengers do not make app links
 * tappable.
 */
export function useShareLeaderboard(
  round: SharedRound | null | undefined,
  counts: RankingTextInput["counts"],
) {
  return useCallback(async () => {
    if (!round) return;
    const text = buildRankingText({
      eventName: round.name,
      drinkMode: round.drink_mode,
      counts,
    });
    if (!text) {
      Alert.alert(
        "No Ranking Yet",
        `Nobody has logged a ${drinkWord(getDrinkMode(round.drink_mode))} in this round.`,
      );
      return;
    }

    if (Platform.OS === "web") {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          Alert.alert("Ranking Copied", "The ranking is on your clipboard.");
          return;
        } catch (error) {
          reportError(error as Error, {
            scope: "useShareLeaderboard",
            action: "copy_ranking",
          });
        }
      }
      Alert.alert("Ranking", text);
      return;
    }

    try {
      await Share.share({ message: text });
    } catch (error) {
      reportError(error as Error, {
        scope: "useShareLeaderboard",
        action: "share_ranking",
      });
      Alert.alert("Error", "Failed to share the ranking.");
    }
  }, [round, counts]);
}
