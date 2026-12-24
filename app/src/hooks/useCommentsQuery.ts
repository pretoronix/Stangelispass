import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getComments,
  getCommentCount,
  addComment,
  updateComment,
  deleteComment,
} from "@/services/comments";
import type { CommentInput, CommentUpdate, User } from "@/services/types";
import { isTimeoutError } from "@/utils/timeoutFetch";

/**
 * React Query hooks for comments operations
 * Follows the same patterns as useBeersQuery.ts with optimistic updates
 */

export const COMMENT_QUERY_KEYS = {
  all: ["comments"] as const,
  byBeer: (beerId: string) => ["comments", beerId] as const,
  count: (beerId: string) => ["comments", "count", beerId] as const,
};

/**
 * Hook to fetch comments for a specific beer
 */
export function useComments(beerId: string, enabled = true) {
  const isValidBeerId = !!beerId && !beerId.startsWith("temp-");
  return useQuery({
    queryKey: COMMENT_QUERY_KEYS.byBeer(beerId),
    queryFn: () => getComments(beerId),
    enabled: enabled && isValidBeerId,
    staleTime: 10 * 1000, // Comments are relatively fresh for 10 seconds
  });
}

/**
 * Hook to fetch comment count for a specific beer
 */
export function useCommentCount(beerId: string, enabled = true) {
  const isValidBeerId = !!beerId && !beerId.startsWith("temp-");
  return useQuery({
    queryKey: COMMENT_QUERY_KEYS.count(beerId),
    queryFn: () => getCommentCount(beerId),
    enabled: enabled && isValidBeerId,
    staleTime: 30 * 1000, // Count changes less frequently
  });
}

/**
 * Mutation hook to add a new comment with optimistic updates
 */
export function useAddComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CommentInput) => addComment(input),
    // Waiting for a silent server a second time helps nobody.
    retry: (failures, error) => failures < 1 && !isTimeoutError(error),

    // Optimistic update
    onMutate: async (input) => {
      const queryKey = COMMENT_QUERY_KEYS.byBeer(input.beer_id);
      const countKey = COMMENT_QUERY_KEYS.count(input.beer_id);

      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey });
      await queryClient.cancelQueries({ queryKey: countKey });

      // Snapshot previous values
      const previousComments = queryClient.getQueryData(queryKey);
      const previousCount = queryClient.getQueryData(countKey);

      // Optimistically add comment
      queryClient.setQueryData<any[]>(queryKey, (old = []) => {
        const optimisticComment = {
          id: `temp-${Date.now()}`,
          beer_id: input.beer_id,
          user_id: input.user_id,
          text: input.text,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          user: queryClient
            .getQueryData<User[]>(["users"])
            ?.find((user) => user.id === input.user_id),
        };
        return [...old, optimisticComment];
      });

      // Optimistically update count
      queryClient.setQueryData<number>(countKey, (old = 0) => old + 1);

      return { previousComments, previousCount };
    },

    // Rollback on error
    onError: (error, variables, context) => {
      if (!context) return;
      const snapshots = [
        [COMMENT_QUERY_KEYS.byBeer(variables.beer_id), context.previousComments],
        [COMMENT_QUERY_KEYS.count(variables.beer_id), context.previousCount],
      ] as const;
      for (const [queryKey, data] of snapshots) {
        // setQueryData ignores `undefined`, so a cold cache has to be reset.
        if (data === undefined) {
          queryClient.resetQueries({ queryKey, exact: true });
        } else {
          queryClient.setQueryData(queryKey, data);
        }
        // The comment may have been stored although the answer is missing.
        if (isTimeoutError(error)) queryClient.invalidateQueries({ queryKey });
      }
    },

    onSuccess: (data, variables) => {
      // Invalidate to get real data with user info
      queryClient.invalidateQueries({
        queryKey: COMMENT_QUERY_KEYS.byBeer(variables.beer_id),
      });
      queryClient.invalidateQueries({
        queryKey: COMMENT_QUERY_KEYS.count(variables.beer_id),
      });
    },
  });
}

/**
 * Mutation hook to update an existing comment
 */
export function useUpdateComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      commentId,
      update,
    }: {
      commentId: string;
      update: CommentUpdate;
    }) => updateComment(commentId, update),

    onSuccess: () => {
      // Invalidate all comment queries (we don't know which beer without fetching)
      queryClient.invalidateQueries({ queryKey: COMMENT_QUERY_KEYS.all });
    },
  });
}

/**
 * Mutation hook to delete a comment with optimistic updates
 */
export function useDeleteComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (commentId: string) => deleteComment(commentId),

    // Optimistic update
    onMutate: async (commentId) => {
      // Cancel all comment queries
      await queryClient.cancelQueries({ queryKey: COMMENT_QUERY_KEYS.all });

      // Snapshot all comments
      const previousComments = queryClient.getQueriesData({
        queryKey: COMMENT_QUERY_KEYS.all,
      });

      // Find which beer(s) contained this comment before removing it
      const affectedBeerIds = new Set<string>();
      for (const [key, data] of previousComments) {
        if (
          Array.isArray(key) &&
          key[0] === "comments" &&
          key[1] !== "count" &&
          typeof key[1] === "string" &&
          Array.isArray(data) &&
          data.some((comment: any) => comment?.id === commentId)
        ) {
          affectedBeerIds.add(key[1]);
        }
      }

      // Optimistically remove from all lists
      // ["comments"] also matches the numeric count keys: only touch lists.
      queryClient.setQueriesData(
        { queryKey: COMMENT_QUERY_KEYS.all },
        (old: unknown) =>
          Array.isArray(old)
            ? old.filter((comment: any) => comment?.id !== commentId)
            : old,
      );

      // Optimistically decrement numeric count for affected beers
      affectedBeerIds.forEach((beerId) => {
        queryClient.setQueryData<number>(
          COMMENT_QUERY_KEYS.count(beerId),
          (old) => (typeof old === "number" ? Math.max(0, old - 1) : old),
        );
      });

      return { previousComments };
    },

    // Rollback on error
    onError: (error, commentId, context) => {
      if (context?.previousComments) {
        context.previousComments.forEach(([queryKey, data]) => {
          if (data === undefined) {
            queryClient.resetQueries({ queryKey, exact: true });
          } else {
            queryClient.setQueryData(queryKey, data);
          }
        });
      }
    },

    onSuccess: () => {
      // Invalidate to sync with server
      queryClient.invalidateQueries({ queryKey: COMMENT_QUERY_KEYS.all });
    },
  });
}
