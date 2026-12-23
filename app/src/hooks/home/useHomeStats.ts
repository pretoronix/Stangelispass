import { useMemo } from "react";
import { useBacEstimate } from "@/hooks/useBacEstimate";
import {
  calculateBill,
  getEventDurationLabel,
  getStartRoundPriceLabel,
} from "@/utils/home/homeHelpers";
import { User, Event } from "@/services/supabase";
import { useIapProducts } from "@/hooks/iap/useIapProducts";
import { isRoundExpired } from "@/utils/roundExpiry";

interface UseHomeStatsParams {
  activeEvent: Event | null;
  currentUser: User | null;
  totalBeers: number;
  beerCounts: any[];
}

export function useHomeStats({
  activeEvent,
  currentUser,
  totalBeers,
  beerCounts,
}: UseHomeStatsParams) {
  const beerPriceFromEvent = activeEvent?.beer_price ?? 5.0;
  const totalBill = useMemo(
    () => calculateBill(totalBeers, beerPriceFromEvent),
    [totalBeers, beerPriceFromEvent],
  );

  // Localized StoreKit price (never hardcoded); null when no purchase is needed.
  const { products } = useIapProducts();
  const eventPassPrice = products.eventPass1?.displayPrice ?? null;
  const startRoundPriceLabel = useMemo(
    () => getStartRoundPriceLabel(eventPassPrice, currentUser),
    [eventPassPrice, currentUser],
  );
  const activeEventDurationLabel = useMemo(
    () => getEventDurationLabel(activeEvent?.pass_type),
    [activeEvent?.pass_type],
  );
  // Not memoized: it depends on the clock.
  const roundStatusLabel = isRoundExpired(activeEvent)
    ? "Expired. Please end this round."
    : activeEventDurationLabel;

  const currentUserStats = useMemo(
    () => beerCounts.find((b) => b.userId === currentUser?.id),
    [beerCounts, currentUser?.id],
  );

  const { stats: bacStats, queuedBeers } = useBacEstimate(currentUser, {
    eventId: activeEvent?.id,
    beerCount: currentUserStats?.count,
  });

  return {
    totalBill,
    startRoundPriceLabel,
    activeEventDurationLabel: roundStatusLabel,
    bacStats,
    roundHasBeers: totalBeers > 0 || queuedBeers > 0,
  };
}
