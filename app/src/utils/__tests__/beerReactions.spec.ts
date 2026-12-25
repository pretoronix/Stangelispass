import { REACTION_EMOJIS, summarizeReactions } from "@/utils/beerReactions";
import type { BeerReaction } from "@/services/types";

const rx = (
  beer_id: string,
  user_id: string,
  emoji: BeerReaction["emoji"],
): BeerReaction => ({
  id: `${beer_id}-${user_id}-${emoji}`,
  beer_id,
  event_id: "e1",
  user_id,
  emoji,
  created_at: "2026-12-25T19:00:00.000Z",
});

describe("utils/beerReactions", () => {
  it("exposes all 7 fixed preset emojis", () => {
    expect(REACTION_EMOJIS.map((r) => r.id)).toEqual([
      "prost",
      "cheers",
      "ring",
      "crown",
      "laugh",
      "fire",
      "clap",
    ]);
  });

  it("summarizes counts per beer, marks own reactions, deduplicates, and hides blocked users", () => {
    const reactions = [
      rx("b1", "u1", "prost"),
      rx("b1", "u1", "prost"), // duplicate ignored
      rx("b1", "u2", "prost"),
      rx("b1", "u3", "prost"), // blocked
      rx("b1", "u1", "cheers"),
      rx("b1", "u2", "ring"),
      rx("b1", "u2", "fire"),
      rx("b2", "u1", "clap"), // different beer
    ];

    const result = summarizeReactions(reactions, "b1", "u1", ["u3"]);
    expect(result).toEqual([
      {
        id: "prost",
        emoji: "🍻",
        label: "Prost",
        count: 2,
        reactedByMe: true,
      },
      {
        id: "cheers",
        emoji: "🥂",
        label: "Cheers",
        count: 1,
        reactedByMe: true,
      },
      {
        id: "ring",
        emoji: "💍",
        label: "Ring",
        count: 1,
        reactedByMe: false,
      },
      {
        id: "crown",
        emoji: "👑",
        label: "VIP",
        count: 0,
        reactedByMe: false,
      },
      {
        id: "laugh",
        emoji: "😂",
        label: "Laugh",
        count: 0,
        reactedByMe: false,
      },
      {
        id: "fire",
        emoji: "🔥",
        label: "Fire",
        count: 1,
        reactedByMe: false,
      },
      {
        id: "clap",
        emoji: "👏",
        label: "Clap",
        count: 0,
        reactedByMe: false,
      },
    ]);
  });
});
