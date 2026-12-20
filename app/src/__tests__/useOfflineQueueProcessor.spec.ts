import { renderHook, waitFor } from "@testing-library/react-native";
import { useOfflineQueueProcessor } from "@/hooks/useOfflineQueueProcessor";
import { addBeer, removeBeer } from "@/services/beers";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import type { OfflineMutation } from "@/hooks/useOfflineMutations";

jest.mock("@/services/beers", () => ({
  addBeer: jest.fn(),
  removeBeer: jest.fn(),
}));

jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: jest.fn(),
}));

const mockUseNetworkStatus = useNetworkStatus as jest.Mock;

describe("useOfflineQueueProcessor", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("processes queued mutations when online", async () => {
    mockUseNetworkStatus.mockReturnValue({ isOnline: true });

    const queue: OfflineMutation[] = [
      {
        id: "mutation-1",
        type: "addBeer",
        data: { userId: "user-1", addedBy: "user-2", eventId: "event-1" },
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

    await renderHook(() =>
      useOfflineQueueProcessor({ queue, processQueue, isProcessing: false }),
    );

    await waitFor(() => {
      expect(processQueue).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(addBeer).toHaveBeenCalledWith("user-1", "user-2", "event-1");
      expect(removeBeer).toHaveBeenCalledWith("beer-1");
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

    await renderHook(() =>
      useOfflineQueueProcessor({ queue, processQueue, isProcessing: false }),
    );

    await waitFor(() => {
      expect(processQueue).not.toHaveBeenCalled();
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

    await renderHook(() =>
      useOfflineQueueProcessor({ queue, processQueue, isProcessing: true }),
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

      await renderHook(() =>
        useOfflineQueueProcessor({ queue, processQueue, isProcessing: false }),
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

      const { unmount } = await renderHook(() =>
        useOfflineQueueProcessor({ queue, processQueue, isProcessing: false }),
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

    await renderHook(() =>
      useOfflineQueueProcessor({ queue, processQueue, isProcessing: false }),
    );

    await waitFor(() => {
      expect(processQueue).toHaveBeenCalledTimes(1);
    });
  });
});
