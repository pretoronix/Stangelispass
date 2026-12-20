import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { PremiumTierCard } from "@/components/settings/PremiumTierCard";
import { IAP_ENABLED } from "@/services/iap";

const handlers = () => ({
  onBuyEventPass: jest.fn(),
  onBuyLifetime: jest.fn(),
  onRestorePurchases: jest.fn(),
});

describe("PremiumTierCard", () => {
  it("IAP is enabled for v1.0 (Guideline 3.1.1)", () => {
    expect(IAP_ENABLED).toBe(true);
  });

  it("shows the pooled pass balance and buy buttons with localized StoreKit prices", async () => {
    const h = handlers();
    const { getByText } = await render(
      <PremiumTierCard
        subscriptionTier="pilsner"
        lifetimePass={false}
        freeCredits={1}
        dayCredits={2}
        weekendCredits={3}
        purchasesEnabled
        eventPassPrice="CHF 4.00"
        lifetimePrice="CHF 49.00"
        {...h}
      />,
    );

    expect(getByText("Free Events")).toBeTruthy();
    expect(getByText("Event Passes")).toBeTruthy();
    expect(getByText("1")).toBeTruthy();
    expect(getByText("5")).toBeTruthy();
    await fireEvent.press(getByText("Buy Event Pass (CHF 4.00)"));
    await fireEvent.press(getByText("Buy Lifetime Pass (CHF 49.00)"));
    await fireEvent.press(getByText("Restore Purchases"));
    expect(h.onBuyEventPass).toHaveBeenCalled();
    expect(h.onBuyLifetime).toHaveBeenCalled();
    expect(h.onRestorePurchases).toHaveBeenCalled();
  });

  it("never shows a hardcoded price: no StoreKit product, no buy button", async () => {
    const { queryByText, getByText } = await render(
      <PremiumTierCard
        subscriptionTier="pilsner"
        purchasesEnabled
        eventPassPrice={null}
        lifetimePrice={null}
        {...handlers()}
      />,
    );
    expect(queryByText(/Buy Event Pass/)).toBeNull();
    expect(queryByText(/Buy Lifetime Pass/)).toBeNull();
    expect(queryByText(/CHF/)).toBeNull();
    expect(getByText(/currently unavailable/i)).toBeTruthy();
    // Restore stays reachable (Apple requires it for non-consumables).
    expect(getByText("Restore Purchases")).toBeTruthy();
  });

  it("disables buttons while a purchase is running", async () => {
    const h = handlers();
    const { getByText } = await render(
      <PremiumTierCard
        subscriptionTier="pilsner"
        purchasesEnabled
        eventPassPrice="CHF 4.00"
        lifetimePrice="CHF 49.00"
        purchasing="eventPass1"
        {...h}
      />,
    );
    await fireEvent.press(getByText("Purchasing..."));
    await fireEvent.press(getByText("Restore Purchases"));
    expect(h.onBuyEventPass).not.toHaveBeenCalled();
    expect(h.onRestorePurchases).not.toHaveBeenCalled();
  });

  it("hides buy buttons for lifetime holders but keeps Restore Purchases", async () => {
    const { queryByText, getByText } = await render(
      <PremiumTierCard
        subscriptionTier="lifetime"
        lifetimePass
        purchasesEnabled
        eventPassPrice="CHF 4.00"
        lifetimePrice="CHF 49.00"
        {...handlers()}
      />,
    );

    expect(getByText("Lifetime Pass")).toBeTruthy();
    expect(queryByText(/Buy Event Pass/)).toBeNull();
    expect(queryByText(/Buy Lifetime Pass/)).toBeNull();
    expect(getByText("Restore Purchases")).toBeTruthy();
  });

  it("shows the balance without purchase UI where IAP is unavailable (web/Android)", async () => {
    const { queryByText, getByText } = await render(
      <PremiumTierCard
        subscriptionTier="pilsner"
        freeCredits={1}
        dayCredits={2}
        purchasesEnabled={false}
        eventPassPrice="CHF 4.00"
        {...handlers()}
      />,
    );

    expect(getByText("Event Passes")).toBeTruthy();
    expect(getByText(/iOS app/)).toBeTruthy();
    expect(queryByText(/Buy /)).toBeNull();
    expect(queryByText("Restore Purchases")).toBeNull();
    // Promo codes are a giveaway, never presented as a way to pay.
    expect(queryByText(/promo code/i)).toBeNull();
  });
});
