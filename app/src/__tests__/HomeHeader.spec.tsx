import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { HomeHeader } from "@/components/home/HomeHeader";

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
}));

// App Store Guideline 1.4.3: the Home header must not reward drinking pace
// or streaks. Guard against the Velocity card / Hot Streak UI coming back.
describe("HomeHeader (responsible drinking)", () => {
  const leader = {
    userId: "u1",
    name: "Alice",
    count: 6,
    isAdmin: false,
    points: 9,
    streakCount: 5,
  };

  const props = {
    activeEvent: {
      id: "e1",
      name: "Night Out",
      created_at: new Date().toISOString(),
    } as any,
    currentUser: { id: "u1", name: "Alice" } as any,
    eventPermissions: {
      canManageEvent: true,
      canManageMembers: true,
      canManageLogs: true,
      canIssueStamps: true,
      canCloseEvent: true,
      canInvite: true,
      canResetEventData: true,
    },
    onStartRound: jest.fn(),
    onWhoPays: jest.fn(),
    onExport: jest.fn(),
    onScan: jest.fn(),
    onEnd: jest.fn(),
    onInvite: jest.fn(),
    onBroadcast: jest.fn(),
    startRoundPriceLabel: "Free",
    activeEventDurationLabel: "24h",
    gameStatsAvailable: true,
    leaderInfo: leader,
    leaderLead: 3,
    totalBeers: 6,
    totalBill: 30,
  };

  it("does not render pace, velocity or streak UI", async () => {
    const screen = await render(<HomeHeader {...props} />);
    expect(screen.queryByText(/beers\s*\/\s*hr/i)).toBeNull();
    expect(screen.queryByText(/pace/i)).toBeNull();
    expect(screen.queryByText(/velocity/i)).toBeNull();
    expect(screen.queryByText(/streak/i)).toBeNull();
    expect(screen.queryByText(/took the lead/i)).toBeNull();
  });

  it("still shows the social tally (totals)", async () => {
    const screen = await render(<HomeHeader {...props} />);
    expect(screen.getByText("Night Out")).toBeTruthy();
    expect(screen.getByText("30.00 CHF")).toBeTruthy();
  });

  it("puts Scan first, so it is visible without swiping", async () => {
    const screen = await render(<HomeHeader {...props} />);
    const [first] = screen.getAllByTestId(/^home\./);
    expect(first?.props.testID).toBe("home.scan");
  });

  it("offers the bill during a round only", async () => {
    const onShareBill = jest.fn();
    const screen = await render(
      <HomeHeader {...props} onShareBill={onShareBill} />,
    );
    await fireEvent.press(screen.getByTestId("home.share_bill"));
    expect(onShareBill).toHaveBeenCalledTimes(1);
    await screen.rerender(
      <HomeHeader {...props} activeEvent={null} onShareBill={onShareBill} />,
    );
    expect(screen.queryByTestId("home.share_bill")).toBeNull();
  });

  it("renders Prost! with cooldown state and keeps Scan first", async () => {
    const onProst = jest.fn();
    const screen = await render(
      <HomeHeader {...props} onProst={onProst} prostCooldownSeconds={0} />,
    );
    const [first] = screen.getAllByTestId(/^home\./);
    expect(first?.props.testID).toBe("home.scan");
    await fireEvent.press(screen.getByTestId("home.prost"));
    expect(onProst).toHaveBeenCalledTimes(1);

    await screen.rerender(
      <HomeHeader {...props} onProst={onProst} prostCooldownSeconds={12} />,
    );
    expect(screen.getByText("Prost! (12s)")).toBeTruthy();
  });
});
