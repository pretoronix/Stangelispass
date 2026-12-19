import { useMemo } from "react";
import { estimateBAC } from "@/services/safety";
import {
  calculateBill,
  getEventDurationLabel,
  getStartRoundPriceLabel,
} from "@/utils/home/homeHelpers";
import { User, Event } from "@/services/supabase";

interface UseHomeStatsParams {
  activeEvent: Event | null;
  currentUser: User | null;
  totalBeers: number;
  leaderInfo: any;
  beerCounts: any[];
}

export function useHomeStats({
  activeEvent,
  currentUser,
  totalBeers,
  leaderInfo,
  beerCounts,
}: UseHomeStatsParams) {
  const beerPriceFromEvent = activeEvent?.beer_price ?? 5.0;
  const totalBill = useMemo(
    () => calculateBill(totalBeers, beerPriceFromEvent),
    [totalBeers, beerPriceFromEvent],
  );

  const winner = leaderInfo ?? beerCounts[0];
  const startRoundPriceLabel = useMemo(() => getStartRoundPriceLabel(), []);
  const activeEventDurationLabel = useMemo(
    () => getEventDurationLabel(activeEvent?.pass_type),
    [activeEvent?.pass_type],
  );

  const currentUserStats = useMemo(
    () => beerCounts.find((b) => b.userId === currentUser?.id),
    [beerCounts, currentUser?.id],
  );

  const bacStats = useMemo(
    () =>
      estimateBAC(
        currentUserStats?.count || 0,
        activeEvent?.created_at ? new Date(activeEvent.created_at) : new Date(),
        currentUser,
      ),
    [currentUserStats?.count, activeEvent?.created_at, currentUser],
  );

  return {
    totalBill,
    winner,
    startRoundPriceLabel,
    activeEventDurationLabel,
    bacStats,
  };
}
