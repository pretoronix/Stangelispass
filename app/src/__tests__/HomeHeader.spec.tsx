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

  describe("when the time of the round is over", () => {
    const expired = {
      ...props,
      activeEvent: {
        ...props.activeEvent,
        expires_at: new Date(Date.now() - 1000).toISOString(),
      },
      activeEventDurationLabel: "Expired. Please end this round.",
    };

    it("asks the organizer to end it", async () => {
      const screen = await render(<HomeHeader {...expired} />);
      expect(screen.getByText("Expired. Please end this round.")).toBeTruthy();
      expect(screen.queryByTestId("home.start_round")).toBeNull();
    });

    it("lets a member, who cannot end it, start an own round", async () => {
      const onStartRound = jest.fn();
      const screen = await render(
        <HomeHeader
          {...expired}
          onStartRound={onStartRound}
          eventPermissions={{ ...props.eventPermissions, canCloseEvent: false }}
        />,
      );
      expect(screen.queryByText("Expired. Please end this round.")).toBeNull();
      await fireEvent.press(screen.getByTestId("home.start_round"));
      expect(onStartRound).toHaveBeenCalledTimes(1);
    });

    it("offers members no start while the round is running", async () => {
      const screen = await render(
        <HomeHeader
          {...props}
          eventPermissions={{ ...props.eventPermissions, canCloseEvent: false }}
        />,
      );
      expect(screen.queryByTestId("home.start_round")).toBeNull();
    });
  });

  describe("without a round", () => {
    const noRound = { ...props, activeEvent: null, leaderInfo: null };

    it("offers starting one and joining one by QR code, also to members", async () => {
      const onStartRound = jest.fn();
      const onScan = jest.fn();
      const none = Object.fromEntries(
        Object.keys(props.eventPermissions).map((key) => [key, false]),
      ) as any;
      const screen = await render(
        <HomeHeader
          {...noRound}
          eventPermissions={none}
          onStartRound={onStartRound}
          onScan={onScan}
        />,
      );
      expect(screen.getByText("No active round")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("home.start_round"));
      expect(onStartRound).toHaveBeenCalledTimes(1);
      await fireEvent.press(screen.getByTestId("home.join_round"));
      expect(onScan).toHaveBeenCalledTimes(1);
    });

    it("claims nothing while the round is still being looked up", async () => {
      const screen = await render(<HomeHeader {...noRound} activeEventLoading />);
      expect(screen.getByTestId("home.round_loading")).toBeTruthy();
      expect(screen.queryByText("No active round")).toBeNull();
      expect(screen.queryByTestId("home.start_round")).toBeNull();
      await screen.rerender(<HomeHeader {...props} activeEventLoading />);
      expect(screen.queryByTestId("home.round_loading")).toBeNull();
      expect(screen.getByText("Night Out")).toBeTruthy();
    });
  });
});
