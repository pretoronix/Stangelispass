import {
  createIapService,
  StoreError,
  type StoreAdapter,
  type StoreTransaction,
  type VerifyResult,
} from "@/services/iapService";

const PROFILE = "a0000000-0000-4000-8000-0000000000a1";
const EVENT_PASS = "com.stangelispass.app.eventpass.1";
const LIFETIME = "com.stangelispass.app.lifetime";

const tx = (overrides: Partial<StoreTransaction> = {}): StoreTransaction => ({
  transactionId: "t1",
  productId: EVENT_PASS,
  signedTransaction: "header.payload.sig",
  raw: { id: "raw" },
  ...overrides,
});

function makeStore(overrides: Partial<StoreAdapter> = {}) {
  let listener: ((t: StoreTransaction) => void) | null = null;
  const store: jest.Mocked<StoreAdapter> = {
    isAvailable: jest.fn(() => true),
    connect: jest.fn(async () => undefined),
    fetchProducts: jest.fn(async (ids: string[]) =>
      ids.map((id) => ({ id, displayPrice: id === LIFETIME ? "CHF 49.00" : "CHF 4.00", title: id })),
    ),
    purchase: jest.fn(async () => tx()),
    finish: jest.fn(async () => undefined),
    getUnfinishedTransactions: jest.fn(async () => []),
    restore: jest.fn(async () => []),
    onTransaction: jest.fn((l) => {
      listener = l;
      return () => {
        listener = null;
      };
    }),
    ...overrides,
  } as any;
  return { store, emit: (t: StoreTransaction) => listener?.(t) };
}

const ok = (status: "granted" | "already_processed" | "restored" = "granted"): VerifyResult => ({
  ok: true,
  status,
});

