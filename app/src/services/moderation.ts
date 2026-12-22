import { supabase } from "./client";
import { isMissingTableError } from "./helpers";
import { reportError } from "@/utils/logger";

/**
 * Report / block / moderate user-generated content (App Store Guideline 1.2).
 *
 * Server side: migration 20261219002000_ugc_reports_blocks.sql.
 *   - report_content(): caller must own the reporter profile (auth.uid()).
 *   - user_blocks: per auth identity (installation), RLS-scoped to auth.uid();
 *     hiding blocked members happens on the client.
 *   - admin_* / resolve_content_report(): admin identity only.
 */

export type ReportTargetType =
  | "comment"
  | "profile"
  | "moment"
  | "poll"
  | "vip_quote";
export type ReportReason = "spam" | "harassment" | "inappropriate" | "other";
export type ReportStatus = "open" | "dismissed" | "actioned";
export type ResolveAction = "dismiss" | "delete_content";

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: "spam", label: "Spam" },
  { value: "harassment", label: "Harassment or bullying" },
  { value: "inappropriate", label: "Inappropriate or offensive" },
  { value: "other", label: "Something else" },
];

export type ReportContentInput = {
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  note?: string | null;
};

export type ReportContentResult =
  | { ok: true }
  | {
      ok: false;
      reason: "unavailable" | "not_found" | "rate_limited" | "failed";
    };

export type MyReportedContent = {
  commentIds: string[];
  profileIds: string[];
  momentIds: string[];
  pollIds: string[];
  vipQuoteIds: string[];
};

export type ResolveReportResult = {
  ok?: boolean;
  status?: string;
  storagePath?: string | null;
};

const EMPTY_REPORTED_CONTENT: MyReportedContent = {
  commentIds: [],
  profileIds: [],
  momentIds: [],
  pollIds: [],
  vipQuoteIds: [],
};

const MOMENTS_BUCKET = "event-moments";

const removeMomentStorageObject = async (
  storagePath: string | null | undefined,
): Promise<void> => {
  if (!storagePath) return;
  try {
    const storage = (supabase as any)?.storage;
    if (storage && typeof storage.from === "function") {
      const { error: removeError } =
        (await storage.from(MOMENTS_BUCKET).remove([storagePath])) ?? {};
      if (removeError) {
        reportError(
          removeError instanceof Error
            ? removeError
            : new Error(
                (removeError as any)?.message ||
                  "Failed to remove reported moment photo from storage",
              ),
          {
            scope: "moderation",
            action: "remove_moment_storage",
            metadata: { storagePath },
          },
        );
      }
    }
  } catch (e) {
    reportError(e as Error, {
      scope: "moderation",
      action: "remove_moment_storage",
    });
  }
};

export type BlockedUser = { userId: string; name: string | null };

export type ContentReport = {
  id: string;
  createdAt: string;
  targetType: ReportTargetType;
  targetId: string;
  targetUserId: string | null;
  targetUserName: string | null;
  targetText: string | null;
  targetExists: boolean;
  reason: ReportReason;
  note: string | null;
  status: ReportStatus;
  reporterName: string | null;
};

const isMissingFunctionError = (error: any) =>
  !!error &&
  (error.code === "PGRST202" ||
    error.code === "42883" ||
    isMissingTableError(error));

const rpc = (fn: string, args?: Record<string, unknown>) =>
  args === undefined
    ? (supabase as any).rpc(fn)
    : (supabase as any).rpc(fn, args);

export const reportContent = async (
  input: ReportContentInput,
): Promise<ReportContentResult> => {
  const note = input.note?.trim() || null;
  try {
    const { data, error } = await rpc("report_content", {
      p_reporter_id: input.reporterId,
      p_target_type: input.targetType,
      p_target_id: input.targetId,
      p_reason: input.reason,
      p_note: note,
    });
    if (error) {
      if (isMissingFunctionError(error)) return { ok: false, reason: "unavailable" };
      throw error;
    }
    const result = data as { ok?: boolean; reason?: string } | null;
    if (result?.ok) return { ok: true };
    if (result?.reason === "target_not_found") {
      return { ok: false, reason: "not_found" };
    }
    if (result?.reason === "rate_limited") {
      return { ok: false, reason: "rate_limited" };
    }
    return { ok: false, reason: "failed" };
  } catch (e) {
    reportError(e as Error, { scope: "moderation", action: "report_content" });
    return { ok: false, reason: "failed" };
  }
};

export const getMyReportedContent = async (): Promise<MyReportedContent> => {
  const { data, error } = await rpc("list_my_reported_content");
  if (error) {
    if (isMissingFunctionError(error)) return { ...EMPTY_REPORTED_CONTENT };
    throw error;
  }
  const rows = (data as { target_type: string; target_id: string }[]) || [];
  return {
    commentIds: rows
      .filter((r) => r.target_type === "comment")
      .map((r) => r.target_id),
    profileIds: rows
      .filter((r) => r.target_type === "profile")
      .map((r) => r.target_id),
    momentIds: rows
      .filter((r) => r.target_type === "moment")
      .map((r) => r.target_id),
    pollIds: rows
      .filter((r) => r.target_type === "poll")
      .map((r) => r.target_id),
    vipQuoteIds: rows
      .filter((r) => r.target_type === "vip_quote")
      .map((r) => r.target_id),
  };
};

