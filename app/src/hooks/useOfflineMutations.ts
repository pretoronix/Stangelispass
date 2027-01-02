import { useState, useEffect, useCallback, useRef } from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isNotSignedInError } from "@/services/sessionFetch";
import { reportError } from "@/utils/logger";
import { isUndecidedRequest } from "@/utils/unansweredRequest";
import { createUuid } from "@/utils/uuid";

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

const messageOf = (error: unknown): string =>
  String((error as { message?: unknown } | null)?.message ?? error ?? "");

/**
 * True when nobody refused the try: the database never answered, or nothing was
 * sent because there is no session yet.
 */
export function isUnansweredMutationError(error: unknown): boolean {
  if (isNotSignedInError(error)) return true;
  // addBeer's "returned no data" mentions the connection, but it is an answer.
  return (
    isUndecidedRequest(error) && !/returned no data/i.test(messageOf(error))
  );
}

export function getRetryDelayMs(retries: number): number {
  return Math.min(2000 * 2 ** Math.max(0, retries - 1), 60000);
}

export type OfflineMutation = {
  id: string;
  type: "addBeer" | "removeBeer";
  data: any;
  timestamp: number;
  /** Tries the server refused; limited to MAX_RETRIES. */
  retries?: number;
  /** Tries without an answer; not limited. Older versions ignore it. */
  unansweredTries?: number;
  nextRetryAt?: number;
};

/** When it was logged on this phone (ISO); undefined if that is unreadable. */
export function loggedAtOf(mutation: OfflineMutation): string | undefined {
  const time = new Date(mutation.timestamp ?? NaN);
  return Number.isNaN(time.getTime()) ? undefined : time.toISOString();
}

/**
 * Versions before the beer id queued beers without one. With an id, repeating a
 * try whose answer got lost cannot log the beer twice.
 */
const withBeerId = (item: OfflineMutation): OfflineMutation =>
  item.type === "addBeer" && item.data && !item.data.beerId
    ? { ...item, data: { ...item.data, beerId: createUuid() } }
    : item;

const newMutationId = () => `${Date.now()}-${Math.random()}`;

type QueueUpdater = (queue: OfflineMutation[]) => OfflineMutation[];

/** The queue the app root holds in memory. It overwrites the one on the phone. */
let mountedQueue: {
  get: () => OfflineMutation[];
  update: (updater: QueueUpdater) => Promise<void>;
} | null = null;

/** Changes the queue from outside the app root, in memory and on the phone. */
export async function updateOfflineQueue(updater: QueueUpdater) {
  if (mountedQueue) return mountedQueue.update(updater);
  try {
    const stored = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    const next = updater(Array.isArray(parsed) ? parsed.filter(Boolean) : []);
    if (next.length === 0) {
      await AsyncStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
    }
  } catch (error) {
    reportError(new Error("Failed to update offline queue"), {
      scope: "useOfflineMutations",
      action: "update_queue",
      metadata: { cause: messageOf(error) },
    });
  }
}

/** True while adding or removing this drink is still waiting to be sent. */
export const isBeerQueued = (beerId: string): boolean =>
  !!mountedQueue?.get().some((m) => m.data?.beerId === beerId);

/**
 * Removes a drink with the queue. Whatever waits for it goes: sent later, the
 * drink would be back. It is removed all the same, as an earlier try may have
 * reached the server.
 */
export const queueBeerRemoval = (beerId: string): Promise<void> =>
  updateOfflineQueue((queue) => [
    ...queue.filter((m) => m.data?.beerId !== beerId),
    {
      id: newMutationId(),
      type: "removeBeer",
      data: { beerId },
      timestamp: Date.now(),
    },
  ]);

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
        : storedQueue
            .filter((item) => item && !removedIdsRef.current.has(item.id))
            .map(withBeerId);
      // The new ids have to be stored, so that they survive a restart.
      if (effectiveStoredQueue.some((item) => !storedQueue.includes(item))) {
        dirtyBeforeLoadRef.current = true;
      }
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

  const persistQueue = useCallback(
    (updater: QueueUpdater) => {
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

  // Load queue from storage on mount
  useEffect(() => {
    mountedRef.current = true;
    const loaded = loadQueue();
    const handle = {
      get: () => queueRef.current,
      update: async (updater: QueueUpdater) => {
        await loaded;
        await persistQueue(updater);
      },
    };
    mountedQueue = handle;
    return () => {
      mountedRef.current = false;
      if (mountedQueue === handle) mountedQueue = null;
    };
  }, [loadQueue, persistQueue]);

  const addToQueue = useCallback(
    async (mutation: Omit<OfflineMutation, "id" | "timestamp">) => {
      const newMutation: OfflineMutation = {
        ...mutation,
        id: newMutationId(),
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
        for (const { id } of readyMutations) {
          // It may have been dropped or changed during the tries before.
          const mutation = queueRef.current.find((m) => m.id === id);
          if (!mutation) continue;
          try {
            await executor(mutation);
            // Remove from queue on success
            await removeFromQueue(mutation.id);
          } catch (error) {
            const permanent = isPermanentMutationError(error);
            if (!permanent && isUnansweredMutationError(error)) {
              const unansweredTries = (mutation.unansweredTries ?? 0) + 1;
              if (unansweredTries === 1) {
                reportError(new Error("Failed to process offline mutation"), {
                  scope: "useOfflineMutations",
                  action: "process_queue",
                  metadata: {
                    cause: messageOf(error),
                    mutationId: mutation.id,
                    retries: mutation.retries ?? 0,
                    dropped: false,
                    permanent,
                    unanswered: true,
                  },
                });
              }
              updateMutation(mutation.id, {
                unansweredTries,
                nextRetryAt: Date.now() + getRetryDelayMs(unansweredTries),
              });
              continue;
            }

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
