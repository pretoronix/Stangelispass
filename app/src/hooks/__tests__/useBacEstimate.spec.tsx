import { act, renderHook } from "@testing-library/react-native";
import { useHomeStats } from "@/hooks/home/useHomeStats";
import { useBacEstimate } from "@/hooks/useBacEstimate";

let mockQueue: any[];
let mockActiveEvent: any;
let mockBeers: any;
const mockUseBeersByUser = jest.fn((..._args: any[]) => mockBeers);
jest.mock("@/hooks/query", () => ({
  useBeersByUser: (...args: any[]) => mockUseBeersByUser(...args),
}));
jest.mock("@/providers/AppProvider", () => ({
  useApp: () => ({ offlineQueue: mockQueue, activeEvent: mockActiveEvent }),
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
const queuedBeer = (userId: string, eventId?: string) => ({
  type: "addBeer",
  data: { userId, eventId },
  timestamp: NOW,
});
const estimate = async (round?: any, who: any = user) =>
  (await renderHook(() => useBacEstimate(who, round))).result.current;

beforeEach(() => {
  jest.spyOn(Date, "now").mockReturnValue(NOW);
  mockQueue = [];
  mockActiveEvent = null;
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

  it("counts a queued beer from the time it was logged", async () => {
    mockQueue = [{ ...queuedBeer("u1"), timestamp: NOW - HOUR }];
    // 0.238971 - 0.15
    expect((await estimate()).stats.bac).toBe(0.09);
  });

  it("counts a queued beer without a readable time as one just now", async () => {
    mockQueue = [{ ...queuedBeer("u1"), timestamp: undefined }];
    expect((await estimate()).stats.bac).toBe(0.24);
  });

  // Saved, but the answer got lost: it stays queued until the next try.
  it("counts a queued beer once that the server already has", async () => {
    mockBeers.data = [{ ...beer(0), id: "b1" }];
    mockQueue = [
      { type: "addBeer", data: { userId: "u1", beerId: "b1" }, timestamp: NOW },
    ];
    const { stats, queuedBeers } = await estimate();
    expect(stats.bac).toBe(0.24);
    expect(queuedBeers).toBe(0);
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

  describe("drink mode of the round", () => {
    const cocktails = { drink_mode: "cocktails" };

    it("weighs each drink by the round it belongs to", async () => {
      mockBeers.data = [
        { ...beer(1, "e0"), event: { drink_mode: "beer" } },
        { ...beer(0), event: cocktails },
      ];
      // 0.238971 - 0.15 + 0.367647
      expect((await estimate()).stats.bac).toBe(0.46);
    });

    it("counts drinks without a known mode as beers", async () => {
      mockBeers.data = [beer(0), { ...beer(0, "e2"), event: null }];
      expect((await estimate()).stats.bac).toBe(0.48);
    });

    it("uses the active round for cached drinks without a mode", async () => {
      mockActiveEvent = { id: "e1", ...cocktails };
      mockBeers.data = [beer(0), beer(0, "e0")];
      // 0.367647 + 0.238971
      expect((await estimate()).stats.bac).toBe(0.61);
    });

    it("weighs queued drinks by the round they were logged in", async () => {
      mockActiveEvent = { id: "e1", ...cocktails };
      mockQueue = [queuedBeer("u1", "e1"), queuedBeer("u1", "e0")];
      expect((await estimate()).stats.bac).toBe(0.61);

      // The round is over, but another drink of it is known.
      mockActiveEvent = null;
      mockQueue = [queuedBeer("u1", "e1")];
      mockBeers.data = [{ ...beer(0), event: cocktails }];
      expect((await estimate()).stats.bac).toBe(0.74);
    });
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
