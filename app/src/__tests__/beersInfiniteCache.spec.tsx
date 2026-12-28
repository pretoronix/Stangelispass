/**
 * Regression tests for the History tab crash
 * ("Cannot read property 'length' of undefined").
 *
 * The infinite beer list key (["beers", eventId, "infinite", 50]) must always
 * hold `{ pages, pageParams }`. It used to get a flat array from the root
 * layout prefetch (plain `prefetchQuery`) and from the prefix-matching
 * `setQueriesData({ queryKey: ["beers"] })` updater in useRemoveBeer. The
 * persisted query cache then kept the bad entry across restarts.
 */
import React from "react";
import { renderHook, waitFor, act } from "@testing-library/react-native";
import {
  QueryClient,
  QueryClientProvider,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  QUERY_KEYS,
  useInfiniteBeersQuery,
  useAddBeer,
  useRemoveBeer,
} from "@/hooks/useBeersQuery";
import { prefetchEventQueries } from "@/hooks/prefetchEventQueries";

jest.mock("@/services/beers", () => ({
  getBeers: jest.fn(),
  addBeer: jest.fn(),
  removeBeer: jest.fn(),
  getBeerCountByEventMembers: jest.fn(async () => []),
  getUserAchievements: jest.fn(),
  createBeerStamp: jest.fn(),
  redeemBeerStamp: jest.fn(),
}));

jest.mock("@/services/events", () => ({
  getEventMembers: jest.fn(async () => []),
  getEventGameStats: jest.fn(async () => ({ stats: [] })),
  getEventLeaderState: jest.fn(async () => ({ leader: null })),
}));

const { getBeers, addBeer, removeBeer } = jest.requireMock(
  "@/services/beers",
) as { getBeers: jest.Mock; addBeer: jest.Mock; removeBeer: jest.Mock };

const EVENT_ID = "e1";
const PAGE_SIZE = 50;
const INFINITE_KEY = QUERY_KEYS.beersInfinite(EVENT_ID, PAGE_SIZE);

const beer = (id: string) => ({
  id,
  user_id: "u1",
  added_by: "u1",
  event_id: EVENT_ID,
  created_at: `2026-12-01T20:00:0${id.slice(-1)}.000Z`,
});

let queryClient: QueryClient;

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const isInfiniteShape = (value: unknown) =>
  !!value &&
  typeof value === "object" &&
  Array.isArray((value as InfiniteData<unknown>).pages) &&
  Array.isArray((value as InfiniteData<unknown>).pageParams);

