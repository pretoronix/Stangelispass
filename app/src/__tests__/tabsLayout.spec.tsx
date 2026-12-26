/**
 * Tab bar integrity: only the six main tabs are visible. Every other route
 * under src/app must be registered with `href: null` so expo-router does not
 * auto-add it to the tab bar (e.g. the stray "leaderboar…" tab).
 */
import React from "react";
import fs from "fs";
import path from "path";
import { render } from "@testing-library/react-native";

const mockScreens: { name: string; options?: any }[] = [];

jest.mock("expo-router", () => {
  const Tabs = ({ children }: any) => <>{children}</>;
  Tabs.Screen = function MockTabsScreen(props: any) {
    mockScreens.push(props);
    return null;
  };
  return { Tabs };
});

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(),
  hideAsync: jest.fn(),
}));

jest.mock("@expo-google-fonts/inter", () => ({
  useFonts: () => [true],
  Inter_400Regular: 1,
  Inter_500Medium: 1,
  Inter_600SemiBold: 1,
  Inter_700Bold: 1,
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
  MaterialCommunityIcons: "MaterialCommunityIcons",
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/providers/AppProvider", () => ({
  AppProvider: ({ children }: any) => <>{children}</>,
  useApp: () => ({ activeEvent: null, currentUser: null, refreshUsers: jest.fn() }),
}));
jest.mock("@/providers/QueryProvider", () => ({
  QueryProvider: ({ children }: any) => <>{children}</>,
  queryClient: {},
}));
jest.mock("@/components/AppErrorBoundary", () => ({
  AppErrorBoundary: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/components/AgeGate", () => ({
  AgeGate: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/components/ui/OfflineBanner", () => ({ OfflineBanner: () => null }));
jest.mock("@/components/ui/ProstBanner", () => ({ ProstBanner: () => null }));
jest.mock("@/providers/ProstProvider", () => ({
  ProstProvider: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/hooks/useRoundLiveUpdates", () => ({
  useRoundLiveUpdates: jest.fn(),
}));
jest.mock("@/hooks/useNotificationHandler", () => ({
  useNotificationHandler: jest.fn(),
}));
jest.mock("@/hooks/iap/useIapTransactionObserver", () => ({
  useIapTransactionObserver: jest.fn(),
}));
jest.mock("@/hooks/prefetchEventQueries", () => ({
  prefetchEventQueries: jest.fn(),
}));

import RootLayout from "@/app/_layout";

const VISIBLE_TABS = [
  "index",
  "add",
  "ranking",
  "history",
  "legends",
  "settings",
];

/** Route names expo-router derives from files under src/app. */
function listRoutes(dir: string, prefix = ""): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return listRoutes(path.join(dir, entry.name), `${prefix}${entry.name}/`);
    }
    const name = entry.name.replace(/\.(tsx?|jsx?)$/, "");
    if (name === entry.name || name.startsWith("_") || name.startsWith("+")) {
      return [];
    }
    return [`${prefix}${name}`];
  });
}

describe("Root tab layout", () => {
  beforeAll(async () => {
    mockScreens.length = 0;
    await render(<RootLayout />);
  });

  it("shows exactly the main tabs in the tab bar", () => {
    const visible = mockScreens
      .filter((s) => s.options?.href !== null)
      .map((s) => s.name);
    expect(visible).toEqual(VISIBLE_TABS);
  });

  it("hides the leaderboard route from the tab bar", () => {
    const leaderboard = mockScreens.find(
      (s) => s.name === "leaderboard/[eventId]",
    );
    expect(leaderboard).toBeDefined();
    expect(leaderboard?.options?.href).toBeNull();
  });

  it("registers every route file so none is auto-added as a tab", () => {
    const routes = listRoutes(path.join(__dirname, "..", "app"));
    const registered = mockScreens.map((s) => s.name);
    expect(routes.sort()).toEqual([...registered].sort());
  });
});
