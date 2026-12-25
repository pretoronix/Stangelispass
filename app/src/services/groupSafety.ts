import { Platform } from "react-native";
import { supabase, isSupabaseConfigured } from "./client";
import { reportError } from "@/utils/logger";
import { checkCommentText } from "./contentFilter";

export const MAX_MEETING_POINT_LENGTH = 120;
export const MAX_MEETING_POINT_NOTE_LENGTH = 120;

export const MISSING_SCHEMA_CODES = new Set([
  "PGRST205",
  "42P01",
  "PGRST202",
  "42883",
]);

const isMissingSchemaError = (err: unknown): boolean => {
  const code = (err as { code?: string } | null)?.code;
  return !!code && MISSING_SCHEMA_CODES.has(code);
};

export interface SafeHomeMember {
  userId: string;
  name: string;
  safeHomeAt?: string | null;
}

export interface SafeHomeSummary {
  safeMembers: SafeHomeMember[];
  totalMembers: number;
  safeCount: number;
  isCurrentUserSafe: boolean;
}

export function buildMapsSearchUrl(
  location: string,
  platform?: string,
): string {
  const encoded = encodeURIComponent(location.trim());
  const targetPlatform = platform ?? Platform.OS;

  if (targetPlatform === "ios") {
    return `https://maps.apple.com/?q=${encoded}`;
  }
  if (targetPlatform === "android") {
    return `geo:0,0?q=${encoded}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encoded}`;
}

export function summarizeSafeHomeMembers(
  members: SafeHomeMember[],
  currentUserId?: string | null,
): SafeHomeSummary {
  const safeMembers = members.filter(
    (m) => typeof m.safeHomeAt === "string" && m.safeHomeAt.trim().length > 0,
  );
  const isCurrentUserSafe = Boolean(
    currentUserId && safeMembers.some((m) => m.userId === currentUserId),
  );

  return {
    safeMembers,
    totalMembers: members.length,
    safeCount: safeMembers.length,
    isCurrentUserSafe,
  };
}

export async function setEventMeetingPoint(params: {
  eventId: string;
  callerId: string;
  location: string | null;
  note?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  const trimmedLocation = (params.location ?? "").trim();
  const trimmedNote = (params.note ?? "").trim();

  if (trimmedLocation.length > MAX_MEETING_POINT_LENGTH) {
    return {
      success: false,
      error: `Meeting point must be ${MAX_MEETING_POINT_LENGTH} characters or fewer.`,
    };
  }

  if (trimmedNote.length > MAX_MEETING_POINT_NOTE_LENGTH) {
    return {
      success: false,
      error: `Meeting point note must be ${MAX_MEETING_POINT_NOTE_LENGTH} characters or fewer.`,
    };
  }

  if (trimmedLocation) {
    const check = checkCommentText(trimmedLocation);
    if (!check.ok) {
      return { success: false, error: check.message };
    }
  }

  if (trimmedNote) {
    const check = checkCommentText(trimmedNote);
    if (!check.ok) {
      return { success: false, error: check.message };
    }
  }

  if (!isSupabaseConfigured) {
    return {
      success: false,
      error: "Meeting point requires a server connection.",
    };
  }

  try {
    const { error } = await (supabase as any).rpc("set_event_meeting_point", {
      p_event_id: params.eventId,
      p_caller_id: params.callerId,
      p_location: trimmedLocation || null,
      p_note: trimmedLocation ? trimmedNote || null : null,
    });

    if (error) {
      return {
        success: false,
        error: isMissingSchemaError(error)
          ? "Meeting point is not enabled on the server yet."
          : error.message || "Could not update meeting point.",
      };
    }

    return { success: true };
  } catch (e: unknown) {
    const err = e as Error;
    reportError(err, {
      scope: "group_safety",
      action: "set_event_meeting_point",
      metadata: { eventId: params.eventId },
    });
    return {
      success: false,
      error: err?.message || "Could not update meeting point.",
    };
  }
}

export async function setMemberSafeHome(params: {
  eventId: string;
  userId: string;
  isSafeHome: boolean;
}): Promise<{ success: boolean; safeHomeAt?: string | null; error?: string }> {
  if (!isSupabaseConfigured) {
    return {
      success: false,
      error: "Home safe check-in requires a server connection.",
    };
  }

  try {
    const { data, error } = await (supabase as any).rpc(
      "set_member_safe_home",
      {
        p_event_id: params.eventId,
        p_user_id: params.userId,
        p_is_safe_home: params.isSafeHome,
      },
    );

    if (error) {
      return {
        success: false,
        error: isMissingSchemaError(error)
          ? "Home safe check-in is not enabled on the server yet."
          : error.message || "Could not update check-in status.",
      };
    }

    const safeHomeAt =
      data && typeof data === "object" && "safe_home_at" in data
        ? ((data as { safe_home_at?: string | null }).safe_home_at ?? null)
        : null;

    return { success: true, safeHomeAt };
  } catch (e: unknown) {
    const err = e as Error;
    reportError(err, {
      scope: "group_safety",
      action: "set_member_safe_home",
      metadata: { eventId: params.eventId },
    });
    return {
      success: false,
      error: err?.message || "Could not update check-in status.",
    };
  }
}
