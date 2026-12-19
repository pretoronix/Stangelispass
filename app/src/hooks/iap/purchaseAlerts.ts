import { Alert } from "react-native";
import type { IapProductKey, PurchaseOutcome } from "@/services/iap";

const SUCCESS: Record<IapProductKey, [string, string]> = {
  eventPass1: ["Event Pass Added", "One event pass was added to your profile."],
  lifetime: ["Lifetime Pass Unlocked", "You can start rounds without passes from now on."],
};

/** User-facing feedback for a purchase outcome. Cancelled purchases stay silent. */
export function alertPurchaseOutcome(outcome: PurchaseOutcome) {
  switch (outcome.status) {
    case "success": {
      const [title, message] = SUCCESS[outcome.product];
      Alert.alert(title, message);
      return;
    }
    case "cancelled":
      return;
    case "pending":
      Alert.alert(
        "Purchase Pending",
        "Your purchase is waiting for approval. The pass is added automatically once it is approved.",
      );
      return;
    case "error":
      switch (outcome.reason) {
        case "unavailable":
          Alert.alert(
            "Purchases Unavailable",
            "The App Store is not available right now. Please try again later.",
          );
          return;
        case "verification_pending":
          Alert.alert(
            "Purchase Received",
            "We could not confirm your purchase with our server yet. Your pass is added automatically as soon as the connection is back.",
          );
          return;
        case "verification_failed":
          Alert.alert(
            "Purchase Not Confirmed",
            "We could not confirm this purchase. If you were charged, please contact us (Settings → Legal).",
          );
          return;
        default:
          Alert.alert("Purchase Failed", "The purchase could not be completed. Please try again.");
      }
  }
}

export function alertRestoreResult(result: { restored: number; failed: number }) {
  if (result.failed > 0) {
    Alert.alert(
      "Restore Incomplete",
      "Some purchases could not be confirmed. Please try again later.",
    );
    return;
  }
  if (result.restored === 0) {
    Alert.alert(
      "Nothing to Restore",
      "No restorable purchases were found for this Apple ID. Purchased event passes are already stored on your profile.",
    );
    return;
  }
  Alert.alert("Purchases Restored", "Your purchases have been restored.");
}
