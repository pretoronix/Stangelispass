import React from "react";
import { Alert } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import HistoryScreen from "@/app/history";
import { reportError } from "@/utils/logger";

let mockApp: any;
let mockQuery: any;
let mockLive = false;
const mockRemove = jest.fn();
const mockInvalidate = jest.fn();
let mockReactions: any[] = [];
const mockChannel: any = {
  on: jest.fn(() => mockChannel),
  subscribe: jest.fn(() => mockChannel),
};
const mockRemoveChannel = jest.fn();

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
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidate }),
}));
jest.mock("@/providers/AppProvider", () => ({ useApp: () => mockApp }));
jest.mock("@/services/supabase", () => ({
  supabase: {
    channel: jest.fn(() => mockChannel),
    removeChannel: (...args: any[]) => mockRemoveChannel(...args),
  },
}));
jest.mock("@/hooks/settings", () => ({
  useLiveBeerLogPreference: () => ({ enabled: mockLive }),
}));
jest.mock("@/hooks/query", () => ({
  useInfiniteBeersQuery: () => mockQuery,
  useRemoveBeer: () => ({ mutateAsync: mockRemove }),
  BEER_QUERY_KEYS: { beers: (id: string) => ["beers", id] },
}));
jest.mock("@/hooks/useReactionsQuery", () => ({
  useEventReactions: () => ({ data: mockReactions }),
  useToggleReaction: () => ({ mutate: jest.fn() }),
  REACTION_QUERY_KEYS: { byEvent: (id: string) => ["beer-reactions", id] },
}));
jest.mock("@/hooks/useModeration", () => ({
  useBlockedUsers: () => ({ data: [] }),
}));
jest.mock("@/components/features/BeerLogItemWithComments", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    BeerLogItemWithComments: ({
      beer,
      onDelete,
      currentUserIsAdmin,
      drinkMode,
    }: any) => (
      <Text
        testID={`beer.${beer.id}`}
        accessibilityLabel={currentUserIsAdmin ? "admin" : "member"}
        accessibilityHint={drinkMode}
        onPress={() => onDelete(beer.id)}
      >
        {beer.id}
      </Text>
    ),
  };
});

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const confirmRemoval = () =>
  act(async () =>
    (alertSpy.mock.calls.at(-1)?.[2] as any[])
      .find((b) => b.text === "Remove")
      .onPress(),
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockLive = false;
  mockReactions = [];
  mockInvalidate.mockResolvedValue(undefined);
  mockRemove.mockResolvedValue(undefined);
  mockApp = {
    activeEvent: { id: "e1" },
    currentUser: { id: "me" },
    eventPermissions: { canManageLogs: false },
  };
  mockQuery = {
    data: {
      pages: [[{ id: "b1", user_id: "me" }], [{ id: "b2", user_id: "bob" }]],
    },
    isLoading: false,
    isRefetching: false,
    isError: false,
    hasNextPage: true,
    isFetchingNextPage: false,
    refetch: jest.fn().mockResolvedValue({}),
    fetchNextPage: jest.fn().mockResolvedValue({}),
  };
});

describe("HistoryScreen: list", () => {
  it("shows a spinner on first load", async () => {
    mockQuery.isLoading = true;
    await render(<HistoryScreen />);
    expect(screen.queryByText("History")).toBeNull();
  });

  it("flattens all pages", async () => {
    await render(<HistoryScreen />);
    expect(screen.getByTestId("beer.b1")).toBeTruthy();
    expect(screen.getByTestId("beer.b2")).toBeTruthy();
  });

  it("shows the empty state", async () => {
    mockQuery.data = undefined;
    await render(<HistoryScreen />);
    expect(screen.getByText("History is empty.")).toBeTruthy();
  });

  it.each([[new Error("offline")], ["offline"]])(
    "offers a retry after an error and reports a failed one (%s)",
    async (cause) => {
      mockQuery.data = undefined;
      mockQuery.isError = true;
      mockQuery.refetch.mockRejectedValue(cause);
      await render(<HistoryScreen />);
      expect(screen.getByText("Failed to load history.")).toBeTruthy();
      await fireEvent.press(screen.getByText("Try Again"));
      await waitFor(() =>
        expect(reportError).toHaveBeenCalledWith(
          expect.any(Error),
          expect.objectContaining({ metadata: { cause: "offline" } }),
        ),
      );
    },
  );

  it("loads the next page at the end of the list", async () => {
    mockQuery.fetchNextPage.mockRejectedValue(new Error("offline"));
    await render(<HistoryScreen />);
    await fireEvent(screen.getByTestId("list"), "endReached");
    expect(mockQuery.fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ hasNextPage: false }],
    [{ hasNextPage: true, isFetchingNextPage: true }],
  ])("does not load more when %p", async (over) => {
    mockQuery = { ...mockQuery, ...over };
    await render(<HistoryScreen />);
    await fireEvent(screen.getByTestId("list"), "endReached");
    expect(mockQuery.fetchNextPage).not.toHaveBeenCalled();
  });
});

