import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { colors, spacing } from "@/lib/theme";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

interface AccountSectionProps {
  userName?: string | null;
  deleting: boolean;
  onDeleteAccount: () => void;
}

/**
 * Account-Löschung nach App Store Guideline 5.1.1(v).
 *
 * Bewusst eine eigene Sektion und nicht hinter dem Nutzer-Verwaltungs-Modal
 * oder hinter Admin-Rechten versteckt: Apple verlangt, dass die Löschung ohne
 * Umwege in der App erreichbar ist.
 */
export const AccountSection: React.FC<AccountSectionProps> = ({
  userName,
  deleting,
  onDeleteAccount,
}) => {
  return (
    <Card>
      <View style={styles.row}>
        <Text style={styles.label}>Profile</Text>
        <Text style={styles.value}>{userName || "No profile selected"}</Text>
      </View>
      <Button
        title={deleting ? "Deleting…" : "Delete Account"}
        variant="danger"
        icon="trash-outline"
        disabled={deleting || !userName}
        onPress={onDeleteAccount}
        style={styles.deleteButton}
        testID="delete-account-button"
        accessibilityLabel="Delete account permanently"
      />
      <Text style={styles.disclaimer}>
        Permanently deletes your profile and all data attached to it — logged
        beers, achievements, comments and push tokens. This cannot be undone.
      </Text>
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
  label: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  value: {
    fontSize: 16,
    color: colors.textSecondary,
  },
  deleteButton: {
    marginTop: spacing.md,
  },
  disclaimer: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: spacing.sm,
    textAlign: "center",
  },
});
