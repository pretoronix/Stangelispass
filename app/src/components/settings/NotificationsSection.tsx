import React from "react";
import { View, Text, StyleSheet, Switch } from "react-native";
import { colors, spacing } from "@/lib/theme";
import { Card } from "@/components/ui/Card";
import { NotificationPrefs } from "@/services/supabase";

interface NotificationsSectionProps {
  notificationPrefs: NotificationPrefs;
  onToggleAdminBroadcasts?: (value: boolean) => void;
  onToggleNewRound?: (value: boolean) => void;
}

export const NotificationsSection: React.FC<NotificationsSectionProps> = ({
  notificationPrefs,
  onToggleAdminBroadcasts,
  onToggleNewRound,
}) => {
  return (
    <Card>
      {onToggleAdminBroadcasts && (
        <View style={styles.bioRow}>
          <Text style={styles.bioLabel}>Admin Broadcasts</Text>
          <Switch
            value={notificationPrefs.admin_broadcasts}
            onValueChange={onToggleAdminBroadcasts}
            trackColor={{ false: colors.surfaceLight, true: colors.primary }}
            accessibilityLabel="Admin Broadcasts"
            accessibilityRole="switch"
            accessibilityState={{ checked: notificationPrefs.admin_broadcasts }}
          />
        </View>
      )}

      {onToggleNewRound && (
        <View style={styles.bioRow}>
          <Text style={styles.bioLabel}>New Round Alerts</Text>
          <Switch
            value={notificationPrefs.new_round}
            onValueChange={onToggleNewRound}
            trackColor={{ false: colors.surfaceLight, true: colors.primary }}
            accessibilityLabel="New Round Alerts"
            accessibilityRole="switch"
            accessibilityState={{ checked: notificationPrefs.new_round }}
          />
        </View>
      )}

      <Text style={styles.bioDisclaimer}>
        Choose which push alerts you receive.
      </Text>
    </Card>
  );
};

const styles = StyleSheet.create({
  bioRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  bioLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  bioDisclaimer: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: spacing.sm,
    textAlign: "center",
    fontStyle: "italic",
  },
});
