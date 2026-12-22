import { Platform } from "react-native";
import { reportError } from "@/utils/logger";

const mockVerify = jest.fn();

jest.mock("@/services/iapStore", () => {
  const store = {
    isAvailable: jest.fn(() => true),
    connect: jest.fn(async () => undefined),
    purchase: jest.fn(),
    finish: jest.fn(async () => undefined),
  };
  return { createExpoIapStore: () => store };
});
jest.mock("@/services/iapVerifier", () => ({
  verifyPurchaseOnServer: (...args: any[]) => mockVerify(...args),
}));

import {
  getNoEventCreditsMessage,
  iapService,
  isIapAvailable,
  onIapGranted,
} from "@/services/iap";
import { createExpoIapStore } from "@/services/iapStore";

// The mock hands out one shared store, the same one services/iap uses.
const mockStore = createExpoIapStore() as unknown as Record<
  "isAvailable" | "connect" | "purchase" | "finish",
  jest.Mock
>;

const setOS = (os: string) =>
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
const transaction = (id: string) => ({
  transactionId: id,
  productId: "com.stangelispass.app.eventpass.1",
  signedTransaction: "jws",
  raw: {},
});

describe("services/iap", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setOS("ios");
    mockStore.isAvailable.mockReturnValue(true);
  });
  afterAll(() => setOS("ios"));

  it("is available only on iOS with the native module", () => {
    expect(isIapAvailable()).toBe(true);
    mockStore.isAvailable.mockReturnValue(false);
    expect(isIapAvailable()).toBe(false);
    mockStore.isAvailable.mockReturnValue(true);
    setOS("android");
    expect(isIapAvailable()).toBe(false);
  });

  it("notifies subscribers only after the server confirmed the grant", async () => {
    const listener = jest.fn();
    const unsubscribe = onIapGranted(listener);
    mockStore.purchase.mockResolvedValueOnce(transaction("t1"));
    mockVerify.mockResolvedValueOnce({ ok: false, reason: "revoked", retryable: false });
    await expect(iapService.purchase("eventPass1", "p1")).resolves.toEqual({
      status: "error",
      reason: "verification_failed",
    });
    expect(listener).not.toHaveBeenCalled();
    expect(mockStore.finish).not.toHaveBeenCalled();

    const granted = { ok: true, status: "granted" };
    mockStore.purchase.mockResolvedValueOnce(transaction("t2"));
    mockVerify.mockResolvedValueOnce(granted);
    await iapService.purchase("eventPass1", "p1");
    expect(mockVerify).toHaveBeenLastCalledWith("jws", "p1");
    expect(listener).toHaveBeenCalledWith(transaction("t2"), granted);

    unsubscribe();
    mockStore.purchase.mockResolvedValueOnce(transaction("t3"));
    mockVerify.mockResolvedValueOnce(granted);
    await iapService.purchase("eventPass1", "p1");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("reports store failures under the iap scope", async () => {
    mockStore.purchase.mockRejectedValueOnce("storekit exploded");
    await expect(iapService.purchase("eventPass1", "p1")).resolves.toEqual({
      status: "error",
      reason: "store_error",
    });
    expect(reportError).toHaveBeenCalledWith(new Error("storekit exploded"), {
      scope: "iap",
      action: "purchase",
    });
  });

  it("explains how to get a pass per platform without steering elsewhere on iOS", () => {
    expect(getNoEventCreditsMessage()).toMatch(/Buy an event pass/);
    expect(getNoEventCreditsMessage(false)).toMatch(/currently unavailable/);
    setOS("android");
    expect(getNoEventCreditsMessage()).toMatch(/iOS app/);
  });
});
