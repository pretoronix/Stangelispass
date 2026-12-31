import { supabase } from "./client";
import { isMissingTableError } from "./helpers";
import { unregisterPushToken } from "./notifications";
import { reportError } from "@/utils/logger";

/**
 * Account-Löschung — App Store Guideline 5.1.1(v).
 *
 * Apple verlangt für jede App, die Account-Erstellung unterstützt, eine
 * Löschmöglichkeit *innerhalb* der App: keine Support-Mail, kein Weblink.
 * Stängelispass legt Profile über `addUser` an, also greift die Regel, obwohl
 * es (Stand 1.0.0) keine Supabase-Auth-Session gibt.
 *
 * Die eigentliche Löschung passiert in der SECURITY-DEFINER-Funktion
 * `public.delete_user_account` (Migration 20261219000200_delete_user_account.sql), damit
 * sie transaktional über alle abhängigen Tabellen läuft und nicht davon
 * abhängt, welche Rechte der Anon-Key gerade hat.
 */

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; reason: "unavailable" | "invalid_user" | "failed" };

const isMissingFunctionError = (error: any) =>
  !!error &&
  (error.code === "PGRST202" ||
    error.code === "42883" ||
    isMissingTableError(error));

export const deleteAccount = async (
  userId: string,
  pushToken?: string | null,
): Promise<DeleteAccountResult> => {
  if (!userId) return { ok: false, reason: "invalid_user" };

  // Push-Token zuerst abmelden, damit das Gerät auch dann keine Nachrichten
  // mehr bekommt, wenn der Löschlauf danach scheitert.
  if (pushToken) {
    try {
      await unregisterPushToken(userId, pushToken);
    } catch (e) {
      reportError(e as Error, { scope: "account", action: "unregister_token" });
    }
  }

  // The deletion RPC returns the photo paths (`moment_paths`). An older server
  // does not, so collect them here before the DB rows cascade, but only delete
  // them from Storage AFTER the RPC succeeds.
  const MOMENT_BATCH_SIZE = 500;
  const MAX_MOMENT_PAGES = 50;
  const momentPaths: string[] = [];

  try {
    const fromFn = (supabase as any)?.from;
    if (typeof fromFn === "function") {
      const table = fromFn.call(supabase, "event_moments");
      if (table && typeof table.select === "function") {
        for (let page = 0; page < MAX_MOMENT_PAGES; page++) {
          let query = table.select("storage_path").eq("user_id", userId);
          if (typeof query?.order === "function") {
            query = query.order("id", { ascending: true });
          }
          const supportsRange = typeof query?.range === "function";
          if (supportsRange) {
            const offset = page * MOMENT_BATCH_SIZE;
            query = query.range(offset, offset + MOMENT_BATCH_SIZE - 1);
          }
          const { data: moments, error: momentsError } = await query;
          if (momentsError && !isMissingTableError(momentsError)) {
            reportError(momentsError as Error, {
              scope: "account",
              action: "collect_moments",
            });
          }
          if (momentsError || !Array.isArray(moments) || moments.length === 0) {
            break;
          }
          for (const m of moments as { storage_path?: string | null }[]) {
            if (typeof m?.storage_path === "string" && m.storage_path.length > 0) {
              momentPaths.push(m.storage_path);
            }
          }
          if (!supportsRange || moments.length < MOMENT_BATCH_SIZE) break;
        }
      }
    }
  } catch (e) {
    reportError(e as Error, { scope: "account", action: "collect_moments" });
  }

  try {
    const { data, error } = await (supabase as any).rpc("delete_user_account", {
      p_user_id: userId,
    });

    if (error) {
      if (isMissingFunctionError(error)) {
        reportError(new Error("delete_user_account RPC missing"), {
          scope: "account",
          action: "delete_account",
        });
        return { ok: false, reason: "unavailable" };
      }
      throw error;
    }

    const result = data as {
      ok: boolean;
      reason?: string;
      moment_paths?: string[];
    } | null;
    if (!result) return { ok: false, reason: "unavailable" };
    if (!result.ok) {
      return {
        ok: false,
        reason: result.reason === "invalid_user" ? "invalid_user" : "failed",
      };
    }

    // Best-effort Storage cleanup AFTER the account deletion has committed.
    const allPaths = [
      ...new Set([...momentPaths, ...(result.moment_paths ?? [])]),
    ];
    if (allPaths.length > 0) {
      const storage = (supabase as any)?.storage;
      if (storage && typeof storage.from === "function") {
        const bucket = storage.from("event-moments");
        for (let i = 0; i < allPaths.length; i += MOMENT_BATCH_SIZE) {
          const batch = allPaths.slice(i, i + MOMENT_BATCH_SIZE);
          try {
            const { error: removeError } = (await bucket.remove(batch)) ?? {};
            if (removeError) {
              reportError(
                removeError instanceof Error
                  ? removeError
                  : new Error(
                      (removeError as any)?.message ||
                        "Failed to remove user moment photos from storage",
                    ),
                {
                  scope: "account",
                  action: "cleanup_moments",
                  metadata: { count: batch.length },
                },
              );
            }
          } catch (e) {
            reportError(e as Error, {
              scope: "account",
              action: "cleanup_moments",
              metadata: { count: batch.length },
            });
          }
        }
      }
    }

    return { ok: true };
  } catch (e) {
    reportError(e as Error, { scope: "account", action: "delete_account" });
    return { ok: false, reason: "failed" };
  }
};
