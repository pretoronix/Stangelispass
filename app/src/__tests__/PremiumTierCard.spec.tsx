import React from "react";
import { render } from "@testing-library/react-native";
import { PremiumTierCard } from "@/components/settings/PremiumTierCard";
import { IAP_ENABLED } from "@/services/iap";

describe("PremiumTierCard", () => {
  it("renders credit counts and purchase buttons when purchases are enabled", async () => {
    const { getByText } = await render(
      <PremiumTierCard
        subscriptionTier="pilsner"
        lifetimePass={false}
        freeCredits={1}
        dayCredits={2}
        weekendCredits={3}
        purchasesEnabled
        onBuyDayPass={jest.fn()}
        onBuyWeekendPass={jest.fn()}
        onBuyLifetime={jest.fn()}
      />,
    );

    expect(getByText("Free Events")).toBeTruthy();
    expect(getByText("Day Passes")).toBeTruthy();
    expect(getByText("Weekend Passes")).toBeTruthy();
    expect(getByText("1")).toBeTruthy();
    expect(getByText("2")).toBeTruthy();
    expect(getByText("3")).toBeTruthy();
    expect(getByText(/Buy Single Event/i)).toBeTruthy();
    expect(getByText(/Buy Weekend Unlimited/i)).toBeTruthy();
    expect(getByText(/Supporter/i)).toBeTruthy();
  });

  it("hides purchase buttons for lifetime users", async () => {
    const { queryByText, getByText } = await render(
      <PremiumTierCard
        subscriptionTier="lifetime"
        lifetimePass={true}
        freeCredits={0}
        dayCredits={0}
        weekendCredits={0}
        purchasesEnabled
        onBuyDayPass={jest.fn()}
        onBuyWeekendPass={jest.fn()}
        onBuyLifetime={jest.fn()}
      />,
    );

    expect(getByText("Supporter (Lifetime)")).toBeTruthy();
    expect(queryByText(/Buy Single Event/i)).toBeNull();
    expect(queryByText(/Buy Weekend Unlimited/i)).toBeNull();
  });

  it("hides purchase buttons and non-purchasable pass counts when purchases are disabled", async () => {
    const { queryByText, getByText } = await render(
      <PremiumTierCard
        subscriptionTier="pilsner"
        lifetimePass={false}
        freeCredits={1}
        dayCredits={2}
        weekendCredits={3}
        purchasesEnabled={false}
        onBuyDayPass={jest.fn()}
        onBuyWeekendPass={jest.fn()}
        onBuyLifetime={jest.fn()}
      />,
    );

    // Das Gratis-Guthaben bleibt sichtbar — es ist ohne Kauf erreichbar.
    expect(getByText("Free Events")).toBeTruthy();
    expect(getByText("1")).toBeTruthy();
    // Day-/Weekend-Zähler ohne jeden Kaufweg lesen sich für einen Reviewer wie
    // ein halbfertiges Feature (Guideline 2.1), deshalb sind sie ausgeblendet
    // und der einzige echte Weg (Promo-Code) wird benannt.
    expect(queryByText("Day Passes")).toBeNull();
    expect(queryByText("Weekend Passes")).toBeNull();
    expect(getByText(/promo code/i)).toBeTruthy();
    expect(queryByText(/Buy Single Event/i)).toBeNull();
    expect(queryByText(/Buy Weekend Unlimited/i)).toBeNull();
    expect(queryByText(/Become a Supporter/i)).toBeNull();
    expect(queryByText(/CHF/i)).toBeNull();
  });

  it("defaults to hiding purchase buttons (IAP is off for v1.0)", async () => {
    expect(IAP_ENABLED).toBe(false);

    const { queryByText } = await render(
      <PremiumTierCard
        subscriptionTier="pilsner"
        lifetimePass={false}
        onBuyDayPass={jest.fn()}
        onBuyWeekendPass={jest.fn()}
        onBuyLifetime={jest.fn()}
      />,
    );

    expect(queryByText(/Buy Single Event/i)).toBeNull();
    expect(queryByText(/Buy Weekend Unlimited/i)).toBeNull();
    expect(queryByText(/Become a Supporter/i)).toBeNull();
  });
});
