import { useCallback, useState } from "react";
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

/** Purchase / restore actions with user feedback, for Home and Settings. */
export function useIapPurchases({ currentUser, refreshUsers }: UseIapPurchasesProps) {
  const { products, loading: productsLoading, available } = useIapProducts();
  const [purchasing, setPurchasing] = useState<IapProductKey | null>(null);
  const [restoring, setRestoring] = useState(false);

  const buy = useCallback(
    async (key: IapProductKey): Promise<PurchaseOutcome | null> => {
      if (!currentUser) {
        Alert.alert("Select User", "Please select a profile before purchasing.");
        return null;
      }
      setPurchasing(key);
      try {
        const outcome = await iapService.purchase(key, currentUser.id);
        if (outcome.status === "success") await refreshUsers().catch(() => undefined);
        alertPurchaseOutcome(outcome);
        return outcome;
      } finally {
        setPurchasing(null);
      }
    },
    [currentUser, refreshUsers],
  );

  const restore = useCallback(async () => {
    if (!currentUser) {
      Alert.alert("Select User", "Please select a profile before restoring purchases.");
      return;
    }
    setRestoring(true);
    try {
      const result = await iapService.restore(currentUser.id);
      if (result.restored > 0) await refreshUsers().catch(() => undefined);
      alertRestoreResult(result);
    } catch (e) {
      reportError(e instanceof Error ? e : new Error(String(e)), { scope: "iap", action: "restore" });
      Alert.alert("Restore Failed", "Purchases could not be restored. Please try again later.");
    } finally {
      setRestoring(false);
    }
  }, [currentUser, refreshUsers]);

  return { available, products, productsLoading, purchasing, restoring, buy, restore };
}
