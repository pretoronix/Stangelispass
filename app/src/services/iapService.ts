/**
 * In-app purchase orchestration (StoreKit 2), independent of the native
 * library so it can be unit tested with a mocked store.
 *
 *   purchase ─▶ StoreKit ─▶ signed transaction (JWS)
 *            ─▶ verify-iap-purchase edge function (grants on the server)
 *            ─▶ finish the transaction ONLY if the server confirmed
 *
 * Unfinished transactions (app killed mid-purchase, offline, Ask to Buy
 * approved later) are delivered again by StoreKit and re-processed through
 * the same path (`startListening`, `reprocessUnfinished`). The server is
 * idempotent per transaction id, so a replay never grants twice.
 */

import {
  IAP_PRODUCTS,
  IAP_PRODUCT_IDS,
  findIapProductById,
  type IapProductKey,
} from "@/config/iapProducts";

export interface StoreProduct {
  id: string;
  /** Localized price string from StoreKit, e.g. "CHF 4.00" / "4,00 €". */
  displayPrice: string;
  title: string;
}

export interface StoreTransaction {
  transactionId: string;
  productId: string;
  /** StoreKit 2 `Transaction.jwsRepresentation`. */
  signedTransaction: string | null;
  purchaseState?: "pending" | "purchased" | "unknown";
  /** Library object, needed to finish the transaction. */
  raw: unknown;
}

export type StoreErrorCode =
  | "cancelled"
  | "pending"
  | "unavailable"
  | "already_owned"
  | "failed";

export class StoreError extends Error {
  readonly code: StoreErrorCode;
  constructor(code: StoreErrorCode, message?: string) {
    super(message ?? code);
    this.name = "StoreError";
    this.code = code;
  }
}

/** Thin wrapper around the native store library. */
export interface StoreAdapter {
  isAvailable(): boolean;
  connect(): Promise<void>;
  fetchProducts(productIds: string[]): Promise<StoreProduct[]>;
  /** Resolves with the transaction, `null` if StoreKit returned none (pending). Throws StoreError. */
  purchase(productId: string, options: { appAccountToken?: string }): Promise<StoreTransaction | null>;
  finish(transaction: StoreTransaction, isConsumable: boolean): Promise<void>;
  getUnfinishedTransactions(): Promise<StoreTransaction[]>;
  /** App Store sync + current transactions (for "Restore Purchases"). */
  restore(): Promise<StoreTransaction[]>;
  onTransaction(listener: (transaction: StoreTransaction) => void): () => void;
}

export type VerifyResult =
  | { ok: true; status: "granted" | "already_processed" | "restored" }
  | { ok: false; reason: string; retryable: boolean };

/** Sends the signed transaction to the server; throws on network errors. */
export type Verifier = (signedTransaction: string, profileId: string) => Promise<VerifyResult>;

export type PurchaseOutcome =
  | { status: "success"; product: IapProductKey; grant: "granted" | "already_processed" | "restored" }
  | { status: "cancelled" }
  | { status: "pending" }
  | {
      status: "error";
      reason: "unavailable" | "store_error" | "verification_failed" | "verification_pending";
    };

export type IapProducts = Partial<Record<IapProductKey, StoreProduct>>;

interface IapServiceDeps {
  store: StoreAdapter;
  verify: Verifier;
  /** Called after the server granted/confirmed a transaction (e.g. refresh the profile). */
  onGranted?: (transaction: StoreTransaction, result: VerifyResult) => void;
  onError?: (error: unknown, context: string) => void;
}

const PRODUCT_KEYS = Object.keys(IAP_PRODUCTS) as IapProductKey[];

