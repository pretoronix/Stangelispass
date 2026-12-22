import React from "react";
import { Animated, Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { BeerLogToast } from "@/components/ui/BeerLogToast";
import { OptimisticItem } from "@/components/ui/OptimisticItem";
import { Button } from "@/components/ui/Button";
import { BeerLogItemExample } from "@/components/examples/BeerLogItemExample";
import * as Haptics from "expo-haptics";

let mockNetwork = { isOnline: true, isReconnecting: false };
const mockInsets = jest.fn();

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockInsets(),
}));
jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => mockNetwork,
}));

let finished = true;
const loop = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };

beforeEach(() => {
  jest.clearAllMocks();
  mockNetwork = { isOnline: true, isReconnecting: false };
  mockInsets.mockReturnValue({ top: 47 });
  finished = true;
  // Run animations to their end immediately.
  jest.spyOn(Animated, "timing").mockImplementation(
    () => ({ start: (cb?: any) => cb?.({ finished }), stop: jest.fn() }) as any,
  );
  jest.spyOn(Animated, "loop").mockReturnValue(loop as any);
});

describe("OfflineBanner", () => {
  const banner = () => screen.queryByText(/Offline - viewing cached data/);

  it("appears offline, confirms the reconnect and disappears", async () => {
    const view = await render(<OfflineBanner />);
    expect(screen.toJSON()).toBeNull();
    mockNetwork = { isOnline: false, isReconnecting: false };
    await view.rerender(<OfflineBanner />);
    expect(banner()).toBeTruthy();
    mockNetwork = { isOnline: true, isReconnecting: true };
    await view.rerender(<OfflineBanner />);
    expect(screen.getByText(/Back online/)).toBeTruthy();
    mockNetwork = { isOnline: true, isReconnecting: false };
    await view.rerender(<OfflineBanner />);
    expect(screen.toJSON()).toBeNull();
  });

  it("stays below the notch and slides fully out of view", async () => {
    mockNetwork.isOnline = false;
    const view = await render(<OfflineBanner />);
    expect(screen.root).toHaveStyle({ paddingTop: 47 + 16 });
    mockNetwork = { isOnline: true, isReconnecting: false };
    await view.rerender(<OfflineBanner />);
    expect(Animated.timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: -97 }),
    );
  });

  it("works outside a SafeAreaProvider", async () => {
    mockInsets.mockImplementation(() => {
      throw new Error("no provider");
    });
    mockNetwork.isOnline = false;
    await render(<OfflineBanner />);
    expect(banner()).toBeTruthy();
  });

  it("stays when the hide animation is interrupted", async () => {
    mockNetwork.isOnline = false;
    const view = await render(<OfflineBanner />);
    finished = false;
    mockNetwork = { isOnline: true, isReconnecting: false };
    await view.rerender(<OfflineBanner />);
    expect(banner()).toBeTruthy();
  });
});

describe("BeerLogToast", () => {
  it("unmounts only after it has faded out", async () => {
    const view = await render(
      <BeerLogToast visible message="Cheers" subtitle="+1" />,
    );
    expect(screen.getByText("+1")).toBeTruthy();
    finished = false;
    await view.rerender(<BeerLogToast visible={false} message="Cheers" />);
    expect(screen.getByText("Cheers")).toBeTruthy();
    finished = true;
    await view.rerender(<BeerLogToast visible message="Cheers" />);
    await view.rerender(<BeerLogToast visible={false} message="Cheers" />);
    expect(screen.queryByText("Cheers")).toBeNull();
  });
});

describe("OptimisticItem", () => {
  it("pulses while pending and stops once saved or unmounted", async () => {
    const view = await render(
      <OptimisticItem isOptimistic>
        <Text>beer</Text>
      </OptimisticItem>,
    );
    expect(loop.start).toHaveBeenCalledTimes(1);
    await view.rerender(
      <OptimisticItem>
        <Text>beer</Text>
      </OptimisticItem>,
    );
    expect(loop.stop).toHaveBeenCalled();
    loop.stop.mockClear();
    await view.unmount();
    expect(loop.stop).toHaveBeenCalledTimes(1);
  });

  it("does not animate saved items", async () => {
    await render(
      <OptimisticItem>
        <Text>beer</Text>
      </OptimisticItem>,
    );
    expect(loop.start).not.toHaveBeenCalled();
  });

  it.each([
    ["temp-1", { name: "Alice" }, "Alice", true],
    ["b1", null, "Unknown User", false],
  ])("BeerLogItemExample %s", async (id, user, name, saving) => {
    await render(
      <BeerLogItemExample
        beer={{ id, user_id: "u1", created_at: "2026-12-20T20:00:00Z", user }}
      />,
    );
    expect(screen.getByText(name)).toBeTruthy();
    expect(!!screen.queryByText("⏳ Saving...")).toBe(saving);
  });
});

describe("Button", () => {
  it("still fires when haptics are unavailable", async () => {
    (Haptics.impactAsync as jest.Mock).mockRejectedValueOnce(new Error("none"));
    const onPress = jest.fn();
    await render(<Button title="Go" onPress={onPress} />);
    await fireEvent.press(screen.getByText("Go"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("can opt out of haptics", async () => {
    await render(<Button title="Go" onPress={jest.fn()} haptic={false} />);
    await fireEvent.press(screen.getByText("Go"));
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  // Used for nearly every action in the app; VoiceOver reads them as text.
  it("is announced as a button", async () => {
    await render(<Button title="Go" onPress={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Go" })).toBeTruthy();
  });
});
