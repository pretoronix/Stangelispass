import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { DrinkCountsSection } from "@/components/settings/DrinkCountsSection";

let mockCounts: any;
let mockBeers: any;
let mockRemoval: any;
const mockRemove = jest.fn();

jest.mock("@/hooks/query", () => ({
  useBeerCounts: () => mockCounts,
  useBeersQuery: () => mockBeers,
  useRemoveBeer: () => ({ ...mockRemoval, mutateAsync: mockRemove }),
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const pressAlert = (label: string) =>
  act(async () =>
    (alertSpy.mock.calls.at(-1)?.[2] as any[])
      .find((b) => b.text === label)
      .onPress(),
  );

const count = (userId: string, name: string, n: number) => ({
  userId,
  name,
  count: n,
  isAdmin: false,
});
const beer = (id: string, userId: string, at: Date) => ({
  id,
  user_id: userId,
  created_at: at.toISOString(),
});
const NOW = new Date(2026, 11, 26, 23, 30);
const at = (day: number, hour: number, minute: number) =>
  new Date(2026, 11, day, hour, minute);

const renderSection = (
  over: Partial<React.ComponentProps<typeof DrinkCountsSection>> = {},
) =>
  render(
    <DrinkCountsSection
      eventId="e1"
      currentUserId="lena"
      canManageLogs
      {...over}
    />,
  );
const minus = (userId: string) =>
  screen.getByTestId(`settings.remove_drink.${userId}`);

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockRemove.mockResolvedValue(undefined);
  mockRemoval = { isPending: false, isPaused: false };
  mockCounts = {
    data: [
      count("tom", "Tom", 0),
      count("lena", "Lena", 1),
      count("jonas", "jonas", 2),
      count("anna", "Anna", 1),
    ],
    refetch: jest.fn(),
  };
  // Newest first, as the server sends them.
  mockBeers = {
    data: [
      beer("j2", "jonas", at(26, 23, 14)),
      beer("l1", "lena", at(26, 22, 5)),
      beer("j1", "jonas", at(26, 21, 0)),
      beer("a1", "anna", at(25, 20, 30)),
    ],
    refetch: jest.fn(),
  };
});
afterEach(() => jest.useRealTimers());

describe("DrinkCountsSection", () => {
  it("lists everyone with a drink by name for organizers", async () => {
    await renderSection();
    expect(
      screen
        .getAllByTestId(/^settings\.drink_count\./)
        .map((r) => r.props.testID),
    ).toEqual([
      "settings.drink_count.anna",
      "settings.drink_count.jonas",
      "settings.drink_count.lena",
    ]);
    expect(screen.getByText("2 beers")).toBeTruthy();
    expect(screen.getByText("Lena (You)")).toBeTruthy();
    expect(screen.queryByText("Tom")).toBeNull();
  });

  it("shows members only themselves", async () => {
    await renderSection({ canManageLogs: false });
    expect(screen.getAllByTestId(/^settings\.drink_count\./)).toHaveLength(1);
    expect(screen.getByText("Lena (You)")).toBeTruthy();
  });

  it("removes the last beer of a person after asking", async () => {
    await renderSection();
    await fireEvent.press(minus("jonas"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Remove Beer",
      "Remove jonas's last beer, 23:14?",
      expect.any(Array),
    );
    expect(mockRemove).not.toHaveBeenCalled();
    await pressAlert("Remove");
    expect(mockRemove.mock.calls).toEqual([["j2"]]);
  });

  it("speaks to you about your own beer and names the day of an older one", async () => {
    await renderSection();
    await fireEvent.press(minus("lena"));
    expect(alertSpy.mock.calls.at(-1)?.[1]).toBe(
      "Remove your last beer, 22:05?",
    );
    await fireEvent.press(minus("anna"));
    expect(alertSpy.mock.calls.at(-1)?.[1]).toBe(
      "Remove Anna's last beer, Fri 20:30?",
    );
  });

  it("uses the drink of the round", async () => {
    await renderSection({ drinkMode: "cocktails" });
    expect(screen.getByText("2 cocktails")).toBeTruthy();
    expect(minus("jonas").props.accessibilityLabel).toBe(
      "Remove jonas's last cocktail",
    );
    await fireEvent.press(minus("jonas"));
    expect(alertSpy.mock.calls.at(-1)?.slice(0, 2)).toEqual([
      "Remove Cocktail",
      "Remove jonas's last cocktail, 23:14?",
    ]);
  });

  it("says so when the drink was not removed", async () => {
    mockRemove.mockRejectedValue({ code: "42501" });
    await renderSection();
    await fireEvent.press(minus("jonas"));
    await pressAlert("Remove");
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Error",
      "Failed to remove beer.",
    );
  });

  it("never offers a drink that is still being saved", async () => {
    mockBeers.data = [
      beer("temp-1", "jonas", at(26, 23, 29)),
      ...mockBeers.data,
    ];
    await renderSection();
    await fireEvent.press(minus("jonas"));
    await pressAlert("Remove");
    expect(mockRemove).toHaveBeenCalledWith("j2");
  });

  it("waits while a removal is running, but not while it waits for a connection", async () => {
    mockRemoval = { isPending: true, isPaused: false };
    const view = await renderSection();
    await fireEvent.press(minus("jonas"));
    expect(alertSpy).not.toHaveBeenCalled();
    mockRemoval = { isPending: true, isPaused: true };
    await view.rerender(
      <DrinkCountsSection eventId="e1" currentUserId="lena" canManageLogs />,
    );
    await fireEvent.press(minus("jonas"));
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it("offers nothing to remove while the drink itself is not loaded", async () => {
    mockBeers.data = undefined;
    await renderSection();
    await fireEvent.press(minus("jonas"));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(minus("jonas").props.accessibilityState).toEqual({ disabled: true });
  });

  it("tells an empty round, loading and a failed load apart", async () => {
    mockCounts.data = [count("lena", "Lena", 0)];
    const view = await renderSection();
    expect(screen.getByText("No beers logged yet.")).toBeTruthy();

    const again = () =>
      view.rerender(
        <DrinkCountsSection eventId="e1" currentUserId="lena" canManageLogs />,
      );
    mockCounts = { data: undefined, isLoading: true, refetch: jest.fn() };
    await again();
    expect(screen.getByText("Loading…")).toBeTruthy();

    mockCounts = { data: undefined, isError: true, refetch: jest.fn() };
    await again();
    await fireEvent.press(screen.getByTestId("settings.drink_counts_retry"));
    expect(mockCounts.refetch).toHaveBeenCalledTimes(1);
    expect(mockBeers.refetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["failed to load", { isError: true }],
    ["wait for a connection", { isPaused: true }],
  ])("offers a retry when only the drinks themselves %s", async (_case, state) => {
    mockBeers = { data: undefined, ...state, refetch: jest.fn() };
    await renderSection();
    await fireEvent.press(screen.getByTestId("settings.drink_counts_retry"));
    expect(mockBeers.refetch).toHaveBeenCalledTimes(1);
  });

  it("keeps showing loaded counts when a later refresh fails", async () => {
    mockCounts.isError = true;
    mockBeers.isError = true;
    await renderSection();
    expect(screen.getByText("2 beers")).toBeTruthy();
    expect(screen.queryByTestId("settings.drink_counts_retry")).toBeNull();
  });
});
