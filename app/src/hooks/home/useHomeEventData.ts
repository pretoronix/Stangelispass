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

  const topMember = React.useMemo(() => {
    if (gameStatsQuery.data && !gameStatsQuery.data.missingTable) {
      return resolveLeaderInfo(
        beerCounts,
        leaderStateQuery.data?.leader?.user_id,
      );
    }
    return beerCounts[0] || null;
  }, [beerCounts, gameStatsQuery.data, leaderStateQuery.data?.leader?.user_id]);

  // Without a beer nobody leads yet.
  const leaderInfo = topMember && topMember.count > 0 ? topMember : null;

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
    eventMembersQuery.isLoading ||
    gameStatsQuery.isLoading ||
    leaderStateQuery.isLoading;

  const isError =
    beersQuery.isError ||
    countsQuery.isError ||
    eventMembersQuery.isError ||
    gameStatsQuery.isError ||
    leaderStateQuery.isError;

  const error =
    beersQuery.error ??
    countsQuery.error ??
    eventMembersQuery.error ??
    gameStatsQuery.error ??
    leaderStateQuery.error ??
    null;

  // The query result objects change on every render; `refetch` does not.
  const { refetch: refetchBeers } = beersQuery;
  const { refetch: refetchCounts } = countsQuery;
  const { refetch: refetchMembers } = eventMembersQuery;
  const { refetch: refetchGameStats } = gameStatsQuery;
  const { refetch: refetchLeaderState } = leaderStateQuery;

  const refetchAll = React.useCallback(async () => {
    // `refetch` also runs disabled queries.
    if (!activeEventId) return;
    await Promise.allSettled([
      refetchBeers(),
      refetchCounts(),
      refetchMembers(),
      refetchGameStats(),
      refetchLeaderState(),
      // The BAC estimate reads the user's own beers from this cache.
      queryClient.invalidateQueries({ queryKey: ["beers", "user"] }),
    ]);
  }, [
    activeEventId,
    refetchBeers,
    refetchCounts,
    refetchMembers,
    refetchGameStats,
    refetchLeaderState,
    queryClient,
  ]);

  const refresh = React.useCallback(() => {
    void refetchAll();
  }, [refetchAll]);

  // Only the pull gesture may show the spinner. Driven by background refetches,
  // iOS leaves its gap open when they end while the tab is hidden.
  const [refreshing, setRefreshing] = React.useState(false);
  // `alongside` is what the screen loads itself, e.g. the round.
  const pullToRefresh = React.useCallback(
    (alongside?: Promise<unknown>) => {
      setRefreshing(true);
      void Promise.allSettled([refetchAll(), alongside]).then(() =>
        setRefreshing(false),
      );
    },
    [refetchAll],
  );

  return {
    beerCounts,
    rawBeers,
    totalBeers,
    leaderInfo,
    leaderLead,
    gameStatsAvailable,
    loading,
    isError,
    error,
    refreshing,
    refresh,
    pullToRefresh,
    refetch: refetchAll,
  };
};
