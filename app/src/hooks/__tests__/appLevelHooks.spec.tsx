import React from "react";
import { Alert, AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import * as Haptics from "expo-haptics";
import * as SecureStore from "expo-secure-store";
import { useAppSync } from "@/hooks/useAppSync";
import { useAuthBootstrap } from "@/hooks/useAuthBootstrap";
import { useBeers } from "@/hooks/useBeers";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useNotificationHandler } from "@/hooks/useNotificationHandler";
import { useOfflineMutations } from "@/hooks/useOfflineMutations";
import { startAuthSessionBootstrap } from "@/services/authSession";
import { claimProfile } from "@/services/profileOwnership";
import { getEventGameStats } from "@/services/supabase";
import { reportError } from "@/utils/logger";

const mockListeners: Record<string, () => void> = {};
const mockSelect = jest.fn();
const mockRemoveChannel = jest.fn();
jest.mock("@/services/supabase", () => ({
  supabase: {
    from: () => ({ select: (...args: any[]) => mockSelect(...args) }),
    channel: () => {
      const channel: any = {
        on: (type: string, filter: any, listener: () => void) => {
          if (type !== "system") mockListeners[filter.table] = listener;
          return channel;
        },
        subscribe: () => channel,
      };
      return channel;
    },
    removeChannel: (...args: any[]) => mockRemoveChannel(...args),
  },
  getEventGameStats: jest.fn(),
  getEventLeaderState: jest.fn(async () => ({ leader: null })),
  getUsers: jest.fn(async () => []),
  getBeerCountByEventMembers: jest.fn(async () => []),
}));
jest.mock("@/services/authSession", () => ({ startAuthSessionBootstrap: jest.fn() }));
jest.mock("@/services/profileOwnership", () => ({ claimProfile: jest.fn() }));
const mockActiveEvent = { id: "e1" };
jest.mock("@/providers/AppProvider", () => ({
  useApp: () => ({ activeEvent: mockActiveEvent }),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));

const createWrapper = () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
};

const mocked = (fn: unknown) => fn as jest.Mock;
const alertSpy = jest.spyOn(Alert, "alert");

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockListeners).forEach((table) => delete mockListeners[table]);
  alertSpy.mockImplementation(() => undefined);
  mocked(AsyncStorage.getItem).mockResolvedValue(null);
  mocked(AsyncStorage.setItem).mockResolvedValue(undefined);
});

