import React from "react";
import { Alert } from "react-native";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useAppProviderState } from "@/providers/useAppProviderState";
import { enqueueNewRoundNotifications } from "@/services/notifications";

/**
 * The app state with every hook and service real; only the Supabase client and
 * native modules are replaced. The fake backend answers from `mockDb`.
 */
const mockDb = {
  users: [] as any[],
  event: null as any,
  membership: null as any,
  passes: 1,
  roundsByRequest: {} as Record<string, any>,
};
const mockRequests: { table: string; calls: any[][] }[] = [];
const mockRpc = jest.fn();
/** Fires every realtime listener of a table. */
const mockListeners: Record<string, () => void> = {};
const mockSession = { available: true, onReady: (_id: string) => {} };
const mockChannels: string[] = [];

jest.mock("@/services/client", () => {
  const answer = (table: string, calls: any[][]) => {
    const has = (method: string) => calls.some((c) => c[0] === method);
    const filter = (column: string) =>
      calls.find((c) => c[0] === "eq" && c[1] === column)?.[2];
    // What the client answers for a request without a session.
    if (!mockSession.available) {
      return { data: null, error: { message: "Error: Not signed in yet", code: "" } };
    }
    if (table === "users") return { data: mockDb.users, error: null, count: 1 };
    if (table === "events") {
      if (has("insert")) {
        return { data: null, error: { code: "42501", message: "use start_round" } };
      }
      return { data: mockDb.event, error: null, count: 1 };
    }
    if (table === "event_memberships" && filter("event.is_active")) {
      const { user_id, status } = mockDb.membership ?? {};
      const joined = user_id === filter("user_id") && status === "active";
      return { data: joined && mockDb.event ? [{ event: mockDb.event }] : [], error: null };
    }
    if (table === "event_memberships") {
      return { data: has("maybeSingle") ? mockDb.membership : [mockDb.membership], error: null };
    }
    return { data: [], error: null };
  };
  const from = (table: string) => {
    const calls: any[][] = [];
    mockRequests.push({ table, calls });
    const query: any = new Proxy(
      {},
      {
        get: (_t, key) => {
          if (key === "then") {
            return (ok: any, fail: any) =>
              Promise.resolve(answer(table, calls)).then(ok, fail);
          }
          return (...args: any[]) => {
            calls.push([key, ...args]);
            return query;
          };
        },
      },
    );
    return query;
  };
  return {
    isSupabaseConfigured: true,
    supabase: {
      from,
      rpc: (...args: any[]) => mockRpc(...args),
      channel: (name: string) => {
        mockChannels.push(name);
        const channel: any = {
          on: (_type: string, filter: any, listener: () => void) => {
            const others = mockListeners[filter.table];
            mockListeners[filter.table] = () => {
              others?.();
              listener();
            };
            return channel;
          },
          subscribe: () => channel,
        };
        return channel;
      },
      removeChannel: jest.fn(),
    },
  };
});
jest.mock("@/services/authSession", () => ({
  startAuthSessionBootstrap: ({ onReady }: any) => {
    mockSession.onReady = onReady;
    if (mockSession.available) onReady("auth-1");
    return () => undefined;
  },
  ensureAnonymousSession: async () => ({ ok: true, userId: "auth-1" }),
}));
jest.mock("@/services/notifications", () => ({
  registerForPushNotificationsAsync: jest.fn(async () => null),
  enqueueNewRoundNotifications: jest.fn(async () => undefined),
}));
jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({ isOnline: true }),
}));

const ann = { id: "u1", name: "Ann", is_admin: true };
const round = { id: "e1", name: "Friday", is_active: true };
const requests = (table: string, method: string) =>
  mockRequests.filter((r) => r.table === table && r.calls.some((c) => c[0] === method));
const rpcCalls = (name: string) => mockRpc.mock.calls.filter((c) => c[0] === name);

