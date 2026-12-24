import { useCallback } from "react";
import { Alert, type AlertButton } from "react-native";
import type { User } from "@/services/supabase";
import { isCustomCodeRedemptionEnabled } from "@/config/payments";
import { getNoEventCreditsMessage } from "@/services/iap";
import { useIapPurchases } from "@/hooks/iap/useIapPurchases";
import { reportError } from "@/utils/logger";

// Required lazily: expo-router pulls native modules that many screen tests
// do not provide, and the paywall only navigates on a button press.
const openSettings = () => {
  require("expo-router").router.push("/settings");
};

interface UsePassPaywallProps {
  currentUser: Pick<User, "id"> | null;
  refreshUsers: () => Promise<void>;
}

/**
 * "Event pass required" prompt shown when a round cannot start. The in-app
 * purchase comes first; custom promo code redemption is hidden on iOS App
 * Store builds by default (Guideline 3.1.1).
 * `onPurchased` runs after a server-confirmed purchase, e.g. to start the round.
 */
export function usePassPaywall({ currentUser, refreshUsers }: UsePassPaywallProps) {
  const { available, products, buy } = useIapPurchases({ currentUser, refreshUsers });
  const price = products.eventPass1?.displayPrice ?? null;

  return useCallback(
    (onPurchased?: () => void) => {
      const canBuy = available && !!price;
      const buttons: AlertButton[] = [];
      if (canBuy) {
        buttons.push({
          text: `Buy Event Pass (${price})`,
          onPress: async () => {
            try {
              const outcome = await buy("eventPass1");
              if (outcome?.status === "success") onPurchased?.();
            } catch (e) {
              reportError(e instanceof Error ? e : new Error(String(e)), {
                scope: "usePassPaywall",
                action: "buy_event_pass",
              });
              Alert.alert(
                "Purchase Failed",
                "Could not complete the purchase. Please try again later.",
              );
            }
          },
        });
      }
      if (isCustomCodeRedemptionEnabled()) {
        buttons.push({ text: "Redeem Promo Code", onPress: openSettings });
      }
      buttons.push({ text: "Cancel", style: "cancel" });

      Alert.alert("Event Pass Required", getNoEventCreditsMessage(canBuy), buttons);
    },
    [available, price, buy],
  );
}
