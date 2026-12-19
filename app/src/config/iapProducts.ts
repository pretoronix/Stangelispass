// The in-app purchase catalog is shared with the `verify-iap-purchase` edge
// function. Its single source lives next to the function so Deno can bundle
// it; the app re-exports it from here.
export {
  IAP_BUNDLE_ID,
  IAP_PRODUCTS,
  IAP_PRODUCT_IDS,
  IAP_PRODUCT_LIST,
  findIapProductById,
} from "../../supabase/functions/_shared/iapProducts";
export type {
  IapProductDefinition,
  IapProductKey,
  IapProductKind,
} from "../../supabase/functions/_shared/iapProducts";
