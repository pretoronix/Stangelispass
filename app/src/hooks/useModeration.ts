import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminDeleteComment,
  adminListReports,
  blockUser,
  getBlockedUsers,
  getMyReportedContent,
  reportContent,
  resolveReport,
  unblockUser,
  type BlockedUser,
  type MyReportedContent,
  type ReportContentInput,
  type ReportStatus,
  type ReportTargetType,
  type ResolveAction,
} from "@/services/moderation";
import { COMMENT_QUERY_KEYS } from "./useCommentsQuery";
import { currentUserQueryOptions } from "./useCurrentUser";

/**
 * React Query hooks for report / block / moderation (Guideline 1.2).
 */

export const MODERATION_QUERY_KEYS = {
  all: ["moderation"] as const,
  blocks: ["moderation", "blocks"] as const,
  myReports: ["moderation", "my-reports"] as const,
  blocksFor: (userId?: string | null) =>
    userId
      ? (["moderation", "blocks", userId] as const)
      : (["moderation", "blocks"] as const),
  myReportsFor: (userId?: string | null) =>
    userId
      ? (["moderation", "my-reports", userId] as const)
      : (["moderation", "my-reports"] as const),
  reports: (status: ReportStatus) =>
    ["moderation", "reports", status] as const,
};

function useScopedUserId(explicitUserId?: string | null): string | null {
  const { data: currentUser } = useQuery({
    ...currentUserQueryOptions,
    enabled: false,
  });
  return explicitUserId !== undefined ? explicitUserId : (currentUser?.id ?? null);
}

const EMPTY_REPORTS: MyReportedContent = {
  commentIds: [],
  profileIds: [],
  momentIds: [],
  pollIds: [],
  vipQuoteIds: [],
};
const EMPTY_BLOCKS: BlockedUser[] = [];

const REPORT_TARGET_TO_KEY: Record<ReportTargetType, keyof MyReportedContent> =
  {
    comment: "commentIds",
    profile: "profileIds",
    moment: "momentIds",
    poll: "pollIds",
    vip_quote: "vipQuoteIds",
  };

