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
});