/** start_round() as in 20261221001000_start_round.sql, reduced to passes and ids. */
const startRound = ({ p_user_id, p_name, p_request_id }: any) => {
  const known = mockDb.roundsByRequest[p_request_id];
  if (known) {
    return known.is_active
      ? { ok: true, created: false, event: known }
      : { ok: false, reason: "request_used" };
  }
  if (!mockDb.users.find((u) => u.id === p_user_id)?.lifetime_pass) {
    if (mockDb.passes === 0) return { ok: false, reason: "no_credits" };
    mockDb.passes -= 1;
  }
  const id = `e${Object.keys(mockDb.roundsByRequest).length + 2}`;
  mockDb.event = { id, name: p_name, created_by: p_user_id, is_active: true };
  mockDb.roundsByRequest[p_request_id] = mockDb.event;
  return { ok: true, created: true, event: mockDb.event };
};
const createdRounds = () => Object.keys(mockDb.roundsByRequest);
/** The server does the work, but the answer never arrives. */
const loseResponse = async (_name: string, params: any) => {
  startRound(params);
  throw new TypeError("Network request failed");
};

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
const boot = async () => {
  const { wrapper } = createWrapper();
  const view = await renderHook(() => useAppProviderState(), { wrapper });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
};

beforeEach(() => {
  Object.keys(mockListeners).forEach((table) => delete mockListeners[table]);
  mockSession.available = true;
  mockRequests.length = 0;
  mockChannels.length = 0;
  Object.assign(mockDb, {
    users: [ann],
    event: round,
    membership: { user_id: "u1", role: "owner", status: "active" },
    passes: 1,
    roundsByRequest: {},
  });
  mockRpc.mockReset();
  mockRpc.mockImplementation(async (name: string, params: any) => {
    if (name === "start_round") return { data: startRound(params), error: null };
    if (name === "close_round") {
      mockDb.event = null;
      return { data: { ok: true, closed: true }, error: null };
    }
    return { data: null, error: null };
  });
  (enqueueNewRoundNotifications as jest.Mock).mockClear();
  (SecureStore.getItemAsync as jest.Mock).mockImplementation(async () => JSON.stringify(ann));
  (SecureStore.setItemAsync as jest.Mock).mockResolvedValue(undefined);
  (SecureStore.deleteItemAsync as jest.Mock).mockResolvedValue(undefined);
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});

