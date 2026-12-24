import React from "react";
import { View, TextInput, StyleSheet } from "react-native";
import { colors, spacing, borderRadius } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { labels } from "@/ui/labels";
import { MAX_NAME_LENGTH } from "@/utils/userName";

interface AddUserSectionProps {
  newUserName: string;
  setNewUserName: (name: string) => void;
  loading: boolean;
  onAddUser: () => void;
  onStartEvent: () => void;
  onResetEvent: () => void;
  /** Operator of the app; the reset concerns the rounds of everybody. */
  isAdmin: boolean;
  hasCurrentUser: boolean;
}

export const AddUserSection: React.FC<AddUserSectionProps> = ({
  newUserName,
  setNewUserName,
  loading,
  onAddUser,
  onStartEvent,
  onResetEvent,
  isAdmin,
  hasCurrentUser,
}) => {
  return (
    <Card>
      <TextInput
        style={styles.input}
        placeholder="New member name..."
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="New member name"
        value={newUserName}
        onChangeText={setNewUserName}
        maxLength={MAX_NAME_LENGTH}
      />
      <Button
        title={loading ? "Creating..." : "Add Member"}
        onPress={onAddUser}
        icon="person-add"
        testID={labels.settings.addUser.testID}
        accessibilityLabel={labels.settings.addUser.accessibilityLabel}
        disabled={loading || !newUserName.trim()}
      />
      <View style={styles.adminActions}>
        <Button
          title="Start New Event"
          variant="secondary"
          onPress={onStartEvent}
          testID={labels.settings.startEvent.testID}
          accessibilityLabel={labels.settings.startEvent.accessibilityLabel}
          disabled={!hasCurrentUser}
          style={styles.adminActionButton}
        />
        {isAdmin && (
          <Button
            title="Reset Event Data"
            variant="danger"
            onPress={onResetEvent}
            testID={labels.settings.resetEvent.testID}
            accessibilityLabel={labels.settings.resetEvent.accessibilityLabel}
            style={styles.adminActionButton}
          />
        )}
      </View>
    </Card>
  );
};

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.surfaceLight,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    color: colors.textPrimary,
    fontSize: 17,
    marginBottom: spacing.md,
  },
  adminActions: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  adminActionButton: {
    height: 44,
  },
});
