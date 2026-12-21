import { useCallback } from "react";
import { Platform, Alert, Share } from "react-native";
import { getLeaderboardLinks } from "@/utils/links";
import { reportError } from "@/utils/logger";

interface UseHomeActionsProps {
  currentUser: any;
  activeEvent: any;
  eventPermissions: any;
  startEvent: (name: string, type: string) => Promise<void>;
  eventActions: any;
  beerCounts: any[];
  selectRandomPayer: (counts: any[]) => any;
  showAdminRequired: (msg: string) => void;
  showNoActiveRound: (msg: string) => void;
  /** Paywall; `retry` re-runs the action after a successful purchase. */
  showPassRequired: (retry: () => void) => void;
}

export function useHomeActions({
  currentUser,
  activeEvent,
  eventPermissions,
  startEvent,
  eventActions,
  beerCounts,
  selectRandomPayer,
  showAdminRequired,
  showNoActiveRound,
  showPassRequired,
}: UseHomeActionsProps) {
  const handleWhoPays = useCallback(
    () => selectRandomPayer(beerCounts),
    [beerCounts, selectRandomPayer],
  );

  const handleShareLeaderboard = useCallback(async () => {
    if (!activeEvent?.id) {
      showNoActiveRound("Start a round before sharing the leaderboard.");
      return;
    }

    const { nativeUrl, webUrl } = getLeaderboardLinks(activeEvent.id);

    if (Platform.OS === "web") {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(webUrl);
          Alert.alert("Link Copied", "Leaderboard link copied to clipboard.");
          return;
        } catch (error) {
          reportError(error as Error, {
            scope: "useHomeActions",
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
        scope: "useHomeActions",
        action: "share_leaderboard",
      });
      Alert.alert("Error", "Failed to share leaderboard link.");
    }
  }, [activeEvent?.id, showNoActiveRound]);

  const handleStartRound = useCallback(async (): Promise<void> => {
    if (!currentUser) {
      eventActions.openNamePrompt("start_round");
      return;
    }
    if (!eventPermissions.canManageEvent) {
      showAdminRequired("Only admins can start a round and invite others.");
      return;
    }
    try {
      await startEvent("Night Out", "day");
    } catch (_e) {
      if ((_e as Error)?.message === "NO_EVENT_CREDITS") {
        showPassRequired(() => {
          handleStartRound().catch(() => undefined);
        });
        return;
      }
      Alert.alert("Error", "Failed to start round. Please try again.");
    }
  }, [
    currentUser,
    eventActions,
    eventPermissions.canManageEvent,
    startEvent,
    showAdminRequired,
    showPassRequired,
  ]);

  return {
    handleWhoPays,
    handleShareLeaderboard,
    handleStartRound,
  };
}
