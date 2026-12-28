import React from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { format, isToday } from "date-fns";
import { colors, spacing } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useBeerCounts, useBeersQuery, useRemoveBeer } from "@/hooks/query";
import type { Beer } from "@/services/types";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";

interface DrinkCountsSectionProps {
  eventId: string;
  /** Drink of the round; beer when missing. */
  drinkMode?: string | null;
  currentUserId: string;
  /** Organizers correct everybody, everybody else only themselves. */
  canManageLogs: boolean;
}

/** Takes back drinks that were logged by mistake, always the last one first. */
export const DrinkCountsSection: React.FC<DrinkCountsSectionProps> = ({
  eventId,
  drinkMode,
  currentUserId,
  canManageLogs,
}) => {
  const countsQuery = useBeerCounts(eventId);
  const beersQuery = useBeersQuery(eventId);
  const removal = useRemoveBeer();
  const drink = getDrinkMode(drinkMode);
  // Without a connection a removal waits; the others need not wait for it.
  const isRemoving = removal.isPending && !removal.isPaused;

  // By name, so that lines stay where they are while counts change.
  const people = (countsQuery.data ?? [])
    .filter((p) => p.count > 0 && (canManageLogs || p.userId === currentUserId))
    .sort((a, b) => a.name.localeCompare(b.name));

  const removeBeer = async (beerId: string) => {
    try {
      await removal.mutateAsync(beerId);
    } catch {
      Alert.alert("Error", `Failed to remove ${drinkWord(drink)}.`);
    }
  };

  const confirmRemoval = (beer: Beer, owner: string) => {
    const loggedAt = new Date(beer.created_at);
    const time = format(loggedAt, isToday(loggedAt) ? "HH:mm" : "EEE HH:mm");
    Alert.alert(
      `Remove ${drink.singular}`,
      `Remove ${owner} last ${drinkWord(drink)}, ${time}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => void removeBeer(beer.id),
        },
      ],
    );
  };

  // isPaused: without a connection the first load has not even started.
  const failed = [countsQuery, beersQuery].some(
    (q) => (q.isError || q.isPaused) && !q.data,
  );
  if (failed) {
    return (
      <Card style={styles.errorBox}>
        <Text style={styles.empty}>Could not load the drinks.</Text>
        <Button
          title="Retry"
          variant="secondary"
          testID="settings.drink_counts_retry"
          onPress={() => {
            void countsQuery.refetch();
            void beersQuery.refetch();
          }}
        />
      </Card>
    );
  }

  return (
    <Card>
      {people.length === 0 && (
        <Text style={styles.empty}>
          {countsQuery.data
            ? `No ${drinkWord(drink, 0)} logged yet.`
            : "Loading…"}
        </Text>
      )}
      {people.map(({ userId, name, count }, index) => {
        const isSelf = userId === currentUserId;
        const owner = isSelf ? "your" : `${name}'s`;
        // Newest first; a drink that is still being saved has no real id yet.
        const lastBeer = beersQuery.data?.find(
          (b) => b.user_id === userId && !b.id.startsWith("temp-"),
        );
        const disabled = !lastBeer || isRemoving;
        return (
          <View
            key={userId}
            testID={`settings.drink_count.${userId}`}
            style={[styles.row, index === people.length - 1 && styles.last]}
          >
            <Text style={styles.name} numberOfLines={1}>
              {isSelf ? `${name} (You)` : name}
            </Text>
            <Text style={styles.count}>
              {`${count} ${drinkWord(drink, count)}`}
            </Text>
            <Pressable
              testID={`settings.remove_drink.${userId}`}
              onPress={() => lastBeer && confirmRemoval(lastBeer, owner)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${owner} last ${drinkWord(drink)}`}
              accessibilityState={{ disabled }}
              style={[styles.remove, disabled && styles.removeDisabled]}
            >
              <Ionicons
                name="remove-circle-outline"
                size={26}
                color={colors.error}
              />
            </Pressable>
          </View>
        );
      })}
    </Card>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  last: {
    borderBottomWidth: 0,
  },
  name: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  count: {
    fontSize: 15,
    color: colors.textSecondary,
  },
  remove: {
    width: 44,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  removeDisabled: {
    opacity: 0.45,
  },
  errorBox: {
    alignItems: "center",
    gap: spacing.sm,
  },
  empty: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: "center",
    paddingVertical: spacing.sm,
  },
});
