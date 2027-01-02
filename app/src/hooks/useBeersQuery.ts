import { useEffect, useState } from "react";
import {
  onlineManager,
  useQuery,
  useMutation,
  useQueryClient,
  useInfiniteQuery,
  infiniteQueryOptions,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  getBeers,
  getBeersByUser,
  addBeer,
  removeBeer,
  getBeerCountByEventMembers,
  getUserAchievements,
  createBeerStamp,
  redeemBeerStamp,
} from "@/services/beers";
import { isBeerQueued, queueBeerRemoval } from "@/hooks/useOfflineMutations";
import type { Beer } from "@/services/supabase";

/**
 * React Query hooks for beer operations
 */

export const QUERY_KEYS = {
  beers: (eventId?: string) =>
    eventId ? ["beers", eventId] : (["beers"] as const),
  beersInfinite: (eventId?: string, pageSize?: number) =>
    eventId
      ? (["beers", eventId, "infinite", pageSize] as const)
      : (["beers", "infinite", pageSize] as const),
  beersByUser: (userId: string) => ["beers", "user", userId] as const,
  beerCounts: (eventId?: string) =>
    eventId ? ["beer-counts", eventId] : (["beer-counts"] as const),
  achievements: (userId: string) => ["achievements", userId] as const,
};

export function useBeersQuery(eventId?: string) {
  return useQuery({
    queryKey: QUERY_KEYS.beers(eventId),
    queryFn: () => getBeers(eventId),
    // Without a round there are no beers; an open query would load them all.
    enabled: !!eventId,
    staleTime: 10 * 1000, // Fresh for 10s
  });
}

/**
 * True when `value` has the `{ pages, pageParams }` shape that infinite
 * queries store. Anything else under an infinite key is corrupt.
 */
export function isInfiniteData<TPage = unknown>(
  value: unknown,
): value is InfiniteData<TPage, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    Array.isArray((value as InfiniteData<TPage, unknown>).pages) &&
    Array.isArray((value as InfiniteData<TPage, unknown>).pageParams)
  );
}

/**
 * Shape-aware "remove beer" updater for any cached beer list. Prefix matches
 * on ["beers"] hit flat lists and infinite lists alike, so handle both and
 * leave anything else (including `undefined`) untouched.
 */
export function removeBeerFromCachedData(old: unknown, beerId: string) {
  const keep = (beer: any) => beer?.id !== beerId;
  if (Array.isArray(old)) return old.filter(keep);
  if (isInfiniteData(old)) {
    return {
      ...old,
      pages: old.pages.map((page) =>
        Array.isArray(page) ? page.filter(keep) : page,
      ),
    };
  }
  return old;
}

type BeerPageParam = { cursor: string; cursorId: string } | undefined;

/**
 * Shared options for the infinite beer list, used by the History screen hook
 * and the root layout prefetch (`prefetchInfiniteQuery`) so both write the
 * same `{ pages, pageParams }` shape.
 */
export function beersInfiniteQueryOptions(
  eventId?: string,
  pageSize: number = 50,
) {
  return infiniteQueryOptions<
    Beer[],
    Error,
    InfiniteData<Beer[], BeerPageParam>,
    ReturnType<typeof QUERY_KEYS.beersInfinite>,
    BeerPageParam
  >({
    queryKey: QUERY_KEYS.beersInfinite(eventId, pageSize),
    queryFn: ({ pageParam }) =>
      getBeers(eventId, { limit: pageSize, ...pageParam }),
    getNextPageParam: (lastPage) => {
      if (!Array.isArray(lastPage) || lastPage.length < pageSize) {
        return undefined;
      }
      const last = lastPage[lastPage.length - 1];
      return last?.created_at
        ? { cursor: last.created_at, cursorId: last.id }
        : undefined;
    },
    initialPageParam: undefined,
    enabled: !!eventId,
    staleTime: 10 * 1000,
  });
}

