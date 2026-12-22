import { supabase } from "./client";
import { ensureAnonymousSession } from "./authSession";
import { logWarn } from "@/utils/logger";
import type { OwnPrivateFields } from "./types";

/**
 * Profile ownership (users.owner_auth_id = this installation's anonymous auth
 * identity). See docs/architecture/adr-0001-anonymous-auth-profile-ownership.md.
 *
 * `claim_profile` succeeds for profiles this device already owns and for
 * legacy profiles without an owner (created before anonymous sign-ins); it is
 * refused with 42501 for profiles owned by another device.
 */
export type ClaimProfileResult =
  | { ok: true }
  | { ok: false; reason: "not_owner" | "invalid_user" | "unavailable" };

export const claimProfile = async (
  userId: string,
): Promise<ClaimProfileResult> => {
  const session = await ensureAnonymousSession();
  if (!session.ok) return { ok: false, reason: "unavailable" };

  try {
    const { data, error } = await (supabase as any).rpc("claim_profile", {
      p_user_id: userId,
    });

    if (error) {
      if (error.code === "42501") return { ok: false, reason: "not_owner" };
      logWarn("claim_profile failed", {
        scope: "profile_ownership",
        action: "claim_profile",
        metadata: { code: error.code, message: error.message },
      });
      return { ok: false, reason: "unavailable" };
    }

    const result = data as { ok?: boolean; reason?: string } | null;
    if (result && result.ok === false) {
      return { ok: false, reason: "invalid_user" };
    }
    return { ok: true };
  } catch (e) {
    logWarn("claim_profile failed", {
      scope: "profile_ownership",
      action: "claim_profile",
      metadata: { error: e instanceof Error ? e.message : String(e) },
    });
    return { ok: false, reason: "unavailable" };
  }
};

export type ReleaseProfileResult =
  | { ok: true }
  | { ok: false; reason: "not_owner" | "invalid_user" | "unavailable" };

/**
 * Hand a profile over: the owner (or an admin identity) clears the owner so
 * the next device that selects the profile can claim it.
 */
export const releaseProfile = async (
  userId: string,
): Promise<ReleaseProfileResult> => {
  const session = await ensureAnonymousSession();
  if (!session.ok) return { ok: false, reason: "unavailable" };

  try {
    const { data, error } = await (supabase as any).rpc("release_profile", {
      p_user_id: userId,
    });

    if (error) {
      if (error.code === "42501") return { ok: false, reason: "not_owner" };
      logWarn("release_profile failed", {
        scope: "profile_ownership",
        action: "release_profile",
        metadata: { code: error.code, message: error.message },
      });
      return { ok: false, reason: "unavailable" };
    }

    const result = data as { ok?: boolean } | null;
    if (result && result.ok === false) {
      return { ok: false, reason: "invalid_user" };
    }
    return { ok: true };
  } catch (e) {
    logWarn("release_profile failed", {
      scope: "profile_ownership",
      action: "release_profile",
      metadata: { error: e instanceof Error ? e.message : String(e) },
    });
    return { ok: false, reason: "unavailable" };
  }
};

/**
 * Weight, gender and notification settings of a profile this device owns. Null
 * if the server does not answer or does not know the function yet (older
 * backend): callers keep the values they have.
 */
export const getOwnPrivateFields = async (
  userId: string,
): Promise<OwnPrivateFields | null> => {
  try {
    const session = await ensureAnonymousSession();
    if (!session.ok) return null;
    const { data, error } = await (supabase as any).rpc(
      "get_own_profile_private",
      { p_user_id: userId },
    );
    if (error) throw error;
    return data ?? null;
  } catch (e: any) {
    logWarn("get_own_profile_private failed", {
      scope: "profile_ownership",
      action: "get_own_private_fields",
      metadata: { code: e?.code, message: e?.message ?? String(e) },
    });
    return null;
  }
};
