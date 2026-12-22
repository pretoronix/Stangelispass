import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  adminDeleteComment,
  adminListReports,
  blockUser,
  getBlockedUsers,
  resolveReport,
  unblockUser,
} from "@/services/moderation";
import { sendAdminBroadcast } from "@/services/notifications";
import { addToast, getToastCount, removeToast } from "@/services/wallOfFame";
import {
  MODERATION_QUERY_KEYS as KEYS,
  useAdminDeleteComment,
  useBlockUser,
  useContentReports,
  useResolveReport,
  useUnblockUser,
} from "@/hooks/useModeration";
import { useSendBroadcast } from "@/hooks/useNotificationsQuery";
import { useBeerClink, useToastCount } from "@/hooks/useWallOfFame";
import { useUsers } from "@/hooks/useUsers";
import { reportError } from "@/utils/logger";
import * as Haptics from "expo-haptics";

jest.mock("@/services/moderation", () => ({
  adminDeleteComment: jest.fn(),
  adminListReports: jest.fn(),
  blockUser: jest.fn(),
  getBlockedUsers: jest.fn(),
  getMyReportedContent: jest.fn(),
  reportContent: jest.fn(),
  resolveReport: jest.fn(),
  unblockUser: jest.fn(),
}));
jest.mock("@/services/comments", () => ({}));
jest.mock("@/services/notifications", () => ({ sendAdminBroadcast: jest.fn() }));
jest.mock("@/services/wallOfFame", () => ({
  addToast: jest.fn(),
  removeToast: jest.fn(),
  getToastCount: jest.fn(),
}));
const mockApp = { users: [{ id: "u1" }], loading: false, refreshUsers: jest.fn() };
jest.mock("@/providers/AppProvider", () => ({
  useApp: () => ({ ...mockApp, currentUser: null }),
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

const invalidated = (client: QueryClient, key: readonly unknown[]) =>
  client.getQueryState(key)?.isInvalidated;
const mocked = (fn: unknown) => fn as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mocked(Haptics.impactAsync).mockResolvedValue(undefined);
});

describe("admin moderation", () => {
  it("lists reports of one status, only when enabled", async () => {
    mocked(adminListReports).mockResolvedValue([{ id: "r1" }]);
    const { wrapper } = createWrapper();
    const { result, rerender } = await renderHook(
      ({ enabled }: { enabled: boolean }) => useContentReports(enabled, "dismissed"),
      { wrapper, initialProps: { enabled: false } },
    );
    expect(adminListReports).not.toHaveBeenCalled();
    await rerender({ enabled: true });
    await waitFor(() => expect(result.current.data).toEqual([{ id: "r1" }]));
    expect(adminListReports).toHaveBeenCalledWith("dismissed");
  });

  it("refreshes user content only when a report deleted something", async () => {
    mocked(resolveReport).mockResolvedValue({ ok: true });
    const { client, wrapper } = createWrapper();
    const content = [["comments", "b1"], ["event-moments", "e1"], ["event-polls", "e1"], ["event-vip-quotes", "e1"]];
    [...content, KEYS.reports("open")].forEach((key) => client.setQueryData(key, []));
    const { result } = await renderHook(() => useResolveReport(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ reportId: "r1", action: "dismiss" });
    });
    expect(invalidated(client, KEYS.reports("open"))).toBe(true);
    content.forEach((key) => expect(invalidated(client, key)).toBe(false));
    await act(async () => {
      await result.current.mutateAsync({ reportId: "r1", action: "delete_content" });
    });
    expect(resolveReport).toHaveBeenLastCalledWith("r1", "delete_content");
    content.forEach((key) => expect(invalidated(client, key)).toBe(true));
  });

  it("deletes a comment and refreshes comments and the queue", async () => {
    mocked(adminDeleteComment).mockResolvedValue(undefined);
    const { client, wrapper } = createWrapper();
    client.setQueryData(["comments", "b1"], []);
    client.setQueryData(KEYS.reports("open"), []);
    const { result } = await renderHook(() => useAdminDeleteComment(), { wrapper });
    await act(async () => void (await result.current.mutateAsync("c1")));
    expect(adminDeleteComment).toHaveBeenCalledWith("c1");
    expect(invalidated(client, ["comments", "b1"])).toBe(true);
    expect(invalidated(client, KEYS.reports("open"))).toBe(true);
  });
});