export function useInfiniteBeersQuery(eventId?: string, pageSize: number = 50) {
  const queryClient = useQueryClient();
  const [, setSanitizeTick] = useState(0);
  const options = beersInfiniteQueryOptions(eventId, pageSize);

  // A non-infinite value under this key (e.g. restored from an older persisted
  // cache) makes query-core read `data.pages.length` and crash. Drop it in an
  // effect and avoid observing the corrupt entry until it is removed.
  const cached = queryClient.getQueryData(options.queryKey);
  const hasCorruptCache = cached !== undefined && !isInfiniteData(cached);

  useEffect(() => {
    if (hasCorruptCache) {
      queryClient.removeQueries({
        queryKey: QUERY_KEYS.beersInfinite(eventId, pageSize),
        exact: true,
      });
      setSanitizeTick((tick) => tick + 1);
    }
  }, [hasCorruptCache, queryClient, eventId, pageSize]);

  return useInfiniteQuery({
    ...options,
    queryKey: hasCorruptCache
      ? ([
          ...options.queryKey,
          "__sanitizing__",
        ] as unknown as typeof options.queryKey)
      : options.queryKey,
    enabled: options.enabled && !hasCorruptCache,
  });
}

export function useBeersByUser(userId: string, enabled = true) {
  return useQuery({
    queryKey: QUERY_KEYS.beersByUser(userId),
    queryFn: () => getBeersByUser(userId),
    enabled,
    staleTime: 10 * 1000,
  });
}

export function useBeerCounts(eventId?: string) {
  return useQuery({
    queryKey: QUERY_KEYS.beerCounts(eventId),
    queryFn: () => getBeerCountByEventMembers(eventId as string),
    enabled: !!eventId,
    staleTime: 5 * 1000, // Very fresh for leaderboard
  });
}

export function useUserAchievements(userId: string, enabled = true) {
  return useQuery({
    queryKey: QUERY_KEYS.achievements(userId),
    queryFn: () => getUserAchievements(userId),
    enabled,
    staleTime: 60 * 1000, // Achievements change rarely
  });
}

export function useAddBeer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      userId,
      addedBy,
      eventId,
    }: {
      userId: string;
      addedBy: string;
      eventId: string;
    }) => addBeer(userId, addedBy, eventId),

    // Optimistic update
    onMutate: async (variables) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({
        queryKey: QUERY_KEYS.beers(variables.eventId),
      });
      await queryClient.cancelQueries({
        queryKey: QUERY_KEYS.beerCounts(variables.eventId),
      });

      // Snapshot previous values
      const previousBeers = queryClient.getQueryData(
        QUERY_KEYS.beers(variables.eventId),
      );
      const previousCounts = queryClient.getQueryData(
        QUERY_KEYS.beerCounts(variables.eventId),
      );

      // Optimistically update beer list
      queryClient.setQueryData<any[]>(
        QUERY_KEYS.beers(variables.eventId),
        (old = []) => {
          const optimisticBeer = {
            id: `temp-${Date.now()}`,
            user_id: variables.userId,
            added_by: variables.addedBy,
            event_id: variables.eventId,
            created_at: new Date().toISOString(),
            // Try to get user data from existing beers
            user: old.find((b: any) => b.user_id === variables.userId)?.user,
          };
          return [optimisticBeer, ...old];
        },
      );

      // Optimistically update counts
      queryClient.setQueryData<any[]>(
        QUERY_KEYS.beerCounts(variables.eventId),
        (old = []) => {
          const userExists = old.some(
            (u: any) => u.userId === variables.userId,
          );
          if (userExists) {
            return old.map((user: any) =>
              user.userId === variables.userId
                ? { ...user, count: user.count + 1 }
                : user,
            );
          } else {
            // Add new user to counts
            return [...old, { userId: variables.userId, count: 1 }];
          }
        },
      );

      // Return context for rollback
      return { previousBeers, previousCounts };
    },

    // Rollback on error
    onError: (error, variables, context) => {
      if (!context) return;
      const snapshots = [
        [QUERY_KEYS.beers(variables.eventId), context.previousBeers],
        [QUERY_KEYS.beerCounts(variables.eventId), context.previousCounts],
      ] as const;
      for (const [queryKey, data] of snapshots) {
        // setQueryData ignores `undefined`, so a cold cache has to be reset.
        if (data === undefined) {
          queryClient.resetQueries({ queryKey, exact: true });
        } else {
          queryClient.setQueryData(queryKey, data);
        }
      }
    },

    onSuccess: (data, variables) => {
      // Invalidate all beer-related queries to get real data
      queryClient.invalidateQueries({ queryKey: ["beers"] });
      queryClient.invalidateQueries({ queryKey: ["beer-counts"] });
      queryClient.invalidateQueries({ queryKey: ["event-game-stats"] });
      queryClient.invalidateQueries({ queryKey: ["event-leader-state"] });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.beersByUser(variables.userId),
      });

      // If new badges were unlocked, invalidate achievements
      if (data.newBadges && data.newBadges.length > 0) {
        queryClient.invalidateQueries({
          queryKey: QUERY_KEYS.achievements(variables.userId),
        });
      }
    },
  });
}

