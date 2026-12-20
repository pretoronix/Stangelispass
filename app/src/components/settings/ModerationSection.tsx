import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, borderRadius } from "@/lib/theme";
import { Card } from "@/components/ui/Card";
import { useContentReports } from "@/hooks/useModeration";
import { ContentReportsModal } from "./ContentReportsModal";

/**
 * Admin entry point to the report queue (Settings > Admin Tools > Reports).
 * Only rendered for admins; the RPCs re-check the admin identity.
 */
export const ModerationSection: React.FC = () => {
  const [open, setOpen] = useState(false);
  const reports = useContentReports(true);
  const count = reports.data?.length ?? 0;

  return (
    <Card>
      <Pressable
        onPress={() => setOpen(true)}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel="Open reported content"
        testID="settings-open-reports"
      >
        <View style={styles.left}>
          <Ionicons name="flag-outline" size={18} color={colors.textSecondary} />
          <Text style={styles.title}>Reports</Text>
        </View>
        <View style={styles.left}>
          {count > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{count}</Text>
            </View>
          )}
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      </Pressable>
      <ContentReportsModal visible={open} onClose={() => setOpen(false)} />
    </Card>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  title: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  badge: {
    backgroundColor: colors.error,
    borderRadius: borderRadius.full,
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: "center",
  },
  badgeText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "700",
  },
});
