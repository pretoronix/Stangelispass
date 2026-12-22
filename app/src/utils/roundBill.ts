import {
  calculateUserCost,
  DEFAULT_BEER_PRICE,
  formatCost,
} from "@/utils/costCalculator";

type RoundBillInput = {
  eventName: string;
  pricePerBeer?: number | null;
  counts: { name: string; count: number }[];
};

/**
 * What each person owes, as text for the share sheet; null when nothing was
 * logged. Sorted by name and without beer counts, so it does not rank who
 * drank the most (App Store Guideline 1.4.3).
 */
export const buildRoundBillText = ({
  eventName,
  pricePerBeer,
  counts,
}: RoundBillInput): string | null => {
  const price = pricePerBeer ?? DEFAULT_BEER_PRICE;
  const shares = counts
    .filter(({ count }) => count > 0)
    .map(({ name, count }) => ({ name, cost: calculateUserCost(count, price) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (shares.length === 0) return null;

  const total = shares.reduce((sum, { cost }) => sum + cost, 0);
  return [
    `${eventName}: round bill`,
    "",
    ...shares.map(({ name, cost }) => `${name}: ${formatCost(cost)}`),
    "",
    `Total: ${formatCost(total)}`,
    `Based on the beers logged in Stängelispass at ${formatCost(price)} each.`,
  ].join("\n");
};
