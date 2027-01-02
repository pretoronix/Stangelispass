import React, { useState } from "react";
import * as SecureStore from "expo-secure-store";
import { render, renderHook, act, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  MODERATION_QUERY_KEYS,
  useBlockUser,
  useHiddenContent,
  useReportContent,
  useUnblockUser,
} from "@/hooks/useModeration";
import { useCurrentUser } from "@/hooks/useCurrentUser";

const mockReportContent = jest.fn();
const mockBlockUser = jest.fn();
const mockUnblockUser = jest.fn();
const mockGetBlockedUsers = jest.fn();
const mockGetMyReportedContent = jest.fn();

jest.mock("@/services/moderation", () => ({
  reportContent: (...a: any[]) => mockReportContent(...a),
  blockUser: (...a: any[]) => mockBlockUser(...a),
  unblockUser: (...a: any[]) => mockUnblockUser(...a),
  getBlockedUsers: (...a: any[]) => mockGetBlockedUsers(...a),
  getMyReportedContent: (...a: any[]) => mockGetMyReportedContent(...a),
  adminListReports: jest.fn(),
  resolveReport: jest.fn(),
  adminDeleteComment: jest.fn(),
}));

jest.mock("@/services/comments", () => ({}));

const makeWrapper = () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, Wrapper };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGetBlockedUsers.mockResolvedValue([]);
  mockGetMyReportedContent.mockResolvedValue({
    commentIds: [],
    profileIds: [],
    momentIds: [],
    pollIds: [],
    vipQuoteIds: [],
  });
});

