import React from "react";
import { Linking, StyleSheet } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { RoundPassSection } from "@/components/features/RoundPassSection";
import { LEGAL_URLS } from "@/config/legal";
import { getRoundPassStatus } from "@/utils/startRound";

const flatStyle = (node: { props: Record<string, any> } | null) =>
  (StyleSheet.flatten(node?.props.style) ?? {}) as Record<string, unknown>;

/**
 * A fixed height below the Button minimum of 50 cuts wrapped titles, and Yoga
 * then sizes the surrounding card for the smaller value, so the last row ends
 * up on the card border.
 */
const expectButtonCanGrow = (node: { props: Record<string, any> }) => {
  const style = flatStyle(node);
  expect(style.minHeight).toBe(50);
  expect(style.height).toBeUndefined();
  expect(style.maxHeight).toBeUndefined();
};

describe("getRoundPassStatus", () => {
  it("classifies new users, lifetime holders, free/paid credits, empty balances, and partial fixtures", () => {
    expect(getRoundPassStatus(null)).toEqual({ kind: "new_user" });
    expect(getRoundPassStatus({ lifetime_pass: true } as any)).toEqual({
      kind: "lifetime",
    });
    expect(getRoundPassStatus({ subscription_tier: "lifetime" } as any)).toEqual(
      { kind: "lifetime" },
    );
    expect(getRoundPassStatus({ free_event_credits: 1 } as any)).toEqual({
      kind: "free",
      count: 1,
    });
    expect(
      getRoundPassStatus({
        free_event_credits: 0,
        paid_event_credits_day: 2,
        paid_event_credits_weekend: 1,
      } as any),
    ).toEqual({ kind: "paid", count: 3 });
    expect(
      getRoundPassStatus({
        free_event_credits: 0,
        paid_event_credits_day: 0,
        paid_event_credits_weekend: 0,
      } as any),
    ).toEqual({ kind: "needs_pass" });
    expect(getRoundPassStatus({} as any)).toEqual({ kind: "unknown" });
  });
});

