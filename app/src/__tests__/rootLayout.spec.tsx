import React from "react";
import { render, screen, waitFor } from "@testing-library/react-native";
import * as SplashScreen from "expo-splash-screen";
import RootLayout from "@/app/_layout";
import { logInfo, reportError } from "@/utils/logger";

let mockFonts: [boolean, Error | null] = [true, null];
let mockAgeConfirmed = true;
let mockApp: any;
const mockScreens: any[] = [];
const mockPrefetch = jest.fn();
const mockObserver = jest.fn();
const mockLiveUpdates = jest.fn();

jest.mock("expo-router", () => {
  const { Text } = jest.requireActual("react-native");
  function Tabs({ children }: any) {
    return (
      <>
        <Text>tabs</Text>
        {children}
      </>
    );
  }
  Tabs.Screen = function MockScreen(props: any) {
    mockScreens.push(props);
    return props.options.tabBarIcon?.({ color: "gold", size: 24 }) ?? null;
  };
  return { Tabs };
});
jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(),
  hideAsync: jest.fn(),
}));
const mockUseFonts = jest.fn((_fonts: Record<string, unknown>) => mockFonts);
jest.mock("@expo-google-fonts/inter", () => ({
  useFonts: (fonts: Record<string, unknown>) => mockUseFonts(fonts),
}));
jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  const Icon = ({ name, color, size }: any) => (
    <Text>{`${name}|${color}|${size}`}</Text>
  );
  return {
    Ionicons: Object.assign(Icon, { font: { ionicons: 1 } }),
    MaterialCommunityIcons: { font: { "material-community": 2 } },
  };
});
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/providers/AppProvider", () => ({
  AppProvider: ({ children }: any) => <>{children}</>,
  useApp: () => mockApp,
}));
jest.mock("@/providers/QueryProvider", () => ({
  QueryProvider: ({ children }: any) => <>{children}</>,
  queryClient: { id: "client" },
}));
jest.mock("@/components/AgeGate", () => ({
  AgeGate: ({ children }: any) => (mockAgeConfirmed ? <>{children}</> : null),
}));
jest.mock("@/components/ui/OfflineBanner", () => ({
  OfflineBanner: () => null,
}));
jest.mock("@/components/ui/ProstBanner", () => ({
  ProstBanner: () => null,
}));
jest.mock("@/providers/ProstProvider", () => ({
  ProstProvider: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/hooks/useNotificationHandler", () => ({
  useNotificationHandler: jest.fn(),
}));
jest.mock("@/hooks/iap/useIapTransactionObserver", () => ({
  useIapTransactionObserver: (...args: any[]) => mockObserver(...args),
}));
jest.mock("@/hooks/useRoundLiveUpdates", () => ({
  useRoundLiveUpdates: (id: unknown) => mockLiveUpdates(id),
}));
jest.mock("@/hooks/prefetchEventQueries", () => ({
  prefetchEventQueries: (...args: any[]) => mockPrefetch(...args),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockScreens.length = 0;
  mockFonts = [true, null];
  mockAgeConfirmed = true;
  mockPrefetch.mockResolvedValue(undefined);
  mockApp = {
    activeEvent: null,
    currentUser: { id: "u1" },
    refreshUsers: jest.fn(),
  };
});

describe("RootLayout", () => {
  it("keeps the splash screen until fonts are loaded", async () => {
    mockFonts = [false, null];
    const view = await render(<RootLayout />);
    expect(screen.toJSON()).toBeNull();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    mockFonts = [true, null];
    await view.rerender(<RootLayout />);
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByText("tabs")).toBeTruthy();
  });

  it("renders no screen behind an unanswered age gate (ADR 0003)", async () => {
    mockAgeConfirmed = false;
    await render(<RootLayout />);
    expect(screen.queryByText("tabs")).toBeNull();
    expect(mockScreens).toHaveLength(0);
  });

  it("gives every visible tab an icon using the tab bar's color and size", async () => {
    await render(<RootLayout />);
    for (const icon of ["home", "beer", "time", "albums", "settings"]) {
      expect(screen.getByText(`${icon}|gold|24`)).toBeTruthy();
    }
  });

  it("watches StoreKit transactions for the active profile", async () => {
    await render(<RootLayout />);
    expect(mockObserver).toHaveBeenCalledWith("u1", mockApp.refreshUsers);
  });

  it("keeps the active round live whichever tab opens first", async () => {
    mockApp.activeEvent = { id: "e1" };
    await render(<RootLayout />);
    expect(mockLiveUpdates).toHaveBeenCalledWith("e1");
  });

  it("warms the cache for the active round only", async () => {
    const view = await render(<RootLayout />);
    expect(mockPrefetch).not.toHaveBeenCalled();
    mockApp = { ...mockApp, activeEvent: { id: "e1" } };
    await view.rerender(<RootLayout />);
    expect(mockPrefetch).toHaveBeenCalledWith({ id: "client" }, "e1", 50);
    await waitFor(() => expect(logInfo).toHaveBeenCalled());
  });

  it.each([[new Error("offline")], ["offline"]])(
    "survives a failed prefetch (%s)",
    async (cause) => {
      mockPrefetch.mockRejectedValue(cause);
      mockApp.activeEvent = { id: "e1" };
      await render(<RootLayout />);
      await waitFor(() =>
        expect(reportError).toHaveBeenCalledWith(
          expect.any(Error),
          expect.objectContaining({ metadata: { cause: "offline" } }),
        ),
      );
      expect(screen.getByText("tabs")).toBeTruthy();
    },
  );

  // An icon font that loads while screens are drawn can crash the native loader.
  it("loads the icon fonts behind the splash screen", async () => {
    mockFonts = [false, null];
    await render(<RootLayout />);
    expect(mockUseFonts.mock.calls[0]?.[0]).toMatchObject({
      ionicons: 1,
      "material-community": 2,
    });
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  });

  // useFonts returns [loaded, error]; the error is ignored, so a font failure
  // leaves the user on the splash screen forever.
  it("starts with system fonts when loading fonts fails", async () => {
    mockFonts = [false, new Error("font")];
    await render(<RootLayout />);
    expect(SplashScreen.hideAsync).toHaveBeenCalled();
  });
});
