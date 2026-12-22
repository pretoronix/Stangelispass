import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import HomeScreen from "@/app/index";

let mockApp: any;
let mockData: any;
const mockHomeActions = jest.fn();
const mockExport = jest.fn();
const mockScanArgs = jest.fn();
const mockModals = jest.fn();
const mockVip = jest.fn();
const mockModeration = jest.fn();

jest.mock("react-native/Libraries/Lists/FlatList", () => {
  // The global VirtualizedList mock drops header, empty state and refresh
  // control; render them so their handlers can be used.
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: (p: any) => (
      <View testID="list" onEndReached={p.onEndReached}>
        {p.refreshControl && (
          <Pressable
            testID="list.refresh"
            onPress={p.refreshControl.props.onRefresh}
          />
        )}
        {p.ListHeaderComponent}
        {p.data.map((item: any, index: number) => (
          <View key={p.keyExtractor(item)}>
            {p.renderItem({ item, index })}
          </View>
        ))}
        {p.data.length === 0 && p.ListEmptyComponent}
        {p.ListFooterComponent}
      </View>
    ),
  };
});
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: any) => <>{children}</>,
}));
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("@/providers/AppProvider", () => ({ useApp: () => mockApp }));
jest.mock("@/hooks/home/useHomeEventData", () => ({
  useHomeEventData: () => mockData,
}));
jest.mock("@/hooks/home/useHomeSubscriptions", () => ({
  useHomeSubscriptions: jest.fn(),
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
      handleShareLeaderboard: jest.fn(),
      handleShareBill: () => mockShareBill(),
      handleStartRound: jest.fn(),
    };
  },
}));
jest.mock("@/hooks/home/useScanHandler", () => ({
  useScanHandler: (...args: any[]) => {
    mockScanArgs(...args);
    return { handleScan: jest.fn() };
  },
}));
jest.mock("@/hooks/home/useEventActions", () => ({
  useEventActions: () => ({ openNamePrompt: jest.fn() }),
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
jest.mock("@/components/features/vip/VipSpotlightCard", () => ({
  VipSpotlightCard: (props: any) => {
    mockVip(props);
    return null;
  },
}));

jest.mock("@/components/features/moderation/ContentModerationSheet", () => ({
  ContentModerationSheet: (props: any) => {
    mockModeration(props);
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
  };
});

describe("HomeScreen", () => {
  it("shows only a spinner on the first load, not on refresh", async () => {
    mockData.loading = true;
    const view = await render(<HomeScreen />);
    expect(screen.queryByText("Leaderboard")).toBeNull();
    mockData = { ...mockData, refreshing: true };
    await view.rerender(<HomeScreen />);
    expect(screen.getByText("Leaderboard")).toBeTruthy();
  });

  it("lists the members, the responsible-drinking notice and refreshes", async () => {
    await render(<HomeScreen />);
    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
    expect(screen.getByText(/drink responsibly/i)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("list.refresh"));
    expect(mockData.refresh).toHaveBeenCalledTimes(1);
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

  it("explains that a local round has no invite", async () => {
    mockApp.activeEvent = { ...event, id: "local" };
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home.invite"));
    expect(modals().showInvite).toBe(false);
    expect(alertSpy).toHaveBeenCalledWith("You're Offline", expect.any(String));
  });

  it("opens the report sheet for another member, not for yourself", async () => {
    const sheet = () => mockModeration.mock.calls.at(-1)?.[0];
    await render(<HomeScreen />);
    await fireEvent(screen.getByTestId("leaderboard.member.u1"), "longPress");
    expect(sheet().target).toBeNull();

    await fireEvent(screen.getByTestId("leaderboard.member.u2"), "longPress");
    expect(sheet()).toMatchObject({
      target: { userId: "u2", userName: "Bob" },
      reporterId: "u1",
    });

    await act(async () => sheet().onClose());
    expect(sheet().target).toBeNull();
  });

  it("keeps the safe-ride card when there is no estimate", async () => {
    await render(<HomeScreen />);
    expect(screen.getByText("Get Home Safely")).toBeTruthy();
    expect(screen.getByText("No estimate")).toBeTruthy();
  });

  it("shares the bill of the active round", async () => {
    await render(<HomeScreen />);
    await fireEvent.press(screen.getByTestId("home.share_bill"));
    expect(mockShareBill).toHaveBeenCalledTimes(1);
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
    const view = await render(<HomeScreen />);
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
    });

    await act(async () => modals().setShowRecap(true));
    expect(modals().recapEventName).toBe("Night Out");
    await act(async () => modals().setShowRecap(false));
    expect(mockApp.setShowRecap).toHaveBeenLastCalledWith(false);
    expect(modals().recapEventName).toBeUndefined();
  });

  it("explains missing round and missing admin rights", async () => {
    await render(<HomeScreen />);
    const { showNoActiveRound, showAdminRequired } =
      mockHomeActions.mock.calls[0][0];
    showNoActiveRound("Start one");
    expect(alertSpy).toHaveBeenLastCalledWith("No Active Round", "Start one");
    showAdminRequired("Ask an admin");
    expect(alertSpy).toHaveBeenLastCalledWith("Admin Required", "Ask an admin");
  });

  // The recap template supports a featured VIP quote (HomeModals/MVPModal), but
  // the screen never passes one, so the feature is dead.
  it.todo(
    "passes vipFeaturedQuote to the recap (HomeModals prop is never set)",
  );
});
