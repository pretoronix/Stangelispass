import React from "react";
import { View, Text, StyleSheet, Switch } from "react-native";
import { colors, spacing } from "@/lib/theme";
import { Card } from "@/components/ui/Card";
import { NotificationPrefs } from "@/services/supabase";

interface NotificationsSectionProps {
  notificationPrefs: NotificationPrefs;
  milestones: readonly number[];
  onToggleLeaderChange: (value: boolean) => void;
  onToggleMilestone: (milestone: number, value: boolean) => void;
  onToggleAdminBroadcasts?: (value: boolean) => void;
  onToggleNewRound?: (value: boolean) => void;
}

export const NotificationsSection: React.FC<NotificationsSectionProps> = ({
  notificationPrefs,
  milestones,
  onToggleLeaderChange,
  onToggleMilestone,
  onToggleAdminBroadcasts,
  onToggleNewRound,
}) => {
  return (
    <Card>
      <View style={styles.bioRow}>
        <Text style={styles.bioLabel}>Leaderboard Updates</Text>
        <Switch
          value={notificationPrefs.leader_change}
          onValueChange={onToggleLeaderChange}
          trackColor={{ false: colors.surfaceLight, true: colors.primary }}
        />
      </View>

      {milestones.map((milestone) => {
        const enabled = notificationPrefs.milestones.includes(milestone);
        return (
          <View style={styles.bioRow} key={`milestone-${milestone}`}>
            <Text style={styles.bioLabel}>Check-in at {milestone} Beers</Text>
            <Switch
              value={enabled}
              onValueChange={(value) => onToggleMilestone(milestone, value)}
              trackColor={{ false: colors.surfaceLight, true: colors.primary }}
            />
          </View>
        );
      })}

      {onToggleAdminBroadcasts && (
        <View style={styles.bioRow}>
          <Text style={styles.bioLabel}>Admin Broadcasts</Text>
          <Switch
            value={notificationPrefs.admin_broadcasts}
            onValueChange={onToggleAdminBroadcasts}
            trackColor={{ false: colors.surfaceLight, true: colors.primary }}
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
          />
        </View>
      )}

      <Text style={styles.bioDisclaimer}>
        Choose which push alerts you receive. Check-ins remind you to drink
        water and never drive after drinking.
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
