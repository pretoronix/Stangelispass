import { supabase } from "../client";
import { Beer } from "../types";
import type { BadgeType } from "../achievements";
import { isMissingTableError } from "../helpers";
import { isTimeoutError } from "@/utils/timeoutFetch";
import { logMissingTable } from "./beerUtils";

const fetchOwnedBadges = async (
  userId: string,
): Promise<Set<BadgeType> | null> => {
  try {
    const { data, error } = await supabase
      .from("achievements")
      .select("badge_type")
      .eq("user_id", userId);
    if (error) {
      if (isTimeoutError(error)) throw error;
      if (isMissingTableError(error)) {
        logMissingTable("achievements", "Skipping badge diff (expected)");
      }
      return null;
    }
    return new Set((data || []).map((b: any) => b.badge_type as BadgeType));
  } catch (e: any) {
    if (isTimeoutError(e)) throw e;
    if (isMissingTableError(e)) {
      logMissingTable("achievements", "Skipping badge diff (expected)");
    }
    return null;
  }
};

/**
 * Logs one beer. With a `beerId`, repeating the call (lost answer) cannot log
 * it twice: `alreadySaved` tells that an earlier try had stored it.
 * `loggedAt` (ISO) is for beers sent later; without it they count from now.
 */
export const addBeer = async (
  userId: string,
  addedBy: string,
  eventId: string,
  beerId?: string,
  loggedAt?: string,
): Promise<{
  beer: Beer | null;
  newBadges: BadgeType[];
  alreadySaved?: boolean;
}> => {
  if (!userId) {
    throw new Error("userId is required to log a beer");
  }
  if (!addedBy) {
    throw new Error("addedBy is required to log a beer");
  }
  if (!eventId) {
    throw new Error("eventId is required to log a beer");
  }

  // Snapshot owned badges before insert so we can diff what the server trigger
  // (`award_achievements_on_insert`) awards during this insert.
  // A server that does not even answer this gets no insert.
  const ownedBefore = await fetchOwnedBadges(userId);

  const { data: newBeer, error } = await (supabase.from("beers") as any)
    .insert({
      ...(beerId ? { id: beerId } : null),
      user_id: userId,
      added_by: addedBy,
      event_id: eventId,
      ...(loggedAt ? { created_at: loggedAt } : null),
    })
    .select()
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      logMissingTable("beers", "addBeer skipped (expected)");
      return { beer: null, newBadges: [] };
    }
    if (beerId && error.code === "23505") {
      const constraint = /unique constraint "([^"]+)"/.exec(
        error.message ?? "",
      )?.[1];
      // The duplicate was in another table, which undid this beer. Without the
      // code, the offline queue repeats it instead of dropping it.
      if (constraint && constraint !== "beers_pkey") {
        throw new Error(error.message);
      }
      return {
        beer: { id: beerId } as Beer,
        newBadges: [],
        alreadySaved: true,
      };
    }
    throw error;
  }

  // ✅ CRASH PREVENTION: Ensure we got valid data back from insert
  if (!newBeer || !newBeer.id) {
    throw new Error(
      "Failed to create beer: Supabase returned no data. Check database connection and RLS policies.",
    );
  }

  // The beer is stored: from here on nothing may report a failure.
  const ownedAfter = ownedBefore
    ? await fetchOwnedBadges(userId).catch(() => null)
    : null;
  const newBadges: BadgeType[] =
    ownedBefore && ownedAfter
      ? [...ownedAfter].filter((b) => !ownedBefore.has(b))
      : [];

  return { beer: newBeer, newBadges };
};
