import { useCallback, useEffect } from "react";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { OfflineMutation } from "@/hooks/useOfflineMutations";
import { addBeer, removeBeer } from "@/services/beers";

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
export function useOfflineQueueProcessor(offline: OfflineMutationsApi) {
  const { isOnline } = useNetworkStatus();
  const { queue, processQueue, isProcessing } = offline;

  const execute = useCallback(async (mutation: OfflineMutation) => {
    if (mutation.type === "addBeer") {
      const { userId, addedBy, eventId } = mutation.data || {};
      if (!userId || !addedBy || !eventId) {
        throw new Error("Invalid addBeer payload");
      }
      await addBeer(userId, addedBy, eventId);
      return;
    }

    if (mutation.type === "removeBeer") {
      const { beerId } = mutation.data || {};
      if (!beerId) {
        throw new Error("Invalid removeBeer payload");
      }
      await removeBeer(beerId);
    }
  }, []);

  useEffect(() => {
    if (!isOnline || queue.length === 0 || isProcessing) return;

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
  }, [execute, isOnline, isProcessing, processQueue, queue]);

  return {
    queueLength: queue.length,
    isProcessing,
  };
}
