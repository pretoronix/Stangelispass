import type { QueryClient } from "@tanstack/react-query";
import { getBeers, getBeerCountByEventMembers } from "@/services/beers";
import {
  getEventMembers,
  getEventGameStats,
  getEventLeaderState,
} from "@/services/events";
import {
  QUERY_KEYS as BEER_QUERY_KEYS,
  beersInfiniteQueryOptions,
} from "@/hooks/useBeersQuery";
import { QUERY_KEYS as EVENT_QUERY_KEYS } from "@/hooks/useEventsQuery";

/**
 * Warm the query cache for the active event (Home, History, leaderboard).
 */
export async function prefetchEventQueries(
  queryClient: QueryClient,
  eventId: string,
  pageSize = 50,
): Promise<void> {
  await Promise.all([
    queryClient.prefetchQuery({
      queryKey: BEER_QUERY_KEYS.beers(eventId),
      queryFn: () => getBeers(eventId),
    }),
    // Must be prefetchInfiniteQuery: a plain prefetchQuery stores a flat array
    // under the infinite key and crashes useInfiniteBeersQuery.
    queryClient.prefetchInfiniteQuery(
      beersInfiniteQueryOptions(eventId, pageSize),
    ),
    queryClient.prefetchQuery({
      queryKey: BEER_QUERY_KEYS.beerCounts(eventId),
      queryFn: () => getBeerCountByEventMembers(eventId),
    }),
    queryClient.prefetchQuery({
      queryKey: EVENT_QUERY_KEYS.eventMembers(eventId),
      queryFn: () => getEventMembers(eventId),
    }),
    queryClient.prefetchQuery({
      queryKey: EVENT_QUERY_KEYS.eventGameStats(eventId),
      queryFn: () => getEventGameStats(eventId),
    }),
    queryClient.prefetchQuery({
      queryKey: EVENT_QUERY_KEYS.eventLeaderState(eventId),
      queryFn: () => getEventLeaderState(eventId),
    }),
  ]);
}
