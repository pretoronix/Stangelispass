import { useState, useEffect, useCallback, useRef } from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { reportError } from "@/utils/logger";

export const OFFLINE_QUEUE_KEY = "offline_mutations_queue";
export const MAX_RETRIES = 5;

// 42501 (RLS / permission denied) can occur transiently before anonymous auth
// finishes refreshing, so keep it retryable within MAX_RETRIES.
const PERMANENT_ERROR_CODES = new Set(["22P02", "23503", "23505"]);

export function isPermanentMutationError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && PERMANENT_ERROR_CODES.has(code)) {
    return true;
  }
  const message =
    error instanceof Error ? error.message : String(error ?? "");
  return /invalid\s+.*payload/i.test(message);
}

export function getRetryDelayMs(retries: number): number {
  return Math.min(2000 * 2 ** Math.max(0, retries - 1), 60000);
}

export type OfflineMutation = {
  id: string;
  type: "addBeer" | "removeBeer";
  data: any;
  timestamp: number;
  retries?: number;
  nextRetryAt?: number;
};

export function useOfflineMutations() {
  const [queue, setQueue] = useState<OfflineMutation[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  const queueRef = useRef<OfflineMutation[]>([]);
  const hasLoadedRef = useRef(false);
  const dirtyBeforeLoadRef = useRef(false);
  const clearedBeforeLoadRef = useRef(false);
  const removedIdsRef = useRef<Set<string>>(new Set());
  const processingRef = useRef(false);
  const mountedRef = useRef(true);
  const persistChainRef = useRef<Promise<void>>(Promise.resolve());

  const enqueuePersist = useCallback((snapshot: OfflineMutation[]) => {
    const serialized = JSON.stringify(snapshot);
    persistChainRef.current = persistChainRef.current
      .catch(() => undefined)
      .then(() => AsyncStorage.setItem(OFFLINE_QUEUE_KEY, serialized))
      .catch((error) => {
        reportError(new Error("Failed to save offline queue"), {
          scope: "useOfflineMutations",
          action: "persist_queue",
          metadata: {
            cause: error instanceof Error ? error.message : String(error),
          },
        });
      });
    return persistChainRef.current;
  }, []);

  const loadQueue = useCallback(async () => {
    try {
      const stored = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
      if (!mountedRef.current) return;
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      const storedQueue = Array.isArray(parsed)
        ? (parsed as OfflineMutation[])
        : [];
      const effectiveStoredQueue = clearedBeforeLoadRef.current
        ? []
        : storedQueue.filter(
            (item) => item && !removedIdsRef.current.has(item.id),
          );
      if (effectiveStoredQueue.length > 0 || queueRef.current.length > 0) {
        const seen = new Set<string>();
        const merged: OfflineMutation[] = [];
        for (const item of [...effectiveStoredQueue, ...queueRef.current]) {
          if (item && !seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        queueRef.current = merged;
        setQueue(merged);
      }
    } catch (error) {
      reportError(new Error("Failed to load offline queue"), {
        scope: "useOfflineMutations",
        action: "load_queue",
        metadata: {
          cause: error instanceof Error ? error.message : String(error),
        },
      });
    } finally {
      if (mountedRef.current) {
        hasLoadedRef.current = true;
        clearedBeforeLoadRef.current = false;
        removedIdsRef.current.clear();
        if (dirtyBeforeLoadRef.current) {
          dirtyBeforeLoadRef.current = false;
          void enqueuePersist(queueRef.current);
        }
      }
    }
  }, [enqueuePersist]);

  // Load queue from storage on mount
  useEffect(() => {
    mountedRef.current = true;
    void loadQueue();
    return () => {
      mountedRef.current = false;
    };
  }, [loadQueue]);

  const persistQueue = useCallback(
    (updater: (prev: OfflineMutation[]) => OfflineMutation[]) => {
      const next = updater(queueRef.current);
      queueRef.current = next;
      if (mountedRef.current) {
        setQueue(next);
      }
      if (hasLoadedRef.current) {
        return enqueuePersist(next);
      }
      dirtyBeforeLoadRef.current = true;
      return Promise.resolve();
    },
    [enqueuePersist],
  );

  const addToQueue = useCallback(
    async (mutation: Omit<OfflineMutation, "id" | "timestamp">) => {
      const newMutation: OfflineMutation = {
        ...mutation,
        id: `${Date.now()}-${Math.random()}`,
        timestamp: Date.now(),
      };

      await persistQueue((prev) => [...prev, newMutation]);
    },
    [persistQueue],
  );

  const removeFromQueue = useCallback(
    async (mutationId: string) => {
      if (!hasLoadedRef.current) {
        removedIdsRef.current.add(mutationId);
      }
      await persistQueue((prev) => prev.filter((m) => m.id !== mutationId));
    },
    [persistQueue],
  );

  const clearQueue = useCallback(async () => {
    if (!hasLoadedRef.current) {
      clearedBeforeLoadRef.current = true;
      removedIdsRef.current.clear();
    }
    await persistQueue(() => []);
  }, [persistQueue]);

  const updateMutation = useCallback(
    (mutationId: string, patch: Partial<OfflineMutation>) => {
      void persistQueue((prev) =>
        prev.map((m) => (m.id === mutationId ? { ...m, ...patch } : m)),
      );
    },
    [persistQueue],
  );

  const processQueue = useCallback(
    async (executor: (mutation: OfflineMutation) => Promise<void>) => {
      const currentQueue = queueRef.current;
      if (currentQueue.length === 0 || processingRef.current) return;

      const now = Date.now();
      const readyMutations = currentQueue.filter(
        (mutation) => !mutation.nextRetryAt || mutation.nextRetryAt <= now,
      );
      if (readyMutations.length === 0) return;

      processingRef.current = true;
      setIsProcessing(true);

      try {
        for (const mutation of readyMutations) {
          try {
            await executor(mutation);
            // Remove from queue on success
            await removeFromQueue(mutation.id);
          } catch (error) {
            const permanent = isPermanentMutationError(error);
            const nextRetries = (mutation.retries ?? 0) + 1;
            const shouldDrop = permanent || nextRetries >= MAX_RETRIES;

            reportError(new Error("Failed to process offline mutation"), {
              scope: "useOfflineMutations",
              action: "process_queue",
              metadata: {
                cause: error instanceof Error ? error.message : String(error),
                mutationId: mutation.id,
                retries: nextRetries,
                dropped: shouldDrop,
                permanent,
              },
            });

            if (shouldDrop) {
              await removeFromQueue(mutation.id);
              const actionLabel =
                mutation.type === "addBeer" ? "beer log" : "beer removal";
              Alert.alert(
                "Sync Failed",
                `A queued ${actionLabel} could not be synced and was removed from the offline queue.`,
              );
            } else {
              const nextRetryAt = Date.now() + getRetryDelayMs(nextRetries);
              updateMutation(mutation.id, {
                retries: nextRetries,
                nextRetryAt,
              });
            }
          }
        }
      } finally {
        processingRef.current = false;
        if (mountedRef.current) {
          setIsProcessing(false);
        }
      }
    },
    [removeFromQueue, updateMutation],
  );

  return {
    queue,
    addToQueue,
    removeFromQueue,
    clearQueue,
    processQueue,
    isProcessing,
  };
}