describe("app state", () => {
  it("restores the profile, the active round and the role in it", async () => {
    const { result } = await boot();
    await waitFor(() => expect(result.current.currentEventRole).toBe("owner"));
    expect(result.current.currentUser?.id).toBe("u1");
    expect(result.current.users).toEqual([ann]);
    expect(result.current.activeEvent?.id).toBe("e1");
    expect(result.current.eventPermissions.canCloseEvent).toBe(true);
    expect(result.current.remoteAvailable).toBe(true);
  });

  it("never says there is no round before the server did", async () => {
    const seen: [string | undefined, boolean][] = [];
    const { wrapper } = createWrapper();
    await renderHook(
      () => {
        const { activeEvent, activeEventLoading } = useAppProviderState();
        seen.push([activeEvent?.id, activeEventLoading]);
      },
      { wrapper },
    );
    await waitFor(() => expect(seen.at(-1)).toEqual(["e1", false]));
    expect(seen[0]).toEqual([undefined, true]);
    expect(seen).not.toContainEqual([undefined, false]);
  });

  it("knows at once that there is no round without a profile", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    const { result } = await boot();
    expect(result.current.activeEventLoading).toBe(false);
    expect(result.current.activeEvent).toBeNull();
    expect(rpcCalls("claim_profile")).toHaveLength(0);
  });

  it("loads everything once the session exists", async () => {
    const { registerForPushNotificationsAsync } = require("@/services/notifications");
    (registerForPushNotificationsAsync as jest.Mock).mockClear();
    mockSession.available = false;
    const { client, wrapper } = createWrapper();
    const { result } = await renderHook(() => useAppProviderState(), { wrapper });
    await waitFor(() => expect(result.current.currentUser?.id).toBe("u1"));
    await waitFor(() => expect(client.getQueryState(["users"])?.status).toBe("error"));
    // Nothing from before the session counts as an answer.
    expect(client.getQueryData(["users"])).toBeUndefined();
    expect(client.getQueryData(["active-event", "u1"])).toBeUndefined();
    expect(mockChannels).toEqual([]);
    expect(registerForPushNotificationsAsync).not.toHaveBeenCalled();

    mockSession.available = true;
    await act(async () => mockSession.onReady("auth-1"));
    await waitFor(() => expect(result.current.users).toEqual([ann]));
    await waitFor(() =>
      expect(client.getQueryData(["active-event", "u1"])).toMatchObject({ event: round }),
    );
    await waitFor(() =>
      expect(registerForPushNotificationsAsync).toHaveBeenCalledWith("u1"),
    );
    expect(result.current.currentUser?.id).toBe("u1");
    expect(mockChannels).toContain("app_users");
    expect(mockChannels).toContain("own_memberships_u1");
  });

  it("shows a round as soon as the profile is in it, and hides it afterwards", async () => {
    const membership = mockDb.membership;
    mockDb.membership = null;
    const { result } = await boot();
    await waitFor(() => expect(result.current.activeEventLoading).toBe(false));
    expect(result.current.activeEvent).toBeNull();

    // Added by an organizer, or a beer was logged for the profile.
    const guest = { id: "u7", name: "Gus" };
    mockDb.membership = membership;
    mockDb.users = [ann, guest];
    await act(async () => mockListeners.event_memberships?.());
    await waitFor(() => expect(result.current.activeEvent?.id).toBe("e1"));
    await waitFor(() => expect(result.current.users).toContainEqual(guest));

    mockDb.membership = { ...membership, status: "removed" };
    await act(async () => mockListeners.event_memberships?.());
    await waitFor(() => expect(result.current.activeEvent).toBeNull());
  });

  it("loads the round and the people in it after joining", async () => {
    const membership = mockDb.membership;
    mockDb.membership = null;
    const { result } = await boot();
    await waitFor(() => expect(result.current.activeEventLoading).toBe(false));
    mockDb.membership = membership;
    await act(async () => result.current.refreshMemberships());
    await waitFor(() => expect(result.current.activeEvent?.id).toBe("e1"));
  });

  it("applies role changes of the server without a restart", async () => {
    mockDb.users = [{ ...ann, is_admin: false }];
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(
      JSON.stringify({ ...ann, is_admin: false }),
    );
    const { result } = await boot();
    await waitFor(() => expect(result.current.eventPermissions.canManageMembers).toBe(true));
    mockDb.membership = { user_id: "u1", role: "member", status: "active" };
    await act(async () => mockListeners.event_memberships?.());
    await waitFor(() => expect(result.current.currentEventRole).toBe("member"));
    expect(result.current.eventPermissions.canManageMembers).toBe(false);
    expect(result.current.eventMembers).toEqual([mockDb.membership]);
  });

  it("refreshEventMembers loads the current member list", async () => {
    const { result } = await boot();
    await waitFor(() => expect(result.current.eventMembers).toHaveLength(1));
    mockDb.membership = { user_id: "u9", role: "member", status: "active" };
    await act(async () => result.current.refreshEventMembers());
    expect(result.current.eventMembers).toEqual([mockDb.membership]);
  });

  it("closing the round shows the recap and removes the round", async () => {
    const { result } = await boot();
    await waitFor(() => expect(result.current.eventPermissions.canCloseEvent).toBe(true));
    await act(async () => result.current.closeEvent());
    expect(rpcCalls("close_round").map((c) => c[1])).toEqual([{ p_event_id: "e1" }]);
    expect(result.current.showRecap).toBe(true);
    await waitFor(() => expect(result.current.activeEvent).toBeNull());
  });

  it("starting a round spends one pass and activates it", async () => {
    mockDb.event = null;
    const { result } = await boot();
    await act(async () => result.current.startEvent("Night Out", "day"));
    expect(rpcCalls("start_round")).toHaveLength(1);
    expect(rpcCalls("start_round")[0]?.[1]).toMatchObject({ p_user_id: "u1" });
    expect(rpcCalls("consume_event_credit")).toHaveLength(0);
    expect(mockDb.passes).toBe(0);
    expect(enqueueNewRoundNotifications).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.activeEvent?.id).toBe("e2"));
  });

  it("lets a profile without admin rights start a round", async () => {
    const guest = { ...ann, is_admin: false };
    mockDb.event = null;
    mockDb.users = [guest];
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(JSON.stringify(guest));
    const { result } = await boot();
    expect(result.current.eventPermissions.canManageEvent).toBe(false);
    await act(async () => result.current.startEvent("Night Out", "day"));
    expect(rpcCalls("start_round")).toHaveLength(1);
    await waitFor(() => expect(result.current.activeEvent?.id).toBe("e2"));
  });

  it("starting without a pass creates nothing", async () => {
    mockDb.event = null;
    mockDb.passes = 0;
    const { result } = await boot();
    await act(async () => {
      await expect(result.current.startEvent("Night Out", "day")).rejects.toThrow(
        "NO_EVENT_CREDITS",
      );
    });
    expect(createdRounds()).toHaveLength(0);
    expect(rpcCalls("start_round")).toHaveLength(1);
    expect(enqueueNewRoundNotifications).not.toHaveBeenCalled();
  });

  it("repeating a start after a lost response spends no second pass", async () => {
    mockDb.event = null;
    mockDb.passes = 2;
    const { result } = await boot();
    // The first try and its automatic repetition both lose the answer.
    mockRpc.mockImplementationOnce(loseResponse).mockImplementationOnce(loseResponse);
    await act(async () => {
      await expect(result.current.startEvent("Night Out", "day")).rejects.toThrow(
        "Network request failed",
      );
    });
    expect(enqueueNewRoundNotifications).not.toHaveBeenCalled();
    await act(async () => result.current.startEvent("Night Out", "day"));
    expect(createdRounds()).toHaveLength(1);
    expect(mockDb.passes).toBe(1);
    expect(enqueueNewRoundNotifications).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.activeEvent?.id).toBe("e2"));
  });

  it("a double tap starts one round", async () => {
    mockDb.event = null;
    mockDb.passes = 2;
    const { result } = await boot();
    await act(async () => {
      await Promise.all([
        result.current.startEvent("Night Out", "day"),
        result.current.startEvent("Night Out", "day"),
      ]);
    });
    expect(rpcCalls("start_round")).toHaveLength(1);
    expect(mockDb.passes).toBe(1);
    expect(enqueueNewRoundNotifications).toHaveBeenCalledTimes(1);
  });

  it("the next round is a new one, also after a lost response", async () => {
    mockDb.event = null;
    mockDb.passes = 3;
    const { result } = await boot();
    mockRpc.mockImplementationOnce(loseResponse).mockImplementationOnce(loseResponse);
    await act(async () => {
      await result.current.startEvent("Night Out", "day").catch(() => undefined);
    });
    mockDb.event.is_active = false;
    await act(async () => result.current.startEvent("Night Out", "day"));
    expect(createdRounds()).toHaveLength(2);
    await act(async () => result.current.startEvent("Night Out", "day"));
    expect(createdRounds()).toHaveLength(3);
    expect(mockDb.passes).toBe(0);
  });
});

