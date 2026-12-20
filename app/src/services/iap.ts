import { Platform } from "react-native";
import { reportError } from "@/utils/logger";
import { createIapService, type StoreTransaction, type VerifyResult } from "./iapService";
import { createExpoIapStore } from "./iapStore";
import { verifyPurchaseOnServer } from "./iapVerifier";

export { IAP_PRODUCTS, type IapProductKey } from "@/config/iapProducts";
export type { IapProducts, PurchaseOutcome, StoreProduct } from "./iapService";

/**
 * Master switch for in-app purchases (StoreKit 2 via expo-iap, verified by the
 * `verify-iap-purchase` edge function). Event passes and the lifetime pass
 * are digital unlocks and must be sold through IAP (Guideline 3.1.1).
 */
export const IAP_ENABLED = true;

const store = createExpoIapStore();

/**
 * True when purchases can actually be made on this device: iOS build with the
 * native module (not web, not Expo Go). Server-side verification exists for the
 * App Store only, so Android has no purchase entry point.
 */
export const isIapAvailable = () => IAP_ENABLED && Platform.OS === "ios" && store.isAvailable();

type GrantListener = (transaction: StoreTransaction, result: VerifyResult) => void;
const grantListeners = new Set<GrantListener>();

/** Subscribe to server-confirmed grants (e.g. to refresh the profile). */
export const onIapGranted = (listener: GrantListener) => {
  grantListeners.add(listener);
  return () => {
    grantListeners.delete(listener);
  };
};

export const iapService = createIapService({
  store,
  verify: verifyPurchaseOnServer,
  onGranted: (transaction, result) => grantListeners.forEach((l) => l(transaction, result)),
  onError: (error, context) =>
    reportError(error instanceof Error ? error : new Error(String(error)), {
      scope: "iap",
      action: context,
    }),
});

/** Message for the "no event pass left" paywall. */
export const getNoEventCreditsMessage = (purchasesAvailable = isIapAvailable()) => {
  if (purchasesAvailable) {
    return "You have no event passes left. Buy an event pass to start this round.";
  }
  return Platform.OS === "ios"
    ? "You have no event passes left. Purchases are currently unavailable, please try again later."
    : "You have no event passes left. Event passes can be bought in the iOS app.";
};
