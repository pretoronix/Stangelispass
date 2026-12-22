import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useBeersQuery,
  useBeerCounts,
  useEventGameStats,
  useEventLeaderState,
  useEventMembers,
} from "@/hooks/query";
import {
  buildCountsFromStats,
  computeLeaderLead,
  computeTotalBeers,
  resolveLeaderInfo,
  UserBeerCount,
} from "@/utils/home/homeEventData";

const EMPTY_COUNTS: UserBeerCount[] = [];

export const useHomeEventData = (activeEventId?: string | null) => {
  const queryClient = useQueryClient();
  const beersQuery = useBeersQuery(activeEventId || undefined);
  const countsQuery = useBeerCounts(activeEventId || undefined);
  const eventMembersQuery = useEventMembers(
    activeEventId || "",
    !!activeEventId,
  );
  const gameStatsQuery = useEventGameStats(
    activeEventId || "",
    !!activeEventId,
  );
  const leaderStateQuery = useEventLeaderState(
    activeEventId || "",
    !!activeEventId,
  );

  const beerCounts = React.useMemo(() => {
    if (!activeEventId) return EMPTY_COUNTS;
    if (gameStatsQuery.data && !gameStatsQuery.data.missingTable) {
      return buildCountsFromStats(
        eventMembersQuery.data || [],
        gameStatsQuery.data.stats || [],
      );
    }
    return (countsQuery.data as UserBeerCount[]) || EMPTY_COUNTS;
  }, [
    activeEventId,
    countsQuery.data,
    eventMembersQuery.data,
    gameStatsQuery.data,
  ]);

  const rawBeers = React.useMemo(
    () =>
      (beersQuery.data || []).map((beer) => ({
        created_at: beer.created_at,
      })),
    [beersQuery.data],
  );

  const totalBeers = React.useMemo(
    () => computeTotalBeers(beerCounts),
    [beerCounts],
  );

  const leaderInfo = React.useMemo(() => {
    if (gameStatsQuery.data && !gameStatsQuery.data.missingTable) {
      return resolveLeaderInfo(
        beerCounts,
        leaderStateQuery.data?.leader?.user_id,
      );
    }
    return beerCounts[0] || null;
  }, [beerCounts, gameStatsQuery.data, leaderStateQuery.data?.leader?.user_id]);

  const leaderLead = React.useMemo(() => {
    if (gameStatsQuery.data && !gameStatsQuery.data.missingTable) {
      return computeLeaderLead(beerCounts, leaderInfo);
    }
    return beerCounts[0]?.count || 0;
  }, [beerCounts, gameStatsQuery.data, leaderInfo]);

  const gameStatsAvailable = !!gameStatsQuery.data?.missingTable
    ? false
    : !!gameStatsQuery.data;

  const loading =
    beersQuery.isLoading ||
    countsQuery.isLoading ||
    gameStatsQuery.isLoading ||
    leaderStateQuery.isLoading;

  const refreshing =
    beersQuery.isRefetching ||
    countsQuery.isRefetching ||
    gameStatsQuery.isRefetching ||
    leaderStateQuery.isRefetching;

  // The query result objects change on every render; `refetch` does not.
  const { refetch: refetchBeers } = beersQuery;
  const { refetch: refetchCounts } = countsQuery;
  const { refetch: refetchMembers } = eventMembersQuery;
  const { refetch: refetchGameStats } = gameStatsQuery;
  const { refetch: refetchLeaderState } = leaderStateQuery;

  const refresh = React.useCallback(() => {
    refetchBeers().catch(() => null);
    refetchCounts().catch(() => null);
    refetchMembers().catch(() => null);
    refetchGameStats().catch(() => null);
    refetchLeaderState().catch(() => null);
    // The BAC estimate reads the user's own beers from this cache.
    queryClient.invalidateQueries({ queryKey: ["beers", "user"] });
  }, [
    refetchBeers,
    refetchCounts,
    refetchMembers,
    refetchGameStats,
    refetchLeaderState,
    queryClient,
  ]);

  return {
    beerCounts,
    rawBeers,
    totalBeers,
    leaderInfo,
    leaderLead,
    gameStatsAvailable,
    loading,
    refreshing,
    refresh,
  };
};
