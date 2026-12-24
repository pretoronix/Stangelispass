import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as beers from "@/services/beers";
import {
  QUERY_KEYS,
  beersInfiniteQueryOptions,
  useAddBeer,
  useBeerCounts,
  useBeersByUser,
  useCreateBeerStamp,
  useRedeemBeerStamp,
  useRemoveBeer,
  useUserAchievements,
} from "@/hooks/useBeersQuery";

jest.mock("@/services/beers", () => ({
  getBeers: jest.fn(),
  getBeersByUser: jest.fn(),
  addBeer: jest.fn(),
  removeBeer: jest.fn(),
  getBeerCountByEventMembers: jest.fn(),
  getUserAchievements: jest.fn(),
  createBeerStamp: jest.fn(),
  redeemBeerStamp: jest.fn(),
}));
const service = beers as jest.Mocked<typeof beers>;

const createWrapper = () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
};

const isStale = (client: QueryClient, key: readonly unknown[]) =>
  client.getQueryState(key)?.isInvalidated;

beforeEach(() => jest.resetAllMocks());

describe("beer read hooks", () => {
  it("load per user / per event under their own keys", async () => {
    service.getBeersByUser.mockResolvedValue([{ id: "b1" }] as any);
    service.getUserAchievements.mockResolvedValue([{ id: "a1" }] as any);
    service.getBeerCountByEventMembers.mockResolvedValue([{ userId: "u1" }] as any);
    const { client, wrapper } = createWrapper();
    const { result } = await renderHook(
      () => ({
        beers: useBeersByUser("u1"),
        achievements: useUserAchievements("u1"),
        counts: useBeerCounts("e1"),
      }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.beers.data).toEqual([{ id: "b1" }]);
      expect(result.current.achievements.data).toEqual([{ id: "a1" }]);
      expect(result.current.counts.data).toEqual([{ userId: "u1" }]);
    });
    expect(service.getBeersByUser).toHaveBeenCalledWith("u1");
    expect(service.getUserAchievements).toHaveBeenCalledWith("u1");
    expect(service.getBeerCountByEventMembers).toHaveBeenCalledWith("e1");
    expect(client.getQueryData(["beers", "user", "u1"])).toEqual([{ id: "b1" }]);
  });

  it("send nothing while disabled", async () => {
    const { wrapper } = createWrapper();
    await renderHook(
      () => {
        useBeersByUser("u1", false);
        useUserAchievements("u1", false);
        useBeerCounts(undefined);
      },
      { wrapper },
    );
    expect(service.getBeersByUser).not.toHaveBeenCalled();
    expect(service.getUserAchievements).not.toHaveBeenCalled();
    expect(service.getBeerCountByEventMembers).not.toHaveBeenCalled();
  });
});

describe("beer stamps", () => {
  it("issues a stamp for a user in an event", async () => {
    service.createBeerStamp.mockResolvedValue({ stamp: { id: "s1" }, fallbackLegacy: false } as any);
    const { wrapper } = createWrapper();
    const { result } = await renderHook(() => useCreateBeerStamp(), { wrapper });
    await act(async () => {
      await expect(
        result.current.mutateAsync({ userId: "u1", eventId: "e1", issuedBy: "bar" }),
      ).resolves.toMatchObject({ stamp: { id: "s1" } });
    });
    expect(service.createBeerStamp).toHaveBeenCalledWith("u1", "e1", "bar");
  });

  it("refreshes lists, counts and leaderboard after redeeming", async () => {
    service.redeemBeerStamp.mockResolvedValue({ ok: true } as any);
    const { client, wrapper } = createWrapper();
    const keys = [
      QUERY_KEYS.beers("e1"),
      QUERY_KEYS.beerCounts("e1"),
      ["event-game-stats", "e1"],
      ["event-leader-state", "e1"],
    ];
    keys.forEach((key) => client.setQueryData(key, []));
    const { result } = await renderHook(() => useRedeemBeerStamp(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ stampId: "s1", addedBy: "bar" });
    });
    expect(service.redeemBeerStamp).toHaveBeenCalledWith("s1", "bar");
    keys.forEach((key) => expect(isStale(client, key)).toBe(true));
  });
});