describe("blocking", () => {
  const bob = { userId: "u2", name: "Bob" };

  it("restores the block list when blocking or unblocking fails", async () => {
    mocked(blockUser).mockRejectedValue(new Error("offline"));
    mocked(unblockUser).mockRejectedValue(new Error("offline"));
    mocked(getBlockedUsers).mockResolvedValue([bob]);
    const { client, wrapper } = createWrapper();
    client.setQueryData(KEYS.blocks, [bob]);
    const states: any[] = [];
    client.getQueryCache().subscribe(() => states.push(client.getQueryData(KEYS.blocks)));
    const { result } = await renderHook(
      () => ({ block: useBlockUser(), unblock: useUnblockUser() }),
      { wrapper },
    );
    await act(async () => {
      await expect(result.current.block.mutateAsync({ userId: "u3" })).rejects.toThrow();
    });
    expect(states).toContainEqual([{ userId: "u3", name: null }, bob]);
    expect(client.getQueryData(KEYS.blocks)).toEqual([bob]);
    await act(async () => {
      await expect(result.current.unblock.mutateAsync("u2")).rejects.toThrow();
    });
    expect(states).toContainEqual([]);
    expect(client.getQueryData(KEYS.blocks)).toEqual([bob]);
  });
});

describe("useSendBroadcast", () => {
  const vars = { eventId: "e1", message: "Hi", senderId: "u1" };

  it("sends and reports refused as well as failed broadcasts", async () => {
    const { wrapper } = createWrapper();
    const { result } = await renderHook(() => useSendBroadcast(), { wrapper });
    mocked(sendAdminBroadcast).mockResolvedValueOnce({ success: true, count: 2 });
    await act(async () => {
      await expect(result.current.mutateAsync(vars)).resolves.toEqual({ success: true, count: 2 });
    });
    expect(sendAdminBroadcast).toHaveBeenCalledWith("e1", "Hi", "u1");
    expect(reportError).not.toHaveBeenCalled();

    mocked(sendAdminBroadcast).mockResolvedValueOnce({ success: false, count: 0, error: "no" });
    await act(async () => void (await result.current.mutateAsync(vars)));
    expect(reportError).toHaveBeenLastCalledWith(new Error("no"), expect.any(Object));

    const crash = new Error("crash");
    mocked(sendAdminBroadcast).mockRejectedValueOnce(crash);
    await act(async () => {
      await expect(result.current.mutateAsync(vars)).rejects.toBe(crash);
    });
    expect(reportError).toHaveBeenLastCalledWith(crash, expect.any(Object));
  });
});

describe("toasts", () => {
  it("counts toasts of an entry", async () => {
    mocked(getToastCount).mockResolvedValue(3);
    const { wrapper } = createWrapper();
    const { result } = await renderHook(() => useToastCount("w1"), { wrapper });
    await waitFor(() => expect(result.current.data).toBe(3));
    expect(getToastCount).toHaveBeenCalledWith("w1");
  });

  it("removes an own toast optimistically, without haptics hardware", async () => {
    mocked(Haptics.impactAsync).mockRejectedValue(new Error("none"));
    mocked(removeToast).mockResolvedValue(true);
    const { client, wrapper } = createWrapper();
    client.setQueryData(["user-toasts", "u1"], ["w1", "w2"]);
    client.setQueryData(["toast-count", "w1"], 1);
    const { result } = await renderHook(() => useBeerClink("u1"), { wrapper });
    await act(async () => result.current.toggleToast({ wallId: "w1", isToasted: true }));
    await waitFor(() => expect(removeToast).toHaveBeenCalledWith("w1", "u1"));
    expect(addToast).not.toHaveBeenCalled();
    expect(client.getQueryData(["user-toasts", "u1"])).toEqual(["w2"]);
    expect(client.getQueryData(["toast-count", "w1"])).toBe(0);
  });
});

it("useUsers exposes only the user slice of the app context", async () => {
  const { result } = await renderHook(() => useUsers());
  expect(result.current).toEqual(mockApp);
});
