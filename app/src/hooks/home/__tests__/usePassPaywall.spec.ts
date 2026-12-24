import { Alert } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

const mockBuy = jest.fn();
let mockIap: any;
const mockPush = jest.fn();

jest.mock("@/hooks/iap/useIapPurchases", () => ({
  useIapPurchases: () => mockIap,
}));
jest.mock("expo-router", () => ({ router: { push: (...a: any[]) => mockPush(...a) } }));

import { usePassPaywall } from "@/hooks/home/usePassPaywall";
import * as paymentsConfig from "@/config/payments";

const user = { id: "a0000000-0000-4000-8000-0000000000a1" } as any;

describe("usePassPaywall", () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    mockIap = {
      available: true,
      products: { eventPass1: { id: "x", displayPrice: "CHF 4.00", title: "Pass" } },
      buy: mockBuy,
    };
  });

  const open = async (onPurchased = jest.fn()) => {
    const { result } = await renderHook(() =>
      usePassPaywall({ currentUser: user, refreshUsers: jest.fn(async () => undefined) }),
    );
    await act(async () => result.current(onPurchased));
    const [title, message, buttons] = alertSpy.mock.calls[0];
    return { title, message, buttons: buttons as any[], onPurchased };
  };

  it("offers only in-app purchase and Cancel on iOS by default (Guideline 3.1.1)", async () => {
    const { title, message, buttons } = await open();
    expect(title).toBe("Event Pass Required");
    expect(message).toMatch(/buy an event pass/i);
    expect(buttons.map((b) => b.text)).toEqual([
      "Buy Event Pass (CHF 4.00)",
      "Cancel",
    ]);
  });

  it("buys a pass and continues (starts the round) after a successful purchase", async () => {
    mockBuy.mockResolvedValue({ status: "success", product: "eventPass1", grant: "granted" });
    const { buttons, onPurchased } = await open();
    await act(async () => {
      await buttons[0].onPress();
    });
    expect(mockBuy).toHaveBeenCalledWith("eventPass1");
    expect(onPurchased).toHaveBeenCalled();
  });

  it("does not continue when the purchase was cancelled or is pending", async () => {
    for (const outcome of [{ status: "cancelled" }, { status: "pending" }]) {
      alertSpy.mockClear();
      mockBuy.mockResolvedValue(outcome);
      const { buttons, onPurchased } = await open();
      await act(async () => {
        await buttons[0].onPress();
      });
      expect(onPurchased).not.toHaveBeenCalled();
    }
  });

  it("shows Redeem Promo Code and opens Settings only when explicitly enabled", async () => {
    const spy = jest
      .spyOn(paymentsConfig, "isCustomCodeRedemptionEnabled")
      .mockReturnValue(true);
    try {
      const { buttons } = await open();
      expect(buttons.map((b) => b.text)).toEqual([
        "Buy Event Pass (CHF 4.00)",
        "Redeem Promo Code",
        "Cancel",
      ]);
      await act(async () => buttons[1].onPress());
      expect(mockPush).toHaveBeenCalledWith("/settings");
    } finally {
      spy.mockRestore();
    }
  });

  it("has no purchase button (and no price) when StoreKit products are unavailable", async () => {
    mockIap = { available: true, products: {}, buy: mockBuy };
    const { buttons, message } = await open();
    expect(buttons.map((b) => b.text)).toEqual(["Cancel"]);
    expect(message).not.toMatch(/CHF/);
  });

  it("catches unexpected errors thrown by buy() and shows a fallback alert", async () => {
    mockBuy.mockRejectedValueOnce(new Error("store crash"));
    const { buttons, onPurchased } = await open();
    await act(async () => {
      await buttons[0].onPress();
    });
    expect(onPurchased).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Purchase Failed",
      expect.any(String),
    );
  });
});
