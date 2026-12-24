import { useCallback } from "react";
import { Alert, Platform, Share } from "react-native";
import { getLeaderboardLinks } from "@/utils/links";
import { reportError } from "@/utils/logger";

/**
 * Shares the leaderboard link of a round (copies it on web). Only people in the
 * round can open it.
 */
export function useShareLeaderboard(eventId: string | undefined) {
  return useCallback(async () => {
    if (!eventId) return;
    const { nativeUrl, webUrl } = getLeaderboardLinks(eventId);

    if (Platform.OS === "web") {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(webUrl);
          Alert.alert("Link Copied", "Leaderboard link copied to clipboard.");
          return;
        } catch (error) {
          reportError(error as Error, {
            scope: "useShareLeaderboard",
            action: "copy_leaderboard_link",
          });
        }
      }
      Alert.alert("Leaderboard Link", webUrl);
      return;
    }

    try {
      await Share.share({
        message: webUrl,
        url: nativeUrl,
      });
    } catch (error) {
      reportError(error as Error, {
        scope: "useShareLeaderboard",
        action: "share_leaderboard",
      });
      Alert.alert("Error", "Failed to share leaderboard link.");
    }
  }, [eventId]);
}
