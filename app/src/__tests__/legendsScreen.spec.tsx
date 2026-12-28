import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import LegendsScreen from "@/app/legends";
import { WallOfFame } from "@/components/features/WallOfFame";
import { reportError } from "@/utils/logger";

let mockWall: any;
let mockUser: any;
let mockToasts: any;
let mockToggling = false;
const mockToggle = jest.fn();
const mockInvalidate = jest.fn();
const mockRemoveChannel = jest.fn();
const mockChannel: any = {
  on: jest.fn(() => mockChannel),
  subscribe: jest.fn(() => mockChannel),
};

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
jest.mock("@/services/supabase", () => ({
  supabase: {
    channel: jest.fn(() => mockChannel),
    removeChannel: (...args: any[]) => mockRemoveChannel(...args),
  },
}));
jest.mock("@/providers/AppProvider", () => ({
  useApp: () => ({ currentUser: mockUser }),
}));
jest.mock("@/hooks/useWallOfFame", () => ({
  useWallOfFame: () => mockWall,
  useUserToasts: () => ({ data: mockToasts }),
  useBeerClink: () => ({ toggleToast: mockToggle, isLoading: mockToggling }),
}));

const entry = (over: Record<string, unknown> = {}) => ({
  id: "w1",
  created_at: "2026-12-19T22:00:00",
  total_stängeli: 42,
  winner: { name: "Bob" },
  event: { name: "Friday" },
  toasts: [{ count: 3 }],
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: "me" };
  mockToasts = [];
  mockToggling = false;
  mockWall = {
    data: [entry()],
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn().mockResolvedValue({}),
  };
});

describe("LegendsScreen", () => {
  it("lists past rounds without naming a top drinker (1.4.3)", async () => {
    await render(<LegendsScreen />);
    expect(screen.getByText("Friday")).toBeTruthy();
    expect(screen.getByText("December 19, 2026")).toBeTruthy();
    expect(screen.queryByText(/Bob/)).toBeNull();
    expect(screen.queryByText(/42/)).toBeNull();
  });

  it("shows only a spinner while loading", async () => {
    mockWall = { ...mockWall, data: undefined, isLoading: true };
    await render(<LegendsScreen />);
    expect(screen.queryByTestId("list")).toBeNull();
    expect(screen.queryByText("No past rounds yet.")).toBeNull();
  });

  it.each([[new Error("offline")], ["offline"]])(
    "offers a retry on errors and reports a failed one (%s)",
    async (cause) => {
      mockWall.isError = true;
      mockWall.data = undefined;
      mockWall.refetch.mockRejectedValue(cause);
      await render(<LegendsScreen />);
      await fireEvent.press(screen.getByText("Try Again"));
      await waitFor(() =>
        expect(reportError).toHaveBeenCalledWith(
          expect.any(Error),
          expect.objectContaining({ metadata: { cause: "offline" } }),
        ),
      );
    },
  );

  it("keeps the rounds already loaded when a later refresh fails", async () => {
    mockWall.isError = true;
    await render(<LegendsScreen />);
    expect(screen.getByText("Friday")).toBeTruthy();
    expect(screen.queryByText("Try Again")).toBeNull();
  });

  it("does not call the history empty while offline without loaded rounds", async () => {
    mockWall = { ...mockWall, data: undefined, isPaused: true };
    await render(<LegendsScreen />);
    expect(screen.getByText("Failed to load round history.")).toBeTruthy();
    expect(screen.queryByText("No past rounds yet.")).toBeNull();
  });

  it("refreshes on round and toast changes and unsubscribes", async () => {
    const view = await render(<LegendsScreen />);
    expect(mockChannel.on.mock.calls.map((c: any) => c[1].table)).toEqual([
      "wall_of_fame",
      "toasts",
    ]);
    for (const [, , onChange] of mockChannel.on.mock.calls) {
      await act(async () => onChange());
    }
    expect(mockInvalidate).toHaveBeenCalledTimes(2);
    expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ["wall-of-fame"] });
    await view.unmount();
    expect(mockRemoveChannel).toHaveBeenCalledWith(mockChannel);
  });
});

