import { useEffect, useState } from "react";
import { startAuthSessionBootstrap } from "@/services/authSession";
import { claimProfile } from "@/services/profileOwnership";
import { logWarn } from "@/utils/logger";

/**
 * Runs on app start (mounted by the app provider):
 *  1. ensures an anonymous Supabase session, retrying while offline;
 *  2. once the session exists, claims the profile already selected on this
 *     device. Installs from before anonymous sign-ins have a profile without
 *     owner; claiming it keeps their writes working after the update.
 * See docs/architecture/adr-0001-anonymous-auth-profile-ownership.md.
 */
export function useAuthBootstrap(
  currentUserId: string | null | undefined,
  isOnline = true,
) {
  const [sessionReady, setSessionReady] = useState(false);

  // Back online: try at once instead of waiting for the next retry.
  useEffect(() => {
    if (sessionReady) return;
    const stop = startAuthSessionBootstrap({
      onReady: () => setSessionReady(true),
    });
    return stop;
  }, [sessionReady, isOnline]);

  useEffect(() => {
    if (!sessionReady || !currentUserId) return;
    claimProfile(currentUserId)
      .then((result) => {
        if (!result.ok && result.reason === "not_owner") {
          logWarn("Selected profile is owned by another device", {
            scope: "auth",
            action: "claim_selected_profile",
          });
        }
      })
      .catch(() => null);
  }, [sessionReady, currentUserId]);

  return { sessionReady };
}
