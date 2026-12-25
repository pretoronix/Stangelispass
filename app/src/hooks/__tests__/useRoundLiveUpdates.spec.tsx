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
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const isStale = (queryKey: readonly unknown[]) =>
  client.getQueryState(queryKey)?.isInvalidated;

afterEach(() => client.clear());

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
    await act(async () => mockRefresh());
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
    await act(async () => mockRefresh());
    expect(isStale(["beers", "e1", "infinite", 50])).toBe(false);
  });
});
