import React from "react";
import { render } from "@testing-library/react-native";
import { WallOfFame } from "@/components/features/WallOfFame";

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
}));

jest.mock("@/providers/AppProvider", () => ({
  useApp: () => ({ currentUser: { id: "u1", name: "Alice" } }),
}));

jest.mock("@/hooks/useWallOfFame", () => ({
  useUserToasts: () => ({ data: [] }),
  useBeerClink: () => ({ toggleToast: jest.fn(), isLoading: false }),
}));

// App Store Guideline 1.4.3: the gallery is a history of rounds, not a
// ranking of who drank the most.
describe("WallOfFame (round history)", () => {
  const entries = [
    {
      id: "w1",
      total_stängeli: 14,
      created_at: "2026-03-14T20:00:00.000Z",
      winner: { name: "Bob" },
      event: { name: "Friday Night" },
      toasts: [],
    },
  ];

  it("lists the round and date without crowning a top drinker", async () => {
    const screen = await render(<WallOfFame entries={entries} />);
    expect(screen.getByText("Friday Night")).toBeTruthy();
    expect(screen.getByText("March 14, 2026")).toBeTruthy();
    expect(screen.queryByText("Bob")).toBeNull();
    expect(screen.queryByText("14")).toBeNull();
    expect(screen.queryByText("BEERS")).toBeNull();
  });

  it("uses neutral empty-state copy", async () => {
    const screen = await render(<WallOfFame entries={[]} />);
    expect(screen.getByText("No past rounds yet.")).toBeTruthy();
    expect(screen.queryByText(/legend/i)).toBeNull();
  });

  it("reads PostgREST aggregate toast count", async () => {
    const screen = await render(
      <WallOfFame
        entries={[
          {
            ...entries[0],
            toasts: [{ count: 4 }],
          },
        ]}
      />,
    );
    expect(screen.getByText("4")).toBeTruthy();
  });
});
