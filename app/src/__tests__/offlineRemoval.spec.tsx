import React from "react";
import { Alert } from "react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useBeersQuery, useRemoveBeer } from "@/hooks/useBeersQuery";
import {
  OFFLINE_QUEUE_KEY,
  useOfflineMutations,
} from "@/hooks/useOfflineMutations";
import { useOfflineQueueProcessor } from "@/hooks/useOfflineQueueProcessor";
import { addBeer, getBeers, removeBeer } from "@/services/beers";

/** The queue, its processor and the removal are real; the server is `mockServer`. */
const mockDisk = new Map<string, string>();
let mockServer: string[] = [];
let mockIsOnline = true;

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async (key: string) => mockDisk.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    mockDisk.set(key, value);
  }),
  removeItem: jest.fn(async (key: string) => {
    mockDisk.delete(key);
  }),
}));
jest.mock("@/services/beers", () => ({
  addBeer: jest.fn(),
  getBeers: jest.fn(),
  removeBeer: jest.fn(),
}));
jest.mock("@/services/authSession", () => ({
  ensureAnonymousSession: jest.fn(async () => ({ ok: true })),
}));
jest.mock("@/services/events/activeRound", () => ({
  findRoundRunningAt: jest.fn(),
}));
jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({ isOnline: mockIsOnline }),
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const beer = (id: string) => ({ id, user_id: "u1", event_id: "e1" });
const stored = () => JSON.parse(mockDisk.get(OFFLINE_QUEUE_KEY) ?? "[]");
const queuedDrink = (beerId: string) => ({
  id: `m-${beerId}`,
  type: "addBeer",
  data: { userId: "u1", addedBy: "u1", eventId: "e1", beerId },
  timestamp: Date.now(),
  nextRetryAt: Date.now() + 60_000,
});

const setOnline = (online: boolean) => {
  mockIsOnline = online;
  onlineManager.setOnline(online);
};

const startApp = async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  client.setQueryData(["beers", "e1"], mockServer.map(beer));
  const view = await renderHook(
    () => {
      const offline = useOfflineMutations();
      useOfflineQueueProcessor(offline);
      return {
        queue: offline.queue,
        beers: useBeersQuery("e1").data?.map((b) => b.id),
        removal: useRemoveBeer(),
      };
    },
    {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  const reconnect = async () => {
    await act(async () => setOnline(true));
    await view.rerender(undefined);
  };
  const remove = (id: string) =>
    act(async () => {
      await view.result.current.removal.mutateAsync(id);
    });
  return { ...view, reconnect, remove };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDisk.clear();
  mockServer = ["b1", "b2"];
  (getBeers as jest.Mock).mockImplementation(async () => mockServer.map(beer));
  (removeBeer as jest.Mock).mockImplementation(async (id: string) => {
    mockServer = mockServer.filter((b) => b !== id);
  });
});
afterEach(() => {
  jest.useRealTimers();
  setOnline(true);
});

describe("removing a drink without a connection", () => {
  it("hides it at once and removes it when the connection is back", async () => {
    setOnline(false);
    const app = await startApp();
    await app.remove("b1");
    expect(app.result.current.beers).toEqual(["b2"]);
    expect(removeBeer).not.toHaveBeenCalled();
    expect(stored()).toEqual([
      expect.objectContaining({ type: "removeBeer", data: { beerId: "b1" } }),
    ]);

    await app.reconnect();
    await waitFor(() => expect(mockServer).toEqual(["b2"]));
    await waitFor(() => expect(app.result.current.queue).toEqual([]));
    expect(app.result.current.beers).toEqual(["b2"]);
  });

  it("survives a restart of the app", async () => {
    setOnline(false);
    const before = await startApp();
    await before.remove("b1");
    await before.unmount();

    setOnline(true);
    const after = await startApp();
    await waitFor(() => expect(removeBeer).toHaveBeenCalledWith("b1"));
    await waitFor(() => expect(after.result.current.queue).toEqual([]));
    await waitFor(() => expect(after.result.current.beers).toEqual(["b2"]));
    expect(stored()).toEqual([]);
  });

  it("is waiting once, however often it was asked for", async () => {
    setOnline(false);
    const app = await startApp();
    await app.remove("b1");
    await app.remove("b1");
    expect(app.result.current.queue).toHaveLength(1);
  });

  it("shows the drink again and gives up when the server refuses", async () => {
    (removeBeer as jest.Mock).mockRejectedValue(
      Object.assign(new Error("Not allowed to remove this beer"), {
        code: "42501",
      }),
    );
    setOnline(false);
    const app = await startApp();
    await app.remove("b1");
    jest.useFakeTimers();
    await app.reconnect();
    for (let i = 0; i < 120; i++) {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1000);
      });
    }
    expect(removeBeer).toHaveBeenCalledTimes(5);
    expect(app.result.current.queue).toEqual([]);
    expect(app.result.current.beers).toEqual(["b1", "b2"]);
    expect(alertSpy.mock.calls).toEqual([
      ["Sync Failed", expect.stringContaining("beer removal")],
    ]);
  });
});

describe("removing a drink that is still waiting to be sent", () => {
  // Its first try may have reached the server although the answer got lost.
  it.each([
    ["with", true],
    ["without", false],
  ])("does not send it any more (%s a connection)", async (_name, online) => {
    mockDisk.set(OFFLINE_QUEUE_KEY, JSON.stringify([queuedDrink("b1")]));
    setOnline(online);
    const app = await startApp();
    await waitFor(() => expect(app.result.current.queue).toHaveLength(1));
    await app.remove("b1");
    await app.reconnect();
    await waitFor(() => expect(mockServer).toEqual(["b2"]));
    await waitFor(() => expect(app.result.current.queue).toEqual([]));
    expect(addBeer).not.toHaveBeenCalled();
    expect(removeBeer).toHaveBeenCalledTimes(1);
  });

  it("removes it after a try that is under way", async () => {
    mockServer = ["b2"];
    let saved: () => void = () => undefined;
    (addBeer as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          saved = () => {
            mockServer = [...mockServer, "b1"];
            resolve({ beer: beer("b1"), newBadges: [] });
          };
        }),
    );
    const { nextRetryAt: _due, ...due } = queuedDrink("b1");
    mockDisk.set(OFFLINE_QUEUE_KEY, JSON.stringify([due]));
    const app = await startApp();
    await waitFor(() => expect(addBeer).toHaveBeenCalledTimes(1));
    await app.remove("b1");
    expect(removeBeer).not.toHaveBeenCalled();
    await act(async () => saved());
    await waitFor(() => expect(app.result.current.queue).toEqual([]));
    expect(mockServer).toEqual(["b2"]);
    expect(addBeer).toHaveBeenCalledTimes(1);
  });
});

it("removes a drink at once with a connection", async () => {
  const app = await startApp();
  await app.remove("b1");
  expect(removeBeer).toHaveBeenCalledWith("b1");
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});
