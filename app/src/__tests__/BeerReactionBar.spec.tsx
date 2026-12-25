import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { BeerReactionBar } from "@/components/features/BeerReactionBar";
import type { BeerReaction } from "@/services/types";

const sample: BeerReaction[] = [
  {
    id: "r1",
    beer_id: "b1",
    event_id: "e1",
    user_id: "u1",
    emoji: "prost",
    created_at: "2026-12-25T20:00:00.000Z",
  },
  {
    id: "r2",
    beer_id: "b1",
    event_id: "e1",
    user_id: "u2",
    emoji: "prost",
    created_at: "2026-12-25T20:01:00.000Z",
  },
  {
    id: "r3",
    beer_id: "b1",
    event_id: "e1",
    user_id: "u9",
    emoji: "fire",
    created_at: "2026-12-25T20:02:00.000Z",
  },
];

describe("BeerReactionBar", () => {
  it("renders all 4 pills, hides blocked users, and toggles on tap", async () => {
    const onToggle = jest.fn();
    await render(
      <BeerReactionBar
        beerId="b1"
        reactions={sample}
        currentUserId="u1"
        blockedUserIds={["u9"]}
        onToggle={onToggle}
      />,
    );

    expect(screen.getByLabelText("Prost, 2 reactions")).toBeTruthy();
    expect(screen.getByLabelText("React with Fire")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("reactions.pill.b1.prost"));
    expect(onToggle).toHaveBeenCalledWith("prost", true);

    await fireEvent.press(screen.getByTestId("reactions.pill.b1.laugh"));
    expect(onToggle).toHaveBeenCalledWith("laugh", false);
  });

  it("disables tapping on optimistic beers", async () => {
    const onToggle = jest.fn();
    await render(
      <BeerReactionBar
        beerId="temp-1"
        reactions={[]}
        currentUserId="u1"
        disabled
        onToggle={onToggle}
      />,
    );

    await fireEvent.press(screen.getByTestId("reactions.pill.temp-1.prost"));
    expect(onToggle).not.toHaveBeenCalled();
  });
});
