import { supabase, isSupabaseConfigured } from "./client";
import type { BeerReaction, ReactionEmoji } from "./types";
import { isMissingTableError } from "./helpers";
import { fetchAllPages } from "./beers/beerQueries";
import { logExpected } from "@/utils/logger";

const ALLOWED_EMOJIS = new Set<ReactionEmoji>([
  "prost",
  "cheers",
  "ring",
  "crown",
  "laugh",
  "fire",
  "clap",
]);

export const getReactionsByEvent = async (
  eventId: string,
): Promise<BeerReaction[]> => {
  if (!isSupabaseConfigured || !eventId || eventId === "local") return [];

  const { data, error } = await fetchAllPages<BeerReaction>(() =>
    (supabase.from("beer_reactions") as any)
      .select("id, beer_id, event_id, user_id, emoji, created_at")
      .eq("event_id", eventId)
      // A stable order, so that no page skips or repeats rows.
      .order("id", { ascending: true }),
  );

  if (error) {
    if (isMissingTableError(error)) {
      logExpected(
        "table `beer_reactions` not found. Returning empty array.",
        "reactions",
      );
      return [];
    }
    throw error;
  }

  return data;
};

export const addBeerReaction = async (
  beerId: string,
  userId: string,
  emoji: ReactionEmoji,
): Promise<BeerReaction> => {
  if (!beerId || !userId || !ALLOWED_EMOJIS.has(emoji)) {
    throw new Error("beerId, userId, and a valid preset emoji are required");
  }

  const { data, error } = await (supabase.from("beer_reactions") as any)
    .insert({
      beer_id: beerId,
      user_id: userId,
      emoji,
    })
    .select("id, beer_id, event_id, user_id, emoji, created_at")
    .single();

  if (error) {
    // Already reacted with this emoji — treat idempotently.
    if (error.code === "23505") {
      return {
        id: `existing-${beerId}-${userId}-${emoji}`,
        beer_id: beerId,
        event_id: null,
        user_id: userId,
        emoji,
        created_at: new Date().toISOString(),
      };
    }
    throw error;
  }

  return data as BeerReaction;
};

export const removeBeerReaction = async (
  beerId: string,
  userId: string,
  emoji: ReactionEmoji,
): Promise<void> => {
  if (!beerId || !userId || !ALLOWED_EMOJIS.has(emoji)) {
    throw new Error("beerId, userId, and a valid preset emoji are required");
  }

  const { error } = await (supabase.from("beer_reactions") as any)
    .delete()
    .eq("beer_id", beerId)
    .eq("user_id", userId)
    .eq("emoji", emoji);

  if (error) throw error;
};
