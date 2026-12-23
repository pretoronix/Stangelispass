import { useCallback, useRef, useState } from "react";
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
import { confirmBeerForMember } from "@/utils/removedMember";
import { isRoundExpired, showRoundExpired } from "@/utils/roundExpiry";
import { isTimeoutError } from "@/utils/timeoutFetch";
import { createUuid } from "@/utils/uuid";
import type { OfflineMutation } from "@/hooks/useOfflineMutations";

/** How long a retry counts as the same beer as the unanswered try before. */
const UNCONFIRMED_BEER_MS = 5 * 60 * 1000;

type UseAddBeerActionParams = {
  currentUser: User | null;
  selectedUser: User | null;
  activeEvent: Event | null;
  /** Active members; anyone else is checked before a beer is logged. */
  memberIds: string[];
  canManageLogs: boolean;
  canCloseEvent: boolean;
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
  memberIds,
  canManageLogs,
  canCloseEvent,
  isOnline,
  addOfflineMutation,
  onAnimationStart,
  onAnimationStop,
  onUserCleared,
}: UseAddBeerActionParams) => {
  const [loading, setLoading] = useState(false);
  const queryClient = useQueryClient();
  // Beer whose saving was not confirmed. The next try sends the same id.
  const unconfirmed = useRef<{ key: string; id: string; at: number } | null>(
    null,
  );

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

    if (isRoundExpired(activeEvent)) {
      showRoundExpired(canCloseEvent);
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

    const beerKey = JSON.stringify(mutationPayload);
    const previous = unconfirmed.current;
    const beerId =
      previous?.key === beerKey &&
      Date.now() - previous.at < UNCONFIRMED_BEER_MS
        ? previous.id
        : createUuid();

    setLoading(true);
    try {
      if (
        isOnline &&
        !memberIds.includes(selectedUser.id) &&
        !(await confirmBeerForMember(
          activeEvent.id,
          selectedUser.id,
          selectedUser.name,
        ))
      ) {
        return;
      }
      onAnimationStart();
      if (!isOnline) {
        await addOfflineMutation({
          type: "addBeer",
          data: { ...mutationPayload, beerId },
        });
        onAnimationStop();
        Alert.alert("Queued", "Beer will be logged when you reconnect.");
        onUserCleared();
        return;
      }

      const { beer, newBadges, alreadySaved } = await addBeer(
        mutationPayload.userId,
        mutationPayload.addedBy,
        mutationPayload.eventId,
        beerId,
      );
      unconfirmed.current = null;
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

      if (alreadySaved) {
        Alert.alert(
          "Already Saved",
          `The first try had already saved this beer for ${selectedUser.name}. It was not added again.`,
        );
      }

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
      if (isTimeoutError(e)) {
        unconfirmed.current = { key: beerKey, id: beerId, at: Date.now() };
        queryClient.invalidateQueries({ queryKey: ["beers"] });
        Alert.alert(
          "No Answer From the Server",
          "The beer may not have been saved. Please try again; it will not be counted twice.",
        );
        reportError(e as Error, { scope: "add", action: "add_beer_timeout" });
        return;
      }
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
    canCloseEvent,
    canManageLogs,
    currentUser,
    isOnline,
    memberIds,
    onAnimationStart,
    onAnimationStop,
    onUserCleared,
    queryClient,
    selectedUser,
  ]);

  return { loading, handleAddBeer };
};
