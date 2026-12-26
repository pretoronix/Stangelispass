import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  borderRadius,
  colors,
  DEFAULT_EVENT_THEME,
  EVENT_THEME_LIST,
  getEventAccentPalette,
  spacing,
  type EventThemeId,
} from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { KeyboardOverlay } from "@/components/ui/KeyboardOverlay";
import {
  RoundPassSection,
  type RoundPassPurchaseOptions,
} from "@/components/features/RoundPassSection";
import { homeScreenStyles as styles } from "@/styles/screens/homeScreenStyles";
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
  PASS_TYPE_DURATIONS_DAYS,
  PASS_TYPE_LABELS,
  type PassType,
} from "@/utils/settings/settingsConstants";
import type { RoundPassStatus } from "@/utils/startRound";
import { MAX_NAME_LENGTH } from "@/utils/userName";

export interface StartRoundPromptProps {
  visible: boolean;
  /** False for a signed-in user: only round settings are asked. */
  asksForName?: boolean;
  pendingAction: "start_round" | "join_event";
  startRoundName: string;
  setStartRoundName: (value: string) => void;
  roundName?: string;
  setRoundName?: (value: string) => void;
  passType?: PassType;
  setPassType?: (value: PassType) => void;
  beerPrice: string;
  setBeerPrice: (value: string) => void;
  pendingJoinEventName: string;
  promptSubmitting: boolean;
  eventTemplate?: EventTemplateId;
  onSelectEventTemplate?: (template: EventTemplateId) => void;
  drinkMode?: DrinkMode;
  onSelectDrinkMode?: (mode: DrinkMode) => void;
  accentTheme?: EventThemeId;
  onSelectAccentTheme?: (theme: EventThemeId) => void;
  passStatus?: RoundPassStatus;
  purchase?: RoundPassPurchaseOptions;
  onSubmit: () => void;
  onCancel: () => void;
}

