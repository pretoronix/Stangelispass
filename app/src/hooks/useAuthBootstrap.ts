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
  const [claimedUserId, setClaimedUserId] = useState<string | null>(null);

  // Back online: try at once instead of waiting for the next retry.
  useEffect(() => {
    if (sessionReady) return;
    const stop = startAuthSessionBootstrap({
      onReady: () => setSessionReady(true),
    });
    return stop;
  }, [sessionReady, isOnline]);

  useEffect(() => {
    if (!currentUserId) {
      setClaimedUserId(null);
      return;
    }
    if (!sessionReady || !isOnline || claimedUserId === currentUserId) return;

    let cancelled = false;
    claimProfile(currentUserId)
      .then((result) => {
        if (cancelled) return;
        if (result.ok || result.reason === "unavailable") {
          setClaimedUserId(currentUserId);
          return;
        }
        if (result.reason === "not_owner") {
          logWarn("Selected profile is owned by another device", {
            scope: "auth",
            action: "claim_selected_profile",
          });
        }
      })
      .catch(() => null);

    return () => {
      cancelled = true;
    };
  }, [sessionReady, currentUserId, isOnline, claimedUserId]);

  const profileReady =
    sessionReady && !!currentUserId && claimedUserId === currentUserId;

  return { sessionReady, profileReady };
}