describe("infinite beer list cache shape", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  it("prefetchEventQueries stores infinite-shaped data under the infinite key", async () => {
    getBeers.mockResolvedValue([beer("b1"), beer("b2")]);

    await prefetchEventQueries(queryClient, EVENT_ID, PAGE_SIZE);

    const cached = queryClient.getQueryData(INFINITE_KEY);
    expect(isInfiniteShape(cached)).toBe(true);
    expect((cached as InfiniteData<unknown>).pages).toEqual([
      [beer("b1"), beer("b2")],
    ]);
    expect(getBeers).toHaveBeenCalledWith(EVENT_ID, {
      limit: PAGE_SIZE,
      cursor: undefined,
    });

    // The History screen hook can read the prefetched entry.
    const { result } = await renderHook(
      () => useInfiniteBeersQuery(EVENT_ID, PAGE_SIZE),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.pages.flat()).toHaveLength(2);
  });

  // Nothing would keep them up to date until a screen shows them.
  it("prefetchEventQueries leaves the drink list and the counts to their screens", async () => {
    getBeers.mockResolvedValue([beer("b1")]);
    await prefetchEventQueries(queryClient, EVENT_ID, PAGE_SIZE);
    expect(queryClient.getQueryData(QUERY_KEYS.beers(EVENT_ID))).toBeUndefined();
    expect(
      queryClient.getQueryData(QUERY_KEYS.beerCounts(EVENT_ID)),
    ).toBeUndefined();
    expect(getBeers).toHaveBeenCalledTimes(1);
  });

  it("useInfiniteBeersQuery recovers from a flat array cached under its key (corrupt persisted entry)", async () => {
    // What the old prefetch / persisted cache left behind.
    queryClient.setQueryData(INFINITE_KEY as any, [beer("b1")]);
    getBeers.mockResolvedValue([beer("b1"), beer("b2")]);

    const { result } = await renderHook(
      () => useInfiniteBeersQuery(EVENT_ID, PAGE_SIZE),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(isInfiniteShape(result.current.data)).toBe(true);
    expect(result.current.data?.pages.flat()).toHaveLength(2);
    expect(result.current.hasNextPage).toBe(false);
  });

  it("useRemoveBeer keeps the { pages, pageParams } shape of infinite beer data", async () => {
    removeBeer.mockResolvedValueOnce(true);
    queryClient.setQueryData<InfiniteData<unknown, string | undefined>>(
      INFINITE_KEY,
      { pages: [[beer("b1"), beer("b2")]], pageParams: [undefined] },
    );
    queryClient.setQueryData(QUERY_KEYS.beers(EVENT_ID), [
      beer("b1"),
      beer("b2"),
    ]);

    const { result } = await renderHook(() => useRemoveBeer(), { wrapper });

    await act(async () => {
      result.current.mutate("b1");
    });

    await waitFor(() => expect(removeBeer).toHaveBeenCalledWith("b1"));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const infinite = queryClient.getQueryData(INFINITE_KEY);
    expect(isInfiniteShape(infinite)).toBe(true);
    expect((infinite as InfiniteData<unknown>).pages).toEqual([[beer("b2")]]);
    expect(queryClient.getQueryData(QUERY_KEYS.beers(EVENT_ID))).toEqual([
      beer("b2"),
    ]);
  });

  it("useRemoveBeer does not write a flat array into an infinite query that has no data yet", async () => {
    removeBeer.mockResolvedValueOnce(true);
    // Query exists in the cache (e.g. pending/errored) but has no data.
    queryClient.getQueryCache().build(queryClient, { queryKey: INFINITE_KEY });
    expect(queryClient.getQueryData(INFINITE_KEY)).toBeUndefined();

    const { result } = await renderHook(() => useRemoveBeer(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("b1");
    });

    expect(queryClient.getQueryData(INFINITE_KEY)).toBeUndefined();
  });

  it("useAddBeer leaves the infinite beer list in infinite shape", async () => {
    addBeer.mockResolvedValueOnce({ beer: beer("b3"), newBadges: [] });
    queryClient.setQueryData<InfiniteData<unknown, string | undefined>>(
      INFINITE_KEY,
      { pages: [[beer("b1")]], pageParams: [undefined] },
    );

    const { result } = await renderHook(() => useAddBeer(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        userId: "u1",
        addedBy: "u1",
        eventId: EVENT_ID,
      });
    });

    expect(isInfiniteShape(queryClient.getQueryData(INFINITE_KEY))).toBe(true);
  });

  it("useInfiniteBeersQuery does not fetch when eventId is undefined", async () => {
    const { result } = await renderHook(
      () => useInfiniteBeersQuery(undefined, PAGE_SIZE),
      { wrapper },
    );

    expect(result.current.isFetching).toBe(false);
    expect(getBeers).not.toHaveBeenCalled();
  });

  it("useRemoveBeer optimistically decrements beer-counts safely", async () => {
    removeBeer.mockResolvedValueOnce(true);
    queryClient.setQueryData<InfiniteData<unknown, string | undefined>>(
      INFINITE_KEY,
      { pages: [[beer("b1"), beer("b2")]], pageParams: [undefined] },
    );
    queryClient.setQueryData(QUERY_KEYS.beerCounts(EVENT_ID), [
      { userId: "u1", name: "Alice", count: 2, isAdmin: false },
    ]);

    const { result } = await renderHook(() => useRemoveBeer(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("b1");
    });

    expect(queryClient.getQueryData(QUERY_KEYS.beerCounts(EVENT_ID))).toEqual([
      { userId: "u1", name: "Alice", count: 1, isAdmin: false },
    ]);
  });
});
