import { Alert, Platform, Share } from "react-native";
import { renderHook } from "@testing-library/react-native";
import { useShareLeaderboard } from "@/hooks/home/useShareLeaderboard";

const round = { name: "Night Out", drink_mode: "beer" };
const counts = [
  { name: "Alice", count: 2 },
  { name: "Bob", count: 1 },
];
const TEXT =
  "Night Out: ranking\n\n1. Alice: 2 beers\n2. Bob: 1 beer\n\nGet home safe!";

const alertSpy = jest.spyOn(Alert, "alert");
const shareSpy = jest.spyOn(Share, "share");

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy.mockImplementation(() => undefined);
  shareSpy.mockResolvedValue({ action: "sharedAction" } as any);
});

describe("useShareLeaderboard", () => {
  it("shares the ranking as text that needs neither the app nor a link", async () => {
    const { result } = await renderHook(() =>
      useShareLeaderboard(round, counts),
    );
    await result.current();
    expect(shareSpy).toHaveBeenCalledWith({ message: TEXT });
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("says so when the share sheet fails", async () => {
    shareSpy.mockRejectedValueOnce(new Error("busy"));
    const { result } = await renderHook(() =>
      useShareLeaderboard(round, counts),
    );
    await result.current();
    expect(alertSpy).toHaveBeenCalledWith(
      "Error",
      "Failed to share the ranking.",
    );
  });

  it("explains an empty ranking instead of sharing it", async () => {
    const { result } = await renderHook(() =>
      useShareLeaderboard({ ...round, drink_mode: "cocktails" }, []),
    );
    await result.current();
    expect(shareSpy).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(
      "No Ranking Yet",
      "Nobody has logged a cocktail in this round.",
    );
  });

  it("does nothing without a round", async () => {
    const { result } = await renderHook(() => useShareLeaderboard(null, []));
    await result.current();
    expect(shareSpy).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("copies the ranking on web and shows it when the clipboard is blocked", async () => {
    const originalOS = Platform.OS;
    const originalNavigator = Object.getOwnPropertyDescriptor(
      globalThis,
      "navigator",
    );
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    Object.defineProperty(globalThis, "navigator", {
      value: { clipboard: { writeText } },
      configurable: true,
    });
    try {
      const { result } = await renderHook(() =>
        useShareLeaderboard(round, counts),
      );
      await result.current();
      expect(writeText).toHaveBeenCalledWith(TEXT);
      expect(alertSpy).toHaveBeenLastCalledWith(
        "Ranking Copied",
        "The ranking is on your clipboard.",
      );
      writeText.mockRejectedValueOnce(new Error("blocked"));
      await result.current();
      expect(alertSpy).toHaveBeenLastCalledWith("Ranking", TEXT);
    } finally {
      Object.defineProperty(Platform, "OS", {
        value: originalOS,
        configurable: true,
      });
      if (originalNavigator)
        Object.defineProperty(globalThis, "navigator", originalNavigator);
    }
  });
});
