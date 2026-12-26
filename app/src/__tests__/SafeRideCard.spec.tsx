import React from "react";
import { Alert, Linking } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeRideCard } from "@/components/features/SafeRideCard";
import { setMemberSafeHome } from "@/services/groupSafety";

jest.mock("@/services/groupSafety", () => ({
  ...jest.requireActual("@/services/groupSafety"),
  setMemberSafeHome: jest.fn(),
}));

const mockSetSafeHome = setMemberSafeHome as jest.Mock;
const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const canOpen = jest.spyOn(Linking, "canOpenURL");
const open = jest.spyOn(Linking, "openURL");
const stats = (bac: number, canDrive = false) => ({
  bac,
  canDrive,
  clearInHours: 2,
});
const GOOGLE_TAXI = "https://www.google.com/maps/search/Taxi";
const APPLE_TAXI = "https://maps.apple.com/?q=Taxi";

beforeEach(() => {
  jest.clearAllMocks();
  canOpen.mockResolvedValue(true);
  open.mockResolvedValue(true as any);
  mockSetSafeHome.mockResolvedValue({
    success: true,
    safeHomeAt: "2026-12-25T23:55:00Z",
  });
});

describe("SafeRideCard (ADR 0004)", () => {
  it("is hidden when nothing was logged", async () => {
    await render(<SafeRideCard stats={stats(0, true)} roundHasBeers={false} />);
    expect(screen.toJSON()).toBeNull();
  });

  it("stays hidden in local mode when nothing was logged", async () => {
    await render(
      <SafeRideCard
        stats={stats(0, true)}
        roundHasBeers={false}
        eventId="local"
        currentUserId="u1"
      />,
    );
    expect(screen.toJSON()).toBeNull();
  });

  it("stays visible at 0 without a value or a time (ADR 0012)", async () => {
    await render(<SafeRideCard stats={stats(0, true)} roundHasBeers />);
    expect(screen.getByText("Get Home Safely")).toBeTruthy();
    expect(screen.getByText("No estimate")).toBeTruthy();
    expect(screen.queryByText(/0‰/)).toBeNull();
    expect(screen.getByText("Never drive after drinking.")).toBeTruthy();
    expect(screen.getByText("Find a Taxi")).toBeTruthy();
  });

  it("is shown for a value from an earlier round", async () => {
    await render(<SafeRideCard stats={stats(0.3)} roundHasBeers={false} />);
    expect(screen.getByText("0.3‰")).toBeTruthy();
  });

  it("talks about drinks, not beers", async () => {
    await render(<SafeRideCard stats={stats(0.3)} roundHasBeers />);
    expect(screen.getByText(/based on the drinks you logged/)).toBeTruthy();
    expect(screen.queryByText(/beers/)).toBeNull();
  });

  it("shows the hours up to 5‰", async () => {
    await render(<SafeRideCard stats={stats(5)} roundHasBeers />);
    expect(screen.getByText("5‰")).toBeTruthy();
    expect(screen.getByText("2h")).toBeTruthy();
    expect(screen.getByText("Until 0‰")).toBeTruthy();
  });

  it("caps absurd values and hides the hours", async () => {
    await render(
      <SafeRideCard
        stats={{ bac: 183.45, canDrive: false, clearInHours: 1223.1 }}
        roundHasBeers
      />,
    );
    expect(screen.getByText("> 5‰")).toBeTruthy();
    expect(screen.queryByText(/183|1223|Until 0/)).toBeNull();
    expect(screen.getByText("Never drive after drinking.")).toBeTruthy();
  });

  it.each([true, false])(
    "never claims fitness to drive (canDrive=%s)",
    async (canDrive) => {
      await render(<SafeRideCard stats={stats(0.3, canDrive)} roundHasBeers />);
      expect(screen.getByText("Never drive after drinking.")).toBeTruthy();
      expect(
        screen.getByText(/no indication that you are fit\s+to drive/),
      ).toBeTruthy();
      expect(screen.queryByText(/safe to drive|you can drive|ok to/i)).toBeNull();
    },
  );

  it.each([
    [true, "uber://?action=setPickup&pickup=my_location"],
    [false, "https://m.uber.com"],
  ])("opens Uber (app installed: %s)", async (installed, url) => {
    canOpen.mockResolvedValue(installed);
    await render(<SafeRideCard stats={stats(0.8)} roundHasBeers />);
    await fireEvent.press(screen.getByText("Order Uber"));
    expect(open).toHaveBeenCalledWith(url);
  });

  it.each([
    [true, APPLE_TAXI],
    [false, GOOGLE_TAXI],
  ])("searches a taxi (Maps available: %s)", async (supported, url) => {
    canOpen.mockResolvedValue(supported);
    await render(<SafeRideCard stats={stats(0.8)} roundHasBeers />);
    await fireEvent.press(screen.getByText("Find a Taxi"));
    expect(open).toHaveBeenCalledWith(url);
  });

  it("falls back to web maps when opening fails, even twice", async () => {
    open.mockRejectedValue(new Error("nope"));
    await render(<SafeRideCard stats={stats(0.8)} roundHasBeers />);
    await fireEvent.press(screen.getByText("Find a Taxi"));
    await new Promise((r) => setImmediate(r));
    expect(open.mock.calls.map((c) => c[0])).toEqual([APPLE_TAXI, GOOGLE_TAXI]);
  });

  // iOS rejects canOpenURL for schemes missing in LSApplicationQueriesSchemes.
  it("falls back to m.uber.com when canOpenURL rejects", async () => {
    const swallow = jest.fn();
    // Emulates the native rejection without an unhandled promise.
    canOpen.mockReturnValue({
      then: (_ok: unknown, bad?: (e: Error) => void) => {
        (bad ?? swallow)(new Error("Add uber to LSApplicationQueriesSchemes"));
        return { catch: (cb: (e: Error) => void) => cb(new Error("x")) };
      },
    } as any);
    await render(<SafeRideCard stats={stats(0.8)} roundHasBeers />);
    await fireEvent.press(screen.getByText("Order Uber"));
    expect(open).toHaveBeenCalledWith("https://m.uber.com");
  });
});

