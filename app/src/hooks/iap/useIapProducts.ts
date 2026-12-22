import { useEffect, useState } from "react";
import { iapService, isIapAvailable, type IapProducts } from "@/services/iap";
import { reportError } from "@/utils/logger";

let productsPromise: Promise<IapProducts> | null = null;

/**
 * Loads the StoreKit products once per app session (retried after a failure or
 * an empty answer).
 */
export const loadIapProductsOnce = (): Promise<IapProducts> => {
  if (!productsPromise) {
    productsPromise = iapService.loadProducts().then(
      (products) => {
        if (Object.keys(products).length === 0) productsPromise = null;
        return products;
      },
      (e) => {
        productsPromise = null;
        reportError(e instanceof Error ? e : new Error(String(e)), {
          scope: "iap",
          action: "load_products",
        });
        return {};
      },
    );
  }
  return productsPromise;
};

/** Test helper. */
export const __resetIapProductsCache = () => {
  productsPromise = null;
};

/**
 * StoreKit products with their localized prices. Prices are never hardcoded:
 * a product App Store Connect did not return is simply absent.
 */
export function useIapProducts() {
  const available = isIapAvailable();
  const [products, setProducts] = useState<IapProducts>({});
  const [loading, setLoading] = useState(available);

  useEffect(() => {
    if (!available) return;
    let alive = true;
    loadIapProductsOnce()
      .then((p) => {
        if (alive) setProducts(p);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [available]);

  return { products, loading, available };
}
