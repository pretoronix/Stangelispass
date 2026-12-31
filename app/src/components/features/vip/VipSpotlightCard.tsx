import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { colors, spacing, typography } from "@/lib/theme";
import { getDefaultVipTitle, type EventTemplateId } from "@/utils/eventPresets";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { KeyboardOverlay } from "@/components/ui/KeyboardOverlay";
import {
  VIP_TITLE_PRESETS,
  addVipQuote,
  deleteVipQuote,
  getVipQuotes,
  setEventVip,
  type VipQuote,
} from "@/services/vipSpotlight";
import { useHiddenContent } from "@/hooks/useModeration";
import { filterVisibleItems } from "@/services/moderation";
import {
  ContentModerationSheet,
  type ModerationTarget,
} from "@/components/features/moderation/ContentModerationSheet";

interface VipMemberOption {
  userId: string;
  name: string;
}

interface VipSpotlightCardProps {
  eventId: string;
  currentUserId?: string | null;
  canManageEvent: boolean;
  vipUserId?: string | null;
  vipTitle?: string | null;
  eventTemplate?: EventTemplateId | null;
  accentColor?: string;
  members: VipMemberOption[];
  /** Changes with every pull to refresh and reloads the quotes. */
  refreshKey?: number;
  onVipUpdated?: () => void;
}

const QUOTE_WALL_REFRESH_MS = 15_000;

