import React from "react";
import { Dimensions } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import * as Reanimated from "react-native-reanimated";
import { PourAnimation } from "@/components/animations/PourAnimation";
import { SimplePourFeedback } from "@/components/animations/SimplePourFeedback";

const mockLottie = jest.fn();
const mockHasHaptics = jest.fn();
let mockSimulator = false;

jest.mock("lottie-react-native", () => ({
  __esModule: true,
  default: (props: any) => {
    mockLottie(props);
    return null;
  },
}));
jest.mock("expo-blur", () => ({
  BlurView: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/utils/deviceInfo", () => ({
  hasNativeHaptics: () => mockHasHaptics(),
  isSimulator: () => mockSimulator,
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockSimulator = false;
  mockHasHaptics.mockResolvedValue(true);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("PourAnimation", () => {
  it("adapts to rotation and stops listening on unmount", async () => {
    const remove = jest.fn();
    const listen = jest
      .spyOn(Dimensions, "addEventListener")
      .mockReturnValue({ remove } as any);
    const view = await render(<PourAnimation visible onComplete={jest.fn()} />);
    const onChange = listen.mock.calls[0]![1] as any;
    await act(async () => onChange({ window: { width: 1000, height: 500 } }));
    expect(mockLottie.mock.calls.at(-1)[0].style[1]).toEqual({
      width: 800,
      height: 300,
    });
    await view.unmount();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("completes even if the device has no haptics", async () => {
    (Haptics.impactAsync as jest.Mock).mockRejectedValue(new Error("none"));
    (Haptics.notificationAsync as jest.Mock).mockRejectedValue(
      new Error("none"),
    );
    const onComplete = jest.fn();
    await render(<PourAnimation visible onComplete={onComplete} />);
    await act(async () => jest.advanceTimersByTime(3200));
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(11);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalled();
    (Haptics.impactAsync as jest.Mock).mockResolvedValue(undefined);
    (Haptics.notificationAsync as jest.Mock).mockResolvedValue(undefined);
  });
});

describe("SimplePourFeedback", () => {
  it("finishes quickly without fading on simulators", async () => {
    mockSimulator = true;
    const onComplete = jest.fn();
    await render(<SimplePourFeedback visible onComplete={onComplete} />);
    await act(async () => jest.advanceTimersByTime(299));
    expect(onComplete).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  // The haptics lookup is skipped when NODE_ENV is "test".
  describe("outside the test environment", () => {
    const env = process.env as Record<string, string | undefined>;
    const original = env.NODE_ENV;
    beforeEach(() => {
      env.NODE_ENV = "development";
    });
    afterEach(() => {
      env.NODE_ENV = original;
    });

    it("gives haptic feedback on capable devices, ignoring failures", async () => {
      (Haptics.notificationAsync as jest.Mock).mockRejectedValueOnce(
        new Error("none"),
      );
      await render(<SimplePourFeedback visible onComplete={jest.fn()} />);
      expect(Haptics.notificationAsync).toHaveBeenCalledWith("success");
      expect(screen.getByText("Beer Logged!")).toBeTruthy();
    });

    it("stays silent on devices without haptics or after unmount", async () => {
      mockHasHaptics.mockResolvedValue(false);
      await render(<SimplePourFeedback visible onComplete={jest.fn()} />);
      let answer: (v: boolean) => void = () => {};
      mockHasHaptics.mockReturnValue(new Promise((r) => (answer = r)));
      const view = await render(
        <SimplePourFeedback visible onComplete={jest.fn()} />,
      );
      await view.unmount();
      await act(async () => answer(true));
      expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    });
  });

  // withTiming callbacks run on the UI thread, so onComplete needs runOnJS. The
  // Reanimated mock runs everything on JS, so only the hop can be asserted here.
  it("hands onComplete back to the JS thread with runOnJS", async () => {
    const hop = jest.spyOn(Reanimated, "runOnJS");
    const onComplete = jest.fn();
    await render(<SimplePourFeedback visible onComplete={onComplete} />);
    await act(async () => jest.advanceTimersByTime(1600));
    expect(onComplete).toHaveBeenCalled();
    expect(hop).toHaveBeenCalledWith(onComplete);
  });
});
