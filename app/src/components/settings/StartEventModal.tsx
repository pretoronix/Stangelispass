import React from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Modal,
} from "react-native";
import { colors, spacing, borderRadius } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { KeyboardOverlay } from "@/components/ui/KeyboardOverlay";
import {
  PASS_TYPES,
  PASS_TYPE_LABELS,
  PASS_TYPE_DURATIONS_DAYS,
  PassType,
} from "@/utils/settings/settingsConstants";

interface StartEventModalProps {
  visible: boolean;
  eventName: string;
  passType: PassType;
  onChangeEventName: (name: string) => void;
  onChangePassType: (type: PassType) => void;
  beerPrice: string;
  onChangeBeerPrice: (price: string) => void;
  starting?: boolean;
  onCancel: () => void;
  onStart: () => void;
}

export const StartEventModal: React.FC<StartEventModalProps> = ({
  visible,
  eventName,
  passType,
  onChangeEventName,
  onChangePassType,
  beerPrice,
  onChangeBeerPrice,
  starting = false,
  onCancel,
  onStart,
}) => {
  const safePassType = passType ?? "day";
  const durationDays = PASS_TYPE_DURATIONS_DAYS[safePassType];
  const durationLabel = durationDays === 1 ? "1 day" : `${durationDays} days`;
  const benefitsLabel = "Unlimited features for this event";
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <KeyboardOverlay style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Start New Event</Text>
          <TextInput
            style={styles.input}
            placeholder="Event name..."
            placeholderTextColor={colors.textMuted}
            value={eventName}
            onChangeText={onChangeEventName}
            maxLength={120}
          />
          <Text style={styles.inputLabel}>Beer Price (CHF):</Text>
          <TextInput
            testID="start_event.price"
            accessibilityLabel="Beer price in CHF"
            style={styles.input}
            placeholder="5.00"
            placeholderTextColor={colors.textMuted}
            value={beerPrice}
            onChangeText={onChangeBeerPrice}
            keyboardType="decimal-pad"
          />
          <View style={styles.passTypeRow}>
            {PASS_TYPES.map((type) => (
              <Pressable
                key={type}
                onPress={() => onChangePassType(type)}
                style={[
                  styles.passTypeButton,
                  passType === type && styles.passTypeButtonActive,
                ]}
              >
                <Text
                  style={[
                    styles.passTypeText,
                    passType === type && styles.passTypeTextActive,
                  ]}
                >
                  {PASS_TYPE_LABELS[type]}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.passTypeHint}>
            {/* No hardcoded price: passes are sold via the App Store (Settings). */}
            {`${benefitsLabel} · ${durationLabel} · uses 1 event pass`}
          </Text>
          <View style={styles.modalActions}>
            <Button
              title="Cancel"
              variant="ghost"
              onPress={onCancel}
              disabled={starting}
              style={styles.modalButton}
            />
            <Button
              title={starting ? "Starting..." : "Start"}
              onPress={onStart}
              disabled={starting}
              style={styles.modalButton}
            />
          </View>
        </View>
      </KeyboardOverlay>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  input: {
    backgroundColor: colors.surfaceLight,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    color: colors.textPrimary,
    fontSize: 17,
    marginBottom: spacing.md,
  },
  inputLabel: {
    color: colors.textSecondary,
    fontSize: 14,
    marginBottom: spacing.xs,
  },
  passTypeRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  passTypeHint: {
    color: colors.textSecondary,
    fontSize: 14,
    marginBottom: spacing.md,
  },
  passTypeButton: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceLight,
    alignItems: "center",
  },
  passTypeButtonActive: {
    backgroundColor: colors.primary,
  },
  passTypeText: {
    fontSize: 16,
    color: colors.textSecondary,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  passTypeTextActive: {
    color: colors.background,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
  modalButton: {
    height: 40,
    paddingHorizontal: spacing.md,
  },
});