describe("RoundPassSection", () => {
  const openSpy = jest.spyOn(Linking, "openURL").mockResolvedValue(true as any);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders calm credit summaries when the user can start immediately", async () => {
    const view = await render(
      <RoundPassSection
        status={{ kind: "free", count: 1 }}
        durationLabel="1 day"
        accentColor="#F5A623"
      />,
    );
    expect(view.getByText("1 free round available · 1 day")).toBeTruthy();

    await view.rerender(
      <RoundPassSection
        status={{ kind: "paid", count: 2 }}
        durationLabel="3 days"
        accentColor="#F5A623"
      />,
    );
    expect(
      view.getByText("2 event passes available · 3 days · uses 1 pass"),
    ).toBeTruthy();

    await view.rerender(
      <RoundPassSection
        status={{ kind: "lifetime" }}
        durationLabel="3 days"
        accentColor="#F5A623"
      />,
    );
    expect(view.getByText("Lifetime Pass active · 3 days")).toBeTruthy();
  });

  it("renders StoreKit purchase options, legal links, and busy states when no passes remain", async () => {
    const onBuyEventPassAndStart = jest.fn();
    const onBuyLifetimeAndStart = jest.fn();
    const onRestorePurchases = jest.fn();

    const view = await render(
      <RoundPassSection
        status={{ kind: "needs_pass" }}
        durationLabel="1 day"
        accentColor="#F5A623"
        purchase={{
          purchasesAvailable: true,
          eventPassPrice: "CHF 4.00",
          lifetimePrice: "CHF 49.00",
          productsLoading: false,
          purchasing: null,
          restoring: false,
          onBuyEventPassAndStart,
          onBuyLifetimeAndStart,
          onRestorePurchases,
        }}
      />,
    );

    await fireEvent.press(view.getByTestId("start_round.buy_event_pass"));
    await fireEvent.press(view.getByTestId("start_round.buy_lifetime_pass"));
    await fireEvent.press(view.getByTestId("start_round.restore_purchases"));
    expect(onBuyEventPassAndStart).toHaveBeenCalledTimes(1);
    expect(onBuyLifetimeAndStart).toHaveBeenCalledTimes(1);
    expect(onRestorePurchases).toHaveBeenCalledTimes(1);

    await fireEvent.press(view.getByTestId("start_round.paywall_terms_link"));
    await fireEvent.press(view.getByTestId("start_round.paywall_privacy_link"));
    expect(openSpy.mock.calls).toEqual([
      [LEGAL_URLS.terms],
      [LEGAL_URLS.privacy],
    ]);

    await view.rerender(
      <RoundPassSection
        status={{ kind: "needs_pass" }}
        durationLabel="1 day"
        accentColor="#F5A623"
        purchase={{
          purchasesAvailable: true,
          eventPassPrice: "CHF 4.00",
          lifetimePrice: "CHF 49.00",
          productsLoading: false,
          purchasing: "eventPass1",
          restoring: false,
          onBuyEventPassAndStart,
          onBuyLifetimeAndStart,
          onRestorePurchases,
        }}
      />,
    );
    expect(view.getByText("Purchasing...")).toBeTruthy();
  });

  it("shows loading indicator while StoreKit products are fetching", async () => {
    const { getByText } = await render(
      <RoundPassSection
        status={{ kind: "needs_pass" }}
        durationLabel="1 day"
        accentColor="#F5A623"
        purchase={{
          purchasesAvailable: true,
          eventPassPrice: null,
          lifetimePrice: null,
          productsLoading: true,
          purchasing: null,
          restoring: false,
          onBuyEventPassAndStart: jest.fn(),
          onBuyLifetimeAndStart: jest.fn(),
          onRestorePurchases: jest.fn(),
        }}
      />,
    );
    expect(getByText("Loading App Store prices...")).toBeTruthy();
  });

  describe("layout with long prices", () => {
    const purchase = {
      purchasesAvailable: true,
      eventPassPrice: "CHF 109.00" as string | null,
      lifetimePrice: "CHF 1'090.00" as string | null,
      productsLoading: false,
      purchasing: null,
      restoring: false,
      onBuyEventPassAndStart: jest.fn(),
      onBuyLifetimeAndStart: jest.fn(),
      onRestorePurchases: jest.fn(),
      onRetryProducts: jest.fn(),
    };

    it("shows full wrapping titles in buttons without a fixed height", async () => {
      const view = await render(
        <RoundPassSection
          status={{ kind: "needs_pass" }}
          durationLabel="1 day"
          accentColor="#F5A623"
          purchase={purchase}
        />,
      );

      for (const title of [
        "Buy Event Pass (CHF 109.00) & Start",
        "Buy Lifetime Pass (CHF 1'090.00) & Start",
        "Restore Purchases",
      ]) {
        const text = view.getByText(title);
        expect(flatStyle(text)).toMatchObject({
          flexShrink: 1,
          textAlign: "center",
        });
        expect(text.props.numberOfLines).toBeUndefined();
      }
      for (const id of [
        "start_round.buy_event_pass",
        "start_round.buy_lifetime_pass",
        "start_round.restore_purchases",
      ]) {
        expectButtonCanGrow(view.getByTestId(id));
      }
      // The accent color still reaches the primary button.
      expect(
        flatStyle(view.getByTestId("start_round.buy_event_pass")),
      ).toMatchObject({ backgroundColor: "#F5A623" });
    });

    it("lets the Retry button grow as well", async () => {
      const view = await render(
        <RoundPassSection
          status={{ kind: "needs_pass" }}
          durationLabel="1 day"
          accentColor="#F5A623"
          purchase={{ ...purchase, eventPassPrice: null, lifetimePrice: null }}
        />,
      );
      expectButtonCanGrow(view.getByTestId("start_round.retry_products"));
    });

    it("keeps the legal links inside the card at large text sizes", async () => {
      const view = await render(
        <RoundPassSection
          status={{ kind: "needs_pass" }}
          durationLabel="1 day"
          accentColor="#F5A623"
          purchase={purchase}
        />,
      );
      expect(
        flatStyle(view.getByTestId("start_round.paywall_terms_link").parent),
      ).toMatchObject({ flexDirection: "row", flexWrap: "wrap" });
      const card = flatStyle(view.getByTestId("start_round.paywall"));
      expect(card.height).toBeUndefined();
      expect(card.maxHeight).toBeUndefined();
    });
  });
});
