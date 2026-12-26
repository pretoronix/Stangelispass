import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";
import { computeSplit, computeStackedSplit } from "@/utils/rankingCharts";
import { calculateUserCost, formatCost } from "@/utils/costCalculator";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import type { UserBeerCount } from "@/utils/home/homeEventData";
import { RankingChartHint } from "./RankingChartHint";

type SplitUnit = "count" | "cost";

interface RankingSplitProps {
  counts: UserBeerCount[];
  /** Optional price per beer in CHF; enables the Count / CHF toggle. */
  beerPrice?: number | null;
  /** Drink of the round; beer when missing. */
  drinkMode?: string | null;
}

export function RankingSplit({
  counts,
  beerPrice,
  drinkMode,
}: RankingSplitProps) {
  const [unit, setUnit] = useState<SplitUnit>("count");
  const drink = getDrinkMode(drinkMode);
  const rows = computeSplit(counts);
  if (rows.length === 0) {
    return (
      <RankingChartHint
        text={`The split starts at three ${drinkWord(drink, 3)}.`}
      />
    );
  }

  const slices = computeStackedSplit(counts);
  const totalBeers = counts.reduce((sum, c) => sum + c.count, 0);
  const activePeople = counts.filter((c) => c.count > 0).length;
  const canShowCost =
    typeof beerPrice === "number" && Number.isFinite(beerPrice) && beerPrice > 0;
  const shownUnit: SplitUnit = canShowCost ? unit : "count";

  return (
    <View style={styles.card} testID="ranking.split">
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Share of the round</Text>
          <Text style={styles.subtitle}>
            {`${totalBeers} ${drinkWord(drink, totalBeers)} · ${activePeople} ${
              activePeople === 1 ? "person" : "people"
            }`}
          </Text>
        </View>
        {canShowCost && (
          <View style={styles.unitSwitch}>
            {(["count", "cost"] as const).map((mode) => {
              const selected = shownUnit === mode;
              return (
                <Pressable
                  key={mode}
                  testID={`ranking.split.unit.${mode}`}
                  onPress={() => setUnit(mode)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[
                    styles.unitOption,
                    selected && styles.unitOptionSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.unitText,
                      selected && styles.unitTextSelected,
                    ]}
                  >
                    {mode === "count" ? drink.plural : "CHF"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {slices.length > 0 && (
        <View style={styles.stackedSection}>
          <View style={styles.stackedBar} testID="ranking.split.stacked">
            {slices.map((slice) => (
              <View
                key={slice.id}
                style={[
                  styles.stackedSlice,
                  {
                    flex: slice.ratio,
                    backgroundColor: slice.color,
                  },
                ]}
              />
            ))}
          </View>
          <View style={styles.legend}>
            {slices.map((slice) => (
              <View key={slice.id} style={styles.legendItem}>
                <View
                  style={[styles.legendDot, { backgroundColor: slice.color }]}
                />
                <Text style={styles.legendText} numberOfLines={1}>
                  {`${slice.label} ${slice.percent}%`}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {rows.map(({ userId, name, count, percent, barRatio }) => {
        const displayValue =
          shownUnit === "cost"
            ? `${formatCost(calculateUserCost(count, beerPrice ?? undefined))} · ${percent}%`
            : `${count} · ${percent}%`;
        const sliceColor =
          slices.find((s) => s.id === userId)?.color ?? colors.primary;

        return (
          <View
            key={userId}
            accessible
            accessibilityLabel={`${name}: ${count} ${drinkWord(drink, count)}, ${percent}%`}
          >
            <View style={styles.labels}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.value}>{displayValue}</Text>
            </View>
            <View
              testID={`ranking.split.bar.${userId}`}
              style={[
                styles.bar,
                { width: `${barRatio * 100}%`, backgroundColor: sliceColor },
              ]}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  title: {
    ...typography.headline,
  },
  subtitle: {
    ...typography.small,
    marginTop: 2,
  },
  unitSwitch: {
    flexDirection: "row",
    backgroundColor: colors.surfaceLight,
    borderRadius: borderRadius.sm,
    padding: 2,
  },
  unitOption: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.sm - 2,
  },
  unitOptionSelected: {
    backgroundColor: colors.primary,
  },
  unitText: {
    ...typography.small,
    color: colors.textSecondary,
  },
  unitTextSelected: {
    color: colors.background,
    fontWeight: "700",
  },
  stackedSection: {
    gap: spacing.xs + 2,
  },
  stackedBar: {
    flexDirection: "row",
    height: 14,
    borderRadius: borderRadius.full,
    overflow: "hidden",
    gap: 2,
  },
  stackedSlice: {
    height: "100%",
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "46%",
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    ...typography.small,
    color: colors.textSecondary,
  },
  labels: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  name: {
    ...typography.caption,
    color: colors.textPrimary,
    flex: 1,
  },
  value: {
    ...typography.caption,
    fontVariant: ["tabular-nums"],
  },
  bar: {
    height: 12,
    backgroundColor: colors.primary,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
});
