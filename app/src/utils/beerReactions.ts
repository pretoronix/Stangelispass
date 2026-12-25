import type { BeerReaction, ReactionEmoji } from "@/services/types";

export interface ReactionPreset {
  id: ReactionEmoji;
  emoji: string;
  label: string;
}

/** Fixed allow-list of preset emoji reactions (zero free-text UGC risk). */
export const REACTION_EMOJIS: readonly ReactionPreset[] = [
  { id: "prost", emoji: "🍻", label: "Prost" },
  { id: "cheers", emoji: "🥂", label: "Cheers" },
  { id: "ring", emoji: "💍", label: "Ring" },
  { id: "crown", emoji: "👑", label: "VIP" },
  { id: "laugh", emoji: "😂", label: "Laugh" },
  { id: "fire", emoji: "🔥", label: "Fire" },
  { id: "clap", emoji: "👏", label: "Clap" },
] as const;

export interface ReactionSummary extends ReactionPreset {
  count: number;
  reactedByMe: boolean;
}

export const summarizeReactions = (
  reactions: BeerReaction[],
  beerId: string,
  currentUserId?: string | null,
  blockedUserIds: string[] = [],
): ReactionSummary[] => {
  const blocked = blockedUserIds.length > 0 ? new Set(blockedUserIds) : null;
  const relevant = reactions.filter(
    (r) => r.beer_id === beerId && (!blocked || !blocked.has(r.user_id)),
  );

  return REACTION_EMOJIS.map((preset) => {
    const matching = relevant.filter((r) => r.emoji === preset.id);
    const uniqueUsers = new Set(matching.map((r) => r.user_id));
    return {
      ...preset,
      count: uniqueUsers.size,
      reactedByMe: !!currentUserId && uniqueUsers.has(currentUserId),
    };
  });
};
