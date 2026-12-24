import React from "react";
import { render, screen } from "@testing-library/react-native";
import PublicLeaderboardScreen from "@/app/leaderboard/[eventId]";
import {
  getBeerCountByEventMembers,
  getEventGameStats,
} from "@/services/supabase";

let mockParams: any = { eventId: "e1" };
const mockEvent = jest.fn();

jest.mock("expo-router", () => ({ useLocalSearchParams: () => mockParams }));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/services/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_col: string, id: string) => ({
          maybeSingle: () => mockEvent(id),
        }),
      }),
    }),
  },
  getBeerCountByEventMembers: jest.fn(),
  getEventGameStats: jest.fn(),
}));

const counts = getBeerCountByEventMembers as jest.Mock;
const stats = getEventGameStats as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { eventId: "e1" };
  mockEvent.mockResolvedValue({
    data: { id: "e1", name: "Friday" },
    error: null,
  });
  counts.mockResolvedValue([
    { userId: "u1", name: "Alice", count: 2 },
    { userId: "u2", name: "Bob", count: 1 },
  ]);
  stats.mockResolvedValue({ missingTable: true });
});

describe("PublicLeaderboardScreen states", () => {
  it("shows the round and falls back to raw counts when stats fail", async () => {
    stats.mockRejectedValue(new Error("no stats"));
    await render(<PublicLeaderboardScreen />);
    expect(await screen.findByText("Friday")).toBeTruthy();
    expect(screen.getByText(/Total beers:\s*3/)).toBeTruthy();
    expect(screen.getByText("Alice")).toBeTruthy();
  });

  it("shows an empty round", async () => {
    counts.mockResolvedValue(null);
    await render(<PublicLeaderboardScreen />);
    expect(await screen.findByText("No beers logged yet.")).toBeTruthy();
  });

  it.each([
    ["missing id", {}, { data: null, error: null }, "Event not found."],
    [
      "unknown id",
      { eventId: "x" },
      { data: null, error: null },
      "Event not found.",
    ],
    [
      "server error",
      { eventId: "e1" },
      { data: null, error: new Error("500") },
      "Unable to load leaderboard.",
    ],
  ])("%s", async (_name, params, response, text) => {
    mockParams = params;
    mockEvent.mockResolvedValue(response);
    await render(<PublicLeaderboardScreen />);
    expect(await screen.findByText(text)).toBeTruthy();
  });

  // The route stays mounted while its param changes.
  it("recovers when a valid link follows a broken one", async () => {
    mockEvent.mockImplementation(async (id: string) => ({
      data: id === "e1" ? { id, name: "Friday" } : null,
      error: null,
    }));
    mockParams = { eventId: "broken" };
    const view = await render(<PublicLeaderboardScreen />);
    expect(await screen.findByText("Event not found.")).toBeTruthy();
    // The server shows a round only to its members.
    expect(screen.getByText(/only people in the round/i)).toBeTruthy();
    mockParams = { eventId: "e1" };
    await view.rerender(<PublicLeaderboardScreen />);
    expect(await screen.findByText("Friday")).toBeTruthy();
  });
});
