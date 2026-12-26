import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { formatDistanceToNow } from "date-fns";
import { CommentButton } from "./CommentButton";
import { CommentsList } from "./CommentsList";
import { BeerReactionBar } from "./BeerReactionBar";
import { colors, spacing, typography, borderRadius } from "@/lib/theme";
import type { Beer, BeerReaction, ReactionEmoji } from "@/services/types";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";

interface BeerLogItemWithCommentsProps {
  beer: Beer;
  currentUserId?: string;
  currentUserIsAdmin?: boolean;
  onDelete?: (beerId: string) => void;
  reactions?: BeerReaction[];
  blockedUserIds?: string[];
  /** Drink of the round; beer when missing. */
  drinkMode?: string | null;
  onToggleReaction?: (
    beerId: string,
    emoji: ReactionEmoji,
    currentlyReacted: boolean,
  ) => void;
}

/**
 * Example component showing a beer log item with expandable comments section
 * This demonstrates the integration pattern for the comments system
 */
export function BeerLogItemWithComments({
  beer,
  currentUserId,
  currentUserIsAdmin = false,
  onDelete,
  reactions,
  blockedUserIds,
  drinkMode,
  onToggleReaction,
}: BeerLogItemWithCommentsProps) {
  const [commentsExpanded, setCommentsExpanded] = useState(false);

  const toggleComments = () => setCommentsExpanded((expanded) => !expanded);

  const drink = getDrinkMode(drinkMode);
  const isOptimistic = beer.id.startsWith("temp-");
  const canDelete =
    currentUserId && (beer.user_id === currentUserId || currentUserIsAdmin);

  return (
    <View
      style={[styles.container, isOptimistic && styles.containerOptimistic]}
    >
      {/* Beer Log Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons
            name={drink.filledIcon}
            size={24}
            color={colors.beerAmber}
          />
          <View style={styles.headerInfo}>
            <Text style={styles.userName}>
              {beer.user?.name || "Unknown User"}
            </Text>
            <Text style={styles.timestamp}>
              {(() => {
                const parsed = new Date(beer.created_at);
                return Number.isNaN(parsed.getTime())
                  ? "Recently"
                  : formatDistanceToNow(parsed, { addSuffix: true });
              })()}
            </Text>
          </View>
        </View>

        {canDelete && !isOptimistic && (
          <TouchableOpacity
            onPress={() => onDelete?.(beer.id)}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${drinkWord(drink)}`}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="trash-outline" size={20} color={colors.error} />
          </TouchableOpacity>
        )}
      </View>

      {/* 1-tap preset emoji reactions */}
      {reactions && onToggleReaction && (
        <BeerReactionBar
          beerId={beer.id}
          reactions={reactions}
          currentUserId={currentUserId}
          blockedUserIds={blockedUserIds}
          disabled={isOptimistic}
          onToggle={(emoji, currentlyReacted) =>
            onToggleReaction(beer.id, emoji, currentlyReacted)
          }
        />
      )}

      {/* Comments Button */}
      <CommentButton
        beerId={beer.id}
        onPress={toggleComments}
        isExpanded={commentsExpanded}
      />

      {/* Expandable Comments Section */}
      {commentsExpanded && (
        <CommentsList
          beerId={beer.id}
          currentUserId={currentUserId}
          currentUserIsAdmin={currentUserIsAdmin}
        />
      )}

      {/* Optimistic Indicator */}
      {isOptimistic && (
        <View style={styles.optimisticIndicator}>
          <Text style={styles.optimisticText}>⏳ Saving...</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
    overflow: "hidden",
  },
  containerOptimistic: {
    opacity: 0.7,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    flex: 1,
  },
  headerInfo: {
    flex: 1,
  },
  userName: {
    ...typography.headline,
    fontSize: 16,
  },
  timestamp: {
    ...typography.caption,
    fontSize: 13,
    color: colors.textMuted,
  },

  optimisticIndicator: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: colors.surfaceLight,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.sm,
  },
  optimisticText: {
    ...typography.small,
    color: colors.success,
    fontStyle: "italic",
  },
});
