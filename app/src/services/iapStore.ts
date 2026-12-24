/**
 * StoreAdapter backed by expo-iap (StoreKit 2 on iOS).
 *
 * The native module is required lazily so web builds, Expo Go and Jest never
 * load it; if it is missing the store reports itself unavailable and the UI
 * hides every purchase entry point.
 */
import { Platform } from "react-native";
import {
  StoreError,
  type StoreAdapter,
  type StoreProduct,
  type StoreTransaction,
} from "./iapService";

type ExpoIap = typeof import("expo-iap");

let cachedModule: ExpoIap | null | undefined;

const loadModule = (): ExpoIap | null => {
  if (cachedModule !== undefined) return cachedModule;
  try {
    cachedModule = require("expo-iap") as ExpoIap;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
};

const parsePurchaseState = (value: unknown): "pending" | "purchased" | "unknown" => {
  if (value === "pending" || value === "purchased") return value;
  return "unknown";
};

const toTransaction = (purchase: any): StoreTransaction | null => {
  if (!purchase || typeof purchase.productId !== "string") return null;
  const transactionId = String(purchase.transactionId ?? purchase.id ?? "");
  if (!transactionId) return null;
  return {
    transactionId,
    productId: purchase.productId,
    // expo-iap exposes StoreKit 2's Transaction.jwsRepresentation as purchaseToken on iOS.
    signedTransaction: typeof purchase.purchaseToken === "string" ? purchase.purchaseToken : null,
    purchaseState: parsePurchaseState(purchase.purchaseState),
    raw: purchase,
  };
};

const toTransactions = (purchases: unknown): StoreTransaction[] =>
  (Array.isArray(purchases) ? purchases : [purchases])
    .map(toTransaction)
    .filter((t): t is StoreTransaction => t !== null);

const UNAVAILABLE_CODES = new Set([
  "iap-not-available",
  "init-connection",
  "service-disconnected",
  "billing-unavailable",
  "feature-not-supported",
  "item-unavailable",
  "sku-not-found",
  "connection-closed",
]);

export const mapStoreError = (error: unknown): StoreError => {
  const code = String((error as any)?.code ?? "");
  const message = (error as any)?.message;
  if (code === "user-cancelled") return new StoreError("cancelled", message);
  if (code === "deferred-payment" || code === "pending") return new StoreError("pending", message);
  if (code === "already-owned") return new StoreError("already_owned", message);
  if (UNAVAILABLE_CODES.has(code)) return new StoreError("unavailable", message);
  return new StoreError("failed", message);
};

export function createExpoIapStore(): StoreAdapter {
  let connecting: Promise<void> | null = null;

  const mod = () => {
    const m = loadModule();
    if (!m) throw new StoreError("unavailable", "expo-iap native module not available");
    return m;
  };

  return {
    // Server-side verification is implemented for the App Store only.
    isAvailable: () => Platform.OS === "ios" && loadModule() !== null,

    connect: () => {
      if (!connecting) {
        connecting = (async () => {
          const ok = await mod().initConnection();
          if (ok === false) throw new StoreError("unavailable", "initConnection failed");
        })().catch((e) => {
          connecting = null;
          throw e instanceof StoreError ? e : mapStoreError(e);
        });
      }
      return connecting;
    },

    fetchProducts: async (productIds) => {
      const items = (await mod().fetchProducts({ skus: productIds, type: "in-app" })) ?? [];
      return (items as any[])
        .filter((p) => p && typeof p.id === "string" && typeof p.displayPrice === "string")
        .map(
          (p): StoreProduct => ({
            id: p.id,
            displayPrice: p.displayPrice,
            title: p.displayName ?? p.title ?? p.id,
          }),
        );
    },

    purchase: async (productId, { appAccountToken }) => {
      try {
        const result = await mod().requestPurchase({
          request: { ios: { sku: productId, appAccountToken: appAccountToken ?? null } },
          type: "in-app",
        });
        return toTransactions(result).find((t) => t.productId === productId) ?? null;
      } catch (e) {
        throw e instanceof StoreError ? e : mapStoreError(e);
      }
    },

    finish: async (transaction, isConsumable) => {
      await mod().finishTransaction({ purchase: transaction.raw as any, isConsumable });
    },

    // Transaction.all: unfinished consumables + non-consumables.
    getUnfinishedTransactions: async () =>
      toTransactions(await mod().getAvailablePurchases({ onlyIncludeActiveItemsIOS: false })),

    restore: async () => {
      await mod().restorePurchases();
      return toTransactions(await mod().getAvailablePurchases({ onlyIncludeActiveItemsIOS: true }));
    },

    onTransaction: (listener) => {
      const m = loadModule();
      if (!m) return () => undefined;
      const sub = m.purchaseUpdatedListener((purchase) => {
        const t = toTransaction(purchase);
        if (t) listener(t);
      });
      return () => sub.remove();
    },
  };
}
