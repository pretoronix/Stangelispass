import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";
import { summarizeReactions } from "@/utils/beerReactions";
import type { BeerReaction, ReactionEmoji } from "@/services/types";

interface BeerReactionBarProps {
  beerId: string;
  reactions: BeerReaction[];
  currentUserId?: string;
  blockedUserIds?: string[];
  disabled?: boolean;
  accentColor?: string;
  onToggle?: (emoji: ReactionEmoji, currentlyReacted: boolean) => void;
}

export function BeerReactionBar({
  beerId,
  reactions,
  currentUserId,
  blockedUserIds = [],
  disabled = false,
  accentColor,
  onToggle,
}: BeerReactionBarProps) {
  const resolvedAccent = accentColor || colors.primary;
  const summaries = useMemo(
    () => summarizeReactions(reactions, beerId, currentUserId, blockedUserIds),
    [reactions, beerId, currentUserId, blockedUserIds],
  );
  const canReact = !disabled && !!currentUserId && !!onToggle;

  return (
    <View style={styles.row} testID={`reactions.bar.${beerId}`}>
      {summaries.map(({ id, emoji, label, count, reactedByMe }) => {
        const unit = count === 1 ? "reaction" : "reactions";
        return (
          <Pressable
            key={id}
            testID={`reactions.pill.${beerId}.${id}`}
            disabled={!canReact}
            onPress={() => onToggle?.(id, reactedByMe)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityState={{ selected: reactedByMe, disabled: !canReact }}
            accessibilityLabel={
              count > 0 ? `${label}, ${count} ${unit}` : `React with ${label}`
            }
            style={[
              styles.pill,
              reactedByMe && [
                styles.pillActive,
                {
                  backgroundColor: `${resolvedAccent}28`,
                  borderColor: resolvedAccent,
                },
              ],
              !canReact && styles.pillDisabled,
            ]}
          >
            <Text style={styles.emoji}>{emoji}</Text>
            {count > 0 && (
              <Text
                style={[
                  styles.count,
                  reactedByMe && [
                    styles.countActive,
                    { color: resolvedAccent },
                  ],
                ]}
              >
                {count}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: 34,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceLight,
    borderWidth: 1,
    borderColor: "transparent",
  },
  pillActive: {
    backgroundColor: colors.primary + "28",
    borderColor: colors.primary,
  },
  pillDisabled: {
    opacity: 0.5,
  },
  emoji: {
    fontSize: 15,
  },
  count: {
    ...typography.small,
    color: colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  countActive: {
    color: colors.primary,
    fontWeight: "700",
  },
});
