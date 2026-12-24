import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";
import { computeSplit } from "@/utils/rankingCharts";
import type { UserBeerCount } from "@/utils/home/homeEventData";
import { RankingChartHint } from "./RankingChartHint";

export function RankingSplit({ counts }: { counts: UserBeerCount[] }) {
  const rows = computeSplit(counts);
  if (rows.length === 0) {
    return <RankingChartHint text="The split starts at three beers." />;
  }

  return (
    <View style={styles.card} testID="ranking.split">
      <Text style={styles.title}>Share of the round</Text>
      {rows.map(({ userId, name, count, percent, barRatio }) => (
        <View
          key={userId}
          accessible
          accessibilityLabel={`${name}: ${count} beers, ${percent}%`}
        >
          <View style={styles.labels}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.value}>{`${count} · ${percent}%`}</Text>
          </View>
          <View
            testID={`ranking.split.bar.${userId}`}
            style={[styles.bar, { width: `${barRatio * 100}%` }]}
          />
        </View>
      ))}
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
  title: {
    ...typography.headline,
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
