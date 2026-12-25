import { Alert } from "react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { alertPurchaseOutcome, alertRestoreResult } from "@/hooks/iap/purchaseAlerts";
import {
  __resetIapProductsCache,
  loadIapProductsOnce,
  useIapProducts,
} from "@/hooks/iap/useIapProducts";
import { useIapPurchases } from "@/hooks/iap/useIapPurchases";
import { useIapTransactionObserver } from "@/hooks/iap/useIapTransactionObserver";
import { iapService, isIapAvailable, onIapGranted } from "@/services/iap";
import { reportError } from "@/utils/logger";

jest.mock("@/services/iap", () => ({
  isIapAvailable: jest.fn(),
  onIapGranted: jest.fn(),
  iapService: {
    loadProducts: jest.fn(),
    purchase: jest.fn(),
    restore: jest.fn(),
    startListening: jest.fn(),
    reprocessUnfinished: jest.fn(),
  },
}));
const mocked = (fn: unknown) => fn as jest.Mock;
const alertSpy = jest.spyOn(Alert, "alert");
const products = { eventPass1: { displayPrice: "CHF 1.00" } };
const user = { id: "u1" };

beforeEach(() => {
  jest.resetAllMocks();
  alertSpy.mockImplementation(() => undefined);
  __resetIapProductsCache();
  mocked(isIapAvailable).mockReturnValue(true);
  mocked(iapService.loadProducts).mockResolvedValue(products);
});

