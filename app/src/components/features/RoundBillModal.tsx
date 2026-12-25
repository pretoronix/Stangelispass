import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { KeyboardOverlay } from "@/components/ui/KeyboardOverlay";
import { formatCost } from "@/utils/costCalculator";
import { reportError } from "@/utils/logger";
import { parsePriceInput } from "@/utils/parsePriceInput";
import {
  buildRoundBillText,
  calculateRoundBill,
  ROUND_BILL_EXTRA_PRESETS,
  type RoundBillExtra,
  type RoundBillParticipant,
} from "@/utils/roundBill";

export interface RoundBillModalProps {
  visible: boolean;
  onClose: () => void;
  eventId: string;
  eventName: string;
  pricePerBeer?: number | null;
  drinkUnit?: string;
  counts: RoundBillParticipant[];
  vipUserId?: string | null;
  vipName?: string | null;
  vipTitle?: string | null;
  accentColor?: string;
}

interface PersistedRoundBillState {
  vipDrinksFree: boolean;
  extras: RoundBillExtra[];
}

const MAX_EXTRA_AMOUNT = 10000;
const MAX_LABEL_LENGTH = 40;
const ZERO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const getStorageKey = (eventId: string) =>
  `@stangelispass:round_bill:${eventId}`;

function useSafeInsets() {
  try {
    return useSafeAreaInsets?.() ?? ZERO_INSETS;
  } catch {
    return ZERO_INSETS;
  }
}

function parsePersistedState(raw: string | null): PersistedRoundBillState {
  if (!raw) return { vipDrinksFree: false, extras: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedRoundBillState>;
    const vipDrinksFree = parsed.vipDrinksFree === true;
    const extras = Array.isArray(parsed.extras)
      ? parsed.extras.filter(
          (item): item is RoundBillExtra =>
            !!item &&
            typeof item.id === "string" &&
            typeof item.label === "string" &&
            typeof item.amount === "number" &&
            Number.isFinite(item.amount) &&
            item.amount > 0,
        )
      : [];
    return { vipDrinksFree, extras };
  } catch {
    return { vipDrinksFree: false, extras: [] };
  }
}

