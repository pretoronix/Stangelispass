import { useBeersByUser } from "@/hooks/query";
import { useApp } from "@/providers/AppProvider";
import { estimateBAC } from "@/services/safety";
import type { User } from "@/services/supabase";

/**
 * BAC estimate from all of the user's own beers, across rounds, plus the ones
 * still waiting in the offline queue. There is no estimate while the beers are
 * loading, could not be refreshed (also offline), or are fewer than `round.beerCount` says.
 */
export function useBacEstimate(
  currentUser: User | null,
  round?: { eventId?: string; beerCount?: number },
) {
  const { offlineQueue } = useApp();
  const { data, isError, fetchStatus, refetch } = useBeersByUser(
    currentUser?.id ?? "",
    !!currentUser,
  );

  const removedBeerIds = new Set(
    offlineQueue
      .filter((mutation) => mutation.type === "removeBeer" && mutation.data?.beerId)
      .map((mutation) => mutation.data.beerId as string),
  );

  const queued = offlineQueue.filter(
    (mutation) =>
      mutation.type === "addBeer" &&
      mutation.data?.userId === currentUser?.id &&
      !(mutation.data?.beerId && removedBeerIds.has(mutation.data.beerId)),
  );

  const knownInRound = (data ?? []).filter(
    (beer) => beer.event_id === round?.eventId,
  ).length;
  const isComplete =
    !!data &&
    !isError &&
    // Offline, a due refresh waits while the old data still counts as success.
    fetchStatus !== "paused" &&
    knownInRound >= (round?.beerCount ?? 0);

  const remainingBeers = data
    ? data.filter((beer) => !removedBeerIds.has(beer.id))
    : [];

  // Not memoized: the estimate also changes with time.
  const stats = estimateBAC(
    isComplete
      ? [
          ...remainingBeers.map((beer) => beer.created_at),
          // The server dates them when they sync, so they count from now.
          ...queued.map(() => new Date().toISOString()),
        ]
      : null,
    currentUser,
  );

  return {
    stats,
    queuedBeers: queued.length,
    refresh: () => {
      if (currentUser) refetch().catch(() => null);
    },
  };
}
