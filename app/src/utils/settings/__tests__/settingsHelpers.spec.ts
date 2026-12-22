import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import {
  capitalizeFirst,
  formatCacheSizeKB,
  getSubscriptionTierDisplay,
  playHapticError,
  playHapticImpact,
  playHapticSelection,
  playHapticSuccess,
} from "@/utils/settings/settingsHelpers";

const setOS = (os: string) =>
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });

describe("settings haptics", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setOS("ios");
  });
  afterAll(() => setOS("ios"));

  it.each([
    ["selection", playHapticSelection, Haptics.selectionAsync, []],
    ["success", playHapticSuccess, Haptics.notificationAsync, ["success"]],
    ["error", playHapticError, Haptics.notificationAsync, ["error"]],
    ["impact", playHapticImpact, Haptics.impactAsync, [Haptics.ImpactFeedbackStyle.Medium]],
  ] as [string, () => void, unknown, unknown[]][])(
    "%s fires on iOS only and tolerates missing hardware",
    async (_name, play, native, args) => {
      const mock = native as jest.Mock;
      mock.mockRejectedValueOnce(new Error("no haptics engine"));
      expect(() => play()).not.toThrow();
      await Promise.resolve();
      expect(mock.mock.calls).toEqual([args]);
      setOS("android");
      play();
      expect(mock).toHaveBeenCalledTimes(1);
    },
  );
});

describe("settings labels", () => {
  it("formats cache size, tier and names", () => {
    expect(formatCacheSizeKB(1.005)).toBe("1.00");
    expect(formatCacheSizeKB(12)).toBe("12.00");
    expect(getSubscriptionTierDisplay("lifetime")).toBe("Supporter (Lifetime)");
    expect(getSubscriptionTierDisplay("craft")).toBe("Craft (Premium)");
    expect(getSubscriptionTierDisplay(undefined)).toBe("Pilsner (Free)");
    expect(capitalizeFirst("neutral")).toBe("Neutral");
    expect(capitalizeFirst("")).toBe("");
  });
});
