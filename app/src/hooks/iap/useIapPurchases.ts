import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import type { User } from "@/services/supabase";
import { iapService, type IapProductKey, type PurchaseOutcome } from "@/services/iap";
import { reportError } from "@/utils/logger";
import { useIapProducts } from "./useIapProducts";
import { alertPurchaseOutcome, alertRestoreResult } from "./purchaseAlerts";

interface UseIapPurchasesProps {
  currentUser: Pick<User, "id"> | null;
  refreshUsers: () => Promise<void>;
}

export interface BuyOptions {
  /** Skip the standalone success alert when the caller continues right away (e.g. starting a round). */
  silentSuccess?: boolean;
}

/** Purchase / restore actions with user feedback, for Home and Settings. */
export function useIapPurchases({ currentUser, refreshUsers }: UseIapPurchasesProps) {
  const {
    products,
    loading: productsLoading,
    available,
    retry: retryProducts,
  } = useIapProducts();
  const [purchasing, setPurchasing] = useState<IapProductKey | null>(null);
  const [restoring, setRestoring] = useState(false);
  const inFlightRef = useRef(false);

  const buy = useCallback(
    async (
      key: IapProductKey,
      options?: BuyOptions,
    ): Promise<PurchaseOutcome | null> => {
      if (inFlightRef.current) return null;
      if (!currentUser) {
        Alert.alert("Select User", "Please select a profile before purchasing.");
        return null;
      }
      inFlightRef.current = true;
      setPurchasing(key);
      try {
        const outcome = await iapService.purchase(key, currentUser.id);
        if (outcome.status === "success") await refreshUsers().catch(() => undefined);
        if (!(options?.silentSuccess && outcome.status === "success")) {
          alertPurchaseOutcome(outcome);
        }
        return outcome;
      } finally {
        inFlightRef.current = false;
        setPurchasing(null);
      }
    },
    [currentUser, refreshUsers],
  );

  const restore = useCallback(async () => {
    if (inFlightRef.current) return;
    if (!currentUser) {
      Alert.alert("Select User", "Please select a profile before restoring purchases.");
      return;
    }
    inFlightRef.current = true;
    setRestoring(true);
    try {
      const result = await iapService.restore(currentUser.id);
      if (result.restored > 0) await refreshUsers().catch(() => undefined);
      alertRestoreResult(result);
    } catch (e) {
      reportError(e instanceof Error ? e : new Error(String(e)), { scope: "iap", action: "restore" });
      Alert.alert("Restore Failed", "Purchases could not be restored. Please try again later.");
    } finally {
      inFlightRef.current = false;
      setRestoring(false);
    }
  }, [currentUser, refreshUsers]);

  return {
    available,
    products,
    productsLoading,
    retryProducts,
    purchasing,
    restoring,
    buy,
    restore,
  };
}
