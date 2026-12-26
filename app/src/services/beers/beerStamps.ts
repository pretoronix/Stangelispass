import { supabase } from "../client";
import { Beer, BeerStamp, BeerStampIssueResult } from "../types";
import { isMissingTableError } from "../helpers";
import { reportError } from "@/utils/logger";
import { logMissingTable } from "./beerUtils";
import { addBeer } from "./addBeer";
import type { BadgeType } from "../achievements";

/** The server accepts the beer of a redeemed stamp for this long. */
const STAMP_BEER_MS = 10 * 60 * 1000;

export const createBeerStamp = async (
  userId: string,
  eventId: string,
  issuedBy: string,
): Promise<BeerStampIssueResult> => {
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const { data, error } = await (supabase.from("beer_stamps") as any)
    .insert({
      user_id: userId,
      event_id: eventId,
      issued_by: issuedBy,
      expires_at: expiresAt,
    })
    .select()
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      logMissingTable("beer_stamps", "createBeerStamp skipped (expected)");
      return { stamp: null, fallbackLegacy: true };
    }
    throw error;
  }

  return { stamp: (data as BeerStamp) || null, fallbackLegacy: false };
};

export const redeemBeerStamp = async (
  stampId: string,
  addedBy: string,
): Promise<{
  ok: boolean;
  reason: string;
  beer: Beer | null;
  newBadges: BadgeType[];
}> => {
  const { data: stamp, error: fetchError } = await (
    supabase.from("beer_stamps") as any
  )
    .select("*")
    .eq("id", stampId)
    .maybeSingle();

  if (fetchError) {
    if (isMissingTableError(fetchError)) {
      return {
        ok: false,
        reason: "stamps_unavailable",
        beer: null,
        newBadges: [] as BadgeType[],
      };
    }
    throw fetchError;
  }

  if (!stamp)
    return {
      ok: false,
      reason: "invalid_stamp",
      beer: null,
      newBadges: [] as BadgeType[],
    };
  // Marked by the same person a moment ago: the connection may have dropped
  // before the beer was saved. The expiry only counts for the marking.
  const resumed =
    !!stamp.consumed_at &&
    stamp.consumed_by === addedBy &&
    Date.now() - new Date(stamp.consumed_at).getTime() < STAMP_BEER_MS;
  if (stamp.consumed_at && !resumed)
    return {
      ok: false,
      reason: "already_redeemed",
      beer: null,
      newBadges: [] as BadgeType[],
    };
  if (resumed) {
    const { data: savedBeer, error: lookupError } = await (
      supabase.from("beers") as any
    )
      .select("id")
      .eq("id", stampId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (savedBeer)
      return {
        ok: false,
        reason: "already_logged",
        beer: null,
        newBadges: [] as BadgeType[],
      };
  } else if (new Date(stamp.expires_at).getTime() < Date.now()) {
    return {
      ok: false,
      reason: "expired_stamp",
      beer: null,
      newBadges: [] as BadgeType[],
    };
  }

  const { data: claimed, error: claimError } = resumed
    ? { data: stamp, error: null }
    : await (supabase.from("beer_stamps") as any)
        .update({ consumed_at: new Date().toISOString(), consumed_by: addedBy })
        .eq("id", stampId)
        .is("consumed_at", null)
        .gt("expires_at", new Date().toISOString())
        .select()
        .single();

  if (claimError) {
    if (claimError.code === "PGRST116") {
      return {
        ok: false,
        reason: "already_redeemed",
        beer: null,
        newBadges: [] as BadgeType[],
      };
    }
    throw claimError;
  }

  if (!claimed) {
    return {
      ok: false,
      reason: "already_redeemed",
      beer: null,
      newBadges: [] as BadgeType[],
    };
  }

  const rollbackClaim = async () => {
    // Nobody could redeem an expired stamp again; marked, it can be finished.
    if (new Date(claimed.expires_at).getTime() < Date.now()) return;
    try {
      const rollbackResult = await (supabase.from("beer_stamps") as any)
        .update({ consumed_at: null, consumed_by: null })
        .eq("id", stampId)
        .eq("consumed_by", addedBy);
      const rollbackError = rollbackResult?.error;
      if (rollbackError) {
        reportError(new Error("Failed to roll back beer stamp redemption"), {
          scope: "beerStamps",
          action: "rollback_stamp",
          metadata: {
            stampId,
            cause:
              rollbackError instanceof Error
                ? rollbackError.message
                : rollbackError.message || String(rollbackError),
          },
        });
      }
    } catch (rollbackException) {
      reportError(new Error("Failed to roll back beer stamp redemption"), {
        scope: "beerStamps",
        action: "rollback_stamp",
        metadata: {
          stampId,
          cause:
            rollbackException instanceof Error
              ? rollbackException.message
              : String(rollbackException),
        },
      });
    }
  };

  try {
    const { beer, newBadges, alreadySaved } = await addBeer(
      claimed.user_id,
      addedBy,
      claimed.event_id,
      // One stamp is one beer, also when it is redeemed again after a timeout.
      stampId,
    );
    if (!beer) {
      await rollbackClaim();
      return {
        ok: false,
        reason: "beer_not_created",
        beer: null,
        newBadges: [] as BadgeType[],
      };
    }
    if (alreadySaved) {
      return {
        ok: false,
        reason: "already_logged",
        beer: null,
        newBadges: [] as BadgeType[],
      };
    }
    return { ok: true, reason: "redeemed", beer, newBadges };
  } catch (e) {
    // Best-effort rollback of redemption marker if beer insertion fails.
    await rollbackClaim();
    throw e;
  }
};
