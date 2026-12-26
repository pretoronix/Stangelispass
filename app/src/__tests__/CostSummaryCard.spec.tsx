import React from "react";
import { render, screen } from "@testing-library/react-native";
import { CostSummaryCard } from "@/components/features/CostSummaryCard";
import { colors } from "@/lib/theme";

describe("CostSummaryCard", () => {
  it("defaults to Beers label and primary amber accent", async () => {
    await render(
      <CostSummaryCard beerCount={3} pricePerBeer={5} eventName="Night Out" />,
    );

    expect(screen.getByText("Beers")).toBeTruthy();
    expect(screen.getByText("15.00 CHF")).toBeTruthy();
    expect(screen.getByTestId("profile.total_cost").props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ color: colors.primary }),
      ]),
    );
  });

  it("supports custom drinkPluralLabel and accentColor for JGA drink modes", async () => {
    await render(
      <CostSummaryCard
        beerCount={2}
        pricePerBeer={14}
        eventName="Sarah's JGA"
        drinkPluralLabel="Cocktails"
        accentColor="#F2A7B5"
      />,
    );

    expect(screen.getByText("Cocktails")).toBeTruthy();
    expect(screen.getByText("28.00 CHF")).toBeTruthy();
    expect(screen.getByTestId("profile.total_cost").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: "#F2A7B5" })]),
    );
  });

  // A label replaces the visible text for VoiceOver, so it has to carry the
  // amount as well.
  it.each([
    [undefined, "Beers: 4"],
    ["Beers", "Beers: 4"],
    ["Drinks", "Drinks: 4"],
    ["Cocktails", "Cocktails: 4"],
  ])("reads the amounts to VoiceOver (%s)", async (plural, count) => {
    await render(
      <CostSummaryCard
        beerCount={4}
        pricePerBeer={4.5}
        drinkPluralLabel={plural}
      />,
    );
    const label = (id: string) =>
      screen.getByTestId(`profile.${id}`).props.accessibilityLabel;
    expect(label("total_cost")).toBe("Total cost: 18.00 CHF");
    expect(label("beer_count")).toBe(count);
    expect(label("price_per_beer")).toBe("Price: 4.50 CHF");
  });
});
