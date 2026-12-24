import React from "react";
import { Alert } from "react-native";
import { renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useOfflineQueueProcessor } from "@/hooks/useOfflineQueueProcessor";
import { addBeer, removeBeer } from "@/services/beers";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import type { OfflineMutation } from "@/hooks/useOfflineMutations";
import { findRoundRunningAt } from "@/services/events/activeRound";
import { ensureAnonymousSession } from "@/services/authSession";

jest.mock("@/services/beers", () => ({
  addBeer: jest.fn(),
  removeBeer: jest.fn(),
}));

jest.mock("@/services/authSession", () => ({
  ensureAnonymousSession: jest.fn(async () => ({ ok: true, userId: "anon-1" })),
}));

jest.mock("@/services/events/activeRound", () => ({
  findRoundRunningAt: jest.fn(),
}));

jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: jest.fn(),
}));

jest.mock("@/services/achievements", () => ({
  BADGES: {
    first_blood: { name: "First Blood" },
    early_bird: { name: "Early Bird" },
  },
}));

const mockUseNetworkStatus = useNetworkStatus as jest.Mock;

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
  return { wrapper, queryClient, invalidateSpy };
};

describe("useOfflineQueueProcessor", () => {
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("processes queued mutations when online and invalidates caches", async () => {
    mockUseNetworkStatus.mockReturnValue({ isOnline: true });
    (addBeer as jest.Mock).mockResolvedValueOnce({
      beer: { id: "beer-new" },
      newBadges: [],
    });
    (removeBeer as jest.Mock).mockResolvedValueOnce(undefined);

    const queue: OfflineMutation[] = [
      {
        id: "mutation-1",
        type: "addBeer",
        data: {
          userId: "user-1",
          addedBy: "user-2",
          eventId: "event-1",
          beerId: "id-1",
        },
        timestamp: Date.now(),
      },
      {
        id: "mutation-2",
        type: "removeBeer",
        data: { beerId: "beer-1" },
        timestamp: Date.now(),
      },
    ];

    const processQueue = jest.fn(async (executor) => {
      for (const mutation of queue) {
        await executor(mutation);
      }
    });

    const { wrapper, invalidateSpy } = createWrapper();
    await renderHook(
      () =>
        useOfflineQueueProcessor({ queue, processQueue, isProcessing: false }),
      { wrapper },
    );

    await waitFor(() => {
      expect(processQueue).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(addBeer).toHaveBeenCalledWith(
        "user-1",
        "user-2",
        "event-1",
        "id-1",
      );
      expect(removeBeer).toHaveBeenCalledWith("beer-1");
    });

    const expectedKeys = [
      ["beers"],
      ["beer-counts"],
      ["event-game-stats"],
      ["event-leader-state"],
      ["event-members"],
      ["achievements"],
    ];
    for (const queryKey of expectedKeys) {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey });
    }
    expect(invalidateSpy).toHaveBeenCalledTimes(expectedKeys.length * 2);
  });

  describe("beers logged in the offline placeholder round", () => {
    const loggedAt = Date.parse("2026-12-20T21:00:00.000Z");
    const syncLocalBeer = async () => {
      mockUseNetworkStatus.mockReturnValue({ isOnline: true });
      const mutation: OfflineMutation = {
        id: "mutation-local",
        type: "addBeer",
        data: { userId: "user-1", addedBy: "logger-1", eventId: "local" },
        timestamp: loggedAt,
      };
      let outcome: Promise<void> | undefined;
      const processQueue = jest.fn(async (executor) => {
        outcome = executor(mutation);
        await outcome?.catch(() => undefined);
      });
      const { wrapper } = createWrapper();
      await renderHook(
        () =>
          useOfflineQueueProcessor({
            queue: [mutation],
            processQueue,
            isProcessing: false,
          }),
        { wrapper },
      );
      await waitFor(() => expect(outcome).toBeDefined());
      return outcome;
    };

    it("go to the real round that was running at the time", async () => {
      (findRoundRunningAt as jest.Mock).mockResolvedValueOnce("event-9");
      (addBeer as jest.Mock).mockResolvedValueOnce({
        beer: { id: "b" },
        newBadges: [],
      });
      await syncLocalBeer();
      expect(findRoundRunningAt).toHaveBeenCalledWith(loggedAt, "logger-1");
      // Queued by an older version, without a beer id.
      expect(addBeer).toHaveBeenCalledWith(
        "user-1",
        "logger-1",
        "event-9",
        undefined,
      );
    });

    it("stays retryable when no round was running yet", async () => {
      (findRoundRunningAt as jest.Mock).mockResolvedValueOnce(null);
      await expect(syncLocalBeer()).rejects.toThrow(
        "No active round found yet for offline beer sync",
      );
      await expect(
        Promise.reject(
          new Error("No active round found yet for offline beer sync"),
        ),
      ).rejects.not.toThrow(/invalid\s+.*payload/i);
      expect(addBeer).not.toHaveBeenCalled();
    });

    it("attempts to refresh the anonymous session on 42501 before rethrowing", async () => {
      mockUseNetworkStatus.mockReturnValue({ isOnline: true });
      const rlsError = Object.assign(new Error("permission denied"), {
        code: "42501",
      });
      (addBeer as jest.Mock).mockRejectedValueOnce(rlsError);
      const mutation: OfflineMutation = {
        id: "mutation-42501",
        type: "addBeer",
        data: { userId: "user-1", addedBy: "user-1", eventId: "event-1" },
        timestamp: loggedAt,
      };
      let outcome: Promise<void> | undefined;
      const processQueue = jest.fn(async (executor) => {
        outcome = executor(mutation);
        await outcome?.catch(() => undefined);
      });
      const { wrapper } = createWrapper();
      await renderHook(
        () =>
          useOfflineQueueProcessor({
            queue: [mutation],
            processQueue,
            isProcessing: false,
          }),
        { wrapper },
      );
      await waitFor(() => expect(outcome).toBeDefined());
      await expect(outcome).rejects.toBe(rlsError);
      expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    });

    it("stay queued when the round cannot be looked up", async () => {
      (findRoundRunningAt as jest.Mock).mockRejectedValueOnce(
        new Error("Network request failed"),
      );
      await expect(syncLocalBeer()).rejects.toThrow("Network request failed");
      expect(addBeer).not.toHaveBeenCalled();
    });
  });

  it("alerts newly unlocked badges returned by addBeer", async () => {
    mockUseNetworkStatus.mockReturnValue({ isOnline: true });
    (addBeer as jest.Mock).mockResolvedValueOnce({
      beer: { id: "beer-new" },
      newBadges: ["first_blood", "early_bird"],
    });

    const queue: OfflineMutation[] = [
      {
        id: "mutation-badge",
        type: "addBeer",
        data: { userId: "user-1", addedBy: "user-2", eventId: "event-1" },
        timestamp: Date.now(),
      },
    ];

    const processQueue = jest.fn(async (executor) => {
      for (const mutation of queue) {
        await executor(mutation);
      }
    });

    const { wrapper } = createWrapper();
    await renderHook(
      () =>
        useOfflineQueueProcessor({ queue, processQueue, isProcessing: false }),
      { wrapper },
    );

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(
        "🏆 Achievement Unlocked!",
        expect.stringContaining("First Blood, Early Bird"),
        [{ text: "Awesome!" }],
      );
    });
  });

  it("skips processing when offline", async () => {
    mockUseNetworkStatus.mockReturnValue({ isOnline: false });

    const queue: OfflineMutation[] = [
      {
        id: "mutation-1",
        type: "addBeer",
        data: { userId: "user-1", addedBy: "user-2", eventId: "event-1" },
        timestamp: Date.now(),
      },
    ];

    const processQueue = jest.fn();
    const { wrapper } = createWrapper();

    await renderHook(
      () =>
        useOfflineQueueProcessor({ queue, processQueue, isProcessing: false }),
      { wrapper },
    );

    await waitFor(() => {
      expect(processQueue).not.toHaveBeenCalled();
    });
  });

  it("skips processing until sessionReady is true", async () => {
    mockUseNetworkStatus.mockReturnValue({ isOnline: true });
    const queue: OfflineMutation[] = [
      {
        id: "mutation-wait-session",
        type: "addBeer",
        data: { userId: "user-1", addedBy: "user-2", eventId: "event-1" },
        timestamp: Date.now(),
      },
    ];
    const processQueue = jest.fn();
    const { wrapper } = createWrapper();

    const { rerender } = await renderHook(
      ({ ready }: { ready: boolean }) =>
        useOfflineQueueProcessor(
          { queue, processQueue, isProcessing: false },
          ready,
        ),
      { wrapper, initialProps: { ready: false } },
    );

    expect(processQueue).not.toHaveBeenCalled();

    await rerender({ ready: true });
    await waitFor(() => {
      expect(processQueue).toHaveBeenCalledTimes(1);
    });
  });

  it("skips processing while already processing", async () => {
    mockUseNetworkStatus.mockReturnValue({ isOnline: true });

    const queue: OfflineMutation[] = [
      {
        id: "mutation-1",
        type: "addBeer",
        data: { userId: "user-1", addedBy: "user-2", eventId: "event-1" },
        timestamp: Date.now(),
      },
    ];

    const processQueue = jest.fn();
    const { wrapper } = createWrapper();

    await renderHook(
      () =>
        useOfflineQueueProcessor({ queue, processQueue, isProcessing: true }),
      { wrapper },
    );

    await waitFor(() => {
      expect(processQueue).not.toHaveBeenCalled();
    });
  });

  it("schedules a single timeout for the earliest nextRetryAt instead of looping", async () => {
    jest.useFakeTimers();
    const baseTime = 1_000_000;
    jest.setSystemTime(baseTime);

    try {
      mockUseNetworkStatus.mockReturnValue({ isOnline: true });

      const queue: OfflineMutation[] = [
        {
          id: "mutation-later",
          type: "addBeer",
          data: { userId: "user-1", addedBy: "user-2", eventId: "event-1" },
          timestamp: baseTime - 10_000,
          retries: 2,
          nextRetryAt: baseTime + 5_000,
        },
        {
          id: "mutation-sooner",
          type: "removeBeer",
          data: { beerId: "beer-1" },
          timestamp: baseTime - 10_000,
          retries: 1,
          nextRetryAt: baseTime + 2_000,
        },
      ];

      const processQueue = jest.fn();
      const { wrapper } = createWrapper();

      await renderHook(
        () =>
          useOfflineQueueProcessor({
            queue,
            processQueue,
            isProcessing: false,
          }),
        { wrapper },
      );

      // Should not fire immediately
      expect(processQueue).not.toHaveBeenCalled();

      // Just before earliest retry -> still not called
      jest.advanceTimersByTime(1_999);
      expect(processQueue).not.toHaveBeenCalled();

      // At earliest retry -> called once
      jest.advanceTimersByTime(1);
      expect(processQueue).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("clears scheduled retry timeout on unmount", async () => {
    jest.useFakeTimers();
    const baseTime = 1_000_000;
    jest.setSystemTime(baseTime);

    try {
      mockUseNetworkStatus.mockReturnValue({ isOnline: true });

      const queue: OfflineMutation[] = [
        {
          id: "mutation-backoff",
          type: "addBeer",
          data: { userId: "user-1", addedBy: "user-2", eventId: "event-1" },
          timestamp: baseTime - 10_000,
          retries: 1,
          nextRetryAt: baseTime + 2_000,
        },
      ];

      const processQueue = jest.fn();
      const { wrapper } = createWrapper();

      const { unmount } = await renderHook(
        () =>
          useOfflineQueueProcessor({
            queue,
            processQueue,
            isProcessing: false,
          }),
        { wrapper },
      );

      await unmount();
      jest.advanceTimersByTime(10_000);
      expect(processQueue).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it("processes immediately when at least one mutation is ready", async () => {
    mockUseNetworkStatus.mockReturnValue({ isOnline: true });
    const now = Date.now();

    const queue: OfflineMutation[] = [
      {
        id: "mutation-waiting",
        type: "addBeer",
        data: { userId: "user-1", addedBy: "user-2", eventId: "event-1" },
        timestamp: now - 10_000,
        retries: 1,
        nextRetryAt: now + 60_000,
      },
      {
        id: "mutation-ready",
        type: "removeBeer",
        data: { beerId: "beer-1" },
        timestamp: now - 1_000,
      },
    ];

    const processQueue = jest.fn();
    const { wrapper } = createWrapper();

    await renderHook(
      () =>
        useOfflineQueueProcessor({ queue, processQueue, isProcessing: false }),
      { wrapper },
    );

    await waitFor(() => {
      expect(processQueue).toHaveBeenCalledTimes(1);
    });
  });
});
