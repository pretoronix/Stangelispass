import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { useQueryClient } from "@tanstack/react-query";
import { addBeer, Event, User } from "@/services/supabase";
import { BADGES } from "@/services/achievements";
import { isNotSignedInError } from "@/services/sessionFetch";
import { reportError } from "@/utils/logger";
import {
  showNoActiveRound,
  showNotAuthorized,
  showUnavailable,
} from "@/utils/add/addHelpers";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import { isRefusedByServer, showJoinFirst } from "@/utils/joinFirst";
import { refuseRemovedMember } from "@/utils/removedMember";
import { isRoundExpired, showRoundExpired } from "@/utils/roundExpiry";
import { isUndecidedRequest } from "@/utils/unansweredRequest";
import { createUuid } from "@/utils/uuid";
import type { OfflineMutation } from "@/hooks/useOfflineMutations";

type UseAddBeerActionParams = {
  currentUser: User | null;
  selectedUser: User | null;
  activeEvent: Event | null;
  /** Active members; anyone else is checked before a beer is logged. */
  memberIds: string[];
  membersLoading?: boolean;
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
  membersLoading,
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
  const inFlightRef = useRef(false);
  const badgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (badgeTimerRef.current !== null) {
        clearTimeout(badgeTimerRef.current);
        badgeTimerRef.current = null;
      }
    };
  }, []);

  const handleAddBeer = useCallback(async () => {
    if (inFlightRef.current) return;
    if (!selectedUser) return;
    const drink = getDrinkMode(activeEvent?.drink_mode);
    const one = drinkWord(drink);
    const many = drinkWord(drink, 0);
    if (!currentUser) {
      Alert.alert(
        "Select Profile",
        `Please select your profile in Settings before logging ${many}.`,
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
      showRoundExpired(canCloseEvent, activeEvent.drink_mode);
      return;
    }

    if (!canManageLogs && selectedUser.id !== currentUser.id) {
      showNotAuthorized(`Only admins can add ${many} for other users.`);
      return;
    }

    const mutationPayload = {
      userId: selectedUser.id,
      addedBy: currentUser.id,
      eventId: activeEvent.id,
    };

    const beerId = createUuid();
    const saveOnPhone = () =>
      addOfflineMutation({
        type: "addBeer",
        data: { ...mutationPayload, beerId },
      });

    inFlightRef.current = true;
    setLoading(true);
    try {
      const isMembersLoading =
        membersLoading ??
        queryClient.getQueryState(["event-members", activeEvent.id])?.status ===
          "pending";
      if (
        isOnline &&
        !isMembersLoading &&
        !memberIds.includes(selectedUser.id) &&
        (await refuseRemovedMember(
          activeEvent.id,
          selectedUser.id,
          selectedUser.name,
          activeEvent.drink_mode,
        ))
      ) {
        return;
      }
      onAnimationStart();
      if (!isOnline) {
        await saveOnPhone();
        onAnimationStop();
        Alert.alert(
          "Queued",
          `${drink.singular} will be logged when you reconnect.`,
        );
        onUserCleared();
        return;
      }

      const { beer, newBadges } = await addBeer(
        mutationPayload.userId,
        mutationPayload.addedBy,
        mutationPayload.eventId,
        beerId,
      );
      if (!beer) {
        onAnimationStop();
        showUnavailable(
          `${drink.singular} logging is unavailable until the database is ready.`,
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
        if (badgeTimerRef.current !== null) {
          clearTimeout(badgeTimerRef.current);
        }
        badgeTimerRef.current = setTimeout(() => {
          badgeTimerRef.current = null;
          Alert.alert(
            "🏆 Achievement Unlocked!",
            `You earned: ${badgeNames}\n\nAdded a ${one} for ${selectedUser.name}!`,
            [{ text: "Awesome!" }],
          );
        }, 500);
      }

      onUserCleared();
    } catch (e: any) {
      onAnimationStop();
      if (isUndecidedRequest(e) || isNotSignedInError(e)) {
        // The server may have it already: the same id is not counted twice.
        await saveOnPhone();
        Alert.alert(
          "Saved on This Phone",
          `The server did not answer. The ${one} for ${selectedUser.name} will be sent automatically, so you don't need to add it again.`,
        );
        onUserCleared();
        reportError(e as Error, {
          scope: "add",
          action: "add_beer_unanswered",
        });
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
        () => null,
      );
      const isPermissionError = isRefusedByServer(e);
      if (isPermissionError && selectedUser.id !== currentUser.id) {
        showJoinFirst(selectedUser.name);
      } else {
        Alert.alert(
          isPermissionError ? "Not Authorized" : "Error",
          isPermissionError
            ? `Your selected profile does not have permission to log this ${one} on this device.`
            : `Failed to add ${one}. Please try again.`,
        );
      }
      reportError(e as Error, { scope: "add", action: "add_beer" });
    } finally {
      inFlightRef.current = false;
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
    membersLoading,
    onAnimationStart,
    onAnimationStop,
    onUserCleared,
    queryClient,
    selectedUser,
  ]);

  return { loading, handleAddBeer };
};
