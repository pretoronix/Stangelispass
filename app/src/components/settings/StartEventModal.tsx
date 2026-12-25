import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  colors,
  spacing,
  borderRadius,
  DEFAULT_EVENT_THEME,
  EVENT_THEME_LIST,
  getEventAccentPalette,
  type EventThemeId,
} from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { KeyboardOverlay } from "@/components/ui/KeyboardOverlay";
import {
  RoundPassSection,
  type RoundPassPurchaseOptions,
} from "@/components/features/RoundPassSection";
import { labels } from "@/ui/labels";
import {
  DEFAULT_DRINK_MODE,
  DEFAULT_EVENT_TEMPLATE,
  DRINK_MODE_LIST,
  EVENT_TEMPLATE_LIST,
  getDrinkMode,
  type DrinkMode,
  type EventTemplateId,
} from "@/utils/eventPresets";
import {
  PASS_TYPES,
  PASS_TYPE_LABELS,
  PASS_TYPE_DURATIONS_DAYS,
  PassType,
} from "@/utils/settings/settingsConstants";
import type { RoundPassStatus } from "@/utils/startRound";

export interface StartEventModalProps {
  visible: boolean;
  eventName: string;
  passType: PassType;
  onChangeEventName: (name: string) => void;
  onChangePassType: (type: PassType) => void;
  beerPrice: string;
  onChangeBeerPrice: (price: string) => void;
  eventTemplate?: EventTemplateId;
  onChangeEventTemplate?: (template: EventTemplateId) => void;
  drinkMode?: DrinkMode;
  onChangeDrinkMode?: (mode: DrinkMode) => void;
  accentTheme?: EventThemeId;
  onChangeAccentTheme?: (theme: EventThemeId) => void;
  passStatus?: RoundPassStatus;
  purchase?: RoundPassPurchaseOptions;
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
  eventTemplate = DEFAULT_EVENT_TEMPLATE,
  onChangeEventTemplate,
  drinkMode = DEFAULT_DRINK_MODE,
  onChangeDrinkMode,
  accentTheme = DEFAULT_EVENT_THEME,
  onChangeAccentTheme,
  passStatus = { kind: "unknown" },
  purchase,
  starting = false,
  onCancel,
  onStart,
}) => {
  const [showCustomize, setShowCustomize] = useState(false);

  useEffect(() => {
    if (!visible) {
      setShowCustomize(false);
    }
  }, [visible]);

  const safePassType = passType ?? "day";
  const durationDays = PASS_TYPE_DURATIONS_DAYS[safePassType];
  const durationLabel = durationDays === 1 ? "1 day" : `${durationDays} days`;
  const activeDrinkMode = getDrinkMode(drinkMode);
  const accent = getEventAccentPalette(accentTheme);
  const isBusy = starting || !!purchase?.purchasing || !!purchase?.restoring;
  const needsPassInline = passStatus.kind === "needs_pass" && !!purchase;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isBusy) onCancel();
      }}
    >
      <KeyboardOverlay style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            <Text style={styles.modalTitle}>Start New Event</Text>

            <Text style={styles.inputLabel}>Round Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Event name..."
              placeholderTextColor={colors.textMuted}
              value={eventName}
              onChangeText={onChangeEventName}
              maxLength={120}
            />

            <Text style={styles.sectionLabel}>Occasion</Text>
            <View style={styles.chipWrap}>
              {EVENT_TEMPLATE_LIST.map((template) => {
                const active = eventTemplate === template.id;
                const a11y = labels.settings.eventTemplate(template.id);
                return (
                  <Pressable
                    key={template.id}
                    testID={a11y.testID}
                    accessibilityLabel={a11y.accessibilityLabel}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => onChangeEventTemplate?.(template.id)}
                    style={[
                      styles.chip,
                      active && {
                        backgroundColor: accent.primary,
                        borderColor: accent.primary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {`${template.emoji} ${template.shortLabel}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>Duration</Text>
            <View style={styles.passTypeRow}>
              {PASS_TYPES.map((type) => (
                <Pressable
                  key={type}
                  onPress={() => onChangePassType(type)}
                  style={[
                    styles.passTypeButton,
                    passType === type && { backgroundColor: accent.primary },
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

            <Text style={styles.inputLabel}>{activeDrinkMode.priceLabel}</Text>
            <TextInput
              testID="start_event.price"
              accessibilityLabel={activeDrinkMode.priceAccessibilityLabel}
              style={styles.input}
              placeholder={activeDrinkMode.defaultPriceInput}
              placeholderTextColor={colors.textMuted}
              value={beerPrice}
              onChangeText={onChangeBeerPrice}
              keyboardType="decimal-pad"
            />

            <View style={styles.customizeSection}>
              <Pressable
                testID="start_event.customize_toggle"
                accessibilityRole="button"
                accessibilityState={{ expanded: showCustomize }}
                onPress={() => setShowCustomize((prev) => !prev)}
                style={styles.customizeToggle}
              >
                <Text style={styles.customizeSummary}>
                  {`Drinks & Theme: ${activeDrinkMode.emoji} ${activeDrinkMode.shortLabel} · ${accent.label}`}
                </Text>
                <Ionicons
                  name={showCustomize ? "chevron-up" : "chevron-down"}
                  size={16}
                  color={colors.textSecondary}
                />
              </Pressable>
              {showCustomize && (
                <View style={styles.customizeBody}>
                  <Text style={styles.sectionLabel}>Drink Profile</Text>
                  <View style={styles.chipWrap}>
                    {DRINK_MODE_LIST.map((mode) => {
                      const active = drinkMode === mode.id;
                      const a11y = labels.settings.drinkMode(mode.id);
                      const chipLabel =
                        mode.id === "all_drinks" ? mode.shortLabel : mode.label;
                      return (
                        <Pressable
                          key={mode.id}
                          testID={a11y.testID}
                          accessibilityLabel={a11y.accessibilityLabel}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => onChangeDrinkMode?.(mode.id)}
                          style={[
                            styles.chip,
                            active && {
                              backgroundColor: accent.primary,
                              borderColor: accent.primary,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              active && styles.chipTextActive,
                            ]}
                          >
                            {`${mode.emoji} ${chipLabel}`}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.sectionLabel}>Accent Theme</Text>
                  <View style={styles.chipWrap}>
                    {EVENT_THEME_LIST.map((theme) => {
                      const active = accentTheme === theme.id;
                      const a11y = labels.settings.accentTheme(theme.id);
                      return (
                        <Pressable
                          key={theme.id}
                          testID={a11y.testID}
                          accessibilityLabel={a11y.accessibilityLabel}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => onChangeAccentTheme?.(theme.id)}
                          style={[
                            styles.chip,
                            styles.themeChip,
                            active && {
                              backgroundColor: accent.primary,
                              borderColor: accent.primary,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.swatchDot,
                              { backgroundColor: theme.primary },
                              active && styles.swatchDotActive,
                            ]}
                          />
                          <Text
                            style={[
                              styles.chipText,
                              active && styles.chipTextActive,
                            ]}
                          >
                            {theme.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>

            <RoundPassSection
              status={passStatus}
              durationLabel={durationLabel}
              accentColor={accent.primary}
              busy={starting}
              purchase={purchase}
            />

            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                variant="ghost"
                onPress={onCancel}
                disabled={isBusy}
                style={styles.modalButton}
              />
              {!needsPassInline && (
                <Button
                  title={starting ? "Starting..." : "Start"}
                  onPress={onStart}
                  disabled={isBusy}
                  style={[
                    styles.modalButton,
                    { backgroundColor: accent.primary },
                  ]}
                />
              )}
            </View>
          </ScrollView>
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
    maxHeight: "88%",
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  scrollContent: {
    paddingBottom: spacing.xs,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  sectionLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: spacing.xs,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceLight,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  themeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  swatchDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  swatchDotActive: {
    borderWidth: 1.5,
    borderColor: colors.background,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  chipTextActive: {
    color: colors.background,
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
  passTypeButton: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceLight,
    alignItems: "center",
  },
  passTypeText: {
    fontSize: 15,
    color: colors.textSecondary,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  passTypeTextActive: {
    color: colors.background,
  },
  customizeSection: {
    marginBottom: spacing.md,
  },
  customizeToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceLight,
  },
  customizeSummary: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
    flex: 1,
  },
  customizeBody: {
    marginTop: spacing.sm,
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
