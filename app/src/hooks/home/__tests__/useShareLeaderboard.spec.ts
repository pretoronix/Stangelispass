import { Alert, Platform, Share } from "react-native";
import { renderHook } from "@testing-library/react-native";
import { useShareLeaderboard } from "@/hooks/home/useShareLeaderboard";

jest.mock("@/utils/links", () => ({
  getLeaderboardLinks: (id: string) => ({
    nativeUrl: `app://leaderboard/${id}`,
    webUrl: `https://web.test/leaderboard/${id}`,
  }),
}));

const alertSpy = jest.spyOn(Alert, "alert");

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy.mockImplementation(() => undefined);
});

describe("useShareLeaderboard", () => {
  it("shares one link to the leaderboard of the given round", async () => {
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction" } as any);
    const { result } = await renderHook(() => useShareLeaderboard("e1"));
    await result.current();
    // One link: with `url` as well, the message contains two.
    expect(share).toHaveBeenCalledWith({
      message: "https://web.test/leaderboard/e1",
    });
    share.mockRejectedValueOnce(new Error("busy"));
    await result.current();
    expect(alertSpy).toHaveBeenCalledWith(
      "Error",
      "Failed to share leaderboard link.",
    );

    const none = await renderHook(() => useShareLeaderboard(undefined));
    await none.result.current();
    expect(share).toHaveBeenCalledTimes(2);
    share.mockRestore();
  });

  it("copies the link on web and shows it when the clipboard is blocked", async () => {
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
      const { result } = await renderHook(() => useShareLeaderboard("e1"));
      await result.current();
      expect(writeText).toHaveBeenCalledWith("https://web.test/leaderboard/e1");
      expect(alertSpy).toHaveBeenLastCalledWith(
        "Link Copied",
        expect.any(String),
      );
      writeText.mockRejectedValueOnce(new Error("blocked"));
      await result.current();
      expect(alertSpy).toHaveBeenLastCalledWith(
        "Leaderboard Link",
        "https://web.test/leaderboard/e1",
      );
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