export function RoundBillModal({
  visible,
  onClose,
  eventId,
  eventName,
  pricePerBeer,
  drinkUnit = "beers",
  counts,
  vipUserId,
  vipName,
  vipTitle,
  accentColor,
}: RoundBillModalProps) {
  const insets = useSafeInsets();
  const resolvedAccent = accentColor || colors.primary;

  const [vipDrinksFree, setVipDrinksFree] = useState(false);
  const [extras, setExtras] = useState<RoundBillExtra[]>([]);
  const [extraLabel, setExtraLabel] = useState("");
  const [extraAmount, setExtraAmount] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasVip = Boolean(vipUserId?.trim() || vipName?.trim());
  const displayVipTitle = vipTitle?.trim() || "VIP";
  const displayVipName = useMemo(() => {
    if (vipName?.trim()) return vipName.trim();
    if (vipUserId?.trim()) {
      const match = counts.find((c) => c.userId === vipUserId.trim());
      if (match?.name) return match.name;
    }
    return "VIP";
  }, [counts, vipName, vipUserId]);

  useEffect(() => {
    if (!visible || !eventId) return;
    let cancelled = false;

    const loadState = async () => {
      try {
        const raw = await AsyncStorage.getItem(getStorageKey(eventId));
        if (cancelled) return;
        const hydrated = parsePersistedState(raw);
        setVipDrinksFree(hydrated.vipDrinksFree);
        setExtras(hydrated.extras);
      } catch {
        // Non-blocking storage read failure: keep current in-memory state.
      }
    };

    loadState();
    setFormError(null);
    setCopied(false);

    return () => {
      cancelled = true;
    };
  }, [visible, eventId]);

  const persistState = useCallback(
    (nextVipFree: boolean, nextExtras: RoundBillExtra[]) => {
      if (!eventId) return;
      const payload: PersistedRoundBillState = {
        vipDrinksFree: nextVipFree,
        extras: nextExtras,
      };
      AsyncStorage.setItem(getStorageKey(eventId), JSON.stringify(payload)).catch(
        () => {
          // Non-blocking persistence failure.
        },
      );
    },
    [eventId],
  );

  const billInput = useMemo(
    () => ({
      eventName,
      pricePerBeer,
      counts,
      drinkUnit,
      vipUserId,
      vipName,
      vipDrinksFree: hasVip ? vipDrinksFree : false,
      extras,
    }),
    [
      counts,
      drinkUnit,
      eventName,
      extras,
      hasVip,
      pricePerBeer,
      vipDrinksFree,
      vipName,
      vipUserId,
    ],
  );

  const summary = useMemo(() => calculateRoundBill(billInput), [billInput]);
  const shareText = useMemo(() => buildRoundBillText(billInput), [billInput]);

  const handleToggleVipFree = (nextValue: boolean) => {
    Haptics.selectionAsync().catch(() => null);
    setVipDrinksFree(nextValue);
    setCopied(false);
    persistState(nextValue, extras);
  };

  const handleSelectPreset = (preset: string) => {
    Haptics.selectionAsync().catch(() => null);
    setExtraLabel(preset);
    setFormError(null);
  };

  const handleAddExtra = () => {
    const trimmedLabel = extraLabel.trim();
    if (!trimmedLabel) {
      setFormError("Please enter an expense label.");
      return;
    }

    const parsedAmount = parsePriceInput(extraAmount);
    if (
      parsedAmount === null ||
      parsedAmount <= 0 ||
      parsedAmount > MAX_EXTRA_AMOUNT
    ) {
      setFormError("Enter a valid amount between 0.01 and 10,000 CHF.");
      return;
    }

    const normalizedAmount = Math.round(parsedAmount * 100) / 100;
    const newExtra: RoundBillExtra = {
      id: `extra-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: trimmedLabel.slice(0, MAX_LABEL_LENGTH),
      amount: normalizedAmount,
    };

    const nextExtras = [...extras, newExtra];
    setExtras(nextExtras);
    setExtraLabel("");
    setExtraAmount("");
    setFormError(null);
    setCopied(false);
    Haptics.selectionAsync().catch(() => null);
    persistState(vipDrinksFree, nextExtras);
  };

  const handleRemoveExtra = (id: string) => {
    Haptics.selectionAsync().catch(() => null);
    const nextExtras = extras.filter((item) => item.id !== id);
    setExtras(nextExtras);
    setCopied(false);
    persistState(vipDrinksFree, nextExtras);
  };

  const handleShare = async () => {
    if (!shareText || sharing) return;
    setSharing(true);
    try {
      if (Platform.OS === "web") {
        const clipboard =
          typeof navigator !== "undefined" ? navigator.clipboard : undefined;
        if (clipboard?.writeText) {
          await clipboard.writeText(shareText);
          setCopied(true);
        } else {
          Alert.alert("Round Bill", shareText);
        }
      } else {
        await Share.share({ message: shareText });
      }
    } catch (error) {
      reportError(error, {
        scope: "RoundBillModal",
        action: "share_round_bill",
        eventId,
      });
      Alert.alert(
        "Could not share",
        "Unable to share the round bill. Please try again.",
      );
    } finally {
      setSharing(false);
    }
  };

  const shareButtonTitle =
    Platform.OS === "web"
      ? copied
        ? "Copied!"
        : "Copy Round Bill"
      : sharing
        ? "Sharing..."
        : "Share Round Bill";

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardOverlay style={styles.overlay}>
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons
                name="receipt-outline"
                size={20}
                color={resolvedAccent}
              />
              <Text style={styles.title}>Round Bill</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close round bill"
              testID="round_bill.close"
            >
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {hasVip && (
              <View style={styles.card}>
                <View style={styles.vipRow}>
                  <View style={styles.vipCopy}>
                    <Text style={styles.cardTitle}>VIP pays nothing</Text>
                    <Text style={styles.cardSubtitle}>
                      Split {displayVipTitle} {displayVipName}&apos;s share
                      across the crew
                    </Text>
                  </View>
                  <Switch
                    value={vipDrinksFree}
                    onValueChange={handleToggleVipFree}
                    trackColor={{
                      false: colors.surfaceLight,
                      true: resolvedAccent,
                    }}
                    thumbColor={colors.textPrimary}
                    accessibilityLabel="VIP pays nothing"
                    testID="round_bill.vip_free_toggle"
                  />
                </View>
                {vipDrinksFree && summary && !summary.vipDrinksFreeApplied && (
                  <Text style={styles.vipHint}>
                    Add at least one more crew member to split the VIP&apos;s
                    share.
                  </Text>
                )}
              </View>
            )}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Group Kitty & Extra Expenses</Text>
              <Text style={styles.cardSubtitle}>
                Add shared costs like taxis, boats, or brunch to split equally.
              </Text>

              <View style={styles.presetRow}>
                {ROUND_BILL_EXTRA_PRESETS.map((preset) => {
                  const isActive =
                    extraLabel.trim().toLowerCase() === preset.toLowerCase();
                  return (
                    <Pressable
                      key={preset}
                      style={[
                        styles.presetChip,
                        isActive && {
                          borderColor: resolvedAccent,
                          backgroundColor: `${resolvedAccent}22`,
                        },
                      ]}
                      onPress={() => handleSelectPreset(preset)}
                      accessibilityRole="button"
                      accessibilityLabel={`Preset ${preset}`}
                      testID={`round_bill.preset.${preset}`}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          { color: resolvedAccent },
                        ]}
                      >
                        + {preset}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.inputRow}>
                <TextInput
                  style={[styles.input, styles.labelInput]}
                  placeholder="Expense label (e.g. Taxi)"
                  placeholderTextColor={colors.textMuted}
                  value={extraLabel}
                  onChangeText={(value) => {
                    setExtraLabel(value);
                    if (formError) setFormError(null);
                  }}
                  maxLength={MAX_LABEL_LENGTH}
                  accessibilityLabel="Expense label"
                  testID="round_bill.extra_label"
                />
                <TextInput
                  style={[styles.input, styles.amountInput]}
                  placeholder="CHF"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={extraAmount}
                  onChangeText={(value) => {
                    setExtraAmount(value);
                    if (formError) setFormError(null);
                  }}
                  accessibilityLabel="Expense amount in CHF"
                  testID="round_bill.extra_amount"
                />
                <Pressable
                  style={[styles.addBtn, { backgroundColor: resolvedAccent }]}
                  onPress={handleAddExtra}
                  accessibilityRole="button"
                  accessibilityLabel="Add expense"
                  testID="round_bill.add_extra"
                >
                  <Ionicons name="add" size={20} color={colors.background} />
                </Pressable>
              </View>

              {formError && (
                <Text style={styles.errorText} testID="round_bill.form_error">
                  {formError}
                </Text>
              )}

              {extras.length > 0 && (
                <View style={styles.extrasList}>
                  {extras.map((extra) => (
                    <View key={extra.id} style={styles.extraRow}>
                      <Text style={styles.extraLabel} numberOfLines={1}>
                        {extra.label}
                      </Text>
                      <View style={styles.extraRight}>
                        <Text style={styles.extraAmount}>
                          {formatCost(extra.amount)}
                        </Text>
                        <Pressable
                          onPress={() => handleRemoveExtra(extra.id)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${extra.label}`}
                          testID={`round_bill.remove_extra.${extra.id}`}
                        >
                          <Ionicons
                            name="close-circle-outline"
                            size={20}
                            color={colors.textMuted}
                          />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Per-Person Split</Text>

              {!summary ? (
                <Text style={styles.emptyText} testID="round_bill.empty">
                  No drinks or extra expenses yet.
                </Text>
              ) : (
                <View style={styles.sharesList}>
                  {summary.shares.map((share, idx) => (
                    <View
                      key={`${share.userId ?? share.name}-${idx}`}
                      style={styles.shareRow}
                    >
                      <Text style={styles.shareName} numberOfLines={1}>
                        {share.name}
                      </Text>
                      {share.isVipFree ? (
                        <View
                          style={[
                            styles.vipBadge,
                            { borderColor: resolvedAccent },
                          ]}
                        >
                          <Text
                            style={[
                              styles.vipBadgeText,
                              { color: resolvedAccent },
                            ]}
                          >
                            0.00 CHF · VIP
                          </Text>
                        </View>
                      ) : (
                        <Text style={styles.shareAmount}>
                          {formatCost(share.totalCost)}
                        </Text>
                      )}
                    </View>
                  ))}

                  <View style={styles.totalDivider} />
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>
                      Total: {formatCost(summary.grandTotal)}
                    </Text>
                  </View>
                </View>
              )}
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Button
              title={shareButtonTitle}
              icon={Platform.OS === "web" ? "copy-outline" : "share-outline"}
              onPress={handleShare}
              disabled={!shareText || sharing}
              style={{ backgroundColor: resolvedAccent }}
              testID="round_bill.share"
            />
          </View>
        </View>
      </KeyboardOverlay>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    maxHeight: "88%",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  title: {
    ...typography.subtitle,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.background,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  cardTitle: {
    ...typography.headline,
    color: colors.textPrimary,
  },
  cardSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  vipRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  vipCopy: {
    flex: 1,
    gap: 2,
  },
  vipHint: {
    ...typography.small,
    color: colors.textMuted,
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  presetChip: {
    backgroundColor: colors.surfaceLight,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: "transparent",
  },
  presetText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.primary,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  input: {
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
    fontSize: 14,
  },
  labelInput: {
    flex: 2,
  },
  amountInput: {
    flex: 1,
  },
  addBtn: {
    width: 42,
    height: 42,
    borderRadius: borderRadius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  errorText: {
    ...typography.small,
    color: colors.error,
  },
  extrasList: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  extraRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
  },
  extraLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: "600",
    flex: 1,
    marginRight: spacing.sm,
  },
  extraRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  extraAmount: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  emptyText: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    paddingVertical: spacing.md,
  },
  sharesList: {
    gap: spacing.xs + 2,
  },
  shareRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  shareName: {
    ...typography.callout,
    color: colors.textPrimary,
    flex: 1,
  },
  shareAmount: {
    ...typography.callout,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  vipBadge: {
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  vipBadgeText: {
    ...typography.small,
    fontWeight: "700",
  },
  totalDivider: {
    height: 1,
    backgroundColor: colors.surfaceLight,
    marginVertical: spacing.xs,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  totalLabel: {
    ...typography.headline,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
});
