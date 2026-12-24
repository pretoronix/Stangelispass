const mockRemove = jest.fn();
let mockListener: (purchase: unknown) => void = () => undefined;
const mockIap = {
  getAvailablePurchases: jest.fn(async (): Promise<unknown[]> => []),
  purchaseUpdatedListener: jest.fn((listener: (p: unknown) => void) => {
    mockListener = listener;
    return { remove: mockRemove };
  }),
};
jest.mock("expo-iap", () => mockIap);

import { createIapService, type StoreAdapter } from "@/services/iapService";
import { createExpoIapStore } from "@/services/iapStore";

const purchase = {
  transactionId: "t1",
  productId: "com.stangelispass.app.eventpass.1",
  purchaseToken: "jws",
};
const transaction = {
  transactionId: "t1",
  productId: purchase.productId,
  signedTransaction: "jws",
  purchaseState: "unknown",
  raw: purchase,
};

describe("expo-iap adapter: transactions outside a purchase call", () => {
  beforeEach(() => jest.clearAllMocks());

  it("asks StoreKit for unfinished transactions including inactive ones", async () => {
    mockIap.getAvailablePurchases.mockResolvedValueOnce([
      purchase,
      { productId: 5 },
      { productId: "x" },
    ]);
    await expect(createExpoIapStore().getUnfinishedTransactions()).resolves.toEqual([
      transaction,
    ]);
    expect(mockIap.getAvailablePurchases).toHaveBeenCalledWith({
      onlyIncludeActiveItemsIOS: false,
    });
  });

  it("forwards valid updates and stops after unsubscribe", () => {
    const listener = jest.fn();
    const stop = createExpoIapStore().onTransaction(listener);
    mockListener(null);
    mockListener(purchase);
    expect(listener.mock.calls).toEqual([[transaction]]);
    stop();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it("is inert when the native module is missing", () => {
    jest.resetModules();
    jest.isolateModules(() => {
      jest.doMock("expo-iap", () => {
        throw new Error("native module missing");
      });
      const { createExpoIapStore: create } = require("@/services/iapStore");
      const store = create();
      expect(store.isAvailable()).toBe(false);
      const stop = store.onTransaction(jest.fn());
      expect(stop()).toBeUndefined();
    });
  });
});

describe("iapService.startListening", () => {
  const setup = (available: boolean, onGranted?: () => void) => {
    let deliver: (t: typeof transaction) => void = () => undefined;
    const store = {
      isAvailable: () => available,
      finish: jest.fn(async () => undefined),
      onTransaction: jest.fn((l: any) => {
        deliver = l;
        return jest.fn();
      }),
    };
    const verify = jest.fn(async () => ({ ok: true, status: "granted" }) as const);
    const onError = jest.fn();
    const service = createIapService({
      store: store as unknown as StoreAdapter,
      verify,
      onGranted,
      onError,
    });
    return { service, store, verify, onError, deliver: () => deliver(transaction) };
  };

  it("does not subscribe when the store is unavailable", () => {
    const { service, store } = setup(false);
    expect(service.startListening(() => "p1")()).toBeUndefined();
    expect(store.onTransaction).not.toHaveBeenCalled();
  });

  it("reports a crash while handling a delivered transaction", async () => {
    const error = new Error("refresh failed");
    const { service, deliver, onError } = setup(true, () => {
      throw error;
    });
    service.startListening(() => "p1");
    deliver();
    await new Promise((resolve) => setImmediate(resolve));
    expect(onError).toHaveBeenCalledWith(error, "listener");
  });

  it("leaves the transaction unfinished without an active profile", async () => {
    const { service, deliver, verify, store } = setup(true);
    service.startListening(() => null);
    deliver();
    await new Promise((resolve) => setImmediate(resolve));
    expect(verify).not.toHaveBeenCalled();
    expect(store.finish).not.toHaveBeenCalled();
  });
});
