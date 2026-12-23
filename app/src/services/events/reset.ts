import { supabase } from "../client";
import { MOMENTS_BUCKET } from "../moments";
import { reportError } from "@/utils/logger";

export type ResetTableResult = {
  table: string;
  ok: boolean;
  skipped?: boolean;
  error?: any;
};

const PAGE_SIZE = 500;

/** Storage paths of all photos; must be read before their rows are deleted. */
const listMomentPhotos = async (): Promise<string[]> => {
  const paths: string[] = [];
  for (;;) {
    const { data, error } = await (supabase as any)
      .from("event_moments")
      .select("storage_path")
      .order("id")
      .range(paths.length, paths.length + PAGE_SIZE - 1);
    if (error) throw error;
    for (const row of data ?? []) paths.push(row.storage_path);
    if ((data?.length ?? 0) < PAGE_SIZE) return paths;
  }
};

const removeMomentPhotos = async (paths: string[]) => {
  for (let i = 0; i < paths.length; i += PAGE_SIZE) {
    const { error } = await (supabase as any).storage
      .from(MOMENTS_BUCKET)
      .remove(paths.slice(i, i + PAGE_SIZE));
    if (error) throw error;
  }
};

const reportPhotoError = (error: unknown, action: string) =>
  reportError(error as Error, { scope: "reset", action });

/**
 * Admin "Reset Event Data".
 *
 * Clients may only write rows they own, and some event tables (notifications,
 * stats) are not writable by clients at all (20261219000600_rls_owner_policies.sql).
 * The reset therefore runs server-side in one transaction via the
 * `admin_reset_event_data` RPC, which verifies that this installation owns an
 * admin profile. Profiles are kept.
 */
export const resetEventData = async (): Promise<ResetTableResult[]> => {
  let photos: string[] = [];
  let photosOk = true;
  try {
    photos = await listMomentPhotos();
  } catch (e) {
    photosOk = false;
    reportPhotoError(e, "list_photos");
  }

  try {
    const { data, error } = await (supabase as any).rpc(
      "admin_reset_event_data",
    );
    if (error) {
      return [{ table: "all", ok: false, error }];
    }

    // Last, because a failed reset must not leave rows without their photos.
    try {
      await removeMomentPhotos(photos);
    } catch (e) {
      photosOk = false;
      reportPhotoError(e, "remove_photos");
    }

    const deleted = (data as { deleted?: Record<string, number> } | null)
      ?.deleted;
    const results: ResetTableResult[] = deleted
      ? Object.keys(deleted).map((table) => ({ table, ok: true }))
      : [{ table: "all", ok: true }];
    if (!photosOk) {
      results.push({
        table: "photos",
        ok: false,
        error:
          "The event data is cleared, but some photo files could not be deleted.",
      });
    }
    return results;
  } catch (e) {
    return [{ table: "all", ok: false, error: e }];
  }
};
