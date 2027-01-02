import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as comments from "@/services/comments";
import {
  COMMENT_QUERY_KEYS as KEYS,
  useAddComment,
  useCommentCount,
  useComments,
  useUpdateComment,
  useDeleteComment,
} from "@/hooks/useCommentsQuery";

jest.mock("@/services/comments", () => ({
  getComments: jest.fn(),
  getCommentCount: jest.fn(),
  addComment: jest.fn(),
  updateComment: jest.fn(),
  deleteComment: jest.fn(),
}));
const service = comments as jest.Mocked<typeof comments>;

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

const input = { beer_id: "b1", user_id: "u1", text: "Prost" };
const existing = { id: "c1", text: "Hoi" };

beforeEach(() => jest.resetAllMocks());

describe("reading comments", () => {
  it("loads list and count of a beer", async () => {
    service.getComments.mockResolvedValue([existing] as any);
    service.getCommentCount.mockResolvedValue(1);
    const { wrapper } = createWrapper();
    const { result } = await renderHook(
      () => ({ list: useComments("b1"), count: useCommentCount("b1") }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.list.data).toEqual([existing]);
      expect(result.current.count.data).toBe(1);
    });
    expect(service.getComments).toHaveBeenCalledWith("b1");
    expect(service.getCommentCount).toHaveBeenCalledWith("b1");
  });

  it("does not ask the server about unsaved beers", async () => {
    const { wrapper } = createWrapper();
    await renderHook(
      () => {
        useComments("temp-1");
        useCommentCount("temp-1");
        useComments("");
        useCommentCount("b1", false);
      },
      { wrapper },
    );
    expect(service.getComments).not.toHaveBeenCalled();
    expect(service.getCommentCount).not.toHaveBeenCalled();
  });
});

describe("useAddComment", () => {
  it("shows the comment immediately, then marks list and count stale", async () => {
    let resolve: (value: any) => void = () => undefined;
    service.addComment.mockReturnValue(new Promise((r) => (resolve = r)));
    const { client, wrapper } = createWrapper();
    client.setQueryData(KEYS.byBeer("b1"), [existing]);
    client.setQueryData(KEYS.count("b1"), 1);
    const { result } = await renderHook(() => useAddComment(), { wrapper });
    await act(async () => result.current.mutate(input));

    expect(client.getQueryData(KEYS.byBeer("b1"))).toEqual([
      existing,
      expect.objectContaining({ ...input, id: expect.stringMatching(/^temp-/) }),
    ]);
    expect(client.getQueryData(KEYS.count("b1"))).toBe(2);

    await act(async () => resolve({ id: "c2" }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(service.addComment).toHaveBeenCalledWith(input);
    expect(client.getQueryState(KEYS.byBeer("b1"))?.isInvalidated).toBe(true);
    expect(client.getQueryState(KEYS.count("b1"))?.isInvalidated).toBe(true);
  });

  it("restores list and count on failure", async () => {
    service.addComment.mockRejectedValue(new Error("denied"));
    const { client, wrapper } = createWrapper();
    client.setQueryData(KEYS.byBeer("b1"), [existing]);
    client.setQueryData(KEYS.count("b1"), 0);
    const { result } = await renderHook(() => useAddComment(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync(input)).rejects.toThrow("denied");
    });
    expect(client.getQueryData(KEYS.byBeer("b1"))).toEqual([existing]);
    expect(client.getQueryData(KEYS.count("b1"))).toBe(0);
  });

  it("drops the optimistic comment when the cache was cold", async () => {
    service.addComment.mockRejectedValue(new Error("denied"));
    const { client, wrapper } = createWrapper();
    const { result } = await renderHook(() => useAddComment(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(input).catch(() => undefined);
    });
    expect(client.getQueryData(KEYS.byBeer("b1")) ?? []).toEqual([]);
    expect(client.getQueryData(KEYS.count("b1")) ?? 0).toBe(0);
  });
});

it("useUpdateComment saves and refreshes every comment query", async () => {
  service.updateComment.mockResolvedValue({ id: "c1" } as any);
  const { client, wrapper } = createWrapper();
  client.setQueryData(KEYS.byBeer("b1"), [existing]);
  const { result } = await renderHook(() => useUpdateComment(), { wrapper });
  await act(async () => {
    await result.current.mutateAsync({ commentId: "c1", update: { text: "neu" } });
  });
  expect(service.updateComment).toHaveBeenCalledWith("c1", { text: "neu" });
  expect(client.getQueryState(KEYS.byBeer("b1"))?.isInvalidated).toBe(true);
});

it("useDeleteComment restores list and count on failure", async () => {
  service.deleteComment.mockRejectedValue(new Error("denied"));
  const { client, wrapper } = createWrapper();
  client.setQueryData(KEYS.byBeer("b1"), [existing]);
  client.setQueryData(KEYS.count("b1"), 1);
  const { result } = await renderHook(() => useDeleteComment(), { wrapper });
  await act(async () => {
    await expect(result.current.mutateAsync("c1")).rejects.toThrow("denied");
  });
  expect(client.getQueryData(KEYS.byBeer("b1"))).toEqual([existing]);
  expect(client.getQueryData(KEYS.count("b1"))).toBe(1);
});

// The request that brings it is cancelled while a comment is being saved.
describe("a comment of somebody else during a failed", () => {
  const other = { id: "c2", text: "Zum Wohl" };
  const setup = async (useChange: () => { mutateAsync: (v: any) => Promise<any> }) => {
    service.getComments.mockResolvedValue([existing] as any);
    service.getCommentCount.mockResolvedValue(1);
    const { wrapper } = createWrapper();
    const { result } = await renderHook(
      () => ({
        list: useComments("b1"),
        count: useCommentCount("b1"),
        change: useChange(),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.list.data).toEqual([existing]));
    await waitFor(() => expect(result.current.count.data).toBe(1));
    service.getComments.mockResolvedValue([existing, other] as any);
    service.getCommentCount.mockResolvedValue(2);
    return result;
  };

  it("send appears", async () => {
    service.addComment.mockRejectedValue(new Error("denied"));
    const result = await setup(useAddComment);
    await act(async () => {
      await result.current.change.mutateAsync(input).catch(() => undefined);
    });
    await waitFor(() =>
      expect(result.current.list.data).toEqual([existing, other]),
    );
    await waitFor(() => expect(result.current.count.data).toBe(2));
  });

  it("removal appears", async () => {
    service.deleteComment.mockRejectedValue(new Error("denied"));
    const result = await setup(useDeleteComment);
    await act(async () => {
      await result.current.change.mutateAsync("c1").catch(() => undefined);
    });
    await waitFor(() =>
      expect(result.current.list.data).toEqual([existing, other]),
    );
    await waitFor(() => expect(result.current.count.data).toBe(2));
  });
});