export function createIapService({ store, verify, onGranted, onError }: IapServiceDeps) {
  const inFlight = new Map<string, Promise<VerifyResult>>();
  const completed = new Set<string>();

  const report = (error: unknown, context: string) => {
    try {
      onError?.(error, context);
    } catch {
      // reporting must never break the purchase flow
    }
  };

  /** Verify on the server, then finish. Never finishes on failure. */
  const processTransaction = (
    transaction: StoreTransaction,
    profileId: string,
    options?: { bypassCompleted?: boolean },
  ): Promise<VerifyResult> => {
    const product = findIapProductById(transaction.productId);
    if (!product) {
      return Promise.resolve({ ok: false, reason: "unknown_product", retryable: false });
    }
    if (transaction.purchaseState === "pending") {
      return Promise.resolve({ ok: false, reason: "pending", retryable: true });
    }
    const key = `${profileId}:${transaction.transactionId}`;
    if (!options?.bypassCompleted && completed.has(key)) {
      return Promise.resolve({ ok: true, status: "already_processed" });
    }
    const existing = inFlight.get(key);
    if (existing) return existing;

    const run = (async (): Promise<VerifyResult> => {
      if (!transaction.signedTransaction) {
        return { ok: false, reason: "missing_signed_transaction", retryable: true };
      }
      let result: VerifyResult;
      try {
        result = await verify(transaction.signedTransaction, profileId);
      } catch (e) {
        report(e, "verify");
        return { ok: false, reason: "network", retryable: true };
      }
      if (!result.ok) return result;

      try {
        await store.finish(transaction, product.kind === "consumable");
      } catch (e) {
        // Granted on the server already; StoreKit will redeliver and the
        // server answers `already_processed`, so a failed finish is harmless.
        report(e, "finish");
      }
      completed.add(key);
      onGranted?.(transaction, result);
      return result;
    })().finally(() => inFlight.delete(key));

    inFlight.set(key, run);
    return run;
  };

  const loadProducts = async (): Promise<IapProducts> => {
    if (!store.isAvailable()) return {};
    await store.connect();
    const list = await store.fetchProducts(IAP_PRODUCT_IDS);
    const out: IapProducts = {};
    for (const key of PRODUCT_KEYS) {
      const p = list.find((item) => item.id === IAP_PRODUCTS[key].id);
      if (p) out[key] = p;
    }
    return out;
  };

  const purchase = async (key: IapProductKey, profileId: string): Promise<PurchaseOutcome> => {
    if (!store.isAvailable()) return { status: "error", reason: "unavailable" };
    let transaction: StoreTransaction | null;
    try {
      await store.connect();
      // appAccountToken binds the transaction to the profile it was bought for.
      transaction = await store.purchase(IAP_PRODUCTS[key].id, { appAccountToken: profileId });
    } catch (e) {
      if (e instanceof StoreError) {
        if (e.code === "cancelled") return { status: "cancelled" };
        if (e.code === "pending") return { status: "pending" };
        if (e.code === "unavailable") return { status: "error", reason: "unavailable" };
      }
      report(e, "purchase");
      return { status: "error", reason: "store_error" };
    }
    if (!transaction || transaction.purchaseState === "pending") {
      return { status: "pending" };
    }

    const result = await processTransaction(transaction, profileId);
    if (result.ok) return { status: "success", product: key, grant: result.status };
    return {
      status: "error",
      reason: result.retryable ? "verification_pending" : "verification_failed",
    };
  };

  const processAll = async (
    transactions: StoreTransaction[],
    profileId: string,
    options?: { bypassCompleted?: boolean },
  ) => {
    let processed = 0;
    let failed = 0;
    for (const t of transactions) {
      if (!findIapProductById(t.productId)) continue;
      const result = await processTransaction(t, profileId, options);
      if (result.ok) processed++;
      else failed++;
    }
    return { processed, failed };
  };

  const reprocessUnfinished = async (profileId: string) => {
    if (!store.isAvailable()) return { processed: 0, failed: 0 };
    try {
      await store.connect();
      return await processAll(await store.getUnfinishedTransactions(), profileId);
    } catch (e) {
      report(e, "reprocess");
      return { processed: 0, failed: 0 };
    }
  };

  const restore = async (profileId: string) => {
    if (!store.isAvailable()) throw new StoreError("unavailable");
    await store.connect();
    const { processed, failed } = await processAll(await store.restore(), profileId, {
      bypassCompleted: true,
    });
    return { restored: processed, failed };
  };

  /** Handles transactions StoreKit delivers outside a purchase call. */
  const startListening = (getProfileId: () => string | null | undefined) => {
    if (!store.isAvailable()) return () => undefined;
    return store.onTransaction((transaction) => {
      const profileId = getProfileId();
      if (!profileId) return; // stays unfinished, retried on the next start
      processTransaction(transaction, profileId).catch((e) => report(e, "listener"));
    });
  };

  return { loadProducts, purchase, processTransaction, reprocessUnfinished, restore, startListening };
}

export type IapService = ReturnType<typeof createIapService>;