export function useBlockedUsers(enabled = true, userId?: string | null) {
  const scopedUserId = useScopedUserId(userId);
  return useQuery({
    queryKey: MODERATION_QUERY_KEYS.blocksFor(scopedUserId),
    queryFn: getBlockedUsers,
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useMyReportedContent(enabled = true, userId?: string | null) {
  const scopedUserId = useScopedUserId(userId);
  return useQuery({
    queryKey: MODERATION_QUERY_KEYS.myReportsFor(scopedUserId),
    queryFn: getMyReportedContent,
    enabled,
    staleTime: 60 * 1000,
  });
}

/** Ids to hide from the viewer: blocked members and own reported UGC. */
export function useHiddenContent(userId?: string | null) {
  const blocks = useBlockedUsers(true, userId);
  const reports = useMyReportedContent(true, userId);
  const blockedList = blocks.data ?? EMPTY_BLOCKS;
  const reportedList = reports.data ?? EMPTY_REPORTS;
  return useMemo(
    () => ({
      blockedUserIds: blockedList.map((b) => b.userId),
      reportedCommentIds: reportedList.commentIds ?? [],
      reportedProfileIds: reportedList.profileIds ?? [],
      reportedMomentIds: reportedList.momentIds ?? [],
      reportedPollIds: reportedList.pollIds ?? [],
      reportedVipQuoteIds: reportedList.vipQuoteIds ?? [],
    }),
    [blockedList, reportedList],
  );
}

export function useReportContent(userId?: string | null) {
  const queryClient = useQueryClient();
  const scopedUserId = useScopedUserId(userId);
  return useMutation({
    mutationFn: (input: ReportContentInput) => reportContent(input),
    onSuccess: (result, input) => {
      if (!result.ok) return;
      const myReportsKey = MODERATION_QUERY_KEYS.myReportsFor(scopedUserId);
      // Hide the reported content for the reporter immediately.
      queryClient.setQueryData<MyReportedContent>(
        myReportsKey,
        (old = EMPTY_REPORTS) => {
          const key = REPORT_TARGET_TO_KEY[input.targetType];
          const existing = old[key] ?? [];
          if (existing.includes(input.targetId)) return old;
          return { ...old, [key]: [...existing, input.targetId] };
        },
      );
      queryClient.invalidateQueries({
        queryKey: myReportsKey,
      });
    },
  });
}

export function useBlockUser(userId?: string | null) {
  const queryClient = useQueryClient();
  const scopedUserId = useScopedUserId(userId);
  return useMutation({
    mutationFn: ({ userId: targetId }: { userId: string; name?: string | null }) =>
      blockUser(targetId),
    onMutate: async ({ userId: targetId, name }) => {
      const blocksKey = MODERATION_QUERY_KEYS.blocksFor(scopedUserId);
      await queryClient.cancelQueries({ queryKey: blocksKey });
      const previous = queryClient.getQueryData<BlockedUser[]>(blocksKey);
      queryClient.setQueryData<BlockedUser[]>(blocksKey, (old = []) =>
        old.some((b) => b.userId === targetId)
          ? old
          : [{ userId: targetId, name: name ?? null }, ...old],
      );
      return { previous, blocksKey };
    },
    onError: (_e, _vars, context) => {
      if (!context) return;
      if (context.previous === undefined) {
        queryClient.resetQueries({ queryKey: context.blocksKey, exact: true });
      } else {
        queryClient.setQueryData(context.blocksKey, context.previous);
      }
    },
    onSettled: (_data, _error, _vars, context) => {
      queryClient.invalidateQueries({
        queryKey: context?.blocksKey ?? MODERATION_QUERY_KEYS.blocksFor(scopedUserId),
      });
    },
  });
}

export function useUnblockUser(userId?: string | null) {
  const queryClient = useQueryClient();
  const scopedUserId = useScopedUserId(userId);
  return useMutation({
    mutationFn: (targetId: string) => unblockUser(targetId),
    onMutate: async (targetId) => {
      const blocksKey = MODERATION_QUERY_KEYS.blocksFor(scopedUserId);
      await queryClient.cancelQueries({ queryKey: blocksKey });
      const previous = queryClient.getQueryData<BlockedUser[]>(blocksKey);
      queryClient.setQueryData<BlockedUser[]>(blocksKey, (old = []) =>
        old.filter((b) => b.userId !== targetId),
      );
      return { previous, blocksKey };
    },
    onError: (_e, _targetId, context) => {
      if (!context) return;
      if (context.previous === undefined) {
        queryClient.resetQueries({ queryKey: context.blocksKey, exact: true });
      } else {
        queryClient.setQueryData(context.blocksKey, context.previous);
      }
    },
    onSettled: (_data, _error, _targetId, context) => {
      queryClient.invalidateQueries({
        queryKey: context?.blocksKey ?? MODERATION_QUERY_KEYS.blocksFor(scopedUserId),
      });
    },
  });
}

export function useContentReports(enabled: boolean, status: ReportStatus = "open") {
  return useQuery({
    queryKey: MODERATION_QUERY_KEYS.reports(status),
    queryFn: () => adminListReports(status),
    enabled,
    staleTime: 0,
  });
}

export function useResolveReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reportId, action }: { reportId: string; action: ResolveAction }) =>
      resolveReport(reportId, action),
    onSuccess: (_data, { action }) => {
      queryClient.invalidateQueries({ queryKey: MODERATION_QUERY_KEYS.all });
      if (action === "delete_content") {
        queryClient.invalidateQueries({ queryKey: COMMENT_QUERY_KEYS.all });
        queryClient.invalidateQueries({ queryKey: ["event-moments"] });
        queryClient.invalidateQueries({ queryKey: ["event-polls"] });
        queryClient.invalidateQueries({ queryKey: ["event-vip-quotes"] });
      }
    },
  });
}

export function useAdminDeleteComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) => adminDeleteComment(commentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MODERATION_QUERY_KEYS.all });
      queryClient.invalidateQueries({ queryKey: COMMENT_QUERY_KEYS.all });
    },
  });
}
