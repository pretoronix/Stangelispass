import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as events from "@/services/events";
import { enqueueNewRoundNotifications } from "@/services/notifications";
import {
  QUERY_KEYS as KEYS,
  useAddToWallOfFame,
  useCloseEvent,
  useEventGameStats,
  useEventLeaderState,
  useEventMembers,
  useEventMembership,
  useJoinEvent,
  useRemoveEventMember,
  useStartEvent,
  useUpsertEventMemberRole,
  useWallOfFame,
} from "@/hooks/useEventsQuery";

jest.mock("@/services/events", () => ({
  getEventMembership: jest.fn(),
  getEventGameStats: jest.fn(),
  getEventLeaderState: jest.fn(),
  getEventMembers: jest.fn(),
  upsertEventMemberRole: jest.fn(),
  removeEventMember: jest.fn(),
  joinEvent: jest.fn(),
  getWallOfFame: jest.fn(),
  addToWallOfFame: jest.fn(),
  startEventInSupabase: jest.fn(),
  closeEventInSupabase: jest.fn(),
}));
jest.mock("@/services/notifications", () => ({
  enqueueNewRoundNotifications: jest.fn(),
}));
const service = events as jest.Mocked<typeof events>;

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

const invalidated = (client: QueryClient, key: readonly unknown[]) =>
  client.getQueryState(key)?.isInvalidated;

beforeEach(() => jest.resetAllMocks());

describe("event read hooks", () => {
  it("load the data of one event", async () => {
    service.getEventMembership.mockResolvedValue("membership" as any);
    service.getEventGameStats.mockResolvedValue("stats" as any);
    service.getEventLeaderState.mockResolvedValue("leader" as any);
    service.getEventMembers.mockResolvedValue("members" as any);
    service.getWallOfFame.mockResolvedValue("wall" as any);
    const { wrapper } = createWrapper();
    const { result } = await renderHook(
      () => [
        useEventMembership("e1", "u1").data,
        useEventGameStats("e1").data,
        useEventLeaderState("e1").data,
        useEventMembers("e1").data,
        useWallOfFame().data,
      ],
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current).toEqual(["membership", "stats", "leader", "members", "wall"]),
    );
    expect(service.getEventMembership).toHaveBeenCalledWith("e1", "u1");
    [service.getEventGameStats, service.getEventLeaderState, service.getEventMembers].forEach(
      (fn) => expect(fn).toHaveBeenCalledWith("e1"),
    );
  });

  it("wait for event and user ids", async () => {
    const { wrapper } = createWrapper();
    await renderHook(
      () => {
        useEventMembership("e1", "");
        useEventMembership("", "u1");
        useEventGameStats("");
        useEventLeaderState("e1", false);
        useEventMembers("");
      },
      { wrapper },
    );
    expect(service.getEventMembership).not.toHaveBeenCalled();
    expect(service.getEventGameStats).not.toHaveBeenCalled();
    expect(service.getEventLeaderState).not.toHaveBeenCalled();
    expect(service.getEventMembers).not.toHaveBeenCalled();
  });
});

describe("membership mutations", () => {
  const members = KEYS.eventMembers("e1");
  const membership = KEYS.eventMembership("e1", "u2");
  const setup = async <T,>(hook: () => T) => {
    const { client, wrapper } = createWrapper();
    client.setQueryData(members, []);
    client.setQueryData(membership, {});
    client.setQueryData(KEYS.eventMembers("other"), []);
    const { result } = await renderHook(hook, { wrapper });
    return { client, result };
  };

  it("changing a role refreshes members and that user's permissions", async () => {
    const { client, result } = await setup(() => useUpsertEventMemberRole());
    await act(async () => {
      await result.current.mutateAsync({
        eventId: "e1",
        userId: "u2",
        role: "admin",
        invitedBy: "u1",
      });
    });
    expect(service.upsertEventMemberRole).toHaveBeenCalledWith("e1", "u2", "admin", "u1");
    expect(invalidated(client, members)).toBe(true);
    expect(invalidated(client, membership)).toBe(true);
    expect(invalidated(client, KEYS.eventMembers("other"))).toBe(false);
  });

  it("joining refreshes members and own membership", async () => {
    const { client, result } = await setup(() => useJoinEvent());
    await act(async () => {
      await result.current.mutateAsync({ eventId: "e1", userId: "u2" });
    });
    expect(service.joinEvent).toHaveBeenCalledWith("e1", "u2", undefined);
    expect(invalidated(client, members)).toBe(true);
    expect(invalidated(client, membership)).toBe(true);
  });

  it("removing refreshes the member list", async () => {
    const { client, result } = await setup(() => useRemoveEventMember());
    await act(async () => {
      await result.current.mutateAsync({ eventId: "e1", userId: "u2" });
    });
    expect(service.removeEventMember).toHaveBeenCalledWith("e1", "u2");
    expect(invalidated(client, members)).toBe(true);
  });

  it("removing also refreshes the removed user's membership", async () => {
    const { client, result } = await setup(() => useRemoveEventMember());
    await act(async () => {
      await result.current.mutateAsync({ eventId: "e1", userId: "u2" });
    });
    expect(invalidated(client, membership)).toBe(true);
  });

  it("a failed change leaves the cache alone", async () => {
    service.joinEvent.mockRejectedValue(new Error("denied"));
    const { client, result } = await setup(() => useJoinEvent());
    await act(async () => {
      await expect(
        result.current.mutateAsync({ eventId: "e1", userId: "u2" }),
      ).rejects.toThrow("denied");
    });
    expect(invalidated(client, members)).toBe(false);
  });
});

describe("round lifecycle", () => {
  it("adding a winner refreshes the wall of fame", async () => {
    const { client, wrapper } = createWrapper();
    client.setQueryData(KEYS.wallOfFame, []);
    const { result } = await renderHook(() => useAddToWallOfFame(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ eventId: "e1", winnerId: "u1", totalBeers: 5 });
    });
    expect(service.addToWallOfFame).toHaveBeenCalledWith("e1", "u1", 5);
    expect(invalidated(client, KEYS.wallOfFame)).toBe(true);
  });

  it("a started round succeeds even when announcing it fails", async () => {
    service.startEventInSupabase.mockResolvedValue({
      id: "e1",
      name: "Night Out",
      created_by: "u1",
    } as any);
    (enqueueNewRoundNotifications as jest.Mock).mockRejectedValue(new Error("offline"));
    const { client, wrapper } = createWrapper();
    client.setQueryData(KEYS.activeEvent, {});
    const { result } = await renderHook(() => useStartEvent(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ name: "Night Out", userId: "u1", passType: "day" });
    });
    expect(enqueueNewRoundNotifications).toHaveBeenCalledWith("e1", "Night Out", "u1");
    expect(invalidated(client, KEYS.activeEvent)).toBe(true);
  });

  it("closing refreshes active round and wall of fame", async () => {
    const { client, wrapper } = createWrapper();
    client.setQueryData(KEYS.activeEvent, {});
    client.setQueryData(KEYS.wallOfFame, []);
    const { result } = await renderHook(() => useCloseEvent(), { wrapper });
    await act(async () => void (await result.current.mutateAsync({ id: "e1" } as any)));
    expect(invalidated(client, KEYS.activeEvent)).toBe(true);
    expect(invalidated(client, KEYS.wallOfFame)).toBe(true);
  });
});
