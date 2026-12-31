import { Platform } from "react-native";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { supabase, isSupabaseConfigured } from "./client";
import { reportError } from "@/utils/logger";
import { isUndecidedRequest } from "@/utils/unansweredRequest";
import { checkCommentText } from "./contentFilter";

export const MOMENTS_BUCKET = "event-moments";

export interface EventMoment {
  id: string;
  event_id: string;
  user_id: string | null;
  storage_path: string;
  caption: string | null;
  created_at: string;
  signed_url?: string | null;
}

const MISSING_SCHEMA_CODES = new Set(["PGRST205", "42P01", "PGRST202"]);
const isMissingSchemaError = (err: any) =>
  !!err?.code && MISSING_SCHEMA_CODES.has(err.code);

export function buildMomentStoragePath(
  eventId: string,
  userId: string,
  timestamp = Date.now(),
): string {
  const safeSuffix = Math.random().toString(36).slice(2, 8);
  return `${eventId}/${userId}-${timestamp}-${safeSuffix}.jpg`;
}

export async function getEventMoments(eventId: string): Promise<EventMoment[]> {
  if (!isSupabaseConfigured || !eventId) return [];
  try {
    const { data, error } = await (supabase as any)
      .from("event_moments")
      .select("*")
      .eq("event_id", eventId)
      .order("created_at", { ascending: false });

    if (error) {
      if (isMissingSchemaError(error)) return [];
      throw error;
    }

    const rows: EventMoment[] = (data ?? []) as EventMoment[];
    if (rows.length === 0) return [];

    // Resolve short-lived signed URLs for the private bucket.
    const paths = rows.map((r) => r.storage_path);
    const { data: signedList } = await (supabase as any).storage
      .from(MOMENTS_BUCKET)
      .createSignedUrls(paths, 3600);

    const urlByPath = new Map<string, string>();
    if (Array.isArray(signedList)) {
      for (const entry of signedList) {
        if (entry?.path && entry?.signedUrl) {
          urlByPath.set(entry.path, entry.signedUrl);
        }
      }
    }

    return rows.map((row) => ({
      ...row,
      signed_url: urlByPath.get(row.storage_path) ?? null,
    }));
  } catch (e) {
    reportError(e as Error, {
      scope: "moments",
      action: "get_event_moments",
      metadata: { eventId },
    });
    throw e;
  }
}

/**
 * Storage paths of uploaded photos for which nobody could say whether the
 * moment was saved. The next try continues with them instead of posting twice.
 */
const unconfirmedUploads = new Map<string, string>();

async function findMomentByPath(
  storagePath: string,
): Promise<{ moment: EventMoment | null; error: unknown }> {
  const { data, error } = await (supabase as any)
    .from("event_moments")
    .select("*")
    .eq("storage_path", storagePath)
    .maybeSingle();
  return { moment: (data ?? null) as EventMoment | null, error };
}

