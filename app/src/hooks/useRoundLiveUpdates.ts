import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useHomeSubscriptions } from "@/hooks/home/useHomeSubscriptions";
import { QUERY_KEYS as BEER_QUERY_KEYS } from "@/hooks/useBeersQuery";
import { QUERY_KEYS as EVENT_QUERY_KEYS } from "@/hooks/useEventsQuery";

/**
 * Keeps the active round's data live for every tab. Belongs in the root layout:
 * tabs mount on their first visit, so no single tab can hold the subscription.
 */
export function useRoundLiveUpdates(eventId?: string) {
  const queryClient = useQueryClient();

  const refresh = useCallback(() => {
    if (!eventId) return;
    const queryKeys = [
      BEER_QUERY_KEYS.beers(eventId),
      BEER_QUERY_KEYS.beerCounts(eventId),
      EVENT_QUERY_KEYS.eventMembers(eventId),
      EVENT_QUERY_KEYS.eventGameStats(eventId),
      EVENT_QUERY_KEYS.eventLeaderState(eventId),
    ];
    for (const queryKey of queryKeys) {
      // `exact`: the History list below ["beers", id] has its own live setting.
      void queryClient.invalidateQueries({ queryKey, exact: true });
    }
    // The BAC estimate reads the user's own beers from this cache.
    void queryClient.invalidateQueries({ queryKey: ["beers", "user"] });
  }, [eventId, queryClient]);

  useHomeSubscriptions(eventId, refresh);
}
