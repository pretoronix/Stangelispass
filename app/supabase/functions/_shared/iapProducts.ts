/**
 * Single source of truth for the App Store in-app purchase catalog.
 *
 * Imported by the app (via `app/src/config/iapProducts.ts`) and by the
 * `verify-iap-purchase` edge function. Keep this file dependency-free: it must
 * run unchanged under Metro/Jest (Node) and Deno.
 *
 * The product IDs must match the products created in App Store Connect
 * (see docs/deployment/app-store-todo.md).
 */

export const IAP_BUNDLE_ID = "com.stangelispass.app";

export type IapProductKey = "eventPass1" | "lifetime";

export type IapProductKind = "consumable" | "non_consumable";

export interface IapProductDefinition {
  key: IapProductKey;
  /** App Store Connect product ID. */
  id: string;
  /** StoreKit product type. Consumables must be finished after crediting. */
  kind: IapProductKind;
  /** What the server grants once the signed transaction has been verified. */
  grant:
    | { type: "event_credits"; credits: number }
    | { type: "lifetime" };
}

export const IAP_PRODUCTS: Record<IapProductKey, IapProductDefinition> = {
  // One event pass = one round, valid on any day of the week.
  eventPass1: {
    key: "eventPass1",
    id: "com.stangelispass.app.eventpass.1",
    kind: "consumable",
    grant: { type: "event_credits", credits: 1 },
  },
  // Lifetime pass: unlimited rounds for the profile, restorable.
  lifetime: {
    key: "lifetime",
    id: "com.stangelispass.app.lifetime",
    kind: "non_consumable",
    grant: { type: "lifetime" },
  },
};

export const IAP_PRODUCT_LIST: IapProductDefinition[] = Object.values(IAP_PRODUCTS);

export const IAP_PRODUCT_IDS: string[] = IAP_PRODUCT_LIST.map((p) => p.id);

export const findIapProductById = (
  productId: string | null | undefined,
): IapProductDefinition | undefined =>
  IAP_PRODUCT_LIST.find((p) => p.id === productId);