describe("SafeRideCard: Home Safe Check-in", () => {
  const members = [
    { userId: "u1", name: "Anna", safeHomeAt: null },
    { userId: "u2", name: "Lukas", safeHomeAt: "2026-12-25T23:30:00Z" },
    { userId: "u3", name: "Mina", safeHomeAt: null },
  ];

  it("renders without BAC block when BAC is 0 and no beers logged in an active online round", async () => {
    await render(
      <SafeRideCard
        stats={stats(0, true)}
        roundHasBeers={false}
        eventId="e1"
        currentUserId="u1"
        members={members}
        accentColor="#F2A7B5"
      />,
    );
    expect(screen.getByText("Get Home Safely")).toBeTruthy();
    expect(screen.queryByText("Est. BAC")).toBeNull();
    expect(screen.getByText("Order Uber")).toBeTruthy();
    expect(screen.getByText("Find a Taxi")).toBeTruthy();
    expect(screen.getByTestId("safe_ride.home_safe_button")).toBeTruthy();
    expect(screen.getByText("I'm Home Safe")).toBeTruthy();
    expect(screen.getByTestId("safe_ride.crew_status")).toBeTruthy();
    expect(screen.getByText("Home safe: 1/3")).toBeTruthy();
    expect(screen.getByText("✓ Lukas")).toBeTruthy();
  });

  it("toggles I'm Home Safe on and then undoes it", async () => {
    const onSafeHomeUpdated = jest.fn();
    await render(
      <SafeRideCard
        stats={stats(0.4, false)}
        roundHasBeers
        eventId="e1"
        currentUserId="u1"
        members={members}
        onSafeHomeUpdated={onSafeHomeUpdated}
      />,
    );

    // ADR 0004 warning & disclaimer remain intact alongside check-in
    expect(screen.getByText("Never drive after drinking.")).toBeTruthy();
    expect(
      screen.getByText(/no indication that you are fit\s+to drive/),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId("safe_ride.home_safe_button"));
    expect(mockSetSafeHome).toHaveBeenCalledWith({
      eventId: "e1",
      userId: "u1",
      isSafeHome: true,
    });
    expect(screen.getByText("Home Safe ✓ (Tap to undo)")).toBeTruthy();
    expect(screen.getByText("Home safe: 2/3")).toBeTruthy();
    expect(screen.getByText("✓ Anna")).toBeTruthy();
    expect(onSafeHomeUpdated).toHaveBeenCalledTimes(1);

    mockSetSafeHome.mockResolvedValueOnce({ success: true, safeHomeAt: null });
    await fireEvent.press(screen.getByTestId("safe_ride.home_safe_button"));
    expect(mockSetSafeHome).toHaveBeenLastCalledWith({
      eventId: "e1",
      userId: "u1",
      isSafeHome: false,
    });
    expect(screen.getByText("I'm Home Safe")).toBeTruthy();
    expect(screen.getByText("Home safe: 1/3")).toBeTruthy();
    expect(onSafeHomeUpdated).toHaveBeenCalledTimes(2);
  });

  it("reverts optimistic state and shows an Alert when check-in fails", async () => {
    mockSetSafeHome.mockResolvedValueOnce({
      success: false,
      error: "Server offline",
    });
    const onSafeHomeUpdated = jest.fn();
    await render(
      <SafeRideCard
        stats={stats(0, true)}
        roundHasBeers={false}
        eventId="e1"
        currentUserId="u1"
        members={members}
        onSafeHomeUpdated={onSafeHomeUpdated}
      />,
    );

    await fireEvent.press(screen.getByTestId("safe_ride.home_safe_button"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Could not update check-in",
      "Server offline",
    );
    expect(screen.getByText("I'm Home Safe")).toBeTruthy();
    expect(onSafeHomeUpdated).not.toHaveBeenCalled();

    mockSetSafeHome.mockResolvedValueOnce({ success: false });
    await fireEvent.press(screen.getByTestId("safe_ride.home_safe_button"));
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Could not update check-in",
      "Please try again.",
    );
  });

  it("hides crew status when members list is empty and syncs when server confirms", async () => {
    const view = await render(
      <SafeRideCard
        stats={stats(0, true)}
        roundHasBeers={false}
        eventId="e1"
        currentUserId="u1"
        members={[]}
      />,
    );
    expect(screen.queryByTestId("safe_ride.crew_status")).toBeNull();
    await fireEvent.press(screen.getByTestId("safe_ride.home_safe_button"));
    expect(screen.getByText("Home Safe ✓ (Tap to undo)")).toBeTruthy();

    await view.rerender(
      <SafeRideCard
        stats={stats(0, true)}
        roundHasBeers={false}
        eventId="e1"
        currentUserId="u1"
        members={[
          { userId: "u1", name: "Anna", safeHomeAt: "2026-12-25T23:55:00Z" },
        ]}
      />,
    );
    expect(screen.getByText("Home safe: 1/1")).toBeTruthy();
    expect(screen.getByText("✓ Anna")).toBeTruthy();
  });

  it("ignores haptics failures on check-in", async () => {
    const Haptics = require("expo-haptics");
    Haptics.notificationAsync.mockRejectedValueOnce(new Error("no haptics"));
    const onSafeHomeUpdated = jest.fn();

    await render(
      <SafeRideCard
        stats={stats(0, true)}
        roundHasBeers={false}
        eventId="e1"
        currentUserId="u1"
        members={members}
        onSafeHomeUpdated={onSafeHomeUpdated}
      />,
    );
    await fireEvent.press(screen.getByTestId("safe_ride.home_safe_button"));
    expect(onSafeHomeUpdated).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();
  });
});
