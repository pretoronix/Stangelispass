import {
  calculateUserCost,
  DEFAULT_BEER_PRICE,
  formatCost,
} from "@/utils/costCalculator";

export interface RoundBillParticipant {
  userId?: string;
  name: string;
  count: number;
}

export interface RoundBillExtra {
  id: string;
  label: string;
  amount: number;
}

export interface RoundBillShare {
  userId?: string;
  name: string;
  drinkCost: number;
  vipSplitShare: number;
  extraShare: number;
  totalCost: number;
  isVipFree: boolean;
}

export interface RoundBillSummary {
  shares: RoundBillShare[];
  drinksTotal: number;
  extrasTotal: number;
  vipCoveredAmount: number;
  grandTotal: number;
  vipName: string | null;
  vipDrinksFreeApplied: boolean;
}

export type RoundBillInput = {
  eventName: string;
  pricePerBeer?: number | null;
  counts: RoundBillParticipant[];
  drinkUnit?: string;
  vipUserId?: string | null;
  vipName?: string | null;
  vipDrinksFree?: boolean;
  extras?: RoundBillExtra[];
};

export const ROUND_BILL_EXTRA_PRESETS: readonly string[] = [
  "Taxi",
  "Boat",
  "Brunch",
  "Deco",
];

const toCents = (amount: number): number => Math.round(amount * 100);
const fromCents = (cents: number): number => Math.round(cents) / 100;

const filterValidExtras = (extras?: RoundBillExtra[]): RoundBillExtra[] =>
  (extras ?? []).filter(
    (extra) =>
      Number.isFinite(extra.amount) &&
      extra.amount > 0 &&
      toCents(extra.amount) > 0,
  );

/**
 * Deterministically splits an integer cent total across `count` people so the
 * sum of the returned parts always equals `totalCents` exactly. The first
 * `remainder` participants receive +1 cent, avoiding floating-point drift.
 */
export const splitAmountEquallyInCents = (
  totalCents: number,
  count: number,
): number[] => {
  if (!Number.isFinite(count)) return [];
  const safeCount = Math.floor(count);
  if (safeCount <= 0) return [];

  const safeTotal = Number.isFinite(totalCents)
    ? Math.max(0, Math.round(totalCents))
    : 0;
  const base = Math.floor(safeTotal / safeCount);
  const remainder = safeTotal % safeCount;

  return Array.from(
    { length: safeCount },
    (_, index) => base + (index < remainder ? 1 : 0),
  );
};

/**
 * Calculates per-person shares for a round bill, optionally exempting the VIP
 * ("VIP pays nothing") and splitting shared group kitty expenses equally in
 * cents. Participants are always sorted alphabetically by name (App Store
 * Guideline 1.4.3).
 */
