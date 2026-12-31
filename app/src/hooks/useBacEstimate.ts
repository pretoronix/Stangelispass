import { useBeersByUser } from "@/hooks/query";
import { loggedAtOf } from "@/hooks/useOfflineMutations";
import { useApp } from "@/providers/AppProvider";
import { estimateBAC } from "@/services/safety";
import type { User } from "@/services/supabase";

/**
 * BAC estimate from all of the user's own beers, across rounds, plus the ones
 * still waiting in the offline queue. The drink mode of its round decides how
 * much alcohol each one counts. There is no estimate while the beers are
 * loading, could not be refreshed (also offline), or are fewer than `round.beerCount` says.
 */
export function useBacEstimate(
  currentUser: User | null,
  round?: { eventId?: string; beerCount?: number },
) {
  const { offlineQueue, activeEvent } = useApp();
  const { data, isError, fetchStatus, refetch } = useBeersByUser(
    currentUser?.id ?? "",
    !!currentUser,
  );

  const removedBeerIds = new Set(
    offlineQueue
      .filter((mutation) => mutation.type === "removeBeer" && mutation.data?.beerId)
      .map((mutation) => mutation.data.beerId as string),
  );

  const savedBeerIds = new Set((data ?? []).map((beer) => beer.id));

  const queued = offlineQueue.filter(
    (mutation) =>
      mutation.type === "addBeer" &&
      mutation.data?.userId === currentUser?.id &&
      // Saved, but the answer got lost: it stays queued until the next try.
      !(mutation.data?.beerId && savedBeerIds.has(mutation.data.beerId)) &&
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

  // Cached beers may lack the mode and queued ones only know their round.
  const drinkModes = new Map<string | null | undefined, string>();
  for (const beer of data ?? []) {
    if (beer.event?.drink_mode) {
      drinkModes.set(beer.event_id, beer.event.drink_mode);
    }
  }
  if (activeEvent?.drink_mode) {
    drinkModes.set(activeEvent.id, activeEvent.drink_mode);
  }

  // Not memoized: the estimate also changes with time.
  const stats = estimateBAC(
    isComplete
      ? [
          ...remainingBeers.map((beer) => ({
            loggedAt: beer.created_at,
            drinkMode: drinkModes.get(beer.event_id),
          })),
          ...queued.map((mutation) => ({
            loggedAt: loggedAtOf(mutation) ?? new Date().toISOString(),
            drinkMode: drinkModes.get(mutation.data?.eventId),
          })),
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
