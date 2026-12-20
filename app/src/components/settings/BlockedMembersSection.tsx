import React from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, spacing } from "@/lib/theme";
import { Card } from "@/components/ui/Card";
import { useBlockedUsers, useUnblockUser } from "@/hooks/useModeration";

/**
 * Members blocked on this device (Settings > Blocked Members). Blocks are
 * stored per installation (auth identity) in `user_blocks`.
 */
export const BlockedMembersSection: React.FC = () => {
  const { data: blocked = [], isLoading } = useBlockedUsers();
  const unblock = useUnblockUser();

  const confirmUnblock = (userId: string, name: string) => {
    Alert.alert(`Unblock ${name}?`, "Their comments will be visible again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unblock",
        onPress: () =>
          unblock.mutate(userId, {
            onError: () =>
              Alert.alert("Error", "Could not unblock. Please try again."),
          }),
      },
    ]);
  };

  return (
    <Card>
      {blocked.length === 0 ? (
        <Text style={styles.empty}>
          {isLoading
            ? "Loading…"
            : "You haven't blocked anyone. Long-press a comment to report or block its author."}
        </Text>
      ) : (
        blocked.map((b, index) => {
          const name = b.name || "Deleted member";
          return (
            <View
              key={b.userId}
              style={[styles.row, index === blocked.length - 1 && styles.last]}
            >
              <Text style={styles.name}>{name}</Text>
              <Pressable
                onPress={() => confirmUnblock(b.userId, name)}
                accessibilityRole="button"
                accessibilityLabel={`Unblock ${name}`}
                testID={`unblock-${b.userId}`}
                hitSlop={8}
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
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  last: {
    borderBottomWidth: 0,
  },
  name: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  action: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.primary,
  },
  empty: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: "center",
    paddingVertical: spacing.sm,
  },
});