describe("known defects", () => {
  // Guideline 3.1.1: the stored profile has to pick up the purchase.
  it("a purchased lifetime pass unlocks rounds after refreshUsers", async () => {
    mockDb.event = null;
    mockDb.passes = 0;
    const { result } = await boot();
    mockDb.users = [{ ...ann, lifetime_pass: true }];
    await act(async () => result.current.refreshUsers());
    await waitFor(() => expect((result.current.users[0] as any).lifetime_pass).toBe(true));
    await act(async () => {
      await result.current.startEvent("Night Out", "day").catch(() => undefined);
    });
    expect(createdRounds()).toHaveLength(1);
  });

  // Clients cannot refund (grant_event_credits is service_role only).
  it("a rejected round name does not cost a pass", async () => {
    mockDb.event = null;
    const { result } = await boot();
    await act(async () => {
      await result.current.startEvent("fuck", "day").catch(() => undefined);
    });
    expect(requests("events", "insert")).toHaveLength(0);
    expect(rpcCalls("consume_event_credit")).toHaveLength(0);
    expect(rpcCalls("start_round")).toHaveLength(0);
    expect(mockDb.passes).toBe(1);
  });

  // BUG: refreshUsers / refreshActiveEvent change identity on every render, so
  // useAppSync repeats health check, refetches and channel subscriptions.
  it("re-rendering does not resubscribe", async () => {
    const { rerender } = await boot();
    const before = mockChannels.filter((name) => name === "app_users").length;
    await rerender({});
    await rerender({});
    expect(mockChannels.filter((name) => name === "app_users")).toHaveLength(before);
  });

  // BUG (decision 0006, Guideline 2.1): assertSupabaseConfigured() throws in
  // production and is called unguarded during render.
  it("a production build without Supabase config still starts", async () => {
    const env = process.env as Record<string, string | undefined>;
    const previousEnv = env.NODE_ENV;
    const config = (Constants as any).expoConfig;
    const previousExtra = config.extra;
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    env.NODE_ENV = "production";
    config.extra = {};
    try {
      const { result } = await boot();
      expect(result.current.supabaseConfigured).toBe(false);
    } finally {
      env.NODE_ENV = previousEnv;
      config.extra = previousExtra;
      consoleError.mockRestore();
    }
  });
});

