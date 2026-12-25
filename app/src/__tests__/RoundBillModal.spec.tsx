import React from "react";
import { Alert, Platform, Share } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { RoundBillModal } from "@/components/features/RoundBillModal";
import { reportError } from "@/utils/logger";

const mockAsyncStorage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;

const baseCounts = [
  { userId: "u-sarah", name: "Sarah", count: 2 },
  { userId: "u-bob", name: "Bob", count: 1 },
  { userId: "u-alice", name: "Alice", count: 1 },
];

describe("RoundBillModal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAsyncStorage.getItem.mockResolvedValue(null);
    mockAsyncStorage.setItem.mockResolvedValue();
  });

  it("renders live alphabetical split preview and hides VIP toggle when no VIP is set", async () => {
    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-1"
        eventName="Friday Night"
        pricePerBeer={5}
        counts={baseCounts}
      />,
    );

    expect(screen.getByText("Round Bill")).toBeTruthy();
    expect(screen.queryByTestId("round_bill.vip_free_toggle")).toBeNull();
    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
    expect(screen.getByText("Sarah")).toBeTruthy();
    expect(screen.getByText("Total: 20.00 CHF")).toBeTruthy();
  });

  it("toggles VIP pays nothing, updates live totals, and persists to AsyncStorage", async () => {
    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-vip"
        eventName="Sarah's JGA"
        pricePerBeer={10}
        drinkUnit="drinks"
        counts={baseCounts}
        vipUserId="u-sarah"
        vipName="Sarah"
        vipTitle="Bride"
        accentColor="#F2A7B5"
      />,
    );

    expect(screen.getByText("VIP pays nothing")).toBeTruthy();
    expect(
      screen.getByText("Split Bride Sarah's share across the crew"),
    ).toBeTruthy();
    expect(screen.getByText("Total: 40.00 CHF")).toBeTruthy();

    const toggle = screen.getByTestId("round_bill.vip_free_toggle");
    await fireEvent(toggle, "valueChange", true);

    expect(screen.getByText("0.00 CHF · VIP")).toBeTruthy();
    expect(screen.getAllByText("20.00 CHF")).toHaveLength(2);
    expect(screen.getByText("Total: 40.00 CHF")).toBeTruthy();
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(
      "@stangelispass:round_bill:evt-vip",
      JSON.stringify({ vipDrinksFree: true, extras: [] }),
    );
  });

  it("adds preset and custom extras, updates split live, and removes extras", async () => {
    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-extras"
        eventName="Weekend"
        pricePerBeer={10}
        counts={[
          { userId: "u-1", name: "Alice", count: 1 },
          { userId: "u-2", name: "Bob", count: 1 },
        ]}
      />,
    );

    // Tap preset chip "Taxi"
    await fireEvent.press(screen.getByTestId("round_bill.preset.Taxi"));
    expect(screen.getByTestId("round_bill.extra_label").props.value).toBe(
      "Taxi",
    );

    // Enter amount with comma decimal separator
    await fireEvent.changeText(
      screen.getByTestId("round_bill.extra_amount"),
      "40,50",
    );
    await fireEvent.press(screen.getByTestId("round_bill.add_extra"));

    expect(screen.getByText("Taxi")).toBeTruthy();
    expect(screen.getByText("40.50 CHF")).toBeTruthy();
    expect(screen.getByText("Total: 60.50 CHF")).toBeTruthy();
    // Alice & Bob each pay 10.00 + 20.25 = 30.25 CHF
    expect(screen.getAllByText("30.25 CHF")).toHaveLength(2);

    // Add a custom expense
    await fireEvent.changeText(
      screen.getByTestId("round_bill.extra_label"),
      "Karaoke Room",
    );
    await fireEvent.changeText(
      screen.getByTestId("round_bill.extra_amount"),
      "20",
    );
    await fireEvent.press(screen.getByTestId("round_bill.add_extra"));
    expect(screen.getByText("Karaoke Room")).toBeTruthy();
    expect(screen.getByText("Total: 80.50 CHF")).toBeTruthy();

    // Remove the first extra
    const persisted = JSON.parse(
      mockAsyncStorage.setItem.mock.calls.at(-1)?.[1] ?? "{}",
    );
    const taxiId = persisted.extras[0].id as string;
    await fireEvent.press(
      screen.getByTestId(`round_bill.remove_extra.${taxiId}`),
    );

    expect(screen.queryByText("Taxi")).toBeNull();
    expect(screen.getByText("Total: 40.00 CHF")).toBeTruthy();
  });

  it("shows inline validation errors for missing label or invalid amount without using Alert", async () => {
    const alertSpy = jest.spyOn(Alert, "alert");
    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-val"
        eventName="Test"
        counts={baseCounts}
      />,
    );

    await fireEvent.press(screen.getByTestId("round_bill.add_extra"));
    expect(screen.getByTestId("round_bill.form_error")).toBeTruthy();
    expect(screen.getByText("Please enter an expense label.")).toBeTruthy();
    expect(alertSpy).not.toHaveBeenCalled();

    await fireEvent.changeText(
      screen.getByTestId("round_bill.extra_label"),
      "Boat",
    );
    await fireEvent.changeText(
      screen.getByTestId("round_bill.extra_amount"),
      "0",
    );
    await fireEvent.press(screen.getByTestId("round_bill.add_extra"));
    expect(
      screen.getByText("Enter a valid amount between 0.01 and 10,000 CHF."),
    ).toBeTruthy();

    await fireEvent.changeText(
      screen.getByTestId("round_bill.extra_amount"),
      "15000",
    );
    await fireEvent.press(screen.getByTestId("round_bill.add_extra"));
    expect(
      screen.getByText("Enter a valid amount between 0.01 and 10,000 CHF."),
    ).toBeTruthy();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("renders empty state and disables share when nothing is logged and no extras exist", async () => {
    const shareSpy = jest.spyOn(Share, "share");
    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-empty"
        eventName="Empty Round"
        counts={[{ name: "Alice", count: 0 }]}
      />,
    );

    expect(screen.getByText("No drinks or extra expenses yet.")).toBeTruthy();
    const shareBtn = screen.getByTestId("round_bill.share");
    expect(shareBtn.props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(shareBtn);
    expect(shareSpy).not.toHaveBeenCalled();
  });

  it("hydrates persisted VIP-free state and extras from AsyncStorage", async () => {
    mockAsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify({
        vipDrinksFree: true,
        extras: [{ id: "e-saved", label: "Brunch", amount: 60 }],
      }),
    );

    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-hydrated"
        eventName="JGA"
        pricePerBeer={10}
        counts={baseCounts}
        vipUserId="u-sarah"
        vipName="Sarah"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Brunch")).toBeTruthy();
    });
    expect(screen.getByText("0.00 CHF · VIP")).toBeTruthy();
    expect(screen.getByText("Total: 100.00 CHF")).toBeTruthy();
  });

  it("handles corrupt AsyncStorage JSON gracefully", async () => {
    mockAsyncStorage.getItem.mockResolvedValueOnce("{not-valid-json");

    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-corrupt"
        eventName="Round"
        pricePerBeer={5}
        counts={baseCounts}
      />,
    );

    await waitFor(() => {
      expect(mockAsyncStorage.getItem).toHaveBeenCalledWith(
        "@stangelispass:round_bill:evt-corrupt",
      );
    });
    expect(screen.getByText("Total: 20.00 CHF")).toBeTruthy();
  });

  it("shows a helpful hint when VIP-free is enabled but VIP is the sole participant", async () => {
    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-solo"
        eventName="Solo"
        pricePerBeer={5}
        counts={[{ userId: "u-sarah", name: "Sarah", count: 2 }]}
        vipUserId="u-sarah"
      />,
    );

    await fireEvent(
      screen.getByTestId("round_bill.vip_free_toggle"),
      "valueChange",
      true,
    );
    expect(
      screen.getByText(
        "Add at least one more crew member to split the VIP's share.",
      ),
    ).toBeTruthy();
  });

  it("shares formatted round bill via native Share without drink counts", async () => {
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction" } as any);

    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-share"
        eventName="Sarah's JGA"
        pricePerBeer={10}
        drinkUnit="drinks"
        counts={baseCounts}
        vipUserId="u-sarah"
        vipName="Sarah"
      />,
    );

    await fireEvent(
      screen.getByTestId("round_bill.vip_free_toggle"),
      "valueChange",
      true,
    );
    await fireEvent.press(screen.getByTestId("round_bill.share"));

    expect(shareSpy).toHaveBeenCalledTimes(1);
    const message = (shareSpy.mock.calls[0]?.[0] as any)?.message as string;
    expect(message).toContain("Sarah's JGA: round bill");
    expect(message).toContain(
      "VIP pays nothing: Sarah's share is split across the crew.",
    );
    expect(message).toContain("Sarah: 0.00 CHF (VIP — on the crew!)");
    expect(message).toContain("Total: 40.00 CHF");
    // Guideline 1.4.3: no individual drink counts
    expect(message).not.toMatch(/\b(1|2)\s*(drink|drinks|beer|beers)\b/i);
  });

  it("reports error and alerts when Share.share rejects", async () => {
    jest
      .spyOn(Share, "share")
      .mockRejectedValueOnce(new Error("share cancelled"));
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());

    const screen = await render(
      <RoundBillModal
        visible
        onClose={jest.fn()}
        eventId="evt-err"
        eventName="Night Out"
        counts={baseCounts}
      />,
    );

    await fireEvent.press(screen.getByTestId("round_bill.share"));

    await waitFor(() => {
      expect(reportError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          scope: "RoundBillModal",
          action: "share_round_bill",
          eventId: "evt-err",
        }),
      );
    });
    expect(alertSpy).toHaveBeenCalledWith(
      "Could not share",
      "Unable to share the round bill. Please try again.",
    );
  });

  it("copies to clipboard on web and falls back to Alert when clipboard is unavailable", async () => {
    const originalOS = Platform.OS;
    const originalClipboard = (globalThis as any).navigator?.clipboard;
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(jest.fn());
    const writeText = jest.fn().mockResolvedValue(undefined);

    Object.defineProperty(Platform, "OS", {
      value: "web",
      configurable: true,
    });
    Object.defineProperty(globalThis, "navigator", {
      value: { clipboard: { writeText } },
      configurable: true,
    });

    try {
      const screen = await render(
        <RoundBillModal
          visible
          onClose={jest.fn()}
          eventId="evt-web"
          eventName="Web Round"
          pricePerBeer={5}
          counts={baseCounts}
        />,
      );

      await fireEvent.press(screen.getByTestId("round_bill.share"));
      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith(
          expect.stringContaining("Web Round: round bill"),
        );
      });
      expect(screen.getByText("Copied!")).toBeTruthy();

      // Fallback when navigator.clipboard is missing
      Object.defineProperty(globalThis, "navigator", {
        value: {},
        configurable: true,
      });
      await fireEvent.press(screen.getByTestId("round_bill.share"));
      await waitFor(() => {
        expect(alertSpy).toHaveBeenCalledWith(
          "Round Bill",
          expect.stringContaining("Web Round: round bill"),
        );
      });
    } finally {
      Object.defineProperty(Platform, "OS", {
        value: originalOS,
        configurable: true,
      });
      Object.defineProperty(globalThis, "navigator", {
        value: originalClipboard ? { clipboard: originalClipboard } : undefined,
        configurable: true,
      });
    }
  });

  it("calls onClose when the close button is pressed", async () => {
    const onClose = jest.fn();
    const screen = await render(
      <RoundBillModal
        visible
        onClose={onClose}
        eventId="evt-close"
        eventName="Close Test"
        counts={baseCounts}
      />,
    );

    await fireEvent.press(screen.getByTestId("round_bill.close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
