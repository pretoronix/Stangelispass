import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import { computeTiedRanks } from "@/utils/rankingCharts";

export type RankingTextInput = {
  eventName: string;
  drinkMode?: string | null;
  /** In the order of the ranking, most drinks first. */
  counts: { name: string; count: number }[];
};

/**
 * The ranking as text for the share sheet; null when nothing was logged. People
 * without a drink are left out, as on the bill.
 */
export const buildRankingText = ({
  eventName,
  drinkMode,
  counts,
}: RankingTextInput): string | null => {
  const ranked = counts.filter(({ count }) => count > 0);
  if (ranked.length === 0) return null;

  const drink = getDrinkMode(drinkMode);
  const ranks = computeTiedRanks(ranked);
  return [
    `${eventName}: ranking`,
    "",
    ...ranked.map(
      ({ name, count }, index) =>
        `${ranks[index]}. ${name}: ${count} ${drinkWord(drink, count)}`,
    ),
    "",
    "Get home safe!",
  ].join("\n");
};
