import React from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { colors, spacing, borderRadius } from "@/lib/theme";
import { EventMembership, EventRole } from "@/services/supabase";

interface EventMemberRowProps {
  member: EventMembership;
  isOwner: boolean;
  busy?: boolean;
  onRoleChange: (role: EventRole) => void;
  onRemove: () => void;
}

export const EventMemberRow: React.FC<EventMemberRowProps> = ({
  member,
  isOwner,
  busy = false,
  onRoleChange,
  onRemove,
}) => {
  const isAdmin = member.role === "admin";
  const isMember = member.role === "member";

  return (
    <View style={styles.eventMemberRow}>
      <View style={styles.eventMemberInfo}>
        <Text style={styles.eventMemberName} numberOfLines={1}>
          {member.user?.name || member.user_id.slice(0, 8)}
        </Text>
        <Text style={styles.eventMemberRole}>{member.role}</Text>
      </View>
      <View style={styles.eventRoleActions}>
        {!isOwner && (
          <>
            <Pressable
              onPress={() => onRoleChange("admin")}
              disabled={busy || isAdmin}
              accessibilityRole="button"
              accessibilityState={{ selected: isAdmin, disabled: busy || isAdmin }}
              style={[
                styles.roleActionButton,
                isAdmin && styles.roleActionActive,
                busy && styles.roleActionDisabled,
              ]}
            >
              <Text
                style={[
                  styles.roleActionText,
                  isAdmin && styles.roleActionTextActive,
                ]}
              >
                Admin
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onRoleChange("member")}
              disabled={busy || isMember}
              accessibilityRole="button"
              accessibilityState={{
                selected: isMember,
                disabled: busy || isMember,
              }}
              style={[
                styles.roleActionButton,
                isMember && styles.roleActionActive,
                busy && styles.roleActionDisabled,
              ]}
            >
              <Text
                style={[
                  styles.roleActionText,
                  isMember && styles.roleActionTextActive,
                ]}
              >
                Member
              </Text>
            </Pressable>
            <Pressable
              onPress={onRemove}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              style={[
                styles.roleActionButton,
                styles.roleActionDanger,
                busy && styles.roleActionDisabled,
              ]}
            >
              <Text style={styles.roleActionText}>Remove</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  eventMemberRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
    gap: spacing.sm,
  },
  eventMemberInfo: {
    flex: 1,
    minWidth: 110,
    gap: 2,
  },
  eventMemberName: {
    fontSize: 16,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  eventMemberRole: {
    fontSize: 13,
    color: colors.textMuted,
    textTransform: "uppercase",
  },
  eventRoleActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.xs,
  },
  roleActionButton: {
    minHeight: 36,
    justifyContent: "center",
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
    backgroundColor: colors.surface,
  },
  roleActionActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  roleActionDisabled: {
    opacity: 0.45,
  },
  roleActionDanger: {
    borderColor: colors.error,
  },
  roleActionText: {
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  roleActionTextActive: {
    color: colors.background,
  },
});
