import React from "react";
import { Linking } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeRideCard } from "@/components/features/SafeRideCard";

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
});

describe("SafeRideCard (ADR 0004)", () => {
  it("is hidden when nothing was logged", async () => {
    await render(<SafeRideCard stats={stats(0, true)} roundHasBeers={false} />);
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
