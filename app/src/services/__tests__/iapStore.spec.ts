const mockIap = {
  initConnection: jest.fn(async () => true),
  fetchProducts: jest.fn(),
  requestPurchase: jest.fn(),
  finishTransaction: jest.fn(async () => undefined),
  getAvailablePurchases: jest.fn(async () => []),
  restorePurchases: jest.fn(async () => undefined),
  purchaseUpdatedListener: jest.fn(() => ({ remove: jest.fn() })),
};

jest.mock("expo-iap", () => mockIap);
jest.mock("react-native", () => ({ Platform: { OS: "ios", select: (o: any) => o.ios } }));

import { createExpoIapStore, mapStoreError } from "@/services/iapStore";
import { StoreError } from "@/services/iapService";

const purchase = {
  id: "2000000000000001",
  transactionId: "2000000000000001",
  productId: "com.stangelispass.app.eventpass.1",
  purchaseToken: "jws.from.storekit",
};

describe("expo-iap store adapter", () => {
  beforeEach(() => jest.clearAllMocks());

  it("is available on iOS when the native module loads", () => {
    expect(createExpoIapStore().isAvailable()).toBe(true);
  });

  it("maps StoreKit products to localized display prices", async () => {
    mockIap.fetchProducts.mockResolvedValue([
      { id: "com.stangelispass.app.eventpass.1", displayPrice: "CHF 4.00", displayName: "Event Pass" },
      { id: "broken" },
    ]);
    const store = createExpoIapStore();
    await store.connect();
    await expect(store.fetchProducts(["com.stangelispass.app.eventpass.1"])).resolves.toEqual([
      { id: "com.stangelispass.app.eventpass.1", displayPrice: "CHF 4.00", title: "Event Pass" },
    ]);
    expect(mockIap.fetchProducts).toHaveBeenCalledWith({
      skus: ["com.stangelispass.app.eventpass.1"],
      type: "in-app",
    });
  });

  it("requests the purchase with the profile as appAccountToken and returns the JWS", async () => {
    mockIap.requestPurchase.mockResolvedValue(purchase);
    const tx = await createExpoIapStore().purchase(purchase.productId, { appAccountToken: "p1" });
    expect(mockIap.requestPurchase).toHaveBeenCalledWith({
      request: { ios: { sku: purchase.productId, appAccountToken: "p1" } },
      type: "in-app",
    });
    expect(tx).toEqual({
      transactionId: purchase.transactionId,
      productId: purchase.productId,
      signedTransaction: "jws.from.storekit",
      purchaseState: "unknown",
      raw: purchase,
    });
  });

  it("preserves purchaseState from StoreKit purchases", async () => {
    mockIap.requestPurchase.mockResolvedValue({ ...purchase, purchaseState: "pending" });
    const pendingTx = await createExpoIapStore().purchase(purchase.productId, {});
    expect(pendingTx?.purchaseState).toBe("pending");

    mockIap.requestPurchase.mockResolvedValue({ ...purchase, purchaseState: "purchased" });
    const purchasedTx = await createExpoIapStore().purchase(purchase.productId, {});
    expect(purchasedTx?.purchaseState).toBe("purchased");
  });

  it("maps store errors", () => {
    expect(mapStoreError({ code: "user-cancelled" }).code).toBe("cancelled");
    expect(mapStoreError({ code: "deferred-payment" }).code).toBe("pending");
    expect(mapStoreError({ code: "already-owned" }).code).toBe("already_owned");
    expect(mapStoreError({ code: "iap-not-available" }).code).toBe("unavailable");
    expect(mapStoreError(new Error("x")).code).toBe("failed");
  });

  it("resets connecting promise after a failed initConnection so connect retries", async () => {
    mockIap.initConnection.mockRejectedValueOnce(new Error("init failed"));
    mockIap.initConnection.mockResolvedValueOnce(true);
    const store = createExpoIapStore();
    await expect(store.connect()).rejects.toThrow("init failed");
    await expect(store.connect()).resolves.toBeUndefined();
    expect(mockIap.initConnection).toHaveBeenCalledTimes(2);
  });

  it("throws a StoreError when the purchase is cancelled", async () => {
    mockIap.requestPurchase.mockRejectedValue({ code: "user-cancelled", message: "cancelled" });
    await expect(createExpoIapStore().purchase(purchase.productId, {})).rejects.toBeInstanceOf(StoreError);
  });

  it("finishes with the raw purchase", async () => {
    await createExpoIapStore().finish(
      { transactionId: "1", productId: purchase.productId, signedTransaction: "j", raw: purchase },
      true,
    );
    expect(mockIap.finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: true });
  });

  it("restores via App Store sync and returns current transactions", async () => {
    mockIap.getAvailablePurchases.mockResolvedValue([purchase] as any);
    const txs = await createExpoIapStore().restore();
    expect(mockIap.restorePurchases).toHaveBeenCalled();
    expect(txs).toHaveLength(1);
  });

  it("forwards transaction updates", () => {
    const listener = jest.fn();
    createExpoIapStore().onTransaction(listener);
    const cb = (mockIap.purchaseUpdatedListener.mock.calls[0] as any)[0];
    cb(purchase);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ transactionId: purchase.transactionId }));
  });
});