describe("iapService", () => {
  describe("loadProducts", () => {
    it("returns StoreKit products keyed by catalog key with localized prices", async () => {
      const { store } = makeStore();
      const service = createIapService({ store, verify: jest.fn() });
      const products = await service.loadProducts();
      expect(store.fetchProducts).toHaveBeenCalledWith([EVENT_PASS, LIFETIME]);
      expect(products.eventPass1?.displayPrice).toBe("CHF 4.00");
      expect(products.lifetime?.displayPrice).toBe("CHF 49.00");
    });

    it("returns no products (and no price) when the store is unavailable", async () => {
      const { store } = makeStore({ isAvailable: jest.fn(() => false) });
      const service = createIapService({ store, verify: jest.fn() });
      await expect(service.loadProducts()).resolves.toEqual({});
      expect(store.fetchProducts).not.toHaveBeenCalled();
    });

    it("omits products App Store Connect did not return", async () => {
      const { store } = makeStore({
        fetchProducts: jest.fn(async () => [{ id: EVENT_PASS, displayPrice: "€4,99", title: "Pass" }]),
      });
      const products = await createIapService({ store, verify: jest.fn() }).loadProducts();
      expect(products).toEqual({ eventPass1: { id: EVENT_PASS, displayPrice: "€4,99", title: "Pass" } });
    });
  });

  describe("purchase", () => {
    it("verifies on the server first and finishes the transaction only afterwards", async () => {
      const order: string[] = [];
      const { store } = makeStore();
      store.finish.mockImplementation(async () => {
        order.push("finish");
      });
      const verify = jest.fn(async () => {
        order.push("verify");
        return ok();
      });
      const service = createIapService({ store, verify });

      const outcome = await service.purchase("eventPass1", PROFILE);

      expect(outcome).toEqual({ status: "success", product: "eventPass1", grant: "granted" });
      expect(store.purchase).toHaveBeenCalledWith(EVENT_PASS, { appAccountToken: PROFILE });
      expect(verify).toHaveBeenCalledWith("header.payload.sig", PROFILE);
      expect(store.finish).toHaveBeenCalledWith(expect.objectContaining({ transactionId: "t1" }), true);
      expect(order).toEqual(["verify", "finish"]);
    });

    it("finishes the lifetime pass as a non-consumable", async () => {
      const { store } = makeStore({ purchase: jest.fn(async () => tx({ productId: LIFETIME })) });
      const service = createIapService({ store, verify: jest.fn(async () => ok()) });
      await service.purchase("lifetime", PROFILE);
      expect(store.finish).toHaveBeenCalledWith(expect.anything(), false);
    });

    it("does NOT finish when the server refuses the transaction", async () => {
      const { store } = makeStore();
      const verify = jest.fn(async (): Promise<VerifyResult> => ({
        ok: false,
        reason: "invalid_signature",
        retryable: false,
      }));
      const outcome = await createIapService({ store, verify }).purchase("eventPass1", PROFILE);
      expect(outcome).toEqual({ status: "error", reason: "verification_failed" });
      expect(store.finish).not.toHaveBeenCalled();
    });

    it("does NOT finish when verification is unreachable (retried on next start)", async () => {
      const { store } = makeStore();
      const verify = jest.fn(async () => {
        throw new Error("offline");
      });
      const outcome = await createIapService({ store, verify }).purchase("eventPass1", PROFILE);
      expect(outcome).toEqual({ status: "error", reason: "verification_pending" });
      expect(store.finish).not.toHaveBeenCalled();
    });

    it("reports a retryable server refusal as pending verification", async () => {
      const { store } = makeStore();
      const verify = jest.fn(async (): Promise<VerifyResult> => ({ ok: false, reason: "server_error", retryable: true }));
      const outcome = await createIapService({ store, verify }).purchase("eventPass1", PROFILE);
      expect(outcome).toEqual({ status: "error", reason: "verification_pending" });
    });

    it("maps a user cancellation to cancelled", async () => {
      const { store } = makeStore({
        purchase: jest.fn(async () => {
          throw new StoreError("cancelled");
        }),
      });
      const verify = jest.fn();
      const outcome = await createIapService({ store, verify }).purchase("eventPass1", PROFILE);
      expect(outcome).toEqual({ status: "cancelled" });
      expect(verify).not.toHaveBeenCalled();
    });

    it("maps Ask to Buy / deferred payments to pending", async () => {
      const { store } = makeStore({
        purchase: jest.fn(async () => {
          throw new StoreError("pending");
        }),
      });
      await expect(createIapService({ store, verify: jest.fn() }).purchase("eventPass1", PROFILE)).resolves.toEqual({
        status: "pending",
      });
    });

    it("treats a purchase without a transaction as pending", async () => {
      const { store } = makeStore({ purchase: jest.fn(async () => null) });
      await expect(createIapService({ store, verify: jest.fn() }).purchase("eventPass1", PROFILE)).resolves.toEqual({
        status: "pending",
      });
    });

    it("maps other store errors", async () => {
      const { store } = makeStore({
        purchase: jest.fn(async () => {
          throw new Error("boom");
        }),
      });
      await expect(createIapService({ store, verify: jest.fn() }).purchase("eventPass1", PROFILE)).resolves.toEqual({
        status: "error",
        reason: "store_error",
      });
    });

    it("refuses when the store is unavailable", async () => {
      const { store } = makeStore({ isAvailable: jest.fn(() => false) });
      await expect(createIapService({ store, verify: jest.fn() }).purchase("eventPass1", PROFILE)).resolves.toEqual({
        status: "error",
        reason: "unavailable",
      });
      expect(store.purchase).not.toHaveBeenCalled();
    });

    it("processes a transaction only once when StoreKit also emits it as an update", async () => {
      const { store, emit } = makeStore();
      let release!: () => void;
      const verify = jest.fn(
        () =>
          new Promise<VerifyResult>((resolve) => {
            release = () => resolve(ok());
          }),
      );
      const service = createIapService({ store, verify });
      const stop = service.startListening(() => PROFILE);
      const purchase = service.purchase("eventPass1", PROFILE);
      await Promise.resolve();
      await Promise.resolve();
      emit(tx());
      release();
      await purchase;
      await new Promise((r) => setTimeout(r, 0));
      expect(verify).toHaveBeenCalledTimes(1);
      expect(store.finish).toHaveBeenCalledTimes(1);
      stop();
    });
  });

  describe("transaction updates and unfinished transactions", () => {
    it("verifies and finishes transactions delivered by StoreKit updates", async () => {
      const { store, emit } = makeStore();
      const verify = jest.fn(async () => ok());
      const onGranted = jest.fn();
      const service = createIapService({ store, verify, onGranted });
      service.startListening(() => PROFILE);
      emit(tx({ transactionId: "deferred-1" }));
      await new Promise((r) => setTimeout(r, 0));
      expect(verify).toHaveBeenCalledWith("header.payload.sig", PROFILE);
      expect(store.finish).toHaveBeenCalledTimes(1);
      expect(onGranted).toHaveBeenCalledWith(expect.objectContaining({ transactionId: "deferred-1" }), ok());
    });

    it("leaves updates unfinished while no profile is selected", async () => {
      const { store, emit } = makeStore();
      const verify = jest.fn(async () => ok());
      createIapService({ store, verify }).startListening(() => null);
      emit(tx());
      await new Promise((r) => setTimeout(r, 0));
      expect(verify).not.toHaveBeenCalled();
      expect(store.finish).not.toHaveBeenCalled();
    });

    it("re-processes unfinished transactions on app start", async () => {
      const { store } = makeStore({
        getUnfinishedTransactions: jest.fn(async () => [
          tx({ transactionId: "a" }),
          tx({ transactionId: "b" }),
          tx({ transactionId: "c", signedTransaction: null }),
        ]),
      });
      const verify = jest
        .fn<Promise<VerifyResult>, [string, string]>()
        .mockResolvedValueOnce(ok("already_processed"))
        .mockResolvedValueOnce({ ok: false, reason: "server_error", retryable: true });
      const result = await createIapService({ store, verify }).reprocessUnfinished(PROFILE);
      expect(result).toEqual({ processed: 1, failed: 2 });
      expect(store.finish).toHaveBeenCalledTimes(1);
      expect(store.finish).toHaveBeenCalledWith(expect.objectContaining({ transactionId: "a" }), true);
    });

    it("ignores transactions for products outside the catalog", async () => {
      const { store } = makeStore({
        getUnfinishedTransactions: jest.fn(async () => [tx({ productId: "com.other.product" })]),
      });
      const verify = jest.fn();
      const result = await createIapService({ store, verify }).reprocessUnfinished(PROFILE);
      expect(result).toEqual({ processed: 0, failed: 0 });
      expect(verify).not.toHaveBeenCalled();
    });
  });

  describe("restore", () => {
    it("syncs with the App Store and re-verifies every restored transaction", async () => {
      const { store } = makeStore({
        restore: jest.fn(async () => [tx({ transactionId: "life", productId: LIFETIME })]),
      });
      const verify = jest.fn(async () => ok("restored"));
      const result = await createIapService({ store, verify }).restore(PROFILE);
      expect(store.restore).toHaveBeenCalled();
      expect(verify).toHaveBeenCalledWith("header.payload.sig", PROFILE);
      expect(store.finish).toHaveBeenCalledWith(expect.objectContaining({ transactionId: "life" }), false);
      expect(result).toEqual({ restored: 1, failed: 0 });
    });

    it("returns pending without verifying or finishing when purchaseState is pending", async () => {
      const { store } = makeStore({
        purchase: jest.fn(async () => tx({ purchaseState: "pending" })),
      });
      const verify = jest.fn();
      await expect(
        createIapService({ store, verify }).purchase("eventPass1", PROFILE),
      ).resolves.toEqual({ status: "pending" });
      expect(verify).not.toHaveBeenCalled();
      expect(store.finish).not.toHaveBeenCalled();
    });

    it("does not verify or finish a pending transaction emitted by update listener", async () => {
      const { store, emit } = makeStore();
      const verify = jest.fn();
      createIapService({ store, verify }).startListening(() => PROFILE);
      emit(tx({ purchaseState: "pending" }));
      await new Promise((r) => setTimeout(r, 0));
      expect(verify).not.toHaveBeenCalled();
      expect(store.finish).not.toHaveBeenCalled();
    });

    it("re-verifies the same transaction id when switching profiles or restoring", async () => {
      const OTHER_PROFILE = "b0000000-0000-4000-8000-0000000000b1";
      const { store } = makeStore({
        restore: jest.fn(async () => [tx({ transactionId: "life", productId: LIFETIME })]),
      });
      const verify = jest.fn(async () => ok("restored"));
      const service = createIapService({ store, verify });

      await service.processTransaction(tx({ transactionId: "life", productId: LIFETIME }), PROFILE);
      // Same profile cached outside restore:
      await service.processTransaction(tx({ transactionId: "life", productId: LIFETIME }), PROFILE);
      expect(verify).toHaveBeenCalledTimes(1);

      // Different profile must verify again:
      await service.processTransaction(
        tx({ transactionId: "life", productId: LIFETIME }),
        OTHER_PROFILE,
      );
      expect(verify).toHaveBeenCalledTimes(2);
      expect(verify).toHaveBeenLastCalledWith("header.payload.sig", OTHER_PROFILE);

      // Explicit restore bypasses completed cache even for the same profile:
      await service.restore(PROFILE);
      expect(verify).toHaveBeenCalledTimes(3);
      expect(verify).toHaveBeenLastCalledWith("header.payload.sig", PROFILE);
    });

    it("reports a store failure", async () => {
      const { store } = makeStore({
        restore: jest.fn(async () => {
          throw new Error("sync failed");
        }),
      });
      await expect(createIapService({ store, verify: jest.fn() }).restore(PROFILE)).rejects.toThrow("sync failed");
    });
  });
});
