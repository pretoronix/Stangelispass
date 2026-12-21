/**
 * useDeleteComment updates every query under ["comments"] by prefix, which
 * includes the numeric count keys (["comments", "count", beerId]).
 */
import React from "react";
import { renderHook, act } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  COMMENT_QUERY_KEYS,
  useDeleteComment,
} from "@/hooks/useCommentsQuery";

jest.mock("@/services/comments", () => ({
  getComments: jest.fn(),
  getCommentCount: jest.fn(),
  addComment: jest.fn(),
  updateComment: jest.fn(),
  deleteComment: jest.fn(async () => true),
}));

const { deleteComment } = jest.requireMock("@/services/comments") as {
  deleteComment: jest.Mock;
};

describe("useDeleteComment cache updates", () => {
  let queryClient: QueryClient;
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    jest.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
  });

  afterEach(() => queryClient.clear());

  it("removes the comment from lists and optimistically decrements affected count", async () => {
    queryClient.setQueryData(COMMENT_QUERY_KEYS.byBeer("b1"), [
      { id: "c1" },
      { id: "c2" },
    ]);
    queryClient.setQueryData(COMMENT_QUERY_KEYS.count("b1"), 2);
    queryClient.setQueryData(COMMENT_QUERY_KEYS.count("b2"), 5);

    const { result } = await renderHook(() => useDeleteComment(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("c1");
    });

    expect(deleteComment).toHaveBeenCalledWith("c1");
    expect(queryClient.getQueryData(COMMENT_QUERY_KEYS.byBeer("b1"))).toEqual(
      [{ id: "c2" }],
    );
    expect(queryClient.getQueryData(COMMENT_QUERY_KEYS.count("b1"))).toBe(1);
    expect(queryClient.getQueryData(COMMENT_QUERY_KEYS.count("b2"))).toBe(5);
  });

  it("never decrements comment count below zero", async () => {
    queryClient.setQueryData(COMMENT_QUERY_KEYS.byBeer("b1"), [{ id: "c1" }]);
    queryClient.setQueryData(COMMENT_QUERY_KEYS.count("b1"), 0);

    const { result } = await renderHook(() => useDeleteComment(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("c1");
    });

    expect(queryClient.getQueryData(COMMENT_QUERY_KEYS.count("b1"))).toBe(0);
  });
});
