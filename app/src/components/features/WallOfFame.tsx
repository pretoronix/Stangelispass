import React from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  RefreshControl,
} from "react-native";
import { colors, spacing, borderRadius, typography } from "@/lib/theme";
import { Card } from "../ui/Card";
import { Ionicons } from "@expo/vector-icons";
import { format } from "date-fns";
import { useBeerClink, useUserToasts } from "@/hooks/useWallOfFame";
import { useApp } from "@/providers/AppProvider";
import * as Haptics from "expo-haptics";

interface WallOfFameItem {
  id: string;
  total_stängeli: number;
  created_at: string;
  winner: {
    name: string;
  };
  event: {
    name: string;
  };
  toasts?: { count: number }[];
}

interface WallOfFameProps {
  entries: any[];
  refreshing?: boolean;
  onRefresh?: () => void;
}

/**
 * History of past rounds. Deliberately does not show who drank the most or
 * how many beers they had (App Store Guideline 1.4.3).
 */
export function WallOfFame({
  entries,
  refreshing = false,
  onRefresh,
}: WallOfFameProps) {
  const { currentUser } = useApp();
  const { data: userToasts } = useUserToasts(currentUser?.id || null);
  const { toggleToast, isLoading } = useBeerClink(currentUser?.id || null);

  const handleToast = (wallId: string) => {
    if (!currentUser) return;

    const isToasted = userToasts?.includes(wallId) || false;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => null);
    toggleToast({ wallId, isToasted });
  };

  const getToastCount = (item: any) => {
    if (Array.isArray(item.toasts)) {
      return item.toasts[0]?.count ?? 0;
    }
    return item.toast_count ?? 0;
  };

  if (entries.length === 0) {
    return (
      <FlatList
        data={[]}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item: any) => item.id}
        renderItem={() => null}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          ) : undefined
        }
        contentContainerStyle={styles.emptyContainer}
        ListEmptyComponent={
          <View style={styles.emptyInner}>
            <Ionicons
              name="calendar-outline"
              size={64}
              color={colors.surfaceLight}
            />
            <Text style={styles.emptyText}>No past rounds yet.</Text>
          </View>
        }
      />
    );
  }

  return (
    <FlatList
      data={entries}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyExtractor={(item) => item.id}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Card style={styles.legendCard}>
          <View style={styles.medalContainer}>
            <Ionicons name="beer-outline" size={32} color={colors.primary} />
          </View>

          <View style={styles.content}>
            <Text style={styles.eventName}>
              {item.event?.name || item.event_name || "Round"}
            </Text>
            <Text style={styles.dateText}>
              {(() => {
                const parsed = new Date(item.created_at);
                return Number.isNaN(parsed.getTime())
                  ? "Unknown date"
                  : format(parsed, "MMMM d, yyyy");
              })()}
            </Text>
          </View>

          {currentUser && (
            <Pressable
              style={[
                styles.toastButton,
                userToasts?.includes(item.id) && styles.toastButtonActive,
              ]}
              onPress={() => handleToast(item.id)}
              disabled={isLoading}
              accessibilityRole="button"
              accessibilityLabel={
                userToasts?.includes(item.id)
                  ? "Take back your toast"
                  : "Toast this round"
              }
            >
              <Ionicons
                name={userToasts?.includes(item.id) ? "beer" : "beer-outline"}
                size={24}
                color={
                  userToasts?.includes(item.id)
                    ? colors.primary
                    : colors.textMuted
                }
              />
              <Text
                style={[
                  styles.toastCount,
                  userToasts?.includes(item.id) && styles.toastCountActive,
                ]}
              >
                {getToastCount(item)}
              </Text>
            </Pressable>
          )}
        </Card>
      )}
      {...{ contentContainerStyle: styles.listContent }}
    />
  );
}

const styles = StyleSheet.create({
  listContent: {
    padding: spacing.md,
  },
  legendCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.lg,
    marginBottom: spacing.md,
    backgroundColor: colors.surfaceLight,
    borderColor: colors.primary + "30",
    borderWidth: 1,
  },
  medalContainer: {
    marginRight: spacing.md,
  },
  content: {
    flex: 1,
  },
  eventName: {
    ...typography.headline,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  dateText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  emptyContainer: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xxl,
  },
  emptyInner: {
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    ...typography.subtitle,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.md,
  },
  toastButton: {
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.sm,
    marginLeft: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceLight,
    minWidth: 50,
  },
  toastButtonActive: {
    backgroundColor: colors.primary + "20",
  },
  toastCount: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: "bold",
    marginTop: spacing.xs / 2,
  },
  toastCountActive: {
    color: colors.primary,
  },
});
