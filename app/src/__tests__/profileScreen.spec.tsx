import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { router } from "expo-router";
import ProfileScreen from "@/app/profile";
import { BadgeGrid } from "@/components/features/BadgeGrid";
import { BadgeIcon } from "@/components/features/BadgeIcon";
import { ProfileAchievements } from "@/components/profile";
import { BADGES } from "@/services/achievements";

let mockApp: any;
let mockProfile: any;

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: any) => <>{children}</>,
}));
jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    Ionicons: ({ name, size }: any) => <Text>{`icon:${name}:${size}`}</Text>,
  };
});
jest.mock("@/providers/AppProvider", () => ({ useApp: () => mockApp }));
jest.mock("@/hooks/profile/useProfileData", () => ({
  useProfileData: () => mockProfile,
}));

const mockRefetchBeers = jest.fn(async () => undefined);
jest.mock("@/hooks/query", () => ({
  useBeersByUser: () => ({
    data: mockProfile.beers,
    isError: !!mockProfile.isError,
    refetch: mockRefetchBeers,
  }),
}));

const now = () => new Date().toISOString();

beforeEach(() => {
  jest.clearAllMocks();
  mockApp = {
    currentUser: { id: "u1", name: "Alice", weight_kg: null },
    activeEvent: { id: "e1", name: "Night Out", beer_price: 7 },
    offlineQueue: [],
  };
  mockProfile = {
    beers: [],
    roundBeers: [],
    achievements: [],
    refreshing: false,
    refresh: jest.fn(),
  };
});

describe("ProfileScreen", () => {
  it("sends users without a profile to Settings", async () => {
    mockApp.currentUser = null;
    await render(<ProfileScreen />);
    await fireEvent.press(screen.getByText("Go to Settings"));
    expect(router.push).toHaveBeenCalledWith("/settings");
  });

  it("goes back", async () => {
    await render(<ProfileScreen />);
    await fireEvent.press(screen.getByText("icon:chevron-back:28"));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("shows N/A, no costs and the driving disclaimer without beers", async () => {
    await render(<ProfileScreen />);
    expect(screen.getByText("N/A")).toBeTruthy();
    expect(screen.getByText("No estimate")).toBeTruthy();
    expect(screen.queryByText(/0\.000%|sober/i)).toBeNull();
    expect(screen.queryByTestId("profile.cost_summary")).toBeNull();
    expect(screen.getByText(/Never drive after drinking/)).toBeTruthy();
  });

  it("sums the cost of the current round and estimates BAC", async () => {
    const beers = [{ created_at: now() }, { created_at: now() }];
    mockProfile = { ...mockProfile, beers, roundBeers: beers };
    await render(<ProfileScreen />);
    const text = (id: string) =>
      screen.getByTestId(`profile.${id}`).props.children;
    expect(String(text("total_cost"))).toContain("14.00");
    expect(String(text("price_per_beer"))).toContain("7.00");
    expect(text("beer_count")).toBe(2);
    expect(screen.getAllByText("Night Out")).toHaveLength(1);
    expect(screen.queryByText("No estimate")).toBeNull();
    // 2 beers * 13g / (75kg * 0.55) = 0.63 per mille.
    expect(screen.getByText("0.63‰")).toBeTruthy();
  });

  it("estimates from all own beers, not only those of this round", async () => {
    mockProfile = { ...mockProfile, beers: [{ created_at: now(), event_id: "e0" }] };
    await render(<ProfileScreen />);
    expect(screen.queryByText("No estimate")).toBeNull();
  });

  it("shows no estimate when the beers could not be refreshed", async () => {
    mockProfile = { ...mockProfile, beers: [{ created_at: now() }], isError: true };
    await render(<ProfileScreen />);
    expect(screen.getByText("No estimate")).toBeTruthy();
  });

  it("falls back to CHF 5 when the round has no price", async () => {
    mockApp.activeEvent.beer_price = null;
    mockProfile.roundBeers = [{ created_at: now() }];
    await render(<ProfileScreen />);
    expect(
      String(screen.getByTestId("profile.total_cost").props.children),
    ).toContain("5.00");
  });

  it("renders drink mode plural label and event accent color in CostSummaryCard", async () => {
    mockApp.activeEvent = {
      id: "e-bride",
      name: "Sarah's JGA",
      beer_price: 8,
      event_template: "bride",
      drink_mode: "prosecco",
      accent_theme: "rose_gold",
    };
    mockProfile.roundBeers = [{ created_at: now() }, { created_at: now() }];
    await render(<ProfileScreen />);
    expect(screen.getByText("Drinks")).toBeTruthy();
    expect(screen.getByTestId("profile.total_cost").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: "#F2A7B5" })]),
    );
  });
});

describe("badges", () => {
  it("lists unlocked badges with their name, once", async () => {
    await render(
      <ProfileAchievements
        achievements={[{ id: "a1", badge_type: "hat_trick" } as any]}
      />,
    );
    expect(screen.getByText("Hat Trick")).toBeTruthy();
    expect(screen.queryByText("hat trick")).toBeNull();
    expect(screen.queryByText("No badges yet.")).toBeNull();
  });

  it("scales the icon and can hide the label", async () => {
    await render(<BadgeIcon type="night_owl" size={100} showLabel={false} />);
    expect(screen.getByText("icon:moon:60")).toBeTruthy();
    expect(screen.queryByText("Night Owl")).toBeNull();
  });

  it("BadgeGrid shows every badge and greys out locked ones", async () => {
    await render(<BadgeGrid unlockedBadges={["hat_trick"]} />);
    for (const badge of Object.values(BADGES)) {
      expect(screen.getByText(badge.name)).toBeTruthy();
    }
    const styleOf = (name: string) =>
      JSON.stringify(screen.getByText(name).props.style);
    expect(styleOf("Hat Trick")).not.toBe(styleOf("Night Owl"));
    expect(within(screen.root!).getByText("Trophy Case")).toBeTruthy();
  });

  // Badges are awarded by a DB trigger; an old app version meeting a new badge
  // type reads `undefined.color` and takes the whole screen down.
  it("does not crash on a badge type this version doesn't know", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await render(
        <ProfileAchievements
          achievements={[{ id: "a1", badge_type: "new_badge" } as any]}
        />,
      );
    } finally {
      quiet.mockRestore();
    }
    expect(screen.getByText("new badge")).toBeTruthy();
  });
});