export async function uploadEventMoment(params: {
  eventId: string;
  userId: string;
  localUri: string;
  caption?: string;
}): Promise<{ moment: EventMoment | null; error?: string }> {
  const caption = (params.caption ?? "").trim();
  if (caption.length > 120) {
    return { moment: null, error: "Caption must be 120 characters or fewer." };
  }
  if (caption) {
    const check = checkCommentText(caption);
    if (!check.ok) {
      return { moment: null, error: check.message };
    }
  }
  if (!isSupabaseConfigured) {
    return { moment: null, error: "Moments require a server connection." };
  }

  const uploadKey = [params.eventId, params.userId, params.localUri].join("|");
  const saved = (moment: EventMoment) => ({
    moment: { ...moment, signed_url: params.localUri },
  });
  const unconfirmed = (path: string) => {
    unconfirmedUploads.set(uploadKey, path);
    return {
      moment: null,
      error:
        "The server did not confirm your moment. Check your connection and try again.",
    };
  };

  try {
    const pendingPath = unconfirmedUploads.get(uploadKey);
    if (pendingPath) {
      const found = await findMomentByPath(pendingPath);
      if (found.error) return unconfirmed(pendingPath);
      unconfirmedUploads.delete(uploadKey);
      if (found.moment) return saved(found.moment);
    }

    const storagePath =
      pendingPath ?? buildMomentStoragePath(params.eventId, params.userId);
    if (!pendingPath) {
      const response = await fetch(params.localUri);
      if (typeof response.ok === "boolean" && !response.ok) {
        return {
          moment: null,
          error: "Could not read photo from device.",
        };
      }
      const arrayBuffer = await response.arrayBuffer();

      const { error: uploadError } = await (supabase as any).storage
        .from(MOMENTS_BUCKET)
        .upload(storagePath, arrayBuffer, {
          contentType: "image/jpeg",
          upsert: false,
        });

      if (uploadError) {
        return {
          moment: null,
          error: uploadError.message || "Could not upload photo.",
        };
      }
    }

    const { data, error } = await (supabase as any).rpc("create_event_moment", {
      p_event_id: params.eventId,
      p_user_id: params.userId,
      p_storage_path: storagePath,
      p_caption: caption || null,
    });

    if (error) {
      if (isUndecidedRequest(error)) {
        // Only the answer may be lost: the photo of a saved moment must stay.
        const found = await findMomentByPath(storagePath);
        if (found.error) return unconfirmed(storagePath);
        if (found.moment) return saved(found.moment);
      }
      // Clean up orphaned object if DB row creation fails.
      const { error: removeError } =
        (await (supabase as any).storage
          .from(MOMENTS_BUCKET)
          .remove([storagePath])
          .catch((err: unknown) => ({ error: err }))) ?? {};
      if (removeError) {
        reportError(
          removeError instanceof Error
            ? removeError
            : new Error(
                (removeError as any)?.message ||
                  "Failed to remove orphaned moment photo",
              ),
          {
            scope: "moments",
            action: "cleanup_orphaned_upload",
            metadata: { storagePath },
          },
        );
      }
      return {
        moment: null,
        error: isMissingSchemaError(error)
          ? "Moments are not enabled on the server yet."
          : error.message || "Could not save moment.",
      };
    }

    return saved(data as EventMoment);
  } catch (e: any) {
    reportError(e as Error, { scope: "moments", action: "upload_event_moment" });
    return { moment: null, error: e?.message || "Could not save moment." };
  }
}

export async function deleteEventMoment(
  momentId: string,
  callerId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured) {
    return { success: false, error: "Deleting a moment requires a server connection." };
  }
  try {
    const { data: storagePath, error } = await (supabase as any).rpc(
      "delete_event_moment",
      {
        p_moment_id: momentId,
        p_caller_id: callerId,
      },
    );
    if (error) {
      return { success: false, error: error.message || "Could not delete moment." };
    }
    if (typeof storagePath === "string" && storagePath.length > 0) {
      const { error: removeError } =
        (await (supabase as any).storage
          .from(MOMENTS_BUCKET)
          .remove([storagePath])
          .catch((err: unknown) => ({ error: err }))) ?? {};
      if (removeError) {
        reportError(
          removeError instanceof Error
            ? removeError
            : new Error(
                (removeError as any)?.message ||
                  "Failed to remove moment photo from storage",
              ),
          {
            scope: "moments",
            action: "delete_moment_storage",
            metadata: { storagePath },
          },
        );
      }
    }
    return { success: true };
  } catch (e: any) {
    reportError(e as Error, { scope: "moments", action: "delete_event_moment" });
    return { success: false, error: e?.message || "Could not delete moment." };
  }
}

/**
 * Save a local photo URI straight into the iPhone Photos app using
 * write-only permission (`NSPhotoLibraryAddUsageDescription`).
 */
export async function saveMomentToPhotos(
  localUri: string,
): Promise<{ success: boolean; error?: string }> {
  if (Platform.OS === "web") {
    return { success: false, error: "Saving to Photos is only available on mobile." };
  }
  try {
    const { status } = await MediaLibrary.requestPermissionsAsync(true);
    if (status !== "granted") {
      return {
        success: false,
        error: "Please allow Photos add permission in Settings.",
      };
    }
    await MediaLibrary.saveToLibraryAsync(localUri);
    return { success: true };
  } catch (e: any) {
    reportError(e as Error, { scope: "moments", action: "save_to_photos" });
    return { success: false, error: e?.message || "Could not save photo." };
  }
}

export async function shareMomentPhoto(
  localUri: string,
  eventName: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      return { success: false, error: "Sharing is not available on this device." };
    }
    await Sharing.shareAsync(localUri, {
      mimeType: "image/jpeg",
      dialogTitle: `Share ${eventName} Moment`,
    });
    return { success: true };
  } catch (e: any) {
    reportError(e as Error, { scope: "moments", action: "share_moment" });
    return { success: false, error: e?.message || "Could not share photo." };
  }
}
