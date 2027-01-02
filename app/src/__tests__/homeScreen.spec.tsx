import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import HomeScreen from "@/app/index";
import { buildInviteLink } from "@/utils/inviteLink";
import { setPendingInvite } from "@/utils/pendingInvite";

let mockApp: any;
let mockData: any;
const mockHomeActions = jest.fn();
const mockExport = jest.fn();
const mockScanArgs = jest.fn();
const mockScan = jest.fn();
const mockEventActionArgs = jest.fn();
const mockModals = jest.fn();
const mockVip = jest.fn();

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: any) => <>{children}</>,
}));
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("@/providers/AppProvider", () => ({ useApp: () => mockApp }));
jest.mock("@/providers/QueryProvider", () => ({
  queryClient: { invalidateQueries: jest.fn() },
}));
jest.mock("@/hooks/home/useHomeEventData", () => ({
  useHomeEventData: () => mockData,
}));
jest.mock("@/hooks/home/usePassPaywall", () => ({
  usePassPaywall: () => jest.fn(),
}));
const mockShareBill = jest.fn();
jest.mock("@/hooks/home/useHomeActions", () => ({
  useHomeActions: (args: any) => {
    mockHomeActions(args);
    return {
      handleWhoPays: jest.fn(),
      handleShareBill: () => mockShareBill(),
      handleStartRound: jest.fn(),
    };
  },
}));
jest.mock("@/hooks/home/useScanHandler", () => ({
  useScanHandler: (...args: any[]) => {
    mockScanArgs(...args);
    return { handleScan: (data: string) => mockScan(data) };
  },
}));
jest.mock("@/hooks/home/useEventActions", () => ({
  useEventActions: (...args: any[]) => {
    mockEventActionArgs(...args);
    return { openNamePrompt: jest.fn() };
  },
}));
const mockExtendRound = jest.fn(async (_eventId: string) => true);
jest.mock("@/services/events/lifecycle", () => ({
  extendRoundInSupabase: (eventId: string) => mockExtendRound(eventId),
}));
jest.mock("@/hooks/home/useExportData", () => ({
  useExportData: () => ({ handleExportData: mockExport }),
}));
jest.mock("@/hooks/home/useHomeStats", () => ({
  useHomeStats: () => ({
    totalBill: 10,
    startRoundPriceLabel: null,
    activeEventDurationLabel: "1 day",
    bacStats: { bac: 0, canDrive: true, clearInHours: 0 },
    roundHasBeers: true,
  }),
}));
jest.mock("@/components/home/HomeModals", () => ({
  HomeModals: (props: any) => {
    mockModals(props);
    return null;
  },
}));
const mockMeetingPoint = jest.fn();
const mockVipMounted = jest.fn();
jest.mock("@/components/features/vip/VipSpotlightCard", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    VipSpotlightCard: (props: any) => {
      mockVip(props);
      useEffect(() => mockVipMounted(), []);
      return null;
    },
  };
});
jest.mock("@/components/features/MeetingPointCard", () => ({
  MeetingPointCard: (props: any) => {
    mockMeetingPoint(props);
    return null;
  },
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const modals = () => mockModals.mock.calls.at(-1)?.[0];
const event = {
  id: "e1",
  name: "Night Out",
  vip_user_id: "u2",
  vip_title: "Groom",
};

beforeEach(() => {
  jest.clearAllMocks();
  mockApp = {
    currentUser: { id: "u1", name: "Alice" },
    setCurrentUser: jest.fn(),
    activeEvent: event,
    startEvent: jest.fn(),
    closeEvent: jest.fn(),
    showRecap: false,
    setShowRecap: jest.fn(),
    refreshUsers: jest.fn(),
    eventMembers: [],
    refreshEventMembers: jest.fn(),
    refreshMemberships: jest.fn(async () => undefined),
    eventPermissions: {
      canManageEvent: true,
      canCloseEvent: true,
      canInvite: true,
      canManageLogs: true,
    },
  };
  mockData = {
    beerCounts: [
      { userId: "u1", name: "Alice", count: 2 },
      { userId: "u2", name: "Bob", count: 1 },
    ],
    totalBeers: 3,
    leaderInfo: null,
    leaderLead: 0,
    gameStatsAvailable: false,
    loading: false,
    refreshing: false,
    refresh: jest.fn(),
    pullToRefresh: jest.fn(),
  };
});

describe("HomeScreen", () => {
  it("shows only a spinner on the first load, not on refresh", async () => {
    mockData.loading = true;
    const view = await render(<HomeScreen />);
    expect(screen.queryByText("Total Bill")).toBeNull();
    mockData = { ...mockData, refreshing: true };
    await view.rerender(<HomeScreen />);
    expect(screen.getByText("Total Bill")).toBeTruthy();
  });

  it("shows the responsible-drinking notice and refreshes, without the ranking", async () => {
    await render(<HomeScreen />);
    expect(screen.queryByText("Alice")).toBeNull();
    expect(screen.queryByText("Bob")).toBeNull();
    expect(screen.getByText(/drink responsibly/i)).toBeTruthy();
    const { refreshControl } = screen.getByTestId("home.scroll").props;
    await act(async () => refreshControl.props.onRefresh());
    // Pulling also finds a round the profile was added to meanwhile.
    expect(mockApp.refreshMemberships).toHaveBeenCalledTimes(1);
    expect(mockData.pullToRefresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["home.scan", "scanning"],
    ["home.invite", "showInvite"],
    ["home.notify_all", "showBroadcast"],
    ["home.polls", "showPolls"],
    ["home.moments", "showMoments"],
  ])("%s opens the matching modal", async (testID, prop) => {
    await render(<HomeScreen />);
    expect(modals()[prop]).toBe(false);
    await fireEvent.press(screen.getByTestId(testID));
    expect(modals()[prop]).toBe(true);
  });

  // Another organizer can end the round, or a scan can open another one.
  it.each([
    ["home.invite", "showInvite"],
    ["home.notify_all", "showBroadcast"],
    ["home.polls", "showPolls"],
    ["home.moments", "showMoments"],
    ["home.share_bill", "showRoundBill"],
  ])("%s does not stay open for the next round", async (testID, prop) => {
    const view = await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId(testID));
    // A change of the same round keeps it open.
    mockApp = { ...mockApp, activeEvent: { ...event, name: "Renamed" } };
    await view.rerender(<HomeScreen />);
    expect(modals()[prop]).toBe(true);

    mockApp = { ...mockApp, activeEvent: { ...event, id: "e2" } };
    await view.rerender(<HomeScreen />);
    expect(modals()[prop]).toBe(false);

    await fireEvent.press(screen.getByTestId(testID));
    mockApp = { ...mockApp, activeEvent: null };
    await view.rerender(<HomeScreen />);
    mockApp = { ...mockApp, activeEvent: { ...event, id: "e3" } };
    await view.rerender(<HomeScreen />);
    expect(modals()[prop]).toBe(false);
  });

  it("keeps windows and drafts while the server cannot be reached", async () => {
    const view = await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home.polls"));
    // The placeholder round stands in, then the same round comes back.
    for (const id of ["local", event.id]) {
      mockApp = { ...mockApp, activeEvent: { ...event, id } };
      await view.rerender(<HomeScreen />);
      expect(modals().showPolls).toBe(true);
    }
    expect(mockVipMounted).toHaveBeenCalledTimes(1);
  });

  it("starts the VIP card over with another round", async () => {
    const view = await render(<HomeScreen />);
    mockApp = { ...mockApp, activeEvent: { ...event, name: "Renamed" } };
    await view.rerender(<HomeScreen />);
    expect(mockVipMounted).toHaveBeenCalledTimes(1);
    mockApp = { ...mockApp, activeEvent: { ...event, id: "e2" } };
    await view.rerender(<HomeScreen />);
    expect(mockVipMounted).toHaveBeenCalledTimes(2);
  });

  describe("when the drinks could not be loaded", () => {
    it("offers a retry instead of a bill of 0.00 CHF", async () => {
      mockApp.activeEvent = { ...event, drink_mode: "cocktails" };
      Object.assign(mockData, { isError: true, beerCounts: [], totalBeers: 0 });
      await render(<HomeScreen />);
      expect(screen.getByText("Could not load the cocktails.")).toBeTruthy();
      expect(screen.queryByText("Total Bill")).toBeNull();
      await fireEvent.press(screen.getByTestId("round.load_retry"));
      expect(mockData.refresh).toHaveBeenCalledTimes(1);
    });

    it("keeps showing what was loaded before", async () => {
      mockData.isError = true;
      await render(<HomeScreen />);
      expect(screen.getByText("Total Bill")).toBeTruthy();
      expect(screen.queryByTestId("round.load_retry")).toBeNull();
    });

    it("shows no error without a round", async () => {
      mockApp.activeEvent = null;
      Object.assign(mockData, { isError: true, beerCounts: [], totalBeers: 0 });
      await render(<HomeScreen />);
      expect(screen.queryByTestId("round.load_retry")).toBeNull();
    });
  });

  it("explains that a local round has no invite", async () => {
    mockApp.activeEvent = { ...event, id: "local" };
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home.invite"));
    expect(modals().showInvite).toBe(false);
    expect(alertSpy).toHaveBeenCalledWith("You're Offline", expect.any(String));
  });

  it("keeps the safe-ride card when there is no estimate", async () => {
    await render(<HomeScreen />);
    expect(screen.getByText("Get Home Safely")).toBeTruthy();
    expect(screen.getByText("No estimate")).toBeTruthy();
  });

  it("opens the round bill modal for the active round", async () => {
    await render(<HomeScreen />);
    expect(modals().showRoundBill).toBe(false);
    await fireEvent.press(screen.getByTestId("home.share_bill"));
    expect(modals().showRoundBill).toBe(true);
    expect(mockShareBill).not.toHaveBeenCalled();
  });

  it("renders MeetingPointCard for the active round", async () => {
    mockApp.activeEvent = {
      ...event,
      meeting_point: "Bar Bahnhof",
      meeting_point_note: "Meet at 22:00",
    };
    await render(<HomeScreen />);
    expect(mockMeetingPoint.mock.calls[0][0]).toMatchObject({
      eventId: "e1",
      meetingPoint: "Bar Bahnhof",
      meetingPointNote: "Meet at 22:00",
    });
  });

  // VIP and meeting point are columns of the round, and Realtime may be down.
  it("loads the round itself after its VIP or meeting point changed", async () => {
    await render(<HomeScreen />);
    await act(async () => mockVip.mock.lastCall?.[0].onVipUpdated());
    expect(mockApp.refreshMemberships).toHaveBeenCalledTimes(1);
    expect(mockData.refresh).toHaveBeenCalledTimes(1);
    await act(async () =>
      mockMeetingPoint.mock.lastCall?.[0].onMeetingPointUpdated(),
    );
    expect(mockApp.refreshMemberships).toHaveBeenCalledTimes(2);
    expect(mockData.refresh).toHaveBeenCalledTimes(2);
  });

  it("keeps the spinner of a pull until the round itself is loaded", async () => {
    const round = Promise.resolve();
    mockApp.refreshMemberships.mockReturnValue(round);
    await render(<HomeScreen />);
    const { refreshControl } = screen.getByTestId("home.scroll").props;
    await act(async () => refreshControl.props.onRefresh());
    expect(mockData.pullToRefresh).toHaveBeenCalledWith(round);
  });

  it("exports the active round", async () => {
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home.export"));
    expect(mockExport).toHaveBeenCalledWith(event);
  });

  it("hides round features without an active round", async () => {
    mockApp.activeEvent = null;
    await render(<HomeScreen />);
    expect(mockVip).not.toHaveBeenCalled();
    expect(screen.queryByTestId("home.export")).toBeNull();
    expect(modals().vipName).toBeNull();
  });

  it("passes the members to the VIP picker", async () => {
    await render(<HomeScreen />);
    expect(mockVip.mock.calls[0][0]).toMatchObject({
      eventId: "e1",
      vipUserId: "u2",
      members: [
        { userId: "u1", name: "Alice" },
        { userId: "u2", name: "Bob" },
      ],
    });
  });

  it("ends the round only after confirmation and keeps the recap data", async () => {
    mockApp.activeEvent = {
      ...event,
      event_template: "bride",
      drink_mode: "prosecco",
      accent_theme: "rose_gold",
    };
    const view = await render(<HomeScreen />);
    expect(mockVip.mock.calls[0][0]).toMatchObject({
      eventTemplate: "bride",
      accentColor: "#F2A7B5",
    });

    await fireEvent.press(screen.getByTestId("home.end_round"));
    expect(mockApp.closeEvent).not.toHaveBeenCalled();
    const [title, , buttons] = alertSpy.mock.calls[0] as any[];
    expect(title).toBe("End Round?");
    await act(async () =>
      buttons.find((b: any) => b.text === "End Round").onPress(),
    );
    expect(mockApp.closeEvent).toHaveBeenCalledTimes(1);

    mockApp = { ...mockApp, activeEvent: null, showRecap: true };
    await view.rerender(<HomeScreen />);
    expect(modals()).toMatchObject({
      recapEventName: "Night Out",
      vipName: "Bob",
      vipTitle: "Groom",
      recapEventTemplate: "bride",
      recapDrinkMode: "prosecco",
      recapAccentColor: "#F2A7B5",
    });

    await act(async () => modals().setShowRecap(true));
    expect(modals().recapEventName).toBe("Night Out");
    await act(async () => modals().setShowRecap(false));
    expect(mockApp.setShowRecap).toHaveBeenLastCalledWith(false);
    expect(modals().recapEventName).toBeUndefined();
  });

  it("lets organizers extend a one-day round and loads it again", async () => {
    const inHours = (hours: number) =>
      new Date(Date.now() + hours * 3600_000).toISOString();
    const round = { ...event, pass_type: "day", expires_at: inHours(5) };
    mockApp.activeEvent = round;
    const view = await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home.extend_round"));
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as any[];
    await act(async () =>
      buttons.find((b: any) => b.text === "Extend").onPress(),
    );
    expect(mockExtendRound).toHaveBeenCalledWith("e1");
    expect(mockApp.refreshMemberships).toHaveBeenCalledTimes(1);

    mockApp = {
      ...mockApp,
      eventPermissions: { ...mockApp.eventPermissions, canCloseEvent: false },
    };
    await view.rerender(<HomeScreen />);
    expect(screen.queryByTestId("home.extend_round")).toBeNull();
  });

  it("treats a link that opened the app like a scanned code", async () => {
    const link = buildInviteLink("22222222-2222-4222-8222-222222222222");
    setPendingInvite(link);
    mockApp.loading = true;
    const view = await render(<HomeScreen />);
    expect(alertSpy).not.toHaveBeenCalled();
    mockApp = { ...mockApp, loading: false, activeEventLoading: true };
    await view.rerender(<HomeScreen />);
    expect(alertSpy).not.toHaveBeenCalled();
    mockApp = { ...mockApp, activeEventLoading: false };
    await view.rerender(<HomeScreen />);
    const [title, , buttons] = alertSpy.mock.calls.at(-1) as any[];
    expect(title).toBe("Join Round?");
    await act(async () => buttons.find((b: any) => b.text === "Join").onPress());
    expect(mockScan).toHaveBeenCalledWith(link);
  });

  it("loads the round after a scan or a joined invitation", async () => {
    await render(<HomeScreen />);
    const afterScan = mockScanArgs.mock.calls.at(-1)?.at(-1);
    let loaded = false;
    mockApp.refreshMemberships.mockImplementation(async () => {
      await Promise.resolve();
      loaded = true;
    });
    await act(async () => afterScan());
    expect(loaded).toBe(true);
    expect(mockData.refresh).toHaveBeenCalledTimes(1);
    expect(mockEventActionArgs.mock.calls.at(-1)?.[2]).toBe(afterScan);
  });

  it("explains a missing round", async () => {
    await render(<HomeScreen />);
    const { showNoActiveRound } = mockHomeActions.mock.calls[0][0];
    showNoActiveRound("Start one");
    expect(alertSpy).toHaveBeenLastCalledWith("No Active Round", "Start one");
  });

  // The recap template supports a featured VIP quote (HomeModals/MVPModal), but
  // the screen never passes one, so the feature is dead.
  it.todo(
    "passes vipFeaturedQuote to the recap (HomeModals prop is never set)",
  );
});
