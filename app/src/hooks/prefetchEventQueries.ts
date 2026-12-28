import type { QueryClient } from "@tanstack/react-query";
import {
  getEventMembers,
  getEventGameStats,
  getEventLeaderState,
} from "@/services/events";
import { beersInfiniteQueryOptions } from "@/hooks/useBeersQuery";
import { QUERY_KEYS as EVENT_QUERY_KEYS } from "@/hooks/useEventsQuery";

/**
 * Warm the query cache for the active event (Home, History, leaderboard).
 * Not the flat drink list and the counts: Home does not show them, so they would
 * be outdated by the time Ranking or Settings does.
 */
export async function prefetchEventQueries(
  queryClient: QueryClient,
  eventId: string,
  pageSize: number,
): Promise<void> {
  await Promise.all([
    // Must be prefetchInfiniteQuery: a plain prefetchQuery stores a flat array
    // under the infinite key and crashes useInfiniteBeersQuery.
    queryClient.prefetchInfiniteQuery(
      beersInfiniteQueryOptions(eventId, pageSize),
    ),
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
