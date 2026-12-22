import { useCallback, useState } from "react";
import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { useQueryClient } from "@tanstack/react-query";
import { addBeer, Event, User } from "@/services/supabase";
import { BADGES } from "@/services/achievements";
import { reportError } from "@/utils/logger";
import {
  showNoActiveRound,
  showNotAuthorized,
  showUnavailable,
} from "@/utils/add/addHelpers";
import type { OfflineMutation } from "@/hooks/useOfflineMutations";

type UseAddBeerActionParams = {
  currentUser: User | null;
  selectedUser: User | null;
  activeEvent: Event | null;
  canManageLogs: boolean;
  isOnline: boolean;
  addOfflineMutation: (
    mutation: Omit<OfflineMutation, "id" | "timestamp">,
  ) => Promise<void>;
  onAnimationStart: () => void;
  onAnimationStop: () => void;
  onUserCleared: () => void;
};

export const useAddBeerAction = ({
  currentUser,
  selectedUser,
  activeEvent,
  canManageLogs,
  isOnline,
  addOfflineMutation,
  onAnimationStart,
  onAnimationStop,
  onUserCleared,
}: UseAddBeerActionParams) => {
  const [loading, setLoading] = useState(false);
  const queryClient = useQueryClient();

  const handleAddBeer = useCallback(async () => {
    if (!selectedUser) return;
    if (!currentUser) {
      Alert.alert(
        "Select Profile",
        "Please select your profile in Settings before logging beers.",
      );
      return;
    }

    if (!activeEvent) {
      showNoActiveRound(
        "Please start a round from the Home screen before logging beers. ",
      );
      return;
    }

    if (!canManageLogs && selectedUser.id !== currentUser.id) {
      showNotAuthorized("Only admins can add beers for other users.");
      return;
    }

    const mutationPayload = {
      userId: selectedUser.id,
      addedBy: currentUser.id,
      eventId: activeEvent.id,
    };

    setLoading(true);
    onAnimationStart();

    try {
      if (!isOnline) {
        await addOfflineMutation({
          type: "addBeer",
          data: mutationPayload,
        });
        onAnimationStop();
        Alert.alert("Queued", "Beer will be logged when you reconnect.");
        onUserCleared();
        return;
      }

      const { beer, newBadges } = await addBeer(
        mutationPayload.userId,
        mutationPayload.addedBy,
        mutationPayload.eventId,
      );
      if (!beer) {
        onAnimationStop();
        showUnavailable(
          "Beer logging is unavailable until the database is ready.",
        );
        return;
      }

      // Immediately refresh leaderboard, history, and membership caches instead
      // of relying solely on Realtime delivery.
      queryClient.invalidateQueries({ queryKey: ["beers"] });
      queryClient.invalidateQueries({ queryKey: ["beer-counts"] });
      queryClient.invalidateQueries({ queryKey: ["event-game-stats"] });
      queryClient.invalidateQueries({ queryKey: ["event-leader-state"] });
      queryClient.invalidateQueries({ queryKey: ["event-members"] });
      queryClient.invalidateQueries({
        queryKey: ["beers", "user", mutationPayload.userId],
      });
      queryClient.invalidateQueries({
        queryKey: ["achievements", mutationPayload.userId],
      });

      if (newBadges.length > 0) {
        const badgeNames = newBadges
          .map((b) => BADGES[b]?.name || "Unknown")
          .join(", ");
        setTimeout(() => {
          Alert.alert(
            "🏆 Achievement Unlocked!",
            `You earned: ${badgeNames}\n\nAdded a beer for ${selectedUser.name}!`,
            [{ text: "Awesome!" }],
          );
        }, 500);
      }

      onUserCleared();
    } catch (e: any) {
      onAnimationStop();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
        () => null,
      );
      const isPermissionError = e?.code === "42501";
      Alert.alert(
        isPermissionError ? "Not Authorized" : "Error",
        isPermissionError
          ? "Your selected profile does not have permission to log this beer on this device."
          : "Failed to add beer. Please try again.",
      );
      reportError(e as Error, { scope: "add", action: "add_beer" });
    } finally {
      setLoading(false);
    }
  }, [
    activeEvent,
    addOfflineMutation,
    canManageLogs,
    currentUser,
    isOnline,
    onAnimationStart,
    onAnimationStop,
    onUserCleared,
    queryClient,
    selectedUser,
  ]);

  return { loading, handleAddBeer };
};
