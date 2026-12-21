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

/**
 * React Query hooks for report / block / moderation (Guideline 1.2).
 */

export const MODERATION_QUERY_KEYS = {
  all: ["moderation"] as const,
  blocks: ["moderation", "blocks"] as const,
  myReports: ["moderation", "my-reports"] as const,
  reports: (status: ReportStatus) =>
    ["moderation", "reports", status] as const,
};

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

export function useBlockedUsers(enabled = true) {
  return useQuery({
    queryKey: MODERATION_QUERY_KEYS.blocks,
    queryFn: getBlockedUsers,
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useMyReportedContent(enabled = true) {
  return useQuery({
    queryKey: MODERATION_QUERY_KEYS.myReports,
    queryFn: getMyReportedContent,
    enabled,
    staleTime: 60 * 1000,
  });
}

/** Ids to hide from the viewer: blocked members and own reported UGC. */
export function useHiddenContent() {
  const blocks = useBlockedUsers();
  const reports = useMyReportedContent();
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

export function useReportContent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ReportContentInput) => reportContent(input),
    onSuccess: (result, input) => {
      if (!result.ok) return;
      // Hide the reported content for the reporter immediately.
      queryClient.setQueryData<MyReportedContent>(
        MODERATION_QUERY_KEYS.myReports,
        (old = EMPTY_REPORTS) => {
          const key = REPORT_TARGET_TO_KEY[input.targetType];
          const existing = old[key] ?? [];
          if (existing.includes(input.targetId)) return old;
          return { ...old, [key]: [...existing, input.targetId] };
        },
      );
      queryClient.invalidateQueries({
        queryKey: MODERATION_QUERY_KEYS.myReports,
      });
    },
  });
}

export function useBlockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId }: { userId: string; name?: string | null }) =>
      blockUser(userId),
    onMutate: async ({ userId, name }) => {
      await queryClient.cancelQueries({ queryKey: MODERATION_QUERY_KEYS.blocks });
      const previous = queryClient.getQueryData<BlockedUser[]>(
        MODERATION_QUERY_KEYS.blocks,
      );
      queryClient.setQueryData<BlockedUser[]>(
        MODERATION_QUERY_KEYS.blocks,
        (old = []) =>
          old.some((b) => b.userId === userId)
            ? old
            : [{ userId, name: name ?? null }, ...old],
      );
      return { previous };
    },
    onError: (_e, _vars, context) => {
      queryClient.setQueryData(MODERATION_QUERY_KEYS.blocks, context?.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: MODERATION_QUERY_KEYS.blocks });
    },
  });
}

export function useUnblockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => unblockUser(userId),
    onMutate: async (userId) => {
      await queryClient.cancelQueries({ queryKey: MODERATION_QUERY_KEYS.blocks });
      const previous = queryClient.getQueryData<BlockedUser[]>(
        MODERATION_QUERY_KEYS.blocks,
      );
      queryClient.setQueryData<BlockedUser[]>(
        MODERATION_QUERY_KEYS.blocks,
        (old = []) => old.filter((b) => b.userId !== userId),
      );
      return { previous };
    },
    onError: (_e, _userId, context) => {
      queryClient.setQueryData(MODERATION_QUERY_KEYS.blocks, context?.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: MODERATION_QUERY_KEYS.blocks });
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
