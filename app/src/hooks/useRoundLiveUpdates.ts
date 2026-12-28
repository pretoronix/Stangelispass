import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useHomeSubscriptions } from "@/hooks/home/useHomeSubscriptions";
import { QUERY_KEYS as BEER_QUERY_KEYS } from "@/hooks/useBeersQuery";
import { QUERY_KEYS as EVENT_QUERY_KEYS } from "@/hooks/useEventsQuery";

/** One drink changes several rows, removing one those of the whole round. */
const REFRESH_DELAY_MS = 300;

/**
 * Keeps the active round's data live for every tab. Belongs in the root layout:
 * tabs mount on their first visit, so no single tab can hold the subscription.
 */
export function useRoundLiveUpdates(eventId?: string) {
  const queryClient = useQueryClient();

  const liveRound = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    liveRound.current = eventId;
    return () => {
      liveRound.current = undefined;
      clearTimeout(timer.current);
      timer.current = undefined;
    };
  }, [eventId]);

  const reload = useCallback(() => {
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

  const refresh = useCallback(() => {
    // A closed channel can still deliver changes of the previous round.
    if (!eventId || liveRound.current !== eventId) return;
    // Later changes do not restart the timer: a busy round would never reload.
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      reload();
    }, REFRESH_DELAY_MS);
  }, [eventId, reload]);

  useHomeSubscriptions(eventId, refresh);
}