export const calculateRoundBill = ({
  pricePerBeer,
  counts,
  vipUserId,
  vipName,
  vipDrinksFree = false,
  extras,
}: RoundBillInput): RoundBillSummary | null => {
  const price = pricePerBeer ?? DEFAULT_BEER_PRICE;
  const validExtras = filterValidExtras(extras);
  const extrasTotalCents = validExtras.reduce(
    (sum, extra) => sum + toCents(extra.amount),
    0,
  );
  const hasExtras = validExtras.length > 0;

  const activeParticipants = hasExtras
    ? counts
    : counts.filter(({ count }) => count > 0);
  if (activeParticipants.length === 0) return null;

  const sorted = [...activeParticipants].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  const entries = sorted.map((participant) => {
    const drinkCost =
      participant.count > 0 ? calculateUserCost(participant.count, price) : 0;
    return {
      userId: participant.userId,
      name: participant.name,
      drinkCostCents: toCents(drinkCost),
    };
  });

  const drinksTotalCents = entries.reduce(
    (sum, entry) => sum + entry.drinkCostCents,
    0,
  );
  if (drinksTotalCents === 0 && extrasTotalCents === 0) return null;

  const normalizedVipUserId = vipUserId?.trim() || null;
  const normalizedVipName = vipName?.trim() || null;

  let vipIndex = -1;
  if (normalizedVipUserId) {
    vipIndex = entries.findIndex(
      (entry) => entry.userId === normalizedVipUserId,
    );
  }
  if (vipIndex === -1 && normalizedVipName) {
    const targetName = normalizedVipName.toLowerCase();
    vipIndex = entries.findIndex(
      (entry) =>
        (!normalizedVipUserId || !entry.userId) &&
        entry.name.trim().toLowerCase() === targetName,
    );
  }

  const vipEntry = vipIndex !== -1 ? entries[vipIndex] : undefined;
  const nonVipCount = vipEntry ? entries.length - 1 : entries.length;
  const vipDrinksFreeApplied =
    vipDrinksFree === true && vipEntry !== undefined && nonVipCount >= 1;

  const vipCoveredAmountCents = vipDrinksFreeApplied
    ? vipEntry.drinkCostCents
    : 0;
  const vipSplitCents = vipDrinksFreeApplied
    ? splitAmountEquallyInCents(vipCoveredAmountCents, nonVipCount)
    : [];
  const extraSplitCents = splitAmountEquallyInCents(
    extrasTotalCents,
    vipDrinksFreeApplied ? nonVipCount : entries.length,
  );

  let payerCursor = 0;
  const shares: RoundBillShare[] = entries.map((entry, index) => {
    const baseUser = entry.userId !== undefined ? { userId: entry.userId } : {};

    if (vipDrinksFreeApplied && index === vipIndex) {
      return {
        ...baseUser,
        name: entry.name,
        drinkCost: fromCents(entry.drinkCostCents),
        vipSplitShare: 0,
        extraShare: 0,
        totalCost: 0,
        isVipFree: true,
      };
    }

    if (vipDrinksFreeApplied) {
      const vipShareCents = vipSplitCents[payerCursor] ?? 0;
      const extraShareCents = extraSplitCents[payerCursor] ?? 0;
      payerCursor += 1;
      return {
        ...baseUser,
        name: entry.name,
        drinkCost: fromCents(entry.drinkCostCents),
        vipSplitShare: fromCents(vipShareCents),
        extraShare: fromCents(extraShareCents),
        totalCost: fromCents(
          entry.drinkCostCents + vipShareCents + extraShareCents,
        ),
        isVipFree: false,
      };
    }

    const extraShareCents = extraSplitCents[index] ?? 0;
    return {
      ...baseUser,
      name: entry.name,
      drinkCost: fromCents(entry.drinkCostCents),
      vipSplitShare: 0,
      extraShare: fromCents(extraShareCents),
      totalCost: fromCents(entry.drinkCostCents + extraShareCents),
      isVipFree: false,
    };
  });

  const drinksTotal = fromCents(drinksTotalCents);
  const extrasTotal = fromCents(extrasTotalCents);
  const vipCoveredAmount = fromCents(vipCoveredAmountCents);
  const grandTotal = fromCents(drinksTotalCents + extrasTotalCents);
  const resolvedVipName = vipEntry ? vipEntry.name : normalizedVipName;

  return {
    shares,
    drinksTotal,
    extrasTotal,
    vipCoveredAmount,
    grandTotal,
    vipName: resolvedVipName,
    vipDrinksFreeApplied,
  };
};

/**
 * What each person owes, as text for the share sheet; null when nothing was
 * logged and no extra expenses exist. Sorted alphabetically by name and without
 * drink counts, so it does not rank who drank the most (App Store Guideline
 * 1.4.3).
 */
export const buildRoundBillText = (input: RoundBillInput): string | null => {
  const summary = calculateRoundBill(input);
  if (!summary) return null;

  const price = input.pricePerBeer ?? DEFAULT_BEER_PRICE;
  const unit = (input.drinkUnit ?? "beers").trim() || "beers";
  const validExtras = filterValidExtras(input.extras);

  if (!summary.vipDrinksFreeApplied && validExtras.length === 0) {
    return [
      `${input.eventName}: round bill`,
      "",
      ...summary.shares.map(
        ({ name, totalCost }) => `${name}: ${formatCost(totalCost)}`,
      ),
      "",
      `Total: ${formatCost(summary.grandTotal)}`,
      `Based on the ${unit} logged in Stängelispass at ${formatCost(price)} each.`,
    ].join("\n");
  }

  const lines: string[] = [`${input.eventName}: round bill`];

  if (summary.vipDrinksFreeApplied && summary.vipName) {
    lines.push(
      `VIP pays nothing: ${summary.vipName}'s share is split across the crew.`,
    );
  }

  if (validExtras.length > 0) {
    lines.push("");
    lines.push("Extras:");
    for (const extra of validExtras) {
      const label = extra.label.trim() || "Extra";
      lines.push(`- ${label}: ${formatCost(extra.amount)}`);
    }
  }

  lines.push("");
  for (const share of summary.shares) {
    if (share.isVipFree) {
      lines.push(`${share.name}: 0.00 CHF (VIP — on the crew!)`);
    } else {
      lines.push(`${share.name}: ${formatCost(share.totalCost)}`);
    }
  }

  lines.push("");
  lines.push(`Total: ${formatCost(summary.grandTotal)}`);
  if (summary.drinksTotal > 0) {
    lines.push(
      `Based on the ${unit} logged in Stängelispass at ${formatCost(price)} each.`,
    );
  }

  return lines.join("\n");
};
