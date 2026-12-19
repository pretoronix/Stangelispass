import { supabase } from "../client";

export type ResetTableResult = {
  table: string;
  ok: boolean;
  skipped?: boolean;
  error?: any;
};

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
  try {
    const { data, error } = await (supabase as any).rpc(
      "admin_reset_event_data",
    );
    if (error) {
      return [{ table: "all", ok: false, error }];
    }

    const deleted = (data as { deleted?: Record<string, number> } | null)
      ?.deleted;
    if (!deleted) return [{ table: "all", ok: true }];
    return Object.keys(deleted).map((table) => ({ table, ok: true }));
  } catch (e) {
    return [{ table: "all", ok: false, error: e }];
  }
};
