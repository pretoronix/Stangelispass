import { Alert } from "react-native";
import { renderHook, waitFor, act } from "@testing-library/react-native";
import {
  useOfflineMutations,
  MAX_RETRIES,
  getRetryDelayMs,
  isPermanentMutationError,
} from "@/hooks/useOfflineMutations";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { reportError } from "@/utils/logger";

jest.mock("@react-native-async-storage/async-storage");

describe("useOfflineMutations", () => {
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

  beforeEach(() => {
    jest.clearAllMocks();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
  });

  it("should initialize with empty queue", async () => {
    const { result } = await renderHook(() => useOfflineMutations());

    await waitFor(() => {
      expect(result.current.queue).toEqual([]);
    });
  });

  it("should load queue from storage on mount", async () => {
    const storedQueue = [
      {
        id: "1",
        type: "addBeer" as const,
        data: { userId: "user1" },
        timestamp: Date.now(),
      },
    ];

    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify(storedQueue),
    );

    const { result } = await renderHook(() => useOfflineMutations());

    await waitFor(() => {
      expect(result.current.queue).toHaveLength(1);
      expect(result.current.queue[0]?.type).toBe("addBeer");
    });
  });

  it("should add mutation to queue", async () => {
    const { result } = await renderHook(() => useOfflineMutations());

    await act(async () => {
      await result.current.addToQueue({
        type: "addBeer",
        data: { userId: "user1", addedBy: "user2", eventId: "event1" },
      });
    });

    await waitFor(() => {
      expect(result.current.queue).toHaveLength(1);
      expect(result.current.queue[0]?.type).toBe("addBeer");
      expect(result.current.queue[0]?.data.userId).toBe("user1");
    });

    expect(AsyncStorage.setItem).toHaveBeenCalled();
  });

  it("should remove mutation from queue", async () => {
    const storedQueue = [
      {
        id: "mutation-1",
        type: "addBeer" as const,
        data: { userId: "user1" },
        timestamp: Date.now(),
      },
      {
        id: "mutation-2",
        type: "addBeer" as const,
        data: { userId: "user2" },
        timestamp: Date.now(),
      },
    ];

    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify(storedQueue),
    );

    const { result } = await renderHook(() => useOfflineMutations());

    await waitFor(() => {
      expect(result.current.queue).toHaveLength(2);
    });

    await act(async () => {
      await result.current.removeFromQueue("mutation-1");
    });

    await waitFor(() => {
      expect(result.current.queue).toHaveLength(1);
      expect(result.current.queue[0]?.id).toBe("mutation-2");
    });
  });

  it("should clear entire queue", async () => {
    const storedQueue = [
      {
        id: "1",
        type: "addBeer" as const,
        data: { userId: "user1" },
        timestamp: Date.now(),
      },
    ];

    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify(storedQueue),
    );

    const { result } = await renderHook(() => useOfflineMutations());

    await waitFor(() => {
      expect(result.current.queue).toHaveLength(1);
    });

    await act(async () => {
      await result.current.clearQueue();
    });

    await waitFor(() => {
      expect(result.current.queue).toEqual([]);
    });
  });

  it("should process queue with executor", async () => {
    const storedQueue = [
      {
        id: "mutation-1",
        type: "addBeer" as const,
        data: { userId: "user1" },
        timestamp: Date.now(),
      },
    ];

    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify(storedQueue),
    );

    const { result } = await renderHook(() => useOfflineMutations());

    await waitFor(() => {
      expect(result.current.queue).toHaveLength(1);
    });

    const mockExecutor = jest.fn().mockResolvedValue(undefined);
    await act(async () => {
      await result.current.processQueue(mockExecutor);
    });

    await waitFor(() => {
      expect(mockExecutor).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "mutation-1",
          type: "addBeer",
        }),
      );
    });

    await waitFor(() => {
      expect(result.current.queue).toEqual([]);
    });
  });

  it("should keep mutation in queue if executor fails", async () => {
    const storedQueue = [
      {
        id: "mutation-1",
        type: "addBeer" as const,
        data: { userId: "user1" },
        timestamp: Date.now(),
      },
    ];

    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify(storedQueue),
    );

    const { result } = await renderHook(() => useOfflineMutations());

    await waitFor(() => {
      expect(result.current.queue).toHaveLength(1);
    });

    const mockExecutor = jest
      .fn()
      .mockRejectedValue(new Error("Network error"));
    await act(async () => {
      await result.current.processQueue(mockExecutor);
    });

    await waitFor(() => {
      expect(result.current.queue).toHaveLength(1);
    });
  });

  it("does not call executor when queue is empty", async () => {
    const { result } = await renderHook(() => useOfflineMutations());
    const executor = jest.fn();

    await act(async () => {
      await result.current.processQueue(executor);
    });

    expect(executor).not.toHaveBeenCalled();
  });

  it("reports loadQueue errors", async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce("fail");

    await renderHook(() => useOfflineMutations());

    await waitFor(() => {
      expect(reportError).toHaveBeenCalled();
    });
  });

  it("reports persist errors when AsyncStorage.setItem fails", async () => {
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce("fail");

    const { result } = await renderHook(() => useOfflineMutations());

    await act(async () => {
      await result.current.addToQueue({
        type: "addBeer",
        data: { userId: "u1" },
      });
    });

    await waitFor(() => {
      expect(reportError).toHaveBeenCalled();
    });
  });

  it("exposes isProcessing as false initially", async () => {
    const storedQueue = [
      {
        id: "m1",
        type: "addBeer" as const,
        data: { userId: "u1" },
        timestamp: Date.now(),
      },
    ];
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(
      JSON.stringify(storedQueue),
    );

    const { result } = await renderHook(() => useOfflineMutations());

    await waitFor(() => expect(result.current.queue).toHaveLength(1));
    expect(result.current.isProcessing).toBe(false);
  });

  it("computes exponential backoff capped at 60s", () => {
    expect(getRetryDelayMs(1)).toBe(2000);
    expect(getRetryDelayMs(2)).toBe(4000);
    expect(getRetryDelayMs(3)).toBe(8000);
    expect(getRetryDelayMs(4)).toBe(16000);
    expect(getRetryDelayMs(10)).toBe(60000);
  });

  it("increments retries, sets nextRetryAt, and skips until backoff elapses", async () => {
    const nowSpy = jest.spyOn(Date, "now");
    nowSpy.mockReturnValue(1_000_000);

    try {
      const storedQueue = [
        {
          id: "mutation-1",
          type: "addBeer" as const,
          data: { userId: "user1" },
          timestamp: 999_000,
        },
      ];

      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
        JSON.stringify(storedQueue),
      );

      const { result } = await renderHook(() => useOfflineMutations());
      await waitFor(() => expect(result.current.queue).toHaveLength(1));

      const executor = jest.fn().mockRejectedValue(new Error("Network error"));

      // First attempt fails -> retries = 1, nextRetryAt = 1_000_000 + 2000
      await act(async () => {
        await result.current.processQueue(executor);
      });

      expect(executor).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(result.current.queue[0]?.retries).toBe(1);
        expect(result.current.queue[0]?.nextRetryAt).toBe(1_002_000);
      });

      // Attempt before nextRetryAt -> skipped
      nowSpy.mockReturnValue(1_001_500);
      await act(async () => {
        await result.current.processQueue(executor);
      });
      expect(executor).toHaveBeenCalledTimes(1);

      // Attempt after nextRetryAt -> retried
      nowSpy.mockReturnValue(1_002_000);
      await act(async () => {
        await result.current.processQueue(executor);
      });
      expect(executor).toHaveBeenCalledTimes(2);
      await waitFor(() => {
        expect(result.current.queue[0]?.retries).toBe(2);
        expect(result.current.queue[0]?.nextRetryAt).toBe(1_006_000);
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("drops mutation after reaching MAX_RETRIES", async () => {
    const storedQueue = [
      {
        id: "mutation-max",
        type: "addBeer" as const,
        data: { userId: "user1" },
        timestamp: Date.now() - 10_000,
        retries: MAX_RETRIES - 1,
        nextRetryAt: Date.now() - 1,
      },
    ];

    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify(storedQueue),
    );

    const { result } = await renderHook(() => useOfflineMutations());
    await waitFor(() => expect(result.current.queue).toHaveLength(1));

    const executor = jest.fn().mockRejectedValue(new Error("Permanent failure"));
    await act(async () => {
      await result.current.processQueue(executor);
    });

    expect(executor).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(result.current.queue).toEqual([]);
    });
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        metadata: expect.objectContaining({
          mutationId: "mutation-max",
          retries: MAX_RETRIES,
          dropped: true,
        }),
      }),
    );
    expect(alertSpy).toHaveBeenCalledWith(
      "Sync Failed",
      expect.stringContaining("removed from the offline queue"),
    );
  });

  it("merges stored queue with mutations added before load completes", async () => {
    let resolveGetItem: (value: string | null) => void = () => {};
    (AsyncStorage.getItem as jest.Mock).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveGetItem = resolve;
      }),
    );

    const { result } = await renderHook(() => useOfflineMutations());

    await act(async () => {
      await result.current.addToQueue({
        type: "addBeer",
        data: { userId: "added-early" },
      });
    });

    // Should not overwrite AsyncStorage before initial load completes
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();

    const earlyId = result.current.queue[0]?.id;
    const storedQueue = [
      {
        id: "stored-1",
        type: "addBeer" as const,
        data: { userId: "user-stored" },
        timestamp: 1000,
      },
      {
        id: earlyId,
        type: "addBeer" as const,
        data: { userId: "added-early" },
        timestamp: 2000,
      },
    ];

    await act(async () => {
      resolveGetItem(JSON.stringify(storedQueue));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(result.current.queue).toHaveLength(2);
      expect(result.current.queue.map((m) => m.id)).toEqual([
        "stored-1",
        earlyId,
      ]);
    });

    await waitFor(() => {
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        "offline_mutations_queue",
        expect.stringContaining("stored-1"),
      );
    });
  });

  it("detects permanent error codes and invalid payloads", () => {
    expect(isPermanentMutationError({ code: "42501" })).toBe(false);
    expect(isPermanentMutationError({ code: "22P02" })).toBe(true);
    expect(isPermanentMutationError({ code: "23503" })).toBe(true);
    expect(isPermanentMutationError({ code: "23505" })).toBe(true);
    expect(isPermanentMutationError(new Error("Invalid addBeer payload"))).toBe(
      true,
    );
    expect(
      isPermanentMutationError(new Error("Invalid removeBeer payload")),
    ).toBe(true);
    expect(isPermanentMutationError(new Error("Network error"))).toBe(false);
  });

  it("drops permanent errors immediately and alerts the user", async () => {
    const storedQueue = [
      {
        id: "mutation-perm",
        type: "addBeer" as const,
        data: { userId: "user1" },
        timestamp: Date.now() - 10_000,
      },
    ];

    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
      JSON.stringify(storedQueue),
    );

    const { result } = await renderHook(() => useOfflineMutations());
    await waitFor(() => expect(result.current.queue).toHaveLength(1));

    const executor = jest
      .fn()
      .mockRejectedValue(
        Object.assign(new Error("Invalid UUID"), { code: "22P02" }),
      );

    await act(async () => {
      await result.current.processQueue(executor);
    });

    expect(executor).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(result.current.queue).toEqual([]);
    });
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        metadata: expect.objectContaining({
          mutationId: "mutation-perm",
          retries: 1,
          dropped: true,
          permanent: true,
        }),
      }),
    );
    expect(alertSpy).toHaveBeenCalledWith(
      "Sync Failed",
      expect.stringContaining("beer log"),
    );
  });
});