export function VipSpotlightCard({
  eventId,
  currentUserId,
  canManageEvent,
  vipUserId,
  vipTitle,
  eventTemplate,
  accentColor,
  members,
  refreshKey = 0,
  onVipUpdated,
}: VipSpotlightCardProps) {
  const defaultVipTitle = getDefaultVipTitle(eventTemplate);
  const resolvedAccent = accentColor || colors.primary;
  const emptyPromptText =
    eventTemplate && eventTemplate !== "classic"
      ? `Pin a ${defaultVipTitle} / VIP Spotlight for the night`
      : "Pin a VIP Spotlight for the night";
  const [quotes, setQuotes] = useState<VipQuote[]>([]);
  const [quotesError, setQuotesError] = useState<string | null>(null);
  const [deletingQuoteId, setDeletingQuoteId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [quoteInput, setQuoteInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [draftTitle, setDraftTitle] = useState(vipTitle || defaultVipTitle);
  const [savingVip, setSavingVip] = useState(false);
  const [moderationTarget, setModerationTarget] =
    useState<ModerationTarget | null>(null);
  const hiddenContent = useHiddenContent();
  const visibleQuotes = useMemo(
    () =>
      filterVisibleItems(
        quotes.map((q) => ({ ...q, user_id: q.author_id })),
        hiddenContent.blockedUserIds,
        hiddenContent.reportedVipQuoteIds,
      ),
    [quotes, hiddenContent.blockedUserIds, hiddenContent.reportedVipQuoteIds],
  );

  const vipMember = vipUserId
    ? members.find((m) => m.userId === vipUserId)
    : undefined;

  const loadQuotes = useCallback(async () => {
    if (!eventId || !vipUserId) {
      setQuotes([]);
      setQuotesError(null);
      return;
    }
    try {
      const data = await getVipQuotes(eventId);
      setQuotes(data);
      setQuotesError(null);
    } catch {
      setQuotesError("Could not load quotes.");
    }
  }, [eventId, vipUserId]);

  useEffect(() => {
    if (!showPicker) {
      setDraftTitle(vipTitle || defaultVipTitle);
    }
  }, [vipTitle, defaultVipTitle, showPicker]);

  useEffect(() => {
    loadQuotes();
  }, [loadQuotes, refreshKey]);

  // Quotes of the others: there is no realtime feed for them.
  useEffect(() => {
    if (!expanded) return;
    loadQuotes();
    const timer = setInterval(loadQuotes, QUOTE_WALL_REFRESH_MS);
    return () => clearInterval(timer);
  }, [expanded, loadQuotes]);

  const handleSelectVip = async (memberId: string | null) => {
    if (!currentUserId) return;
    setSavingVip(true);
    const res = await setEventVip({
      eventId,
      callerId: currentUserId,
      vipUserId: memberId,
      vipTitle: draftTitle,
    });
    setSavingVip(false);
    if (!res.success) {
      Alert.alert("Could not update VIP", res.error || "Please try again.");
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
    setShowPicker(false);
    onVipUpdated?.();
  };

  const handleAddQuote = async () => {
    if (!currentUserId || !quoteInput.trim()) return;
    setSubmitting(true);
    const res = await addVipQuote({
      eventId,
      authorId: currentUserId,
      quote: quoteInput,
    });
    setSubmitting(false);
    if (res.error) {
      Alert.alert("Could not post quote", res.error);
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    setQuoteInput("");
    await loadQuotes();
  };

  const handleDeleteQuote = (quoteId: string) => {
    if (!currentUserId || deletingQuoteId === quoteId) return;
    Alert.alert("Delete Quote?", "Remove this quote from the wall?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setDeletingQuoteId(quoteId);
          try {
            const res = await deleteVipQuote(quoteId, currentUserId);
            if (!res.success) {
              Alert.alert("Error", res.error || "Could not delete quote.");
              return;
            }
            await loadQuotes();
          } catch {
            Alert.alert("Error", "Could not delete quote.");
          } finally {
            setDeletingQuoteId(null);
          }
        },
      },
    ]);
  };

  if (!vipUserId && !canManageEvent) {
    return null;
  }

  return (
    <Card style={[styles.card, { borderColor: `${resolvedAccent}60` }]}>
      {!vipUserId ? (
        <Pressable
          style={styles.emptyRow}
          onPress={() => {
            setDraftTitle(vipTitle || defaultVipTitle);
            setShowPicker(true);
          }}
          testID="vip.pin_button"
        >
          <Ionicons name="sparkles" size={18} color={resolvedAccent} />
          <Text style={styles.emptyText}>{emptyPromptText}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ) : (
        <View>
          <View style={styles.headerRow}>
            <View
              style={[
                styles.badge,
                { backgroundColor: `${resolvedAccent}22` },
              ]}
            >
              <Text style={styles.crown}>👑</Text>
              <Text style={[styles.badgeText, { color: resolvedAccent }]}>
                {(vipTitle || defaultVipTitle).toUpperCase()}
              </Text>
            </View>
            {canManageEvent && (
              <Pressable
                onPress={() => {
                  setDraftTitle(vipTitle || defaultVipTitle);
                  setShowPicker(true);
                }}
                testID="vip.edit_button"
              >
                <Text style={[styles.editText, { color: resolvedAccent }]}>
                  Change
                </Text>
              </Pressable>
            )}
          </View>

          <Text style={styles.vipName}>{vipMember?.name || "VIP"}</Text>

          {visibleQuotes[0] && (
            <Text style={styles.featuredQuote} numberOfLines={expanded ? 0 : 2}>
              “{visibleQuotes[0].quote}”
            </Text>
          )}

          <Pressable
            onPress={() => setExpanded((v) => !v)}
            style={styles.toggleQuotes}
            testID="vip.toggle_quotes"
          >
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={14}
              color={resolvedAccent}
            />
            <Text style={[styles.toggleText, { color: resolvedAccent }]}>
              Quote Wall ({visibleQuotes.length})
            </Text>
            <Ionicons
              name={expanded ? "chevron-up" : "chevron-down"}
              size={14}
              color={resolvedAccent}
            />
          </Pressable>

          {expanded && (
            <View style={styles.quoteWall}>
              {currentUserId && (
                <View style={styles.quoteInputRow}>
                  <TextInput
                    style={styles.quoteInput}
                    placeholder="Drop a memorable quote..."
                    placeholderTextColor={colors.textMuted}
                    value={quoteInput}
                    onChangeText={setQuoteInput}
                    maxLength={240}
                    testID="vip.quote_input"
                  />
                  <Pressable
                    style={[
                      styles.sendBtn,
                      { backgroundColor: resolvedAccent },
                      (submitting || !quoteInput.trim()) &&
                        styles.sendBtnDisabled,
                    ]}
                    onPress={handleAddQuote}
                    disabled={submitting || !quoteInput.trim()}
                    testID="vip.quote_submit"
                    accessibilityRole="button"
                    accessibilityLabel="Send quote"
                    accessibilityState={{
                      disabled: submitting || !quoteInput.trim(),
                    }}
                  >
                    <Ionicons
                      name="send"
                      size={16}
                      color={colors.background}
                    />
                  </Pressable>
                </View>
              )}

              {quotesError && visibleQuotes.length === 0 ? (
                <View style={styles.quoteErrorBox}>
                  <Text style={styles.noQuotesText}>{quotesError}</Text>
                  <Button
                    title="Retry"
                    variant="secondary"
                    onPress={loadQuotes}
                    testID="vip.quotes_retry"
                  />
                </View>
              ) : visibleQuotes.length === 0 ? (
                <Text style={styles.noQuotesText}>
                  No quotes yet. Capture the best line of the night!
                </Text>
              ) : (
                visibleQuotes.map((q) => {
                  const canDelete =
                    canManageEvent ||
                    (!!currentUserId && q.author_id === currentUserId);
                  const canReport =
                    !!currentUserId && q.author_id !== currentUserId;
                  const authorName = q.author_id
                    ? members.find((m) => m.userId === q.author_id)?.name ||
                      "this member"
                    : "this member";
                  return (
                    <View key={q.id} style={styles.quoteItem}>
                      <Text style={styles.quoteText}>“{q.quote}”</Text>
                      <View style={styles.quoteActions}>
                        {canReport && (
                          <Pressable
                            onPress={() =>
                              setModerationTarget({
                                vipQuoteId: q.id,
                                userId: q.author_id,
                                userName: authorName,
                              })
                            }
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Report quote"
                            testID={`vip.report_quote.${q.id}`}
                          >
                            <Ionicons
                              name="flag-outline"
                              size={14}
                              color={colors.textMuted}
                            />
                          </Pressable>
                        )}
                        {canDelete && (
                          <Pressable
                            onPress={() => handleDeleteQuote(q.id)}
                            disabled={deletingQuoteId === q.id}
                            hitSlop={8}
                            testID={`vip.delete_quote.${q.id}`}
                            accessibilityRole="button"
                            accessibilityLabel="Delete quote"
                          >
                            <Ionicons
                              name="trash-outline"
                              size={14}
                              color={colors.textMuted}
                            />
                          </Pressable>
                        )}
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          )}
        </View>
      )}

      <Modal
        visible={showPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPicker(false)}
      >
        <KeyboardOverlay style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>👑 VIP Spotlight</Text>
              <Pressable
                onPress={() => setShowPicker(false)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons
                  name="close"
                  size={24}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            <View style={styles.presetRow}>
              {VIP_TITLE_PRESETS.map((preset) => (
                <Pressable
                  key={preset}
                  style={[
                    styles.presetChip,
                    draftTitle === preset && [
                      styles.presetChipActive,
                      { backgroundColor: resolvedAccent },
                    ],
                  ]}
                  onPress={() => setDraftTitle(preset)}
                >
                  <Text
                    style={[
                      styles.presetText,
                      draftTitle === preset && styles.presetTextActive,
                    ]}
                  >
                    {preset}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={styles.titleInput}
              placeholder={`Custom title (e.g. ${defaultVipTitle})`}
              placeholderTextColor={colors.textMuted}
              value={draftTitle}
              onChangeText={setDraftTitle}
              maxLength={40}
            />

            <ScrollView
              style={styles.memberList}
              keyboardShouldPersistTaps="handled"
            >
              {members.length === 0 ? (
                <Text style={styles.emptyMembersText}>
                  No members in this round yet.
                </Text>
              ) : (
                members.map((m) => (
                  <Pressable
                    key={m.userId}
                    style={[
                      styles.memberRow,
                      m.userId === vipUserId && [
                        styles.memberRowActive,
                        { borderColor: resolvedAccent },
                      ],
                    ]}
                    disabled={savingVip}
                    onPress={() => handleSelectVip(m.userId)}
                    testID={`vip.select.${m.userId}`}
                  >
                    <Text style={styles.memberName}>{m.name}</Text>
                    {m.userId === vipUserId && (
                      <Text style={styles.crown}>👑</Text>
                    )}
                  </Pressable>
                ))
              )}
            </ScrollView>

            {vipUserId && (
              <Button
                title="Remove VIP Spotlight"
                variant="ghost"
                onPress={() => handleSelectVip(null)}
                disabled={savingVip}
              />
            )}
          </View>
        </KeyboardOverlay>
      </Modal>
      <ContentModerationSheet
        target={moderationTarget}
        reporterId={currentUserId ?? undefined}
        onClose={() => setModerationTarget(null)}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary + "60",
  },
  emptyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 2,
  },
  emptyText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.primary + "22",
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 12,
  },
  crown: {
    fontSize: 14,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.primary,
    letterSpacing: 1,
  },
  editText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: "600",
  },
  vipName: {
    fontSize: 20,
    fontWeight: "800",
    color: colors.textPrimary,
    marginTop: 4,
  },
  featuredQuote: {
    fontSize: 13,
    fontStyle: "italic",
    color: colors.textSecondary,
    marginTop: 6,
  },
  toggleQuotes: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.sm,
  },
  toggleText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.primary,
  },
  quoteWall: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  quoteInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: 4,
  },
  quoteInput: {
    flex: 1,
    backgroundColor: colors.background,
    color: colors.textPrimary,
    borderRadius: 10,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    fontSize: 13,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  sendBtn: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    padding: 10,
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  quoteErrorBox: {
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  emptyMembersText: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    paddingVertical: spacing.md,
  },
  noQuotesText: {
    fontSize: 12,
    color: colors.textMuted,
    fontStyle: "italic",
  },
  quoteItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.background,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderRadius: 8,
    gap: spacing.sm,
  },
  quoteActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  quoteText: {
    flex: 1,
    fontSize: 13,
    fontStyle: "italic",
    color: colors.textPrimary,
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: spacing.lg,
    maxHeight: "80%",
    gap: spacing.md,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sheetTitle: {
    ...typography.title,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  presetChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.surfaceLight,
  },
  presetChipActive: {
    backgroundColor: colors.primary,
  },
  presetText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  presetTextActive: {
    color: colors.background,
  },
  titleInput: {
    backgroundColor: colors.background,
    color: colors.textPrimary,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  memberList: {
    flexShrink: 1,
    maxHeight: 240,
  },
  memberRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    marginBottom: 4,
    backgroundColor: colors.background,
  },
  memberRowActive: {
    borderWidth: 1,
    borderColor: colors.primary,
  },
  memberName: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.textPrimary,
  },
});
