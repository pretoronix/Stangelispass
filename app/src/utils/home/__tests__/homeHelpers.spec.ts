jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: "success" },
}));

import { getStartRoundPriceLabel } from "@/utils/home/homeHelpers";

describe("getStartRoundPriceLabel", () => {
  const noCredits = {
    free_event_credits: 0,
    paid_event_credits_day: 0,
    paid_event_credits_weekend: 0,
  } as any;

  it("uses the localized StoreKit price when the next round needs a pass", () => {
    expect(getStartRoundPriceLabel("CHF 4.00", noCredits)).toBe("CHF 4.00");
    expect(getStartRoundPriceLabel("4,00 €", noCredits)).toBe("4,00 €");
  });

  it("shows no price when the products are unavailable (never a hardcoded one)", () => {
    expect(getStartRoundPriceLabel(null, noCredits)).toBeNull();
    expect(getStartRoundPriceLabel(undefined, noCredits)).toBeNull();
  });

  it("shows no price while the profile still has a free or paid pass", () => {
    expect(getStartRoundPriceLabel("CHF 4.00", { ...noCredits, free_event_credits: 1 })).toBeNull();
    expect(getStartRoundPriceLabel("CHF 4.00", { ...noCredits, paid_event_credits_day: 2 })).toBeNull();
    expect(getStartRoundPriceLabel("CHF 4.00", { ...noCredits, paid_event_credits_weekend: 1 })).toBeNull();
  });

  it("shows no price for lifetime pass holders", () => {
    expect(getStartRoundPriceLabel("CHF 4.00", { ...noCredits, lifetime_pass: true })).toBeNull();
    expect(getStartRoundPriceLabel("CHF 4.00", { ...noCredits, subscription_tier: "lifetime" })).toBeNull();
  });

  it("shows no price without a selected profile", () => {
    expect(getStartRoundPriceLabel("CHF 4.00", null)).toBeNull();
  });
});
