import React, { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { format } from "date-fns";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import type { UserBeerCount } from "@/utils/home/homeEventData";
import {
  formatDurationShort,
  type PersonRankingDetails,
} from "@/utils/rankingCharts";

export const MEDAL_COLORS = ["#FFD700", "#C0C0C0", "#CD7F32"];

interface RankingRowProps {
  person: UserBeerCount;
  index: number;
  /** 1-based tied competition rank (defaults to index + 1). */
  rank?: number;
  isLeader: boolean;
  isSelf?: boolean;
  /** Highest count in the round; its bar fills the whole row. */
  topCount: number;
  /** Drink of the round; beer when missing. */
  drinkMode?: string | null;
  expanded?: boolean;
  details?: PersonRankingDetails | null;
  onPress?: () => void;
  /** Report or block; not offered for yourself. */
  onLongPress?: () => void;
  onShowInTimeline?: () => void;
}

/** One compact line per person; the row itself fills up from the left. */
export const RankingRow = memo(function RankingRow({
  person,
  index,
  rank,
  isLeader,
  isSelf = false,
  topCount,
  drinkMode,
  expanded = false,
  details,
  onPress,
  onLongPress,
  onShowInTimeline,
}: RankingRowProps) {
  const { userId, name, count } = person;
  const displayRank = rank ?? index + 1;
  // Everyone without a beer shares one rank; that is no podium place.
  const medalColor = count > 0 ? MEDAL_COLORS[displayRank - 1] : undefined;
  const unit = drinkWord(getDrinkMode(drinkMode), count);

  return (
    <View style={styles.card}>
      {/* Only this line is pressable: iOS hides a button inside another one
          from VoiceOver, and the details below contain one. */}
      <Pressable
        testID={`leaderboard.member.${userId}`}
        style={styles.row}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityHint={
          onLongPress
            ? "Tap for details, long press to report or block"
            : "Tap for details"
        }
        accessibilityLabel={`${displayRank}. ${name}, ${count} ${unit}${
          isLeader ? ", leader" : ""
        }`}
      >
        {count > 0 && topCount > 0 && (
          // iOS measures a percentage without the row's padding; the wrapper has none.
          <View style={StyleSheet.absoluteFill}>
            <View
              testID={`ranking.row.bar.${userId}`}
              style={[styles.bar, { width: `${(count / topCount) * 100}%` }]}
            />
          </View>
        )}
        <View style={styles.rank}>
          {medalColor ? (
            <Ionicons name="medal" size={20} color={medalColor} />
          ) : (
            <Text style={styles.rankText}>{displayRank}</Text>
          )}
        </View>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {isSelf && (
          <View style={styles.selfBadge}>
            <Text style={styles.selfBadgeText}>You</Text>
          </View>
        )}
        {isLeader && <Ionicons name="trophy" size={14} color="#FFD700" />}
        <View style={styles.value}>
          <Text style={styles.count}>{count}</Text>
          <Text style={styles.unit}>{unit}</Text>
        </View>
      </Pressable>

      {expanded && details && (
        <View style={styles.details} testID={`ranking.row.details.${userId}`}>
          <View style={styles.detailItems}>
            <Text style={styles.detailText}>
              {`${details.sharePercent}% of round`}
            </Text>
            {details.leadDurationMs > 0 && (
              <Text style={styles.detailText}>
                {`· Led ${formatDurationShort(details.leadDurationMs)}`}
              </Text>
            )}
            {details.firstBeerAt !== null && (
              <Text style={styles.detailText}>
                {details.lastBeerAt !== null &&
                details.lastBeerAt !== details.firstBeerAt
                  ? `· ${format(details.firstBeerAt, "HH:mm")}–${format(details.lastBeerAt, "HH:mm")}`
                  : `· ${format(details.firstBeerAt, "HH:mm")}`}
              </Text>
            )}
          </View>
          {onShowInTimeline && (
            <Pressable
              testID={`ranking.row.timeline.${userId}`}
              onPress={onShowInTimeline}
              accessibilityRole="button"
              accessibilityLabel={`Show ${name} in Timeline`}
              hitSlop={6}
              style={styles.timelineLink}
            >
              <Ionicons
                name="trending-up-outline"
                size={14}
                color={colors.primary}
              />
              <Text style={styles.timelineLinkText}>Timeline</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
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
  selfBadge: {
    backgroundColor: colors.primary + "33",
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.xs + 3,
    paddingVertical: 1,
  },
  selfBadgeText: {
    ...typography.small,
    color: colors.primary,
    fontWeight: "700",
    fontSize: 11,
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
  details: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceLight,
  },
  detailItems: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.xs,
    flex: 1,
  },
  detailText: {
    ...typography.small,
    color: colors.textSecondary,
  },
  timelineLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary + "22",
  },
  timelineLinkText: {
    ...typography.small,
    color: colors.primary,
    fontWeight: "600",
  },
});
