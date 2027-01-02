import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import RankingScreen from "@/app/ranking";

let mockApp: any;
let mockData: any;
let mockBeers: any;
const mockEventId = jest.fn();
const mockShare = jest.fn();
const mockModeration = jest.fn();

jest.mock("react-native/Libraries/Lists/FlatList", () => {
  // The global VirtualizedList mock drops header, footer, empty state and
  // refresh control; render them so their handlers can be used.
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: (p: any) => (
      <View>
        <Pressable
          testID="list.refresh"
          onPress={p.refreshControl.props.onRefresh}
        />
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
jest.mock("@/providers/AppProvider", () => ({ useApp: () => mockApp }));
let mockProst: any;
jest.mock("@/providers/ProstProvider", () => ({ useProst: () => mockProst }));
jest.mock("@/hooks/home/useHomeEventData", () => ({
  useHomeEventData: (id: unknown) => {
    mockEventId(id);
    return mockData;
  },
}));
jest.mock("@/hooks/query", () => ({
  useBeersQuery: () => mockBeers,
}));
jest.mock("@/hooks/home/useShareLeaderboard", () => ({
  useShareLeaderboard: (round: any, counts: any) => () =>
    mockShare(round, counts),
}));
jest.mock("@/components/features/moderation/ContentModerationSheet", () => ({
  ContentModerationSheet: (props: any) => {
    mockModeration(props);
    return null;
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockProst = { isProstAvailable: false, cooldownSeconds: 0, sendProst: jest.fn() };
  mockApp = {
    currentUser: { id: "u1", name: "Alice" },
    activeEvent: { id: "e1", name: "Night Out" },
    refreshMemberships: jest.fn(async () => undefined),
  };
  mockData = {
    beerCounts: [
      { userId: "u1", name: "Alice", count: 2 },
      { userId: "u2", name: "Bob", count: 1 },
    ],
    leaderInfo: null,
    loading: false,
    refreshing: false,
    refresh: jest.fn(),
    pullToRefresh: jest.fn(),
  };
  mockBeers = {
    data: [
      { user_id: "u1", created_at: "2026-12-24T21:00:00.000Z" },
      { user_id: "u2", created_at: "2026-12-24T20:00:00.000Z" },
      { user_id: "u1", created_at: "2026-12-24T19:00:00.000Z" },
    ],
    isError: false,
  };
});

describe("RankingScreen", () => {
  it.each([
    [{}, 0, "Prost!"],
    [{ event_template: "bride", drink_mode: "prosecco" }, 0, "To the Bride!"],
    [{ event_template: "bride", drink_mode: "prosecco" }, 7, "To the Bride! (7s)"],
  ])("offers the toast of the round: %j, cooldown %i", async (round, cooldownSeconds, title) => {
    Object.assign(mockApp.activeEvent, round);
    Object.assign(mockProst, { isProstAvailable: true, cooldownSeconds });
    await render(<RankingScreen />);
    expect(screen.getByText(title)).toBeTruthy();
  });

  it("lists the members of the active round with the notice", async () => {
    await render(<RankingScreen />);
    expect(mockEventId).toHaveBeenCalledWith("e1");
    expect(screen.getByText("Night Out")).toBeTruthy();
    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
    expect(screen.getByText(/drink responsibly/i)).toBeTruthy();
  });

  it("gives everyone a bar relative to the top, none at zero", async () => {
    mockData.beerCounts = [
      { userId: "u1", name: "Alice", count: 4 },
      { userId: "u2", name: "Bob", count: 1 },
      { userId: "u3", name: "Cleo", count: 0 },
    ];
    await render(<RankingScreen />);
    expect(screen.getByTestId("ranking.row.bar.u1")).toHaveStyle({
      width: "100%",
    });
    expect(screen.getByTestId("ranking.row.bar.u2")).toHaveStyle({
      width: "25%",
    });
    expect(screen.queryByTestId("ranking.row.bar.u3")).toBeNull();
    expect(screen.getByLabelText("2. Bob, 1 beer")).toBeTruthy();
  });

  it("shows only a spinner on the first load, not on refresh", async () => {
    mockData.loading = true;
    const view = await render(<RankingScreen />);
    expect(screen.queryByText("Alice")).toBeNull();
    mockData = { ...mockData, refreshing: true };
    await view.rerender(<RankingScreen />);
    expect(screen.getByText("Alice")).toBeTruthy();
  });

  it("refreshes and shares the active round", async () => {
    await render(<RankingScreen />);
    await fireEvent.press(screen.getByTestId("list.refresh"));
    expect(mockData.pullToRefresh).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId("ranking.share"));
    expect(mockShare).toHaveBeenCalledWith(
      mockApp.activeEvent,
      mockData.beerCounts,
    );
  });

  it("reloads the round itself on a pull and keeps the spinner until then", async () => {
    const round = Promise.resolve();
    mockApp.refreshMemberships = jest.fn(() => round);
    await render(<RankingScreen />);
    await fireEvent.press(screen.getByTestId("list.refresh"));
    expect(mockApp.refreshMemberships).toHaveBeenCalledTimes(1);
    expect(mockData.pullToRefresh).toHaveBeenCalledWith(round);
  });

  it("offers a retry when the drinks could not be loaded", async () => {
    mockApp.activeEvent.drink_mode = "cocktails";
    Object.assign(mockData, { isError: true, beerCounts: [] });
    await render(<RankingScreen />);
    expect(screen.getByText("Could not load the cocktails.")).toBeTruthy();
    expect(screen.queryByText("No cocktails logged yet!")).toBeNull();
    await fireEvent.press(screen.getByTestId("round.load_retry"));
    expect(mockData.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps the loaded ranking when loading it again fails", async () => {
    mockData.isError = true;
    await render(<RankingScreen />);
    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.queryByTestId("round.load_retry")).toBeNull();
  });

  it("shows the empty state of a round without entries", async () => {
    mockData.beerCounts = [];
    await render(<RankingScreen />);
    expect(screen.getByText("No beers logged yet!")).toBeTruthy();
  });

  it.each([
    [undefined, "Beers", "beer", "beers"],
    ["prosecco", "Drinks", "drink", "drinks"],
    ["cocktails", "Cocktails", "cocktail", "cocktails"],
  ])("names the drink of the round (%s)", async (mode, Many, one, many) => {
    mockApp.activeEvent.drink_mode = mode;
    const view = await render(<RankingScreen />);
    expect(screen.getByLabelText(`2. Bob, 1 ${one}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("ranking.view.timeline"));
    expect(screen.getByText(`${Many} over time`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("ranking.view.split"));
    expect(screen.getByLabelText(`Alice: 2 ${many}, 67%`)).toBeTruthy();

    mockData = { ...mockData, beerCounts: [] };
    await view.rerender(<RankingScreen />);
    expect(screen.getByText(`No ${many} logged yet!`)).toBeTruthy();
  });

  it("explains a missing round and offers nothing to share", async () => {
    mockApp.activeEvent = null;
    mockData.beerCounts = [];
    await render(<RankingScreen />);
    expect(screen.getByText("No active round")).toBeTruthy();
    expect(screen.queryByText("No beers logged yet!")).toBeNull();
    expect(screen.queryByTestId("ranking.share")).toBeNull();
  });

  it("does not call the round missing while it is being looked up", async () => {
    mockApp.activeEvent = null;
    mockApp.activeEventLoading = true;
    mockData.beerCounts = [];
    await render(<RankingScreen />);
    expect(screen.queryByText("No active round")).toBeNull();
  });

  it("opens the report sheet for another member, not for yourself", async () => {
    const sheet = () => mockModeration.mock.calls.at(-1)?.[0];
    await render(<RankingScreen />);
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

  describe("lead", () => {
    const leads = () => screen.queryByText(/has led since/);

    it("says who has led since when and how often the lead changed", async () => {
      mockData.leaderInfo = mockData.beerCounts[0];
      const view = await render(<RankingScreen />);
      expect(leads()).toHaveTextContent(
        /^Alice has led since .*20:00 · No lead changes$/,
      );

      mockBeers.data = [
        { user_id: "u1", created_at: "2026-12-24T21:30:00.000Z" },
        { user_id: "u1", created_at: "2026-12-24T21:00:00.000Z" },
        { user_id: "u2", created_at: "2026-12-24T19:00:00.000Z" },
      ];
      mockBeers = { ...mockBeers };
      await view.rerender(<RankingScreen />);
      expect(leads()).toHaveTextContent(/22:30 · 1 lead change$/);
    });

    it("draws who led when as bars on the time axis", async () => {
      mockBeers = {
        data: [
          { user_id: "u1", created_at: "2026-12-24T20:00:00.000Z" },
          { user_id: "u2", created_at: "2026-12-24T19:30:00.000Z" },
          { user_id: "u2", created_at: "2026-12-24T19:15:00.000Z" },
          { user_id: "u1", created_at: "2026-12-24T19:00:00.000Z" },
        ],
        isError: false,
      };
      await render(<RankingScreen />);
      await fireEvent.press(screen.getByTestId("ranking.view.timeline"));
      expect(screen.getByLabelText("Alice led 20:00 to 20:30")).toBeTruthy();
      expect(screen.getByLabelText("Bob led 20:30 to 21:00")).toBeTruthy();
      expect(screen.getByTestId("ranking.lead_history.bar.u2")).toHaveStyle({
        left: "50%",
        width: "50%",
      });
    });

    it("draws no bars when the lead never changed", async () => {
      await render(<RankingScreen />);
      await fireEvent.press(screen.getByTestId("ranking.view.timeline"));
      expect(screen.queryByTestId("ranking.lead_history")).toBeNull();
    });

    it("stays silent while it would contradict the trophy", async () => {
      mockData.leaderInfo = mockData.beerCounts[1];
      await render(<RankingScreen />);
      expect(leads()).toBeNull();
    });
  });

  describe("charts", () => {
    const open = async (view: string) =>
      fireEvent.press(screen.getByTestId(`ranking.view.${view}`));
    const line = (id: string) =>
      screen.queryByTestId(`ranking.timeline.line.${id}`);
    const toggle = async (id: string) =>
      fireEvent.press(screen.getByTestId(`ranking.timeline.toggle.${id}`));
    const people = (ids: string[]) =>
      ids.map((userId) => ({ userId, name: `Name ${userId}`, count: 1 }));

    it("switches between list, timeline and split, always with the notice", async () => {
      await render(<RankingScreen />);
      expect(screen.getByTestId("leaderboard.member.u1")).toBeTruthy();

      await open("timeline");
      expect(screen.queryByTestId("leaderboard.member.u1")).toBeNull();
      expect(
        screen.getByLabelText("Beers over time. Alice 2, Bob 1"),
      ).toBeTruthy();
      expect(screen.getByText(/drink responsibly/i)).toBeTruthy();

      await open("split");
      expect(screen.getByText("2 · 67%")).toBeTruthy();
      expect(screen.getByText("1 · 33%")).toBeTruthy();
      expect(screen.getByLabelText("Bob: 1 beer, 33%")).toBeTruthy();
      expect(screen.getByText(/drink responsibly/i)).toBeTruthy();

      await open("list");
      expect(screen.getByTestId("leaderboard.member.u1")).toBeTruthy();
    });

    it("shows the top 4 plus yourself and swaps people by tapping", async () => {
      mockData.beerCounts = people(["a", "b", "c", "d", "e", "u1"]);
      await render(<RankingScreen />);
      await open("timeline");
      expect(line("d")).toBeTruthy();
      expect(line("u1")).toBeTruthy();
      expect(line("e")).toBeNull();

      await toggle("e");
      expect(line("e")).toBeNull();
      await toggle("a");
      await toggle("e");
      expect(line("a")).toBeNull();
      expect(line("e")).toBeTruthy();

      await open("list");
      await open("timeline");
      expect(line("a")).toBeNull();
      expect(line("e")).toBeTruthy();
    });

    it("keeps a person's colour when the ranking changes", async () => {
      const view = await render(<RankingScreen />);
      await open("timeline");
      const before = line("u2")!.props.stroke;
      mockData = {
        ...mockData,
        beerCounts: [...mockData.beerCounts].reverse(),
      };
      await view.rerender(<RankingScreen />);
      await open("list");
      await open("timeline");
      expect(line("u2")!.props.stroke).toEqual(before);
    });

    it("shows hints instead of charts below three beers", async () => {
      mockBeers.data = mockBeers.data.slice(1);
      mockData.beerCounts = people(["u1", "u2"]);
      await render(<RankingScreen />);
      await open("timeline");
      expect(screen.getByText(/starts at three beers/)).toBeTruthy();
      await open("split");
      expect(screen.getByText(/starts at three beers/)).toBeTruthy();
    });

    it("shows the list while the beers load, and that the timeline is loading", async () => {
      mockBeers = { data: undefined, isLoading: true };
      await render(<RankingScreen />);
      expect(screen.getByTestId("leaderboard.member.u1")).toBeTruthy();
      await open("timeline");
      expect(screen.getByText("Loading the timeline…")).toBeTruthy();
    });

    it.each([
      ["could not be loaded", { isError: true }],
      ["wait for a connection", { isPaused: true }],
    ])("says so when the beers %s", async (_case, state) => {
      mockBeers = { data: undefined, ...state };
      await render(<RankingScreen />);
      await open("timeline");
      expect(screen.getByText(/Couldn't load the timeline/)).toBeTruthy();
    });

    it("starts over with the list in another round", async () => {
      const view = await render(<RankingScreen />);
      await open("split");
      mockApp = { ...mockApp, activeEvent: { id: "e2", name: "Next" } };
      await view.rerender(<RankingScreen />);
      expect(screen.getByTestId("leaderboard.member.u1")).toBeTruthy();
    });

    it("offers no charts without entries", async () => {
      mockData.beerCounts = [];
      await render(<RankingScreen />);
      expect(screen.queryByTestId("ranking.view.timeline")).toBeNull();
    });

    it("uses tied ranks, marks self with You, and expands row details with Timeline jump", async () => {
      mockData.beerCounts = [
        { userId: "u1", name: "Alice", count: 2 },
        { userId: "u2", name: "Bob", count: 2 },
        { userId: "u3", name: "Cleo", count: 1 },
      ];
      await render(<RankingScreen />);
      expect(screen.getByText("You")).toBeTruthy();
      expect(screen.getByLabelText("1. Bob, 2 beers")).toBeTruthy();
      expect(screen.getByLabelText("3. Cleo, 1 beer")).toBeTruthy();

      await fireEvent.press(screen.getByTestId("leaderboard.member.u2"));
      expect(screen.getByTestId("ranking.row.details.u2")).toBeTruthy();
      expect(screen.getByText("40% of round")).toBeTruthy();

      await fireEvent.press(screen.getByTestId("ranking.row.timeline.u2"));
      expect(screen.getByTestId("ranking.timeline")).toBeTruthy();
      expect(line("u2")).toBeTruthy();
    });

    it("gives no medal to people without a beer", async () => {
      mockData.beerCounts = [
        { userId: "u1", name: "Alice", count: 2 },
        { userId: "u2", name: "Bob", count: 0 },
        { userId: "u3", name: "Cleo", count: 0 },
      ];
      await render(<RankingScreen />);
      expect(screen.getAllByText("2", { exact: true })).toHaveLength(3); // Alice's count, two ranks
    });

    it("supports stacked bar and Beers/CHF toggle in Split and Reset in Timeline", async () => {
      mockApp.activeEvent = { id: "e1", name: "Friday", beer_price: 5 };
      await render(<RankingScreen />);

      await open("split");
      expect(screen.getByTestId("ranking.split.stacked")).toBeTruthy();
      expect(screen.getByLabelText("Bob: 1 beer, 33%")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("ranking.split.unit.cost"));
      expect(screen.getByText("10.00 CHF · 67%")).toBeTruthy();

      await open("timeline");
      await toggle("u2");
      expect(screen.getByTestId("ranking.timeline.reset")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("ranking.timeline.reset"));
      expect(line("u2")).toBeTruthy();
      expect(screen.queryByTestId("ranking.timeline.reset")).toBeNull();
    });
  });
});
