import React from "react";
import { Alert } from "react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { useEventManagement } from "@/hooks/settings/useEventManagement";
import { useUserManagement } from "@/hooks/settings/useUserManagement";
import {
  OFFLINE_QUEUE_KEY,
  useOfflineMutations,
} from "@/hooks/useOfflineMutations";
import { QUERY_CACHE_KEY } from "@/providers/QueryProvider";
import { deleteAccount } from "@/services/account";
import { resetEventData } from "@/services/supabase";

/** Cleaning up while the app root is mounted, which holds the queue in memory. */
const mockDisk = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async (key: string) => mockDisk.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    mockDisk.set(key, value);
  }),
  removeItem: jest.fn(async (key: string) => {
    mockDisk.delete(key);
  }),
}));
jest.mock("@/services/supabase", () => ({ resetEventData: jest.fn() }));
jest.mock("@/services/events", () => ({}));
jest.mock("@/services/account", () => ({ deleteAccount: jest.fn() }));
jest.mock("@/services/profileOwnership", () => ({ claimProfile: jest.fn() }));
jest.mock("@/services/notifications", () => ({}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const press = (text: string) =>
  act(async () => {
    await (alertSpy.mock.calls.at(-1)?.[2] as any[])
      .find((b) => b.text === text)
      .onPress();
  });

const drink = (id: string, userId: string, addedBy: string) => ({
  id,
  type: "addBeer",
  data: { userId, addedBy, eventId: "e1", beerId: `beer-${id}` },
  timestamp: 1,
});
const bob = { id: "u2", name: "Bob", is_admin: true } as any;

const setup = async (queue: object[]) => {
  mockDisk.set(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  mockDisk.set(QUERY_CACHE_KEY, "snapshot");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  client.setQueryData(["currentUser"], bob);
  const onDisplay = jest.fn(async () => "fresh");
  const setCurrentUser = jest.fn();
  const { result } = await renderHook(
    () => ({
      offline: useOfflineMutations(),
      shown: useQuery({
        queryKey: ["active-event", "u2"],
        queryFn: onDisplay,
      }).data,
      users: useUserManagement({
        currentUser: bob,
        setCurrentUser,
        refreshUsers: jest.fn(async () => undefined),
      }),
      events: useEventManagement({
        currentUser: bob,
        isAdmin: true,
        startEvent: jest.fn(),
        activeEvent: null,
        eventPermissions: {
          canManageMembers: true,
          canCloseEvent: true,
        },
        eventMembers: [],
        refreshEventMembers: jest.fn(async () => undefined),
        users: [],
      }),
    }),
    {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await waitFor(() =>
    expect(result.current.offline.queue).toHaveLength(queue.length),
  );
  const sent = async () => {
    const executor = jest.fn(async () => undefined);
    await act(async () => result.current.offline.processQueue(executor));
    return (executor.mock.calls as any[][]).map(([mutation]) => mutation);
  };
  return { client, result, sent, setCurrentUser, onDisplay };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDisk.clear();
});

describe("deleting an account", () => {
  const deleteBob = async (result: any) => {
    (deleteAccount as jest.Mock).mockResolvedValue({ ok: true });
    await act(async () => result.current.users.handleDeleteAccount());
    await press("Continue");
    await press("Delete Permanently");
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Account Deleted",
      expect.any(String),
    );
  };

  it("does not send the drinks of the deleted profile any more", async () => {
    const { result, sent } = await setup([
      drink("own", "u2", "u2"),
      drink("logged-by-ann", "u2", "u1"),
      drink("ann", "u1", "u1"),
    ]);
    await deleteBob(result);
    expect(result.current.offline.queue).toEqual([drink("ann", "u1", "u1")]);
    expect(JSON.parse(mockDisk.get(OFFLINE_QUEUE_KEY)!)).toEqual([
      drink("ann", "u1", "u1"),
    ]);
    expect(await sent()).toEqual([drink("ann", "u1", "u1")]);
  });

  // The server refuses a drink logged by a profile that is gone.
  it("keeps drinks the deleted profile logged for others, as their own", async () => {
    const { result, sent } = await setup([drink("for-ann", "u1", "u2")]);
    await deleteBob(result);
    expect(await sent()).toEqual([drink("for-ann", "u1", "u1")]);
  });

  it("keeps waiting removals", async () => {
    const removal = {
      id: "r1",
      type: "removeBeer",
      data: { beerId: "b1" },
      timestamp: 1,
    };
    const { result, sent } = await setup([removal]);
    await deleteBob(result);
    expect(await sent()).toEqual([removal]);
  });

  it("forgets what was loaded, in memory and on the phone", async () => {
    const { client, result, onDisplay, setCurrentUser } = await setup([]);
    client.setQueryData(["user-toasts", "u2"], ["t1"]);
    client.setQueryData(["event-membership", "e1", "u2"], { role: "owner" });
    client.setQueryData(["beers", "e1"], [{ id: "b1", user_id: "u2" }]);
    await waitFor(() => expect(result.current.shown).toBe("fresh"));
    onDisplay.mockResolvedValue("without Bob");

    await deleteBob(result);
    expect(client.getQueryData(["user-toasts", "u2"])).toBeUndefined();
    expect(
      client.getQueryData(["event-membership", "e1", "u2"]),
    ).toBeUndefined();
    expect(client.getQueryData(["beers", "e1"])).toBeUndefined();
    expect(mockDisk.has(QUERY_CACHE_KEY)).toBe(false);
    expect(setCurrentUser).toHaveBeenCalledWith(null);
    // Still connected to what is on display.
    await waitFor(() => expect(result.current.shown).toBe("without Bob"));
  });
});

it("resetting all rounds also empties the queue in memory", async () => {
  (resetEventData as jest.Mock).mockResolvedValue([{ table: "all", ok: true }]);
  const { client, result, sent } = await setup([drink("own", "u2", "u2")]);
  await act(async () => result.current.events.handleResetEventData());
  await press("Delete Everything");
  expect(result.current.offline.queue).toEqual([]);
  expect(await sent()).toEqual([]);
  expect(JSON.parse(mockDisk.get(OFFLINE_QUEUE_KEY) ?? "[]")).toEqual([]);
  expect(client.getQueryData(["currentUser"])).toEqual(bob);
});