describe("offline and overlapping actions", () => {
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
  afterEach(() => onlineManager.setOnline(true));

  it("fails an offline start at once and never runs it later", async () => {
    mockDb.event = null;
    mockDb.passes = 3;
    const { result } = await boot();
    mockRpc.mockRejectedValue(new TypeError("Network request failed"));
    onlineManager.setOnline(false);
    await act(async () => {
      await expect(
        result.current.startEvent("Night Out", "day"),
      ).rejects.toThrow("Network request failed");
    });
    const calls = rpcCalls("start_round").length;
    await act(async () => onlineManager.setOnline(true));
    await settle();
    expect(rpcCalls("start_round")).toHaveLength(calls);
  });

  it("starts one round for two starts with different names", async () => {
    mockDb.event = null;
    mockDb.passes = 3;
    const { result } = await boot();
    await act(async () => {
      await Promise.all([
        result.current.startEvent("Night Out", "day"),
        result.current.startEvent("My Birthday", "day"),
      ]);
    });
    expect(createdRounds()).toHaveLength(1);
    expect(mockDb.passes).toBe(2);
  });

  it("signs out offline", async () => {
    const { result } = await boot();
    onlineManager.setOnline(false);
    await act(async () => {
      await result.current.setCurrentUser(null as any);
    });
    expect(result.current.currentUser).toBeNull();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalled();
  });

  it("stays signed out on disk when a list refresh lands meanwhile", async () => {
    let disk: string | null = JSON.stringify(ann);
    const slowly = (write: () => void) =>
      new Promise<void>((resolve) =>
        setTimeout(() => {
          write();
          resolve();
        }, 5),
      );
    const { result } = await boot();
    (SecureStore.setItemAsync as jest.Mock).mockImplementation((_key, value) =>
      slowly(() => (disk = value)),
    );
    (SecureStore.deleteItemAsync as jest.Mock).mockImplementation(() =>
      slowly(() => (disk = null)),
    );
    mockDb.users = [{ ...ann, free_event_credits: 5 }];
    await act(async () => {
      const refresh = result.current.refreshUsers();
      void result.current.setCurrentUser(null as any);
      await refresh;
    });
    await settle();
    expect(result.current.currentUser).toBeNull();
    expect(disk).toBeNull();
  });
});