describe("purchase feedback", () => {
  it.each([
    [{ status: "success", product: "eventPass1" }, "Event Pass Added"],
    [{ status: "success", product: "lifetime" }, "Lifetime Pass Unlocked"],
    [{ status: "pending" }, "Purchase Pending"],
    [{ status: "error", reason: "unavailable" }, "Purchases Unavailable"],
    [{ status: "error", reason: "verification_pending" }, "Purchase Received"],
    [{ status: "error", reason: "verification_failed" }, "Purchase Not Confirmed"],
    [{ status: "error", reason: "store_error" }, "Purchase Failed"],
  ] as [any, string][])("%j -> %s", (outcome, title) => {
    alertPurchaseOutcome(outcome);
    expect(alertSpy.mock.calls.map((c) => c[0])).toEqual([title]);
  });

  it("stays silent after the user cancelled", () => {
    alertPurchaseOutcome({ status: "cancelled" });
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it.each([
    [{ restored: 1, failed: 1 }, "Restore Incomplete"],
    [{ restored: 0, failed: 0 }, "Nothing to Restore"],
    [{ restored: 2, failed: 0 }, "Purchases Restored"],
  ])("restore %j -> %s", (result, title) => {
    alertRestoreResult(result);
    expect(alertSpy.mock.calls.map((c) => c[0])).toEqual([title]);
  });
});

describe("products", () => {
  it("are requested once per session", async () => {
    await expect(Promise.all([loadIapProductsOnce(), loadIapProductsOnce()])).resolves.toEqual([
      products,
      products,
    ]);
    expect(iapService.loadProducts).toHaveBeenCalledTimes(1);
    __resetIapProductsCache();
    await loadIapProductsOnce();
    expect(iapService.loadProducts).toHaveBeenCalledTimes(2);
  });

  it("are requested again after a failure", async () => {
    mocked(iapService.loadProducts).mockRejectedValueOnce("offline");
    await expect(loadIapProductsOnce()).resolves.toEqual({});
    expect(reportError).toHaveBeenCalledWith(new Error("offline"), {
      scope: "iap",
      action: "load_products",
    });
    await expect(loadIapProductsOnce()).resolves.toBe(products);
  });

  // StoreKit can answer with no products right after launch.
  it("are requested again after an empty answer", async () => {
    mocked(iapService.loadProducts).mockResolvedValueOnce({});
    await loadIapProductsOnce();
    await expect(loadIapProductsOnce()).resolves.toEqual(products);
  });

  it("are not requested where purchases are unavailable", async () => {
    mocked(isIapAvailable).mockReturnValue(false);
    const { result } = await renderHook(() => useIapProducts());
    expect(result.current).toEqual({
      products: {},
      loading: false,
      available: false,
      retry: expect.any(Function),
    });
    expect(iapService.loadProducts).not.toHaveBeenCalled();
  });

  it("reloads StoreKit products when retry() is called after an error", async () => {
    mocked(iapService.loadProducts)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(products);
    const { result } = await renderHook(() => useIapProducts());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.products).toEqual({});

    await act(async () => {
      result.current.retry();
    });
    await waitFor(() => expect(result.current.products).toEqual(products));
    expect(iapService.loadProducts).toHaveBeenCalledTimes(2);
  });
});

describe("useIapPurchases", () => {
  const setup = async (currentUser: typeof user | null = user) => {
    const refreshUsers = jest.fn(async () => undefined);
    const { result } = await renderHook(() => useIapPurchases({ currentUser, refreshUsers }));
    await waitFor(() => expect(result.current.productsLoading).toBe(false));
    return { result, refreshUsers };
  };

  it("needs a profile to buy or restore", async () => {
    const { result } = await setup(null);
    await act(async () => {
      await expect(result.current.buy("lifetime")).resolves.toBeNull();
      await result.current.restore();
    });
    expect(alertSpy.mock.calls.map((c) => c[0])).toEqual(["Select User", "Select User"]);
    expect(iapService.purchase).not.toHaveBeenCalled();
    expect(iapService.restore).not.toHaveBeenCalled();
  });

  it("buys for the active profile, then refreshes and confirms", async () => {
    const outcome = { status: "success", product: "lifetime" };
    let finish: (value: unknown) => void = () => undefined;
    mocked(iapService.purchase).mockReturnValue(new Promise((r) => (finish = r)));
    const { result, refreshUsers } = await setup();
    refreshUsers.mockRejectedValueOnce(new Error("offline"));
    let pending: Promise<unknown>;
    await act(async () => {
      pending = result.current.buy("lifetime");
    });
    expect(result.current.purchasing).toBe("lifetime");
    await act(async () => {
      finish(outcome);
      await expect(pending).resolves.toBe(outcome);
    });
    expect(iapService.purchase).toHaveBeenCalledWith("lifetime", "u1");
    expect(refreshUsers).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0]?.[0]).toBe("Lifetime Pass Unlocked");
    expect(result.current.purchasing).toBeNull();
  });

  it("suppresses the standalone success alert when silentSuccess is true", async () => {
    mocked(iapService.purchase).mockResolvedValue({
      status: "success",
      product: "eventPass1",
      grant: "granted",
    });
    const { result, refreshUsers } = await setup();
    await act(async () => {
      const outcome = await result.current.buy("eventPass1", {
        silentSuccess: true,
      });
      expect(outcome?.status).toBe("success");
    });
    expect(refreshUsers).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("does not refresh after an unsuccessful purchase", async () => {
    mocked(iapService.purchase).mockResolvedValue({ status: "cancelled" });
    const { result, refreshUsers } = await setup();
    await act(async () => void (await result.current.buy("eventPass1")));
    expect(refreshUsers).not.toHaveBeenCalled();
  });

  it("restores purchases and refreshes only when something was restored", async () => {
    const { result, refreshUsers } = await setup();
    mocked(iapService.restore).mockResolvedValueOnce({ restored: 0, failed: 0 });
    await act(async () => result.current.restore());
    expect(refreshUsers).not.toHaveBeenCalled();
    mocked(iapService.restore).mockResolvedValueOnce({ restored: 1, failed: 0 });
    refreshUsers.mockRejectedValueOnce(new Error("offline"));
    await act(async () => result.current.restore());
    expect(iapService.restore).toHaveBeenLastCalledWith("u1");
    expect(refreshUsers).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenLastCalledWith("Purchases Restored", expect.any(String));
  });

  it("reports a failed restore and unlocks the button", async () => {
    mocked(iapService.restore).mockRejectedValue("store down");
    const { result } = await setup();
    await act(async () => result.current.restore());
    expect(alertSpy).toHaveBeenCalledWith("Restore Failed", expect.any(String));
    expect(reportError).toHaveBeenCalledWith(new Error("store down"), {
      scope: "iap",
      action: "restore",
    });
    expect(result.current.restoring).toBe(false);
  });

  it("prevents concurrent buy and restore calls", async () => {
    let finishPurchase: (v: unknown) => void = () => undefined;
    mocked(iapService.purchase).mockReturnValueOnce(
      new Promise((r) => (finishPurchase = r)),
    );
    const { result } = await setup();
    let pending: Promise<unknown>;
    await act(async () => {
      pending = result.current.buy("eventPass1");
      await result.current.restore();
    });
    expect(iapService.restore).not.toHaveBeenCalled();
    await act(async () => {
      finishPurchase({ status: "cancelled" });
      await pending;
    });
  });
});

describe("useIapTransactionObserver", () => {
  const stopListening = jest.fn();
  const stopGrants = jest.fn();
  beforeEach(() => {
    mocked(iapService.startListening).mockReturnValue(stopListening);
    mocked(onIapGranted).mockReturnValue(stopGrants);
    mocked(iapService.reprocessUnfinished).mockResolvedValue(undefined);
  });

  it("subscribes once, always reads the latest profile, and cleans up", async () => {
    const first = jest.fn(async () => undefined);
    const second = jest.fn(async () => Promise.reject(new Error("offline")));
    const { rerender, unmount } = await renderHook(
      ({ id, refresh }: { id: string | null; refresh: () => Promise<void> }) =>
        useIapTransactionObserver(id, refresh),
      { initialProps: { id: null as string | null, refresh: first as () => Promise<void> } },
    );
    const getProfile = mocked(iapService.startListening).mock.calls[0][0];
    expect(getProfile()).toBeNull();
    expect(iapService.reprocessUnfinished).not.toHaveBeenCalled();

    mocked(iapService.reprocessUnfinished).mockRejectedValueOnce(new Error("offline"));
    await rerender({ id: "u1", refresh: second });
    expect(iapService.startListening).toHaveBeenCalledTimes(1);
    expect(getProfile()).toBe("u1");
    expect(iapService.reprocessUnfinished).toHaveBeenCalledWith("u1");

    mocked(onIapGranted).mock.calls[0][0]();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    await unmount();
    expect(stopListening).toHaveBeenCalledTimes(1);
    expect(stopGrants).toHaveBeenCalledTimes(1);
  });

  it("is inactive where purchases are unavailable", async () => {
    mocked(isIapAvailable).mockReturnValue(false);
    await renderHook(() => useIapTransactionObserver("u1", async () => undefined));
    expect(iapService.startListening).not.toHaveBeenCalled();
    expect(iapService.reprocessUnfinished).not.toHaveBeenCalled();
  });
});
