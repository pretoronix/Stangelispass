import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { EVENT_PASS_TYPE_DURATIONS_DAYS } from "@/utils/settings/settingsConstants";
import type { Event, User } from "@/services/supabase";
import { getAvailableCredits, hasLifetimeAccess } from "@/services/eventPasses";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";

interface BeerCount {
  userId: string;
  name: string;
  count: number;
}

/**
 * Randomly selects who pays for the round
 */
export function selectRandomPayer(
  beerCounts: BeerCount[],
  drinkMode?: string | null,
): void {
  const drink = getDrinkMode(drinkMode);
  if (!beerCounts.some(({ count }) => count > 0)) {
    Alert.alert(
      "Who Pays?",
      `Nobody has logged any ${drinkWord(drink, 0)} yet!`,
    );
    return;
  }
  const randomIndex = Math.floor(Math.random() * beerCounts.length);
  const selected = beerCounts[randomIndex];

  if (!selected) return;

  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
    () => null,
  );
  Alert.alert(
    `${drink.id === "beer" ? "🍻" : drink.emoji} The Round is On...`,
    `${selected.name}! \n\nGet ready to open that wallet.`,
    [{ text: drink.defaultToastWord }],
  );
}

/**
 * Calculates the total bill for an event
 */
export function calculateBill(totalBeers: number, beerPrice: number): number {
  return totalBeers * beerPrice;
}

/**
 * Price shown on "Start a Round": the localized StoreKit price of one event
 * pass, but only when the next round actually needs a purchase. Never a
 * hardcoded amount; `null` = no price label.
 */
export function getStartRoundPriceLabel(
  eventPassPrice: string | null | undefined,
  user: Pick<
    User,
    | "free_event_credits"
    | "paid_event_credits_day"
    | "paid_event_credits_weekend"
    | "lifetime_pass"
    | "subscription_tier"
  > | null,
): string | null {
  if (!eventPassPrice || !user || hasLifetimeAccess(user as User)) return null;
  const { free, day, weekend } = getAvailableCredits(user as User);
  return free + day + weekend > 0 ? null : eventPassPrice;
}

export function getEventDurationLabel(passType?: Event["pass_type"]): string {
  if (!passType) return "Active";
  const normalized = passType === "free" ? "day" : passType;
  const days = EVENT_PASS_TYPE_DURATIONS_DAYS[normalized];
  const dayLabel = days === 1 ? "1 day" : `${days} days`;
  return `Active for ${dayLabel}`;
}
