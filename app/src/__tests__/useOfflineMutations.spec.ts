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
import { addBeer } from "@/services/beers";
import { supabase } from "@/services/client";

jest.mock("@react-native-async-storage/async-storage");
jest.mock("@/services/client", () => ({ supabase: { from: jest.fn() } }));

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
    expect(getRetryDelayMs(5000)).toBe(60000);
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

      // First attempt fails -> unansweredTries = 1, nextRetryAt = 1_000_000 + 2000
      await act(async () => {
        await result.current.processQueue(executor);
      });

      expect(executor).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(result.current.queue[0]?.unansweredTries).toBe(1);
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
        expect(result.current.queue[0]?.unansweredTries).toBe(2);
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

  describe("tries the server did not refuse", () => {
    const START = Date.parse("2026-12-26T22:00:00.000Z");
    // What supabase-js makes of a failed fetch, and the errors themselves.
    const noConnection = {
      message: "TypeError: Network request failed",
      details: "",
      hint: "",
      code: "",
    };
    const refused = {
      message: 'new row violates row-level security policy for table "beers"',
      code: "42501",
    };
    const drink = {
      id: "mutation-1",
      type: "addBeer" as const,
      data: { userId: "u1", addedBy: "u1", eventId: "e1", beerId: "b1" },
      timestamp: START - 60_000,
    };

    const setup = async (stored: object[]) => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
        JSON.stringify(stored),
      );
      const { result } = await renderHook(() => useOfflineMutations());
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(result.current.queue).toHaveLength(stored.length);
      /** One try as soon as the item is due. Returns how long it waits then. */
      const attempt = async (executor: jest.Mock) => {
        const calls = executor.mock.calls.length;
        jest.setSystemTime(
          Math.max(Date.now(), result.current.queue[0]?.nextRetryAt ?? 0),
        );
        await act(async () => {
          await result.current.processQueue(executor);
        });
        expect(executor).toHaveBeenCalledTimes(calls + 1);
        return (result.current.queue[0]?.nextRetryAt ?? 0) - Date.now();
      };
      return { result, attempt };
    };
    const savedQueue = () =>
      JSON.parse((AsyncStorage.setItem as jest.Mock).mock.lastCall[1]);
    const failedTries = () =>
      (reportError as jest.Mock).mock.calls.filter(
        ([, context]) => context.action === "process_queue",
      );

    beforeEach(() => {
      jest.useFakeTimers({ now: START });
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it.each([
      ["no connection", noConnection],
      ["no connection, as thrown", new TypeError("Network request failed")],
      [
        "timeout",
        {
          message: "TimeoutError: The server did not answer in time",
          code: "",
        },
      ],
      [
        "an error page while the server is down",
        { message: "<html><h1>503 Service Unavailable</h1></html>" },
      ],
      [
        "a server that restarts",
        {
          message:
            "Could not query the database for the schema cache. Retrying.",
          code: "PGRST002",
        },
      ],
      [
        "the login page of a Wi-Fi",
        { message: "SyntaxError: Unexpected token '<'", code: "" },
      ],
      ["no session yet", { message: "Error: Not signed in yet", code: "" }],
      ["no session yet, as thrown", new Error("Not signed in yet")],
    ])("keep the drink until the server answers (%s)", async (_name, error) => {
      const { result, attempt } = await setup([drink]);
      const executor = jest.fn().mockRejectedValue(error);

      const waits: number[] = [];
      for (let i = 0; i < 20; i++) waits.push(await attempt(executor));

      expect(result.current.queue).toHaveLength(1);
      expect(result.current.queue[0]?.retries ?? 0).toBe(0);
      expect(savedQueue()).toHaveLength(1);
      expect(waits.slice(0, 6)).toEqual([
        2_000, 4_000, 8_000, 16_000, 32_000, 60_000,
      ]);
      expect(Math.max(...waits)).toBe(60_000);
      expect(alertSpy).not.toHaveBeenCalled();

      executor.mockResolvedValue(undefined);
      await attempt(executor);
      expect(executor.mock.lastCall[0].data).toEqual(drink.data);
      expect(result.current.queue).toEqual([]);
      expect(savedQueue()).toEqual([]);
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it("are reported once per drink", async () => {
      const { attempt } = await setup([drink]);
      const executor = jest.fn().mockRejectedValue(noConnection);
      for (let i = 0; i < 4; i++) await attempt(executor);
      expect(failedTries()).toHaveLength(1);
      expect(failedTries()[0][1].metadata).toMatchObject({
        mutationId: "mutation-1",
        dropped: false,
        unanswered: true,
      });

      executor.mockRejectedValue(refused);
      for (let i = 0; i < 2; i++) await attempt(executor);
      expect(failedTries()).toHaveLength(3);
    });

    it("do not count as refusals when both are mixed", async () => {
      const { result, attempt } = await setup([drink]);
      const executor = jest.fn();

      const waits: number[] = [];
      for (let refusal = 1; refusal < MAX_RETRIES; refusal++) {
        executor.mockRejectedValue(noConnection);
        for (let i = 0; i < 3; i++) await attempt(executor);
        executor.mockRejectedValue(refused);
        waits.push(await attempt(executor));
        expect(result.current.queue[0]?.retries).toBe(refusal);
      }
      expect(waits).toEqual([2_000, 4_000, 8_000, 16_000]);
      expect(alertSpy).not.toHaveBeenCalled();

      await attempt(executor);
      expect(result.current.queue).toEqual([]);
      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(alertSpy).toHaveBeenCalledWith(
        "Sync Failed",
        expect.stringContaining("beer log"),
      );
    });

    it("keep a drink whose refusals an older version has counted", async () => {
      const { result, attempt } = await setup([
        { ...drink, retries: MAX_RETRIES - 1, nextRetryAt: START - 1 },
      ]);
      const executor = jest.fn().mockRejectedValue(noConnection);
      for (let i = 0; i < 20; i++) await attempt(executor);
      expect(result.current.queue[0]?.retries).toBe(MAX_RETRIES - 1);

      executor.mockRejectedValue(refused);
      await attempt(executor);
      expect(result.current.queue).toEqual([]);
      expect(alertSpy).toHaveBeenCalledTimes(1);
    });

    it("are limited when the server answered without the saved drink", async () => {
      const table: any = {};
      for (const step of ["select", "eq", "insert", "single"]) {
        table[step] = () => table;
      }
      table.then = (resolve: (answer: unknown) => unknown) =>
        Promise.resolve({ data: null, error: null }).then(resolve);
      (supabase.from as jest.Mock).mockReturnValue(table);

      const { result, attempt } = await setup([drink]);
      const executor = jest.fn(async () => {
        await addBeer("u1", "u1", "e1", "b1");
      });
      for (let i = 0; i < MAX_RETRIES; i++) await attempt(executor);
      expect(result.current.queue).toEqual([]);
      expect(alertSpy).toHaveBeenCalledTimes(1);
    });

    it("send a drink queued without a beer id under one saved id every time", async () => {
      const { beerId: _none, ...oldData } = drink.data;
      const removal = {
        id: "mutation-2",
        type: "removeBeer" as const,
        data: {},
        timestamp: START,
        nextRetryAt: START + 3_600_000,
      };
      const { attempt } = await setup([{ ...drink, data: oldData }, removal]);
      const saved = savedQueue();
      expect(saved[0]).toEqual({
        ...drink,
        data: { ...oldData, beerId: expect.stringMatching(/^[0-9a-f-]{36}$/) },
      });
      expect(saved[1]).toEqual(removal);

      const executor = jest.fn().mockRejectedValue(noConnection);
      for (let i = 0; i < 7; i++) await attempt(executor);
      expect(
        new Set(executor.mock.calls.map(([mutation]) => mutation.data.beerId)),
      ).toEqual(new Set([saved[0].data.beerId]));
    });
  });
});