export const getBlockedUsers = async (): Promise<BlockedUser[]> => {
  const { data, error } = await (supabase.from("user_blocks" as any) as any)
    .select("blocked_user_id, blocked:users!blocked_user_id(id, name)")
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
  return ((data as any[]) || []).map((row) => ({
    userId: row.blocked_user_id,
    name: row.blocked?.name ?? null,
  }));
};

export const blockUser = async (userId: string): Promise<void> => {
  // owner_auth_id defaults to auth.uid() and RLS enforces it.
  const { error } = await (supabase.from("user_blocks" as any) as any).insert({
    blocked_user_id: userId,
  });
  if (error && error.code !== "23505") throw error;
};

export const unblockUser = async (userId: string): Promise<void> => {
  const { error } = await (supabase.from("user_blocks" as any) as any)
    .delete()
    .eq("blocked_user_id", userId);
  if (error) throw error;
};

export const adminListReports = async (
  status: ReportStatus = "open",
): Promise<ContentReport[]> => {
  const { data, error } = await rpc("admin_list_content_reports", {
    p_status: status,
  });
  if (error) throw error;
  return ((data as any[]) || []).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    targetType: r.target_type,
    targetId: r.target_id,
    targetUserId: r.target_user_id ?? null,
    targetUserName: r.target_user_name ?? null,
    targetText: r.target_text ?? null,
    targetExists: !!r.target_exists,
    reason: r.reason,
    note: r.note ?? null,
    status: r.status,
    reporterName: r.reporter_name ?? null,
  }));
};

/**
 * Short-lived URL of a reported moment photo, or null when the moment or its
 * file no longer exists. RLS lets admin identities read every moment.
 */
export const getReportedPhotoUrl = async (
  momentId: string,
): Promise<string | null> => {
  const { data, error } = await (supabase.from("event_moments" as any) as any)
    .select("storage_path")
    .eq("id", momentId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.storage_path) return null;
  const { data: signed } = await (supabase as any).storage
    .from(MOMENTS_BUCKET)
    .createSignedUrls([data.storage_path], 3600);
  return signed?.[0]?.signedUrl || null;
};

export const resolveReport = async (
  reportId: string,
  action: ResolveAction,
): Promise<ResolveReportResult> => {
  const { data, error } = await rpc("resolve_content_report", {
    p_report_id: reportId,
    p_action: action,
  });
  if (error) throw error;
  const payload = data as {
    ok?: boolean;
    status?: string;
    storage_path?: string | null;
  } | null;
  const storagePath = payload?.storage_path ?? null;
  if (action === "delete_content" && storagePath) {
    await removeMomentStorageObject(storagePath);
  }
  return {
    ok: payload?.ok,
    status: payload?.status,
    storagePath,
  };
};

export const adminDeleteComment = async (commentId: string): Promise<void> => {
  const { error } = await rpc("admin_delete_comment", {
    p_comment_id: commentId,
  });
  if (error) throw error;
};

export const adminDeleteMoment = async (
  momentId: string,
): Promise<{ storagePath: string | null }> => {
  const { data, error } = await rpc("admin_delete_moment", {
    p_moment_id: momentId,
  });
  if (error) throw error;
  const storagePath =
    (data as { storage_path?: string | null } | null)?.storage_path ?? null;
  if (storagePath) {
    await removeMomentStorageObject(storagePath);
  }
  return { storagePath };
};

export const adminDeletePoll = async (pollId: string): Promise<void> => {
  const { error } = await rpc("admin_delete_poll", {
    p_poll_id: pollId,
  });
  if (error) throw error;
};

export const adminDeleteVipQuote = async (quoteId: string): Promise<void> => {
  const { error } = await rpc("admin_delete_vip_quote", {
    p_quote_id: quoteId,
  });
  if (error) throw error;
};

/**
 * Items the viewer should not see: anything by a member blocked on this
 * device, and items the viewer has reported (hidden right away).
 */
export const filterVisibleItems = <
  T extends { id: string; user_id?: string | null },
>(
  items: T[],
  blockedUserIds: string[] = [],
  reportedIds: string[] = [],
): T[] => {
  if (!blockedUserIds.length && !reportedIds.length) return items;
  const blocked = new Set(blockedUserIds);
  const reported = new Set(reportedIds);
  return items.filter(
    (item) => (!item.user_id || !blocked.has(item.user_id)) && !reported.has(item.id),
  );
};

/**
 * Comments the viewer should not see: everything by a member blocked on this
 * device, and comments the viewer has reported (hidden right away).
 */
export const filterVisibleComments = <
  T extends { id: string; user_id: string },
>(
  comments: T[],
  hidden: { blockedUserIds: string[]; reportedCommentIds: string[] },
): T[] => {
  if (!hidden.blockedUserIds.length && !hidden.reportedCommentIds.length) {
    return comments;
  }
  const blocked = new Set(hidden.blockedUserIds);
  const reported = new Set(hidden.reportedCommentIds);
  return comments.filter((c) => !blocked.has(c.user_id) && !reported.has(c.id));
};
