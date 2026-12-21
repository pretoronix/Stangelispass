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

  // Best-effort cleanup of uploaded moment photos before the DB rows cascade.
  try {
    const fromFn = (supabase as any)?.from;
    if (typeof fromFn === "function") {
      const table = fromFn.call(supabase, "event_moments");
      if (table && typeof table.select === "function") {
        const { data: moments, error: momentsError } = await table
          .select("storage_path")
          .eq("user_id", userId);
        if (!momentsError && Array.isArray(moments) && moments.length > 0) {
          const paths = moments
            .map((m: { storage_path?: string | null }) => m?.storage_path)
            .filter((p): p is string => typeof p === "string" && p.length > 0);
          const storage = (supabase as any)?.storage;
          if (paths.length > 0 && storage && typeof storage.from === "function") {
            const { error: removeError } =
              (await storage.from("event-moments").remove(paths)) ?? {};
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
                  metadata: { count: paths.length },
                },
              );
            }
          }
        }
      }
    }
  } catch (e) {
    reportError(e as Error, { scope: "account", action: "cleanup_moments" });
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

    const result = data as { ok: boolean; reason?: string } | null;
    if (!result) return { ok: false, reason: "unavailable" };
    if (!result.ok) {
      return {
        ok: false,
        reason: result.reason === "invalid_user" ? "invalid_user" : "failed",
      };
    }

    return { ok: true };
  } catch (e) {
    reportError(e as Error, { scope: "account", action: "delete_account" });
    return { ok: false, reason: "failed" };
  }
};
