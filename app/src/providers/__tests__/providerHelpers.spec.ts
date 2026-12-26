import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import {
  bootstrapAppProvider,
  subscribeEventMemberships,
  subscribeUsersAndEvents,
} from "@/providers/appProviderLifecycle";
import {
  CURRENT_USER_KEY,
  clearStoredUser,
  persistStoredUser,
  readStoredUser,
} from "@/providers/appProviderUtils";
import { reportError } from "@/utils/logger";

const mockListeners: Record<string, () => void> = {};
jest.mock("@/services/supabase", () => ({
  supabase: {
    channel: () => {
      const channel: any = {
        on: (type: string, filter: any, listener: () => void) => {
          if (type !== "system") mockListeners[filter.table] = listener;
          return channel;
        },
        subscribe: jest.fn(),
      };
      return channel;
    },
    removeChannel: jest.fn(),
  },
}));

const user = { id: "u1", name: "Ann" } as any;
const setOS = (os: string) =>
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });

describe("stored profile", () => {
  const originalWindow = (globalThis as any).window;
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    setOS("ios");
    (globalThis as any).window = originalWindow;
  });

  it("uses the keychain on devices", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce("stored");
    await persistStoredUser(user);
    await expect(readStoredUser()).resolves.toBe("stored");
    await persistStoredUser(null);
    await clearStoredUser();
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(CURRENT_USER_KEY, JSON.stringify(user));
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(2);
  });

  it("uses localStorage on web and tolerates server rendering", async () => {
    setOS("web");
    const data = new Map<string, string>();
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        removeItem: (k: string) => void data.delete(k),
      },
    };
    await persistStoredUser(user);
    await expect(readStoredUser()).resolves.toBe(JSON.stringify(user));
    await clearStoredUser();
    await expect(readStoredUser()).resolves.toBeNull();
    await persistStoredUser(user);
    await persistStoredUser(null);
    expect(data.size).toBe(0);

    (globalThis as any).window = undefined;
    await expect(readStoredUser()).resolves.toBeNull();
    await expect(persistStoredUser(user)).resolves.toBeUndefined();
    await expect(clearStoredUser()).resolves.toBeUndefined();
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });
});

describe("lifecycle", () => {
  it("routes table changes to the matching refresh", () => {
    const refreshUsers = jest.fn();
    const refreshEvent = jest.fn();
    const refreshMembers = jest.fn();
    const refreshAccess = jest.fn();
    subscribeUsersAndEvents(refreshUsers, refreshEvent);
    subscribeEventMemberships("e1", refreshMembers, refreshAccess);
    mockListeners.users?.();
    expect(refreshUsers).toHaveBeenCalledTimes(1);
    expect(refreshEvent).not.toHaveBeenCalled();
    mockListeners.events?.();
    expect(refreshEvent).toHaveBeenCalledTimes(1);
    mockListeners.event_memberships?.();
    expect(refreshMembers).toHaveBeenCalledTimes(1);
    expect(refreshAccess).toHaveBeenCalledTimes(1);
  });

  it("finishes loading when the first fetch fails", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce(null);
    const setLoading = jest.fn();
    const error = new Error("offline");
    await bootstrapAppProvider({
      setCurrentUserState: jest.fn(),
      refreshUsers: async () => Promise.reject(error),
      fetchActiveEvent: async () => undefined,
      setLoading,
    });
    expect(setLoading).toHaveBeenCalledWith(false);
    expect(reportError).toHaveBeenCalledWith(error, expect.objectContaining({ scope: "app_provider" }));
  });
});
