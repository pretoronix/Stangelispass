import React, { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";
import type { UserBeerCount } from "@/utils/home/homeEventData";

const MEDAL_COLORS = ["#FFD700", "#C0C0C0", "#CD7F32"];

interface RankingRowProps {
  person: UserBeerCount;
  index: number;
  isLeader: boolean;
  /** Highest count in the round; its bar fills the whole row. */
  topCount: number;
}

/** One compact line per person; the row itself fills up from the left. */
export const RankingRow = memo(function RankingRow({
  person,
  index,
  isLeader,
  topCount,
}: RankingRowProps) {
  const { userId, name, count } = person;
  const medalColor = MEDAL_COLORS[index];
  const unit = count === 1 ? "beer" : "beers";

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${index + 1}. ${name}, ${count} ${unit}${
        isLeader ? ", leader" : ""
      }`}
    >
      {count > 0 && (
        <View
          testID={`ranking.row.bar.${userId}`}
          style={[styles.bar, { width: `${(count / topCount) * 100}%` }]}
        />
      )}
      <View style={styles.rank}>
        {medalColor ? (
          <Ionicons name="medal" size={20} color={medalColor} />
        ) : (
          <Text style={styles.rankText}>{index + 1}</Text>
        )}
      </View>
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
      {isLeader && <Ionicons name="trophy" size={14} color="#FFD700" />}
      <View style={styles.value}>
        <Text style={styles.count}>{count}</Text>
        <Text style={styles.unit}>{unit}</Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    overflow: "hidden",
  },
  bar: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    // Dimmed, so white text stays readable on it.
    backgroundColor: colors.primary + "66",
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  rank: {
    width: 24,
    alignItems: "center",
  },
  rankText: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  name: {
    ...typography.headline,
    flexShrink: 1,
  },
  value: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.xs,
    marginLeft: "auto",
  },
  count: {
    ...typography.headline,
    fontVariant: ["tabular-nums"],
  },
  unit: {
    ...typography.small,
    color: colors.textPrimary,
  },
});
