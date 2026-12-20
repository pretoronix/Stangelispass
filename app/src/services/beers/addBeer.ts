import { supabase } from "../client";
import { Beer } from "../types";
import type { BadgeType } from "../achievements";
import { isMissingTableError } from "../helpers";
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
      if (isMissingTableError(error)) {
        logMissingTable("achievements", "Skipping badge diff (expected)");
      }
      return null;
    }
    return new Set((data || []).map((b: any) => b.badge_type as BadgeType));
  } catch (e: any) {
    if (isMissingTableError(e)) {
      logMissingTable("achievements", "Skipping badge diff (expected)");
    }
    return null;
  }
};

export const addBeer = async (
  userId: string,
  addedBy: string,
  eventId: string,
): Promise<{ beer: Beer | null; newBadges: BadgeType[] }> => {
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
  const ownedBefore = await fetchOwnedBadges(userId);

  const { data: newBeer, error } = await (supabase.from("beers") as any)
    .insert({
      user_id: userId,
      added_by: addedBy,
      event_id: eventId,
    })
    .select()
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      logMissingTable("beers", "addBeer skipped (expected)");
      return { beer: null, newBadges: [] };
    }
    throw error;
  }

  // ✅ CRASH PREVENTION: Ensure we got valid data back from insert
  if (!newBeer || !newBeer.id) {
    throw new Error(
      "Failed to create beer: Supabase returned no data. Check database connection and RLS policies.",
    );
  }

  const ownedAfter = ownedBefore ? await fetchOwnedBadges(userId) : null;
  const newBadges: BadgeType[] =
    ownedBefore && ownedAfter
      ? [...ownedAfter].filter((b) => !ownedBefore.has(b))
      : [];

  return { beer: newBeer, newBadges };
};
