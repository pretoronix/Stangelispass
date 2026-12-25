import React, { useRef } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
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
import { MAX_NAME_LENGTH } from "@/utils/userName";

export interface StartRoundPromptProps {
  visible: boolean;
  /** False for a signed-in organizer: only the price is asked. */
  asksForName?: boolean;
  pendingAction: "start_round" | "join_event";
  startRoundName: string;
  setStartRoundName: (value: string) => void;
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
  onSubmit: () => void;
  onCancel: () => void;
}

export function StartRoundPrompt({
  visible,
  asksForName = true,
  pendingAction,
  startRoundName,
  setStartRoundName,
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
  onSubmit,
  onCancel,
}: StartRoundPromptProps) {
  const priceInputRef = useRef<TextInput>(null);
  const activeDrink = getDrinkMode(drinkMode);
  const accent = getEventAccentPalette(accentTheme);
  const isStartRound = pendingAction === "start_round";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!promptSubmitting) onCancel();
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
            {isStartRound && onSelectDrinkMode && (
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
            {isStartRound && onSelectAccentTheme && (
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
                  onSubmitEditing={onSubmit}
                />
              </View>
            )}
            <View style={styles.startRoundActions}>
              <Button
                title="Cancel"
                variant="ghost"
                onPress={onCancel}
                disabled={promptSubmitting}
                style={styles.startRoundButton}
              />
              <Button
                title={
                  promptSubmitting
                    ? "Please wait..."
                    : isStartRound
                      ? "Start"
                      : "Join"
                }
                onPress={onSubmit}
                disabled={promptSubmitting}
                style={[
                  styles.startRoundButton,
                  isStartRound && { backgroundColor: accent.primary },
                ]}
              />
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
});