describe("round history filter", () => {
  const friday = entry();
  const pub = entry({
    id: "w2",
    created_at: "2025-03-01T20:00:00",
    event: { name: "Pub Crawl" },
  });
  const search = (text: string) =>
    fireEvent.changeText(screen.getByTestId("history.search"), text);

  it("is hidden while there is nothing to choose from", async () => {
    const view = await render(<LegendsScreen />);
    expect(screen.queryByTestId("history.search")).toBeNull();
    mockWall = { ...mockWall, data: [friday, entry({ id: "w3" })] };
    await view.rerender(<LegendsScreen />);
    expect(screen.getByTestId("history.search")).toBeTruthy();
    expect(screen.queryByTestId("history.year.2026")).toBeNull();
  });

  it("filters by name and clears a search without a match", async () => {
    mockWall.data = [friday, pub];
    await render(<LegendsScreen />);
    await search("pub");
    expect(screen.getByText("Pub Crawl")).toBeTruthy();
    expect(screen.queryByText("Friday")).toBeNull();

    await search("nothing like this");
    expect(screen.getByText("No rounds match your search.")).toBeTruthy();
    expect(screen.queryByText("No past rounds yet.")).toBeNull();
    await fireEvent.press(screen.getByText("Clear filters"));
    expect(screen.getByText("Friday")).toBeTruthy();
    expect(screen.getByText("Pub Crawl")).toBeTruthy();
    expect(screen.getByTestId("history.search").props.value).toBe("");
  });

  it("filters by year and back to all", async () => {
    mockWall.data = [friday, pub];
    await render(<LegendsScreen />);
    await fireEvent.press(screen.getByTestId("history.year.2025"));
    expect(screen.queryByText("Friday")).toBeNull();
    expect(screen.getByText("Pub Crawl")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("history.year.all"));
    expect(screen.getByText("Friday")).toBeTruthy();
  });

  it("shows all rounds again when the chosen year disappears", async () => {
    mockWall.data = [friday, pub];
    const view = await render(<LegendsScreen />);
    await fireEvent.press(screen.getByTestId("history.year.2025"));
    const older = entry({
      id: "w4",
      created_at: "2024-03-01T20:00:00",
      event: { name: "Older" },
    });
    mockWall = { ...mockWall, data: [friday, older] };
    await view.rerender(<LegendsScreen />);
    expect(screen.getByText("Friday")).toBeTruthy();
    expect(screen.getByText("Older")).toBeTruthy();
  });

  it("ignores a search once its field is hidden", async () => {
    mockWall.data = [friday, pub];
    const view = await render(<LegendsScreen />);
    await search("pub");
    mockWall = { ...mockWall, data: [friday] };
    await view.rerender(<LegendsScreen />);
    expect(screen.getByText("Friday")).toBeTruthy();
  });
});

describe("WallOfFame", () => {
  it("can be refreshed when empty", async () => {
    const onRefresh = jest.fn();
    await render(<WallOfFame entries={[]} onRefresh={onRefresh} />);
    expect(screen.getByText("No past rounds yet.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("list.refresh"));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("toasts a round and takes the toast back", async () => {
    (Haptics.impactAsync as jest.Mock).mockRejectedValueOnce(new Error("none"));
    const view = await render(<WallOfFame entries={[entry()]} />);
    await fireEvent.press(screen.getByText("3"));
    expect(mockToggle).toHaveBeenCalledWith({ wallId: "w1", isToasted: false });
    mockToasts = ["w1"];
    await view.rerender(<WallOfFame entries={[entry()]} />);
    await fireEvent.press(screen.getByText("3"));
    expect(mockToggle).toHaveBeenLastCalledWith({
      wallId: "w1",
      isToasted: true,
    });
  });

  it("handles old rows: flat event name and toast_count, or neither", async () => {
    await render(
      <WallOfFame
        entries={[
          entry({
            event: null,
            event_name: "Old",
            toasts: null,
            toast_count: 7,
          }),
          entry({ id: "w2", event: null, toasts: [] }),
          entry({ id: "w3", event: null, toasts: undefined }),
        ]}
      />,
    );
    expect(screen.getByText("Old")).toBeTruthy();
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.getAllByText("Round")).toHaveLength(2);
    expect(screen.getAllByText("0")).toHaveLength(2);
  });

  it("ignores presses while toggling and hides the button without profile", async () => {
    mockToggling = true;
    const view = await render(<WallOfFame entries={[entry()]} />);
    await fireEvent.press(screen.getByText("3"));
    expect(mockToggle).not.toHaveBeenCalled();
    mockUser = null;
    await view.rerender(<WallOfFame entries={[entry()]} />);
    expect(screen.queryByText("3")).toBeNull();
  });
});
