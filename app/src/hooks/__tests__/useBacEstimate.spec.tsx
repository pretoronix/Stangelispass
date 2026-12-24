import { act, renderHook } from "@testing-library/react-native";
import { useHomeStats } from "@/hooks/home/useHomeStats";
import { useBacEstimate } from "@/hooks/useBacEstimate";

let mockQueue: any[];
let mockBeers: any;
const mockUseBeersByUser = jest.fn((..._args: any[]) => mockBeers);
jest.mock("@/hooks/query", () => ({
  useBeersByUser: (...args: any[]) => mockUseBeersByUser(...args),
}));
jest.mock("@/providers/AppProvider", () => ({
  useApp: () => ({ offlineQueue: mockQueue }),
}));
jest.mock("@/hooks/iap/useIapProducts", () => ({
  useIapProducts: () => ({ products: {} }),
}));

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse("2026-01-01T22:00:00Z");
const user = { id: "u1", weight_kg: 80, gender: "male" } as any;
const beer = (hoursAgo: number, event_id = "e1") => ({
  event_id,
  created_at: new Date(NOW - hoursAgo * HOUR).toISOString(),
});
const queuedBeer = (userId: string) => ({
  type: "addBeer",
  data: { userId },
  timestamp: NOW,
});
const estimate = async (round?: any, who: any = user) =>
  (await renderHook(() => useBacEstimate(who, round))).result.current;

beforeEach(() => {
  jest.spyOn(Date, "now").mockReturnValue(NOW);
  mockQueue = [];
  mockBeers = {
    data: [],
    isError: false,
    refetch: jest.fn(async () => undefined),
  };
});
afterEach(() => jest.restoreAllMocks());

describe("useBacEstimate", () => {
  it("counts beers of an earlier round, too", async () => {
    mockBeers.data = [beer(1, "e0"), beer(0)];
    // 2 * 0.238971 - 0.15
    expect((await estimate({ eventId: "e1", beerCount: 1 })).stats.bac).toBe(0.33);
  });

  it("adds the user's own queued beers", async () => {
    mockQueue = [queuedBeer("u1"), queuedBeer("u2")];
    const { stats, queuedBeers } = await estimate();
    expect(stats.bac).toBe(0.24);
    expect(queuedBeers).toBe(1);
  });

  it("subtracts queued removeBeer items from the estimate", async () => {
    mockBeers.data = [
      { id: "b1", event_id: "e1", created_at: new Date(NOW).toISOString() },
      { id: "b2", event_id: "e1", created_at: new Date(NOW).toISOString() },
    ];
    mockQueue = [
      { type: "removeBeer", data: { beerId: "b1" }, timestamp: NOW },
    ];
    const { stats } = await estimate();
    // 1 remaining beer instead of 2
    expect(stats.bac).toBe(0.24);
  });

  it.each([
    ["loading", { data: undefined }, undefined],
    ["not refreshed", { data: [beer(0)], isError: true }, undefined],
    ["incomplete", { data: [beer(0)] }, { eventId: "e1", beerCount: 2 }],
  ])("has no estimate while the beers are %s", async (_name, state, round) => {
    mockBeers = { ...mockBeers, ...state };
    expect((await estimate(round)).stats).toEqual({
      bac: 0,
      canDrive: false,
      clearInHours: 0,
    });
  });

  it("does not load without a profile", async () => {
    const { stats, refresh } = await estimate(undefined, null);
    expect(stats.bac).toBe(0);
    expect(mockUseBeersByUser).toHaveBeenLastCalledWith("", false);
    refresh();
    expect(mockBeers.refetch).not.toHaveBeenCalled();
  });

  it("falls with time on a later render", async () => {
    mockBeers.data = [beer(0)];
    const { result, rerender } = await renderHook(() => useBacEstimate(user));
    expect(result.current.stats.bac).toBe(0.24);
    jest.spyOn(Date, "now").mockReturnValue(NOW + HOUR);
    await act(async () => rerender({}));
    expect(result.current.stats.bac).toBe(0.09);
  });
});

describe("useHomeStats", () => {
  const stats = async (over: object = {}) =>
    (
      await renderHook(() =>
        useHomeStats({
          activeEvent: { id: "e1", created_at: beer(10).created_at } as any,
          currentUser: user,
          totalBeers: 5,
          beerCounts: [{ userId: "u1", count: 5 }],
          ...over,
        }),
      )
    ).result.current;

  it("starts elimination at the user's first beer, not at the round's start", async () => {
    mockBeers.data = Array.from({ length: 5 }, () => beer(0));
    // 5 * 0.238971; the round is ten hours old.
    expect((await stats()).bacStats.bac).toBe(1.19);
  });

  it("reports beers in the round, also when they are only queued", async () => {
    const empty = { totalBeers: 0, beerCounts: [] };
    expect((await stats()).roundHasBeers).toBe(true);
    expect((await stats(empty)).roundHasBeers).toBe(false);
    mockQueue = [queuedBeer("u1")];
    expect((await stats(empty)).roundHasBeers).toBe(true);
  });
});
