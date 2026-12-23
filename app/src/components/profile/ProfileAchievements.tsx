import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { BadgeIcon } from "@/components/features/BadgeIcon";
import { spacing, typography, colors } from "@/lib/theme";
import type { Achievement } from "@/services/supabase";

interface ProfileAchievementsProps {
  achievements: Achievement[];
}

export function ProfileAchievements({
  achievements,
}: ProfileAchievementsProps) {
  return (
    <View style={styles.badgeGrid}>
      {achievements.length > 0 ? (
        achievements.map((ach) => (
          <View key={ach.id} style={styles.badgeItem}>
            <BadgeIcon type={ach.badge_type} size={60} />
          </View>
        ))
      ) : (
        <Text style={styles.emptyText}>No badges yet.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badgeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  badgeItem: {
    width: "30%",
    alignItems: "center",
    marginBottom: spacing.md,
  },

  emptyText: {
    ...typography.body,
    color: colors.textMuted,
    fontStyle: "italic",
  },
});
