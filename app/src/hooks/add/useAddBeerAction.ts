import { useCallback, useEffect, useRef, useState } from "react";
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
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import { isRefusedByServer, showJoinFirst } from "@/utils/joinFirst";
import { confirmBeerForMember } from "@/utils/removedMember";
import { isRoundExpired, showRoundExpired } from "@/utils/roundExpiry";
import { isTimeoutError } from "@/utils/timeoutFetch";
import { createUuid } from "@/utils/uuid";
import type { OfflineMutation } from "@/hooks/useOfflineMutations";

/** How long a retry counts as the same beer as the unanswered try before. */
const UNCONFIRMED_BEER_MS = 5 * 60 * 1000;

const DEFINITIVE_SERVER_ERROR_CODES = new Set([
  "42501",
  "22P02",
  "23503",
  "23505",
]);

function isAmbiguousBeerError(error: unknown): boolean {
  if (isTimeoutError(error)) return true;
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && DEFINITIVE_SERVER_ERROR_CODES.has(code)) {
    return false;
  }
  if (error instanceof TypeError) return true;
  const message =
    error instanceof Error
      ? error.message
      : String((error as { message?: unknown } | null)?.message ?? error ?? "");
  return /network|offline|fetch|timeout|abort|econnreset|socket|connection/i.test(
    message,
  );
}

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
  // Beer whose saving was not confirmed. The next try sends the same id.
  const unconfirmed = useRef<{ key: string; id: string; at: number } | null>(
    null,
  );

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

    const beerKey = JSON.stringify(mutationPayload);
    const previous = unconfirmed.current;
    const beerId =
      previous?.key === beerKey &&
      Date.now() - previous.at < UNCONFIRMED_BEER_MS
        ? previous.id
        : createUuid();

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
        !(await confirmBeerForMember(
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
        await addOfflineMutation({
          type: "addBeer",
          data: { ...mutationPayload, beerId },
        });
        onAnimationStop();
        Alert.alert(
          "Queued",
          `${drink.singular} will be logged when you reconnect.`,
        );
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

      if (alreadySaved) {
        Alert.alert(
          "Already Saved",
          `The first try had already saved this ${one} for ${selectedUser.name}. It was not added again.`,
        );
      }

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
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
        () => null,
      );
      const isPermissionError = isRefusedByServer(e);
      const ambiguous = isAmbiguousBeerError(e);
      if (ambiguous) {
        unconfirmed.current = { key: beerKey, id: beerId, at: Date.now() };
        queryClient.invalidateQueries({ queryKey: ["beers"] });
      }
      if (isTimeoutError(e)) {
        Alert.alert(
          "No Answer From the Server",
          `The ${one} may not have been saved. Please try again; it will not be counted twice.`,
        );
        reportError(e as Error, { scope: "add", action: "add_beer_timeout" });
        return;
      }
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
