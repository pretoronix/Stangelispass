import { useEffect, useRef } from "react";
import { iapService, isIapAvailable, onIapGranted } from "@/services/iap";

/**
 * App-wide StoreKit observer (mounted once in the root layout):
 *  - handles transactions StoreKit delivers outside a purchase call
 *    (Ask to Buy approvals, purchases interrupted by an app kill),
 *  - re-processes unfinished transactions when a profile becomes active,
 *  - refreshes the profile after every server-confirmed grant.
 */
export function useIapTransactionObserver(
  profileId: string | null | undefined,
  refreshUsers: () => Promise<void>,
) {
  const profileRef = useRef(profileId);
  profileRef.current = profileId;
  const refreshRef = useRef(refreshUsers);
  refreshRef.current = refreshUsers;

  useEffect(() => {
    if (!isIapAvailable()) return;
    const stopListening = iapService.startListening(() => profileRef.current ?? null);
    const stopGrants = onIapGranted(() => {
      refreshRef.current().catch(() => undefined);
    });
    return () => {
      stopListening();
      stopGrants();
    };
  }, []);

  useEffect(() => {
    if (!profileId || !isIapAvailable()) return;
    iapService.reprocessUnfinished(profileId).catch(() => undefined);
  }, [profileId]);
}