describe("optimistic updates", () => {
  const beer = { id: "b1", user_id: "u1", event_id: "e1" };
  const vars = { userId: "u1", addedBy: "u1", eventId: "e1" };

  it("restores lists and counts when removing fails", async () => {
    service.removeBeer.mockRejectedValue(new Error("denied"));
    const { client, wrapper } = createWrapper();
    const counts = [{ userId: "u1", count: 3 }];
    client.setQueryData(QUERY_KEYS.beers("e1"), [beer]);
    client.setQueryData(QUERY_KEYS.beerCounts("e1"), counts);
    const seen: unknown[] = [];
    client.getQueryCache().subscribe(() =>
      seen.push(client.getQueryData(QUERY_KEYS.beerCounts("e1"))),
    );
    const { result } = await renderHook(() => useRemoveBeer(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync("b1")).rejects.toThrow("denied");
    });
    expect(seen).toContainEqual([{ userId: "u1", count: 2 }]);
    expect(client.getQueryData(QUERY_KEYS.beers("e1"))).toEqual([beer]);
    expect(client.getQueryData(QUERY_KEYS.beerCounts("e1"))).toEqual(counts);
  });

  it("refreshes achievements only when a badge was unlocked", async () => {
    const { client, wrapper } = createWrapper();
    client.setQueryData(QUERY_KEYS.achievements("u1"), []);
    const { result } = await renderHook(() => useAddBeer(), { wrapper });
    service.addBeer.mockResolvedValueOnce({ beer, newBadges: [] } as any);
    await act(async () => void (await result.current.mutateAsync(vars)));
    expect(isStale(client, QUERY_KEYS.achievements("u1"))).toBe(false);
    service.addBeer.mockResolvedValueOnce({ beer, newBadges: ["hat_trick"] } as any);
    await act(async () => void (await result.current.mutateAsync(vars)));
    expect(isStale(client, QUERY_KEYS.achievements("u1"))).toBe(true);
  });

  it("removes the optimistic beer when adding fails with a cold cache", async () => {
    service.addBeer.mockRejectedValue(new Error("offline"));
    const { client, wrapper } = createWrapper();
    const { result } = await renderHook(() => useAddBeer(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(vars).catch(() => undefined);
    });
    expect(client.getQueryData(QUERY_KEYS.beers("e1")) ?? []).toEqual([]);
  });

  it("invalidates user beers and achievements when removing succeeds", async () => {
    service.removeBeer.mockResolvedValue(undefined as any);
    const { client, wrapper } = createWrapper();
    client.setQueryData(QUERY_KEYS.beersByUser("u1"), [beer]);
    client.setQueryData(QUERY_KEYS.achievements("u1"), []);
    const { result } = await renderHook(() => useRemoveBeer(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync("b1");
    });
    expect(isStale(client, QUERY_KEYS.beersByUser("u1"))).toBe(true);
    expect(isStale(client, QUERY_KEYS.achievements("u1"))).toBe(true);
  });
});

it("infinite list pages with a tie-safe cursor", async () => {
  const page = [
    { id: "b2", created_at: "2026-01-01T00:00:00Z" },
    { id: "b1", created_at: "2026-01-01T00:00:00Z" },
  ];
  service.getBeers.mockResolvedValue(page as any);
  const { client } = createWrapper();
  await client.fetchInfiniteQuery({ ...beersInfiniteQueryOptions("e1", 2), pages: 2 });
  expect(service.getBeers).toHaveBeenLastCalledWith(
    "e1",
    expect.objectContaining({ cursor: page[1]!.created_at, cursorId: "b1" }),
  );
});
