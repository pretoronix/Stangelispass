import React from "react";
import { StyleSheet } from "react-native";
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

  it("shows how many points the leader is ahead, if any", async () => {
    const screen = await render(<HomeHeader {...props} />);
    expect(screen.getByText("Leader: Alice (+3 pts)")).toBeTruthy();
    // Beers decide who leads, so somebody else can have as many points.
    await screen.rerender(<HomeHeader {...props} leaderLead={0} />);
    expect(screen.getByText("Leader: Alice")).toBeTruthy();
    expect(screen.queryByText(/pts/)).toBeNull();
  });

  it("puts Scan first, so it is visible without swiping", async () => {
    const screen = await render(<HomeHeader {...props} />);
    const [first] = screen.getAllByTestId(/^home\./);
    expect(first?.props.testID).toBe("home.scan");
  });

  describe("buttons", () => {
    const buttonStyles = (screen: Awaited<ReturnType<typeof render>>) =>
      screen
        .getAllByRole("button")
        .map((node) => StyleSheet.flatten(node.props.style) as any);

    // A fixed height cuts titles that wrap at larger text sizes.
    it("grow with their title; those of the round stay on one line", async () => {
      const screen = await render(
        <HomeHeader
          {...props}
          onProst={jest.fn()}
          onShareBill={jest.fn()}
          onPolls={jest.fn()}
          onMoments={jest.fn()}
        />,
      );
      const row = buttonStyles(screen);
      expect(row).toHaveLength(10);
      row.forEach((style) => {
        expect(style.height).toBeUndefined();
        expect(style.width).toBeUndefined();
        expect(style.flex).toBeUndefined();
        expect(style.flexShrink).toBeUndefined();
      });

      await screen.rerender(<HomeHeader {...props} activeEvent={null} />);
      const banner = buttonStyles(screen);
      expect(banner).toHaveLength(2);
      banner.forEach((style) => expect(style.height).toBeUndefined());
    });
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

  it("offers extending a round only if it is possible", async () => {
    const onExtend = jest.fn();
    const screen = await render(<HomeHeader {...props} onExtend={onExtend} />);
    await fireEvent.press(screen.getByTestId("home.extend_round"));
    expect(onExtend).toHaveBeenCalledTimes(1);
    expect(screen.getByText("24h")).toBeTruthy();
    await screen.rerender(<HomeHeader {...props} />);
    expect(screen.queryByTestId("home.extend_round")).toBeNull();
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

  it("adapts toast label, drink total label, badge, and accent for Bride/Cocktails/Couple JGA rounds", async () => {
    const onProst = jest.fn();
    const brideEvent = {
      ...props.activeEvent,
      name: "Sarah's Bachelorette",
      event_template: "bride",
      drink_mode: "prosecco",
      accent_theme: "rose_gold",
    } as any;
    const screen = await render(
      <HomeHeader
        {...props}
        activeEvent={brideEvent}
        onProst={onProst}
        prostCooldownSeconds={0}
      />,
    );

    // Scan still stays first among home.* action buttons
    const [first] = screen.getAllByTestId(/^home\./);
    expect(first?.props.testID).toBe("home.scan");

    expect(screen.getByText("To the Bride!")).toBeTruthy();
    // The buttons next to Scan follow the theme, too.
    for (const title of ["To the Bride!", "Who Pays?", "Export", "End"]) {
      expect(screen.getByText(title)).toHaveStyle({ color: "#F2A7B5" });
    }
    expect(screen.getByText("Drinks Total")).toBeTruthy();
    expect(screen.getByTestId("event.template_badge")).toBeTruthy();
    expect(screen.getByText("👰 Bride JGA · 🥂 Spritz")).toBeTruthy();

    // Accent color applied to event name and total count
    expect(screen.getByText("Sarah's Bachelorette").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: "#F2A7B5" })]),
    );
    expect(screen.getByText("6").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: "#F2A7B5" })]),
    );

    await screen.rerender(
      <HomeHeader
        {...props}
        activeEvent={brideEvent}
        onProst={onProst}
        prostCooldownSeconds={9}
      />,
    );
    expect(screen.getByText("To the Bride! (9s)")).toBeTruthy();

    // Cocktails mode uses "Cocktails Total"
    await screen.rerender(
      <HomeHeader
        {...props}
        activeEvent={{
          ...props.activeEvent,
          event_template: "couple",
          drink_mode: "cocktails",
        }}
        onProst={onProst}
        prostCooldownSeconds={0}
      />,
    );
    expect(screen.getByText("To the Couple!")).toBeTruthy();
    expect(screen.getByText("Cocktails Total")).toBeTruthy();
    expect(screen.getByText("💍 Joint JGA · 🍸 Cocktails")).toBeTruthy();

    // Classic mode hides template badge and uses Stängeli Total
    await screen.rerender(
      <HomeHeader
        {...props}
        activeEvent={{ ...props.activeEvent, event_template: "classic" }}
        onProst={onProst}
      />,
    );
    expect(screen.queryByTestId("event.template_badge")).toBeNull();
    expect(screen.getByText("Stängeli Total")).toBeTruthy();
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

    it("tells that member what a start needs, and keeps the look of the round", async () => {
      const screen = await render(
        <HomeHeader
          {...expired}
          activeEvent={{ ...expired.activeEvent, event_template: "bride" }}
          currentUser={{ ...props.currentUser, free_event_credits: 0 }}
          startRoundPriceLabel="CHF 5.00"
          eventPermissions={{ ...props.eventPermissions, canCloseEvent: false }}
        />,
      );
      expect(
        screen.getByText(
          "The time of this round is over. You can start your own.",
        ),
      ).toBeTruthy();
      expect(screen.getByTestId("event.template_badge")).toBeTruthy();
      expect(screen.getByText("Requires 1 event pass (CHF 5.00)")).toBeTruthy();
    });

    it("offers the organizer to extend it, if that is still possible", async () => {
      const onExtend = jest.fn();
      const screen = await render(
        <HomeHeader {...expired} onExtend={onExtend} />,
      );
      expect(
        screen.getByText(
          "The time of this round is over. You can extend it or end it.",
        ),
      ).toBeTruthy();
      await fireEvent.press(screen.getByText("Extend to 3 Days"));
      expect(onExtend).toHaveBeenCalledTimes(1);
      expect(screen.getAllByTestId("home.extend_round")).toHaveLength(1);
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

    it("says what a start needs next to the way to join", async () => {
      const screen = await render(
        <HomeHeader
          {...noRound}
          currentUser={{ ...props.currentUser, free_event_credits: 0 }}
          startRoundPriceLabel="CHF 5.00"
        />,
      );
      expect(screen.getByText("Requires 1 event pass (CHF 5.00)")).toBeTruthy();
      expect(screen.getByTestId("home.join_round")).toBeTruthy();
      await screen.rerender(<HomeHeader {...noRound} currentUser={null} />);
      expect(screen.getByText("First round is always free!")).toBeTruthy();
    });

    it("claims nothing while the round is still being looked up", async () => {
      const screen = await render(
        <HomeHeader {...noRound} activeEventLoading />,
      );
      expect(screen.getByTestId("home.round_loading")).toBeTruthy();
      expect(screen.queryByText("No active round")).toBeNull();
      expect(screen.queryByTestId("home.start_round")).toBeNull();
      await screen.rerender(<HomeHeader {...props} activeEventLoading />);
      expect(screen.queryByTestId("home.round_loading")).toBeNull();
      expect(screen.getByText("Night Out")).toBeTruthy();
    });
  });
});