export function useRemoveBeer() {
  const queryClient = useQueryClient();

  return useMutation({
    // Without a connection it goes to the offline queue, which survives a
    // restart; a paused mutation does not.
    networkMode: "always",
    mutationFn: (beerId: string) =>
      onlineManager.isOnline() && !isBeerQueued(beerId)
        ? removeBeer(beerId)
        : queueBeerRemoval(beerId),

    // Optimistic update
    onMutate: async (beerId) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: ["beers"] });
      await queryClient.cancelQueries({ queryKey: ["beer-counts"] });

      // Snapshot all beer queries
      const previousBeers = queryClient.getQueriesData({ queryKey: ["beers"] });
      const previousCounts = queryClient.getQueriesData({
        queryKey: ["beer-counts"],
      });

      // Locate the beer being removed so we can decrement its owner's count
      let targetBeer: { user_id?: string; event_id?: string } | undefined;
      for (const [, data] of previousBeers) {
        if (Array.isArray(data)) {
          const found = data.find((b: any) => b?.id === beerId);
          if (found) {
            targetBeer = found;
            break;
          }
        } else if (isInfiniteData(data)) {
          for (const page of data.pages) {
            if (!Array.isArray(page)) continue;
            const found = page.find((b: any) => b?.id === beerId);
            if (found) {
              targetBeer = found;
              break;
            }
          }
          if (targetBeer) break;
        }
      }

      // Optimistically remove from all beer lists. ["beers"] also matches the
      // infinite list key, so the updater must preserve each entry's shape.
      queryClient.setQueriesData({ queryKey: ["beers"] }, (old: unknown) =>
        removeBeerFromCachedData(old, beerId),
      );

      // Optimistically decrement beer counts when the removed beer is known
      if (targetBeer?.user_id) {
        const countQueryKey = targetBeer.event_id
          ? QUERY_KEYS.beerCounts(targetBeer.event_id)
          : (["beer-counts"] as const);
        queryClient.setQueriesData(
          { queryKey: countQueryKey },
          (old: unknown) => {
            if (!Array.isArray(old)) return old;
            return old.map((entry: any) =>
              entry?.userId === targetBeer?.user_id
                ? { ...entry, count: Math.max(0, (entry.count || 0) - 1) }
                : entry,
            );
          },
        );
      }

      // Return context for rollback
      return { previousBeers, previousCounts };
    },

    // Rollback on error
    onError: (error, beerId, context) => {
      const restore = ([queryKey, data]: readonly [readonly unknown[], unknown]) => {
        if (data === undefined) {
          queryClient.resetQueries({ queryKey, exact: true });
        } else {
          queryClient.setQueryData(queryKey, data);
        }
      };
      if (context?.previousBeers) {
        context.previousBeers.forEach(restore);
      }
      if (context?.previousCounts) {
        context.previousCounts.forEach(restore);
      }
    },

    // Also after an error: the snapshot may miss beers logged in the meantime,
    // because `onMutate` cancelled the request that would have brought them.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["beers"] });
      queryClient.invalidateQueries({ queryKey: ["beers", "user"] });
      queryClient.invalidateQueries({ queryKey: ["beer-counts"] });
      queryClient.invalidateQueries({ queryKey: ["event-game-stats"] });
      queryClient.invalidateQueries({ queryKey: ["event-leader-state"] });
      queryClient.invalidateQueries({ queryKey: ["achievements"] });
    },
  });
}

export function useCreateBeerStamp() {
  return useMutation({
    mutationFn: ({
      userId,
      eventId,
      issuedBy,
    }: {
      userId: string;
      eventId: string;
      issuedBy: string;
    }) => createBeerStamp(userId, eventId, issuedBy),
  });
}

export function useRedeemBeerStamp() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ stampId, addedBy }: { stampId: string; addedBy: string }) =>
      redeemBeerStamp(stampId, addedBy),
    onSuccess: () => {
      // Invalidate beer queries on successful redemption
      queryClient.invalidateQueries({ queryKey: ["beers"] });
      queryClient.invalidateQueries({ queryKey: ["beer-counts"] });
      queryClient.invalidateQueries({ queryKey: ["event-game-stats"] });
      queryClient.invalidateQueries({ queryKey: ["event-leader-state"] });
    },
  });
}
