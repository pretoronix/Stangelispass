import React from "react";
import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { LeaderboardItem } from "@/components/features/LeaderboardItem";

const item = { userId: "u1", name: "Jonas", count: 4, isAdmin: false };

const fontSizeOf = (text: string) =>
  StyleSheet.flatten(screen.getByText(text).props.style).fontSize;

describe("LeaderboardItem", () => {
  it("shows the beers large and the points small, because beers decide the order", async () => {
    await render(<LeaderboardItem item={{ ...item, points: 7 }} index={0} />);

    expect(screen.getByText("BEERS")).toBeTruthy();
    expect(fontSizeOf("4")).toBeGreaterThan(fontSizeOf("7 PTS"));
  });

  it("shows only the beers when there are no points", async () => {
    await render(<LeaderboardItem item={item} index={5} />);

    expect(screen.getByText("4")).toBeTruthy();
    expect(screen.queryByText(/PTS/)).toBeNull();
    expect(screen.queryByText(/undefined/)).toBeNull();
  });

  it.each([
    [undefined, 4, "BEERS"],
    [undefined, 1, "BEER"],
    ["prosecco", 4, "DRINKS"],
    ["cocktails", 1, "COCKTAIL"],
  ])(
    "names the drink of the round (%s, %i)",
    async (drinkMode, count, word) => {
      await render(
        <LeaderboardItem
          item={{ ...item, count }}
          index={0}
          drinkMode={drinkMode}
        />,
      );
      expect(screen.getByText(word)).toBeTruthy();
    },
  );
});