export function StartRoundPrompt({
  visible,
  asksForName = true,
  pendingAction,
  startRoundName,
  setStartRoundName,
  roundName,
  setRoundName,
  passType = "day",
  setPassType,
  beerPrice,
  setBeerPrice,
  pendingJoinEventName,
  promptSubmitting,
  eventTemplate = DEFAULT_EVENT_TEMPLATE,
  onSelectEventTemplate,
  drinkMode = DEFAULT_DRINK_MODE,
  onSelectDrinkMode,
  accentTheme = DEFAULT_EVENT_THEME,
  onSelectAccentTheme,
  passStatus,
  purchase,
  onSubmit,
  onCancel,
}: StartRoundPromptProps) {
  const priceInputRef = useRef<TextInput>(null);
  const [showCustomize, setShowCustomize] = useState(false);

  useEffect(() => {
    if (!visible) {
      setShowCustomize(false);
    }
  }, [visible]);

  const activeDrink = getDrinkMode(drinkMode);
  const accent = getEventAccentPalette(accentTheme);
  const isStartRound = pendingAction === "start_round";
  const durationDays = PASS_TYPE_DURATIONS_DAYS[passType];
  const durationLabel = durationDays === 1 ? "1 day" : `${durationDays} days`;
  const hasCustomizeControls =
    isStartRound && (!!onSelectDrinkMode || !!onSelectAccentTheme);
  const isPurchaseBusy =
    promptSubmitting || !!purchase?.purchasing || !!purchase?.restoring;
  const needsPassInline =
    isStartRound && passStatus?.kind === "needs_pass" && !!purchase;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isPurchaseBusy) onCancel();
      }}
    >
      <KeyboardOverlay style={styles.startRoundModal}>
        <View style={[styles.startRoundCard, promptStyles.cardMaxHeight]}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.startRoundTitle}>
              {isStartRound ? "Start Round" : "Join Group"}
            </Text>
            {asksForName && (
              <>
                <Text style={styles.startRoundSubtitle}>
                  {isStartRound
                    ? "Enter your name to start a round:"
                    : `Enter your name to join ${pendingJoinEventName || "this round"}:`}
                </Text>
                <TextInput
                  value={startRoundName}
                  onChangeText={setStartRoundName}
                  placeholder="Your name"
                  placeholderTextColor={colors.textMuted}
                  style={styles.startRoundInput}
                  autoFocus
                  autoCapitalize="words"
                  maxLength={MAX_NAME_LENGTH}
                  accessibilityLabel="Your name"
                  returnKeyType={isStartRound ? "next" : "done"}
                  onSubmitEditing={() => {
                    if (pendingAction === "join_event") {
                      onSubmit();
                    } else {
                      priceInputRef.current?.focus();
                    }
                  }}
                />
              </>
            )}
            {isStartRound && setRoundName && (
              <View style={promptStyles.section}>
                <Text style={promptStyles.sectionLabel}>Round Name</Text>
                <TextInput
                  testID="start_round.name"
                  accessibilityLabel="Round name"
                  value={roundName ?? ""}
                  onChangeText={setRoundName}
                  placeholder="Night Out"
                  placeholderTextColor={colors.textMuted}
                  style={styles.startRoundInput}
                  maxLength={120}
                  returnKeyType="next"
                  onSubmitEditing={() => priceInputRef.current?.focus()}
                />
              </View>
            )}
            {isStartRound && onSelectEventTemplate && (
              <View style={promptStyles.section}>
                <Text style={promptStyles.sectionLabel}>Occasion</Text>
                <View style={promptStyles.chipWrap}>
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
                        onPress={() => onSelectEventTemplate(template.id)}
                        style={[
                          promptStyles.chip,
                          active && {
                            backgroundColor: accent.primary,
                            borderColor: accent.primary,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            promptStyles.chipText,
                            active && promptStyles.chipTextActive,
                          ]}
                        >
                          {`${template.emoji} ${template.shortLabel}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
            {isStartRound && setPassType && (
              <View style={promptStyles.section}>
                <Text style={promptStyles.sectionLabel}>Duration</Text>
                <View style={promptStyles.passTypeRow}>
                  {PASS_TYPES.map((type) => {
                    const active = passType === type;
                    const days = PASS_TYPE_DURATIONS_DAYS[type];
                    return (
                      <Pressable
                        key={type}
                        testID={`start_round.pass_type.${type}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => setPassType(type)}
                        style={[
                          promptStyles.passTypeButton,
                          active && { backgroundColor: accent.primary },
                        ]}
                      >
                        <Text
                          style={[
                            promptStyles.passTypeText,
                            active && promptStyles.passTypeTextActive,
                          ]}
                        >
                          {`${PASS_TYPE_LABELS[type]} · ${days === 1 ? "1d" : `${days}d`}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
            {isStartRound && (
              <View>
                <Text style={styles.startRoundLabel}>
                  {activeDrink.priceLabel}
                </Text>
                <TextInput
                  ref={priceInputRef}
                  testID="start_round.price"
                  accessibilityLabel={activeDrink.priceAccessibilityLabel}
                  value={beerPrice}
                  onChangeText={setBeerPrice}
                  placeholder={activeDrink.defaultPriceInput}
                  placeholderTextColor={colors.textMuted}
                  style={styles.startRoundInput}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    if (!needsPassInline) onSubmit();
                  }}
                />
              </View>
            )}
            {hasCustomizeControls && (
              <View style={promptStyles.section}>
                <Pressable
                  testID="start_round.customize_toggle"
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showCustomize }}
                  onPress={() => setShowCustomize((prev) => !prev)}
                  style={promptStyles.customizeToggle}
                >
                  <Text style={promptStyles.customizeSummary}>
                    {`Drinks & Theme: ${activeDrink.emoji} ${activeDrink.shortLabel} · ${accent.label}`}
                  </Text>
                  <Ionicons
                    name={showCustomize ? "chevron-up" : "chevron-down"}
                    size={16}
                    color={colors.textSecondary}
                  />
                </Pressable>
                {showCustomize && (
                  <View style={promptStyles.customizeBody}>
                    {onSelectDrinkMode && (
                      <View style={promptStyles.section}>
                        <Text style={promptStyles.sectionLabel}>Drinks</Text>
                        <View style={promptStyles.chipWrap}>
                          {DRINK_MODE_LIST.map((mode) => {
                            const active = drinkMode === mode.id;
                            const a11y = labels.settings.drinkMode(mode.id);
                            return (
                              <Pressable
                                key={mode.id}
                                testID={a11y.testID}
                                accessibilityLabel={a11y.accessibilityLabel}
                                accessibilityRole="button"
                                accessibilityState={{ selected: active }}
                                onPress={() => onSelectDrinkMode(mode.id)}
                                style={[
                                  promptStyles.chip,
                                  active && {
                                    backgroundColor: accent.primary,
                                    borderColor: accent.primary,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    promptStyles.chipText,
                                    active && promptStyles.chipTextActive,
                                  ]}
                                >
                                  {`${mode.emoji} ${mode.shortLabel}`}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    )}
                    {onSelectAccentTheme && (
                      <View style={promptStyles.section}>
                        <Text style={promptStyles.sectionLabel}>Theme</Text>
                        <View style={promptStyles.chipWrap}>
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
                                onPress={() => onSelectAccentTheme(theme.id)}
                                style={[
                                  promptStyles.chip,
                                  promptStyles.themeChip,
                                  active && {
                                    backgroundColor: accent.primary,
                                    borderColor: accent.primary,
                                  },
                                ]}
                              >
                                <View
                                  style={[
                                    promptStyles.swatchDot,
                                    { backgroundColor: theme.primary },
                                    active && promptStyles.swatchDotActive,
                                  ]}
                                />
                                <Text
                                  style={[
                                    promptStyles.chipText,
                                    active && promptStyles.chipTextActive,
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
                )}
              </View>
            )}
            {isStartRound && passStatus && (
              <RoundPassSection
                status={passStatus}
                durationLabel={durationLabel}
                accentColor={accent.primary}
                busy={promptSubmitting}
                purchase={purchase}
              />
            )}
            <View style={styles.startRoundActions}>
              <Button
                title="Cancel"
                variant="ghost"
                tint={accent.primary}
                onPress={onCancel}
                disabled={isPurchaseBusy}
                style={styles.startRoundButton}
              />
              {!needsPassInline && (
                <Button
                  title={
                    promptSubmitting
                      ? "Please wait..."
                      : isStartRound
                        ? "Start"
                        : "Join"
                  }
                  onPress={onSubmit}
                  disabled={isPurchaseBusy}
                  style={[
                    styles.startRoundButton,
                    isStartRound && { backgroundColor: accent.primary },
                  ]}
                />
              )}
            </View>
          </ScrollView>
        </View>
      </KeyboardOverlay>
    </Modal>
  );
}

const promptStyles = StyleSheet.create({
  cardMaxHeight: {
    maxHeight: "88%",
  },
  section: {
    marginBottom: spacing.sm,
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
  },
  chip: {
    paddingVertical: 5,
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
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  swatchDotActive: {
    borderWidth: 1.5,
    borderColor: colors.background,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  chipTextActive: {
    color: colors.background,
  },
  passTypeRow: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  passTypeButton: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceLight,
    alignItems: "center",
  },
  passTypeText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  passTypeTextActive: {
    color: colors.background,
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
    fontSize: 12,
    fontWeight: "600",
    color: colors.textSecondary,
    flex: 1,
  },
  customizeBody: {
    marginTop: spacing.sm,
  },
});
