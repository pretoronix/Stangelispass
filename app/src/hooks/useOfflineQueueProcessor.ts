import { useCallback, useEffect } from "react";
import { Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { loggedAtOf, type OfflineMutation } from "@/hooks/useOfflineMutations";
import { BADGES } from "@/services/achievements";
import { addBeer, removeBeer } from "@/services/beers";
import { ensureAnonymousSession } from "@/services/authSession";
import { findRoundRunningAt } from "@/services/events/activeRound";

type OfflineMutationsApi = {
  queue: OfflineMutation[];
  processQueue: (
    executor: (mutation: OfflineMutation) => Promise<void>,
  ) => Promise<void> | void;
  isProcessing: boolean;
};

/**
 * Processes queued offline mutations when the device is online.
 * Keep this hook mounted at the app root (AppProvider).
 */
export function useOfflineQueueProcessor(
  offline: OfflineMutationsApi,
  sessionReady = true,
) {
  const { isOnline } = useNetworkStatus();
  const queryClient = useQueryClient();
  const { queue, processQueue, isProcessing } = offline;

  const invalidateBeerCaches = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["beers"] });
    queryClient.invalidateQueries({ queryKey: ["beer-counts"] });
    queryClient.invalidateQueries({ queryKey: ["event-game-stats"] });
    queryClient.invalidateQueries({ queryKey: ["event-leader-state"] });
    queryClient.invalidateQueries({ queryKey: ["event-members"] });
    queryClient.invalidateQueries({ queryKey: ["achievements"] });
  }, [queryClient]);

  const execute = useCallback(
    async (mutation: OfflineMutation) => {
      try {
        if (mutation.type === "addBeer") {
          const { userId, addedBy, eventId, beerId } = mutation.data || {};
          if (!userId || !addedBy || !eventId) {
            throw new Error("Invalid addBeer payload");
          }
          const roundId =
            eventId === "local"
              ? await findRoundRunningAt(mutation.timestamp, addedBy)
              : eventId;
          if (!roundId) {
            // Retryable: a round may not have synced or started yet. The server
            // did answer, so the message must not sound like a lost connection
            // (see isUnansweredRequest).
            throw new Error("No active round found yet for this queued beer");
          }
          const result = await addBeer(
            userId,
            addedBy,
            roundId,
            beerId,
            loggedAtOf(mutation),
          );
          invalidateBeerCaches();
          const newBadges = result?.newBadges ?? [];
          if (newBadges.length > 0) {
            const badgeNames = newBadges
              .map((b) => BADGES[b]?.name || b)
              .join(", ");
            Alert.alert(
              "🏆 Achievement Unlocked!",
              `You earned: ${badgeNames}\n\nYour queued beer has been synced!`,
              [{ text: "Awesome!" }],
            );
          }
          return;
        }

        if (mutation.type === "removeBeer") {
          const { beerId } = mutation.data || {};
          if (!beerId) {
            throw new Error("Invalid removeBeer payload");
          }
          await removeBeer(beerId);
          invalidateBeerCaches();
        }
      } catch (error) {
        if ((error as { code?: unknown } | null)?.code === "42501") {
          await ensureAnonymousSession().catch(() => undefined);
          // Refused, so the drink is still there: show it again.
          if (mutation.type === "removeBeer") invalidateBeerCaches();
        }
        throw error;
      }
    },
    [invalidateBeerCaches],
  );

  useEffect(() => {
    if (!isOnline || !sessionReady || queue.length === 0 || isProcessing) return;

    const now = Date.now();
    const hasReadyMutation = queue.some(
      (m) => !m.nextRetryAt || m.nextRetryAt <= now,
    );

    if (hasReadyMutation) {
      void processQueue(execute);
      return;
    }

    const earliestNextRetryAt = queue.reduce<number | null>((min, m) => {
      if (!m.nextRetryAt) return min;
      return min === null ? m.nextRetryAt : Math.min(min, m.nextRetryAt);
    }, null);

    if (earliestNextRetryAt === null) return;

    const delayMs = Math.max(0, earliestNextRetryAt - now);
    const timeoutId = setTimeout(() => {
      void processQueue(execute);
    }, delayMs);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [execute, isOnline, isProcessing, processQueue, queue, sessionReady]);

  return {
    queueLength: queue.length,
    isProcessing,
  };
}
