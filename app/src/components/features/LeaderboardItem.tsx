import React, { memo } from "react";
import { View, Text, StyleSheet } from "react-native";
import { colors, spacing, typography, borderRadius } from "@/lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { Avatar } from "../ui/Avatar";
import { UserBeerCount } from "@/hooks/useBeers";
import { MEDAL_COLORS } from "@/components/ranking/RankingRow";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";

interface LeaderboardItemProps {
  item: UserBeerCount;
  index: number;
  /** 1-based tied competition rank (defaults to index + 1). */
  rank?: number;
  isLeader?: boolean;
  /** Drink of the round; beer when missing. */
  drinkMode?: string | null;
}

export const LeaderboardItem = memo(
  ({ item, index, rank, isLeader, drinkMode }: LeaderboardItemProps) => {
    const displayRank = rank ?? index + 1;
    // Everyone without a drink shares one rank; that is no podium place.
    const medalColor =
      item.count > 0 ? MEDAL_COLORS[displayRank - 1] : undefined;
    const unit = drinkWord(getDrinkMode(drinkMode), item.count).toUpperCase();
    const showPoints = typeof item.points === "number";

    return (
      <View style={styles.container}>
        <View style={styles.rankContainer}>
          {medalColor ? (
            <Ionicons name="medal" size={24} color={medalColor} />
          ) : (
            <Text style={styles.rankText}>{displayRank}</Text>
          )}
        </View>

        <Avatar name={item.name} size={40} />

        <View style={styles.infoContainer}>
          <View style={styles.nameRow}>
            <Text style={styles.nameText} numberOfLines={1}>
              {item.name}
            </Text>
            {isLeader && (
              <Ionicons
                name="trophy"
                size={14}
                color="#FFD700"
                style={styles.leaderIcon}
              />
            )}
          </View>
          {item.isAdmin && (
            <View style={styles.adminBadge}>
              <Text style={styles.adminText}>ADMIN</Text>
            </View>
          )}
        </View>

        <View style={styles.countContainer}>
          <Text style={styles.countText}>{item.count}</Text>
          <Text style={styles.countLabel}>{unit}</Text>
          {showPoints && (
            <Text style={styles.subCountText}>{`${item.points} PTS`}</Text>
          )}
        </View>
      </View>
    );
  },
);

LeaderboardItem.displayName = "LeaderboardItem";

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    minHeight: 80,
  },
  rankContainer: {
    width: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  rankText: {
    ...typography.headline,
    color: colors.textMuted,
  },
  infoContainer: {
    flex: 1,
    marginLeft: spacing.md,
    justifyContent: "center",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  nameText: {
    ...typography.headline,
    color: colors.textPrimary,
  },
  leaderIcon: {
    marginTop: 2,
  },
  adminBadge: {
    backgroundColor: colors.primary + "20",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: "flex-start",
    marginTop: 2,
  },
  adminText: {
    fontSize: 10,
    fontWeight: "bold",
    color: colors.primary,
    letterSpacing: 0.5,
  },
  countContainer: {
    alignItems: "flex-end",
    justifyContent: "center",
    minWidth: 60,
  },
  countText: {
    fontSize: 24,
    fontWeight: "900",
    color: colors.primary,
  },
  countLabel: {
    fontSize: 10,
    fontWeight: "bold",
    color: colors.textMuted,
    letterSpacing: 1,
    marginTop: -2,
  },
  subCountText: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.textMuted,
    marginTop: 2,
  },
});