describe("useModeration", () => {
  test("useHiddenContent combines blocked members and own reported content", async () => {
    mockGetBlockedUsers.mockResolvedValue([{ userId: "u2", name: "Bob" }]);
    mockGetMyReportedContent.mockResolvedValue({
      commentIds: ["c9"],
      profileIds: ["p2"],
      momentIds: ["m1"],
      pollIds: ["pl1"],
      vipQuoteIds: ["q1"],
    });
    const { Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useHiddenContent(), {
      wrapper: Wrapper,
    });
    await waitFor(() =>
      expect(result.current).toEqual({
        blockedUserIds: ["u2"],
        reportedCommentIds: ["c9"],
        reportedProfileIds: ["p2"],
        reportedMomentIds: ["m1"],
        reportedPollIds: ["pl1"],
        reportedVipQuoteIds: ["q1"],
      }),
    );
  });

  test("a successful report hides the content for the reporter immediately", async () => {
    mockReportContent.mockResolvedValue({ ok: true });
    // Keep the refetch from overwriting the optimistic entry.
    mockGetMyReportedContent.mockImplementation(
      () => new Promise(() => undefined),
    );
    const { client, Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useReportContent(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({
        reporterId: "p1",
        targetType: "comment",
        targetId: "c1",
        reason: "spam",
      });
    });

    expect(
      client.getQueryData(MODERATION_QUERY_KEYS.myReports),
    ).toEqual({
      commentIds: ["c1"],
      profileIds: [],
      momentIds: [],
      pollIds: [],
      vipQuoteIds: [],
    });

    await act(async () => {
      await result.current.mutateAsync({
        reporterId: "p1",
        targetType: "moment",
        targetId: "m1",
        reason: "inappropriate",
      });
    });

    expect(
      client.getQueryData(MODERATION_QUERY_KEYS.myReports),
    ).toEqual({
      commentIds: ["c1"],
      profileIds: [],
      momentIds: ["m1"],
      pollIds: [],
      vipQuoteIds: [],
    });
  });

  test("a refused report hides nothing", async () => {
    mockReportContent.mockResolvedValue({ ok: false, reason: "failed" });
    const { client, Wrapper } = makeWrapper();
    const { result } = await renderHook(() => useReportContent(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await result.current.mutateAsync({
        reporterId: "p1",
        targetType: "comment",
        targetId: "c1",
        reason: "spam",
      });
    });
    expect(client.getQueryData(MODERATION_QUERY_KEYS.myReports)).toBeUndefined();
  });

  test("blocking adds the member optimistically", async () => {
    let resolveBlock: () => void = () => undefined;
    mockBlockUser.mockImplementation(
      () => new Promise<void>((r) => (resolveBlock = r)),
    );
    const { client, Wrapper } = makeWrapper();
    client.setQueryData(MODERATION_QUERY_KEYS.blocks, []);

    const block = await renderHook(() => useBlockUser(), { wrapper: Wrapper });
    await act(async () => {
      block.result.current.mutate({ userId: "u2", name: "Bob" });
    });
    await waitFor(() =>
      expect(client.getQueryData(MODERATION_QUERY_KEYS.blocks)).toEqual([
        { userId: "u2", name: "Bob" },
      ]),
    );
    await act(async () => resolveBlock());
  });

  test("unblocking removes the member", async () => {
    mockUnblockUser.mockResolvedValue(undefined);
    mockGetBlockedUsers.mockResolvedValue([]);
    const { client, Wrapper } = makeWrapper();
    client.setQueryData(MODERATION_QUERY_KEYS.blocks, [
      { userId: "u2", name: "Bob" },
    ]);
    const unblock = await renderHook(() => useUnblockUser(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await unblock.result.current.mutateAsync("u2");
    });
    expect(client.getQueryData(MODERATION_QUERY_KEYS.blocks)).toEqual([]);
    expect(mockUnblockUser).toHaveBeenCalledWith("u2");
  });

  test("scopes blocks and reports by currentUser id so switching profiles never leaks", async () => {
    const { client, Wrapper } = makeWrapper();
    client.setQueryData(["currentUser"], { id: "u1" });
    client.setQueryData(MODERATION_QUERY_KEYS.blocksFor("u1"), [
      { userId: "blocked-by-u1", name: "X" },
    ]);
    client.setQueryData(MODERATION_QUERY_KEYS.blocksFor("u2"), []);
    client.setQueryData(MODERATION_QUERY_KEYS.myReportsFor("u1"), {
      commentIds: ["c-u1"],
      profileIds: [],
      momentIds: [],
      pollIds: [],
      vipQuoteIds: [],
    });
    client.setQueryData(MODERATION_QUERY_KEYS.myReportsFor("u2"), {
      commentIds: [],
      profileIds: [],
      momentIds: [],
      pollIds: [],
      vipQuoteIds: [],
    });
    mockGetBlockedUsers.mockResolvedValue([]);

    const { result } = await renderHook(() => useHiddenContent(), {
      wrapper: Wrapper,
    });
    expect(result.current.blockedUserIds).toEqual(["blocked-by-u1"]);
    expect(result.current.reportedCommentIds).toEqual(["c-u1"]);

    await act(async () => {
      client.setQueryData(["currentUser"], { id: "u2" });
    });
    await waitFor(() => expect(result.current.blockedUserIds).toEqual([]));
    expect(result.current.reportedCommentIds).toEqual([]);
  });

  test("reading who is signed in never signs them out", async () => {
    const stored = { id: "u1", name: "Ann" };
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(
      JSON.stringify(stored),
    );
    const { client, Wrapper } = makeWrapper();
    // The app root, and a screen below it that renders again on its own.
    let renderAgain = () => undefined as void;
    const Screen = () => {
      const [, setTick] = useState(0);
      renderAgain = () => setTick((tick) => tick + 1);
      useHiddenContent();
      return null;
    };
    const Root = () => {
      useCurrentUser();
      return <Screen />;
    };
    await render(<Root />, { wrapper: Wrapper });
    await waitFor(() =>
      expect(client.getQueryData(["currentUser"])).toEqual(stored),
    );
    await act(async () => renderAgain());
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["currentUser"] });
    });
    expect(client.getQueryData(["currentUser"])).toEqual(stored);
  });
});
