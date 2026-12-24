import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import RankingScreen from "@/app/ranking";

let mockApp: any;
let mockData: any;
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
jest.mock("@/hooks/home/useHomeEventData", () => ({
  useHomeEventData: (id: unknown) => {
    mockEventId(id);
    return mockData;
  },
}));
jest.mock("@/hooks/home/useShareLeaderboard", () => ({
  useShareLeaderboard: (id: string) => () => mockShare(id),
}));
jest.mock("@/components/features/moderation/ContentModerationSheet", () => ({
  ContentModerationSheet: (props: any) => {
    mockModeration(props);
    return null;
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockApp = {
    currentUser: { id: "u1", name: "Alice" },
    activeEvent: { id: "e1", name: "Night Out" },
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
});

describe("RankingScreen", () => {
  it("lists the members of the active round with the notice", async () => {
    await render(<RankingScreen />);
    expect(mockEventId).toHaveBeenCalledWith("e1");
    expect(screen.getByText("Night Out")).toBeTruthy();
    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
    expect(screen.getByText(/drink responsibly/i)).toBeTruthy();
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
    expect(mockShare).toHaveBeenCalledWith("e1");
  });

  it("shows the empty state of a round without entries", async () => {
    mockData.beerCounts = [];
    await render(<RankingScreen />);
    expect(screen.getByText("No beers logged yet!")).toBeTruthy();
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
});
