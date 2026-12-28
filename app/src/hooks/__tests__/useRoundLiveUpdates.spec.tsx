import React from "react";
import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRoundLiveUpdates } from "@/hooks/useRoundLiveUpdates";

let mockRefresh: () => void = () => {};
const mockSubscribe = jest.fn();
jest.mock("@/hooks/home/useHomeSubscriptions", () => ({
  useHomeSubscriptions: (id: string | undefined, refresh: () => void) => {
    mockSubscribe(id);
    mockRefresh = refresh;
  },
}));

const client = new QueryClient();
const invalidate = jest.spyOn(client, "invalidateQueries");
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const isStale = (queryKey: readonly unknown[]) =>
  client.getQueryState(queryKey)?.isInvalidated;

/** How often the drinks of a round were reloaded. */
const refreshes = (eventId: string) =>
  invalidate.mock.calls.filter(
    ([filters]) => filters?.queryKey?.join() === `beers,${eventId}`,
  ).length;
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  invalidate.mockClear();
});
afterEach(() => {
  client.clear();
  jest.useRealTimers();
});

describe("useRoundLiveUpdates", () => {
  it("marks what the round's screens show as outdated", async () => {
    const keys = [
      ["beers", "e1"],
      ["beers", "user", "u1"],
      ["beer-counts", "e1"],
      ["event-members", "e1"],
      ["event-game-stats", "e1"],
      ["event-leader-state", "e1"],
    ];
    keys.forEach((key) => client.setQueryData(key, []));
    client.setQueryData(["beers", "e2"], []);
    await renderHook(() => useRoundLiveUpdates("e1"), { wrapper });
    expect(mockSubscribe).toHaveBeenCalledWith("e1");
    mockRefresh();
    await wait(300);
    keys.forEach((key) => expect([key, isStale(key)]).toEqual([key, true]));
    expect(isStale(["beers", "e2"])).toBe(false);
  });

  // Settings: "When off, the History screen updates only on manual refresh."
  it("leaves the History list alone", async () => {
    client.setQueryData(["beers", "e1", "infinite", 50], {
      pages: [],
      pageParams: [],
    });
    await renderHook(() => useRoundLiveUpdates("e1"), { wrapper });
    mockRefresh();
    await wait(300);
    expect(isStale(["beers", "e1", "infinite", 50])).toBe(false);
  });

  // Removing one drink rewrites the stats of everybody in the round.
  it("reloads once for changes that arrive together", async () => {
    await renderHook(() => useRoundLiveUpdates("e1"), { wrapper });
    for (let i = 0; i < 20; i++) {
      mockRefresh();
      await wait(10);
    }
    expect(refreshes("e1")).toBe(0);
    await wait(100);
    expect(refreshes("e1")).toBe(1);
    await wait(1000);
    expect(refreshes("e1")).toBe(1);
  });

  it("keeps reloading while changes do not stop, up to the last one", async () => {
    await renderHook(() => useRoundLiveUpdates("e1"), { wrapper });
    // Changes at 0, 100, ... 900 ms, reloads at 300, 600 and 900 ms.
    for (let i = 0; i < 10; i++) {
      mockRefresh();
      await wait(100);
    }
    expect(refreshes("e1")).toBe(3);
    await wait(300);
    expect(refreshes("e1")).toBe(4);
  });

  it("drops a waiting reload when the round changes", async () => {
    const { rerender } = await renderHook(
      ({ id }: { id: string }) => useRoundLiveUpdates(id),
      { wrapper, initialProps: { id: "e1" } },
    );
    mockRefresh();
    await wait(200);
    await rerender({ id: "e2" });
    mockRefresh();
    await wait(299);
    expect([refreshes("e1"), refreshes("e2")]).toEqual([0, 0]);
    await wait(1);
    expect([refreshes("e1"), refreshes("e2")]).toEqual([0, 1]);
  });

  // A channel can deliver until the server has confirmed that it is closed.
  it("ignores a late change of the previous round", async () => {
    const { rerender } = await renderHook(
      ({ id }: { id: string }) => useRoundLiveUpdates(id),
      { wrapper, initialProps: { id: "e1" } },
    );
    const refreshPrevious = mockRefresh;
    await rerender({ id: "e2" });
    refreshPrevious();
    await wait(200);
    mockRefresh();
    await wait(300);
    expect([refreshes("e1"), refreshes("e2")]).toEqual([0, 1]);
  });

  it("does not reload after it is gone", async () => {
    const { unmount } = await renderHook(() => useRoundLiveUpdates("e1"), {
      wrapper,
    });
    mockRefresh();
    await unmount();
    mockRefresh();
    await wait(1000);
    expect(refreshes("e1")).toBe(0);
  });
});