describe("HistoryScreen: pull to refresh", () => {
  // Without live updates this is the only way to see new reactions.
  it("refreshes beers and reactions", async () => {
    await render(<HistoryScreen />);
    await fireEvent.press(screen.getByTestId("list.refresh"));
    expect(mockQuery.refetch).toHaveBeenCalledTimes(1);
    expect(mockInvalidate).toHaveBeenCalledWith({
      queryKey: ["beer-reactions", "e1"],
    });
  });
});

describe("HistoryScreen: removing beers", () => {
  it("removes an own beer", async () => {
    (Haptics.notificationAsync as jest.Mock).mockRejectedValueOnce(
      new Error("none"),
    );
    await render(<HistoryScreen />);
    await fireEvent.press(screen.getByTestId("beer.b1"));
    await confirmRemoval();
    expect(mockRemove).toHaveBeenCalledWith("b1");
  });

  it("refuses to remove beers of others", async () => {
    await render(<HistoryScreen />);
    await fireEvent.press(screen.getByTestId("beer.b2"));
    expect(mockRemove).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith("Not Authorized", expect.any(String));
  });

  it("lets organizers remove any beer and shows failures", async () => {
    mockApp.eventPermissions.canManageLogs = true;
    mockRemove.mockRejectedValue(new Error("42501"));
    await render(<HistoryScreen />);
    await fireEvent.press(screen.getByTestId("beer.b2"));
    await confirmRemoval();
    expect(mockRemove).toHaveBeenCalledWith("b2");
    expect(alertSpy).toHaveBeenCalledWith("Error", "Failed to remove beer.");
  });

  it.each([
    [undefined, "Beer", "beer", "beers"],
    ["beer", "Beer", "beer", "beers"],
    ["prosecco", "Drink", "drink", "drinks"],
    ["cocktails", "Cocktail", "cocktail", "cocktails"],
  ])("names the drink of the round (%s)", async (mode, One, one, many) => {
    mockApp.activeEvent.drink_mode = mode;
    mockRemove.mockRejectedValue(new Error("offline"));
    await render(<HistoryScreen />);
    expect(screen.getByTestId("beer.b1").props.accessibilityHint).toBe(mode);

    await fireEvent.press(screen.getByTestId("beer.b1"));
    expect(alertSpy).toHaveBeenLastCalledWith(
      `Remove ${One}`,
      `Are you sure you want to remove this ${one}?`,
      expect.any(Array),
    );
    await confirmRemoval();
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Error",
      `Failed to remove ${one}.`,
    );
    await fireEvent.press(screen.getByTestId("beer.b2"));
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Not Authorized",
      `You can only remove your own ${many}.`,
    );
  });

  // One tap on the trash icon deletes the beer for good; polls, comments and
  // moments all ask first.
  it("asks for confirmation before removing a beer", async () => {
    await render(<HistoryScreen />);
    await fireEvent.press(screen.getByTestId("beer.b1"));
    expect(mockRemove).not.toHaveBeenCalled();
  });
});

describe("HistoryScreen: live updates", () => {
  it("does not subscribe when the preference is off or no round is active", async () => {
    const view = await render(<HistoryScreen />);
    mockLive = true;
    mockApp = { ...mockApp, activeEvent: null };
    await view.rerender(<HistoryScreen />);
    expect(mockChannel.subscribe).not.toHaveBeenCalled();
  });

  it("refreshes the round's beers on changes and unsubscribes", async () => {
    mockLive = true;
    const view = await render(<HistoryScreen />);
    const [, filter, onChange] = mockChannel.on.mock.calls[0];
    expect(filter).toMatchObject({ table: "beers", filter: "event_id=eq.e1" });
    await act(async () => onChange());
    expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ["beers", "e1"] });

    const [, reactionFilter, onReactionChange] = mockChannel.on.mock.calls[1];
    expect(reactionFilter).toMatchObject({
      table: "beer_reactions",
      filter: "event_id=eq.e1",
    });
    await act(async () => onReactionChange());
    expect(mockInvalidate).toHaveBeenCalledWith({
      queryKey: ["beer-reactions", "e1"],
    });
    await view.unmount();
    expect(mockRemoveChannel).toHaveBeenCalledWith(mockChannel);
  });

  // A DELETE only carries the id, so a filter on event_id never matches it.
  it.each([
    ["beers", "b2", ["beers", "e1"]],
    ["beer_reactions", "r1", ["beer-reactions", "e1"]],
  ])("follows deletions in %s without a filter", async (table, id, queryKey) => {
    mockLive = true;
    mockReactions = [{ id: "r1", beer_id: "b1", user_id: "bob" }];
    await render(<HistoryScreen />);
    const [, filter, onDelete] = mockChannel.on.mock.calls.find(
      ([, f]: any[]) => f.event === "DELETE" && f.table === table,
    );
    expect(filter.filter).toBeUndefined();

    await act(async () => onDelete({ old: { id: "of-another-round" } }));
    expect(mockInvalidate).not.toHaveBeenCalled();
    await act(async () => onDelete({ old: { id } }));
    expect(mockInvalidate).toHaveBeenCalledWith({ queryKey });
  });
});
