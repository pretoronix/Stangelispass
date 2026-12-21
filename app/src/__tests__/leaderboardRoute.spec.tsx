import React from "react";
import { render, waitFor } from "@testing-library/react-native";

const mockGetBeerCountByEventMembers = jest.fn(async () => [
  { userId: "u1", name: "Alice", count: 2, isAdmin: false },
]);
const mockGetEventGameStats = jest.fn(async () => ({
  missingTable: false,
  stats: [
    {
      user_id: "u2",
      beer_count: 1,
      points: 5,
      streak_count: 0,
      longest_streak: 0,
      lead_changes: 1,
      user: { id: "u2", name: "Bob", is_admin: false },
    },
  ],
}));
const mockEq = jest.fn().mockReturnThis();

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ eventId: "e1" }),
}));

jest.mock("@/services/supabase", () => ({
  supabase: {
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: mockEq,
      maybeSingle: jest.fn(async () => ({
        data: { id: "e1", name: "Friday Round" },
        error: null,
      })),
    })),
  },
  getBeerCountByEventMembers: mockGetBeerCountByEventMembers,
  getEventGameStats: mockGetEventGameStats,
}));

jest.mock("@/components/features/LeaderboardItem", () => ({
  LeaderboardItem: () => null,
}));

const PublicLeaderboardScreen = require("@/app/leaderboard/[eventId]").default;

describe("PublicLeaderboardScreen", () => {
  it("loads leaderboard using eventId from route params", async () => {
    render(<PublicLeaderboardScreen />);

    await waitFor(() => {
      expect(mockEq).toHaveBeenCalledWith("id", "e1");
    });
  });

  it("loads leaderboard using event members and game stats", async () => {
    render(<PublicLeaderboardScreen />);

    await waitFor(() => {
      expect(mockGetBeerCountByEventMembers).toHaveBeenCalledWith("e1");
      expect(mockGetEventGameStats).toHaveBeenCalledWith("e1");
    });
  });
});
