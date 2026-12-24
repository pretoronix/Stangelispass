import React from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, spacing } from "@/lib/theme";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useBlockedUsers, useUnblockUser } from "@/hooks/useModeration";

/**
 * Members blocked on this device (Settings > Blocked Members). Blocks are
 * stored per installation (auth identity) in `user_blocks`.
 */
export const BlockedMembersSection: React.FC = () => {
  const { data: blocked = [], isLoading, error, refetch } = useBlockedUsers();
  const unblock = useUnblockUser();

  const confirmUnblock = (userId: string, name: string) => {
    Alert.alert(
      `Unblock ${name}?`,
      "Their content across Ranking, Moments, Polls and VIP Quotes will be visible again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unblock",
          onPress: () =>
            unblock.mutate(userId, {
              onError: () =>
                Alert.alert("Error", "Could not unblock. Please try again."),
            }),
        },
      ],
    );
  };

  return (
    <Card>
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.empty}>
            Could not load blocked members. Please try again.
          </Text>
          {refetch && (
            <Button
              title="Retry"
              variant="secondary"
              onPress={() => void refetch()}
              testID="blocked-members-retry"
            />
          )}
        </View>
      ) : blocked.length === 0 ? (
        <Text style={styles.empty}>
          {isLoading
            ? "Loading…"
            : "You haven't blocked anyone. Report or block members from comments, Ranking, Moments, Polls or VIP Quotes."}
        </Text>
      ) : (
        blocked.map((b, index) => {
          const name = b.name || "Deleted member";
          return (
            <View
              key={b.userId}
              style={[styles.row, index === blocked.length - 1 && styles.last]}
            >
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <Pressable
                onPress={() => confirmUnblock(b.userId, name)}
                disabled={unblock.isPending}
                accessibilityRole="button"
                accessibilityLabel={`Unblock ${name}`}
                accessibilityState={{ disabled: !!unblock.isPending }}
                testID={`unblock-${b.userId}`}
                hitSlop={8}
                style={unblock.isPending ? styles.actionDisabled : undefined}
              >
                <Text style={styles.action}>Unblock</Text>
              </Pressable>
            </View>
          );
        })
      )}
    </Card>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  last: {
    borderBottomWidth: 0,
  },
  name: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  action: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.primary,
  },
  actionDisabled: {
    opacity: 0.45,
  },
  errorBox: {
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  empty: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: "center",
    paddingVertical: spacing.sm,
  },
});