describe("useAppSync", () => {
  const callbacks = () => ({
    refreshUsers: jest.fn(async () => undefined),
    refreshActiveEvent: jest.fn(async () => undefined),
    refreshEventMembers: jest.fn(async () => undefined),
    refreshEventAccess: jest.fn(async () => undefined),
  });

  it("stays online after a successful health check and follows changes", async () => {
    mockSelect.mockResolvedValue({ error: null });
    const props = { ...callbacks(), activeEventId: "e1" };
    const { result, unmount } = await renderHook(() => useAppSync(props));
    expect(result.current).toMatchObject({
      supabaseConfigured: true,
      remoteAvailable: true,
      localActiveEventOverride: null,
    });
    mockListeners.event_memberships?.();
    expect(props.refreshEventMembers).toHaveBeenCalledTimes(1);
    expect(props.refreshEventAccess).toHaveBeenCalledTimes(1);
    await unmount();
    expect(mockRemoveChannel).toHaveBeenCalledTimes(3);
  });

  it("loads and subscribes only with a session, and then again", async () => {
    mockSelect.mockResolvedValue({ error: null });
    const props = {
      ...callbacks(),
      activeEventId: "e1",
      currentUserId: "u1",
      refreshMemberships: jest.fn(async () => undefined),
    };
    const { result, rerender, unmount } = await renderHook(
      ({ sessionReady }: { sessionReady: boolean }) =>
        useAppSync({ ...props, sessionReady }),
      { initialProps: { sessionReady: false } },
    );
    expect(mockSelect).toHaveBeenCalled();
    expect(result.current.remoteAvailable).toBe(true);
    expect(props.refreshUsers).not.toHaveBeenCalled();
    expect(props.refreshActiveEvent).not.toHaveBeenCalled();
    expect(Object.keys(mockListeners)).toEqual([]);

    await rerender({ sessionReady: true });
    expect(props.refreshUsers).toHaveBeenCalledTimes(1);
    expect(props.refreshActiveEvent).toHaveBeenCalledTimes(1);
    expect(Object.keys(mockListeners).sort()).toEqual([
      "event_memberships",
      "events",
      "users",
    ]);
    await unmount();
    expect(mockRemoveChannel).toHaveBeenCalledTimes(4);
  });

  describe("own memberships", () => {
    const setup = async (currentUserId?: string) => {
      mockSelect.mockResolvedValue({ error: null });
      const refreshMemberships = jest.fn(async () => undefined);
      const props = { ...callbacks(), currentUserId, refreshMemberships };
      const { unmount } = await renderHook(() => useAppSync(props));
      return { refreshMemberships, unmount };
    };

    // The saved round of the last start may have ended since.
    it("are loaded at the start and again on every change", async () => {
      const { refreshMemberships, unmount } = await setup("u1");
      expect(refreshMemberships).toHaveBeenCalledTimes(1);
      mockListeners.event_memberships?.();
      expect(refreshMemberships).toHaveBeenCalledTimes(2);
      await unmount();
      expect(mockRemoveChannel).toHaveBeenCalledTimes(3);
    });

    it("are neither loaded nor followed without a profile", async () => {
      const { refreshMemberships } = await setup();
      expect(refreshMemberships).not.toHaveBeenCalled();
      expect(mockListeners.event_memberships).toBeUndefined();
    });

    it("are loaded again when the app comes back from the background", async () => {
      const remove = jest.fn();
      const addListener = jest
        .spyOn(AppState, "addEventListener")
        .mockReturnValue({ remove } as any);
      try {
        const { refreshMemberships, unmount } = await setup("u1");
        const change = addListener.mock.calls.at(-1)?.[1] as (state: string) => void;
        refreshMemberships.mockClear();
        // A system dialog in front of the app is not the background.
        change("inactive");
        change("active");
        expect(refreshMemberships).not.toHaveBeenCalled();
        change("background");
        change("active");
        expect(refreshMemberships).toHaveBeenCalledTimes(1);
        await unmount();
        expect(remove).toHaveBeenCalled();
      } finally {
        addListener.mockRestore();
      }
    });
  });

  it("offers a local round while the server is unreachable", async () => {
    mockSelect.mockResolvedValue({ error: new Error("offline") });
    const props = callbacks();
    const { result } = await renderHook(() => useAppSync(props));
    await waitFor(() => expect(result.current.remoteAvailable).toBe(false));
    expect(result.current.localActiveEventOverride?.id).toBe("local");
  });

  it("drops the local round when the connection is back", async () => {
    mockSelect.mockResolvedValueOnce({ error: new Error("offline") });
    const props = callbacks();
    const { result, rerender } = await renderHook(
      ({ refreshUsers }: { refreshUsers: () => Promise<void> }) =>
        useAppSync({ ...props, refreshUsers }),
      { initialProps: { refreshUsers: props.refreshUsers } },
    );
    await waitFor(() => expect(result.current.remoteAvailable).toBe(false));
    mockSelect.mockResolvedValue({ error: null });
    await rerender({ refreshUsers: jest.fn(async () => undefined) });
    await waitFor(() => expect(result.current.remoteAvailable).toBe(true));
    expect(result.current.localActiveEventOverride).toBeNull();
  });

  it("checks again by itself while offline", async () => {
    jest.useFakeTimers();
    try {
      mockSelect.mockResolvedValueOnce({ error: new Error("offline") });
      mockSelect.mockResolvedValue({ error: null });
      const props = callbacks();
      const { result } = await renderHook(() => useAppSync(props));
      expect(result.current.remoteAvailable).toBe(false);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(15_000);
      });
      expect(result.current.remoteAvailable).toBe(true);
      expect(result.current.localActiveEventOverride).toBeNull();
      expect(props.refreshActiveEvent).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});

it("useAuthBootstrap tolerates a claim that throws", async () => {
  mocked(startAuthSessionBootstrap).mockImplementation(({ onReady }) => {
    onReady();
    return jest.fn();
  });
  mocked(claimProfile).mockRejectedValue(new Error("offline"));
  const { result } = await renderHook(() => useAuthBootstrap("u1"));
  await waitFor(() => expect(claimProfile).toHaveBeenCalledWith("u1"));
  expect(result.current.sessionReady).toBe(true);
});

it("useBeers reloads on demand and on every realtime change", async () => {
  mockSelect.mockReturnValue({ eq: async () => ({ data: [{ created_at: "t" }] }) });
  mocked(getEventGameStats).mockResolvedValue({ stats: [], missingTable: false });
  const { result } = await renderHook(() => useBeers());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(getEventGameStats).toHaveBeenCalledTimes(1);
  await act(async () => result.current.refresh());
  expect(result.current.refreshing).toBe(false);
  for (const table of ["beers", "event_game_stats", "event_leader_state"]) {
    await act(async () => mockListeners[table]?.());
  }
  expect(getEventGameStats).toHaveBeenCalledTimes(5);
});

describe("useCurrentUser storage problems", () => {
  const load = async () => {
    const { wrapper } = createWrapper();
    const { result } = await renderHook(() => useCurrentUser(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    return result.current;
  };

  it("discards a corrupt profile, even if removing it fails", async () => {
    mocked(SecureStore.getItemAsync).mockResolvedValue("{broken");
    mocked(SecureStore.deleteItemAsync).mockRejectedValue(new Error("keychain"));
    await expect(load()).resolves.toMatchObject({ currentUser: null, isAdmin: false });
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("stangelispass_current_user");
    expect(reportError).toHaveBeenCalled();
  });

  it("keeps the stored profile after a temporary read error", async () => {
    mocked(SecureStore.getItemAsync).mockRejectedValue(new Error("User interaction is not allowed"));
    mocked(SecureStore.deleteItemAsync).mockResolvedValue(undefined);
    await load();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });
});

it("useNotificationHandler presents foreground pushes, also without haptics", async () => {
  mocked(Haptics.notificationAsync).mockRejectedValueOnce(new Error("none"));
  await renderHook(() => useNotificationHandler());
  const { handleNotification } = mocked(Notifications.setNotificationHandler).mock.calls[0][0];
  await expect(handleNotification()).resolves.toMatchObject({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  });
  const receive = mocked(Notifications.addNotificationReceivedListener).mock.calls[0][0];
  receive({ request: { content: { title: null, body: null } } });
  expect(alertSpy).toHaveBeenCalledWith("Notification", "", expect.any(Array), expect.any(Object));
});

it("useOfflineMutations keeps queueing after a failed save", async () => {
  mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error("disk full"));
  const { result } = await renderHook(() => useOfflineMutations());
  await act(async () => result.current.addToQueue({ type: "addBeer", data: { n: 1 } }));
  await act(async () => result.current.addToQueue({ type: "addBeer", data: { n: 2 } }));
  expect(reportError).toHaveBeenCalledWith(
    expect.any(Error),
    expect.objectContaining({ action: "persist_queue" }),
  );
  const saved = JSON.parse(mocked(AsyncStorage.setItem).mock.calls[1][1]);
  expect(saved.map((m: any) => m.data.n)).toEqual([1, 2]);
});
