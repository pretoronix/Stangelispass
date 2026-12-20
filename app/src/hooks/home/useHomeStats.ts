import { useMemo } from "react";
import { estimateBAC } from "@/services/safety";
import {
  calculateBill,
  getEventDurationLabel,
  getStartRoundPriceLabel,
} from "@/utils/home/homeHelpers";
import { User, Event } from "@/services/supabase";
import { useIapProducts } from "@/hooks/iap/useIapProducts";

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
    startRoundPriceLabel,
    activeEventDurationLabel,
    bacStats,
  };
}
