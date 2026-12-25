import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, typography } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { KeyboardOverlay } from "@/components/ui/KeyboardOverlay";
import {
  closeEventPoll,
  createEventPoll,
  getEventPolls,
  getPollPresets,
  tallyPollVotes,
  voteEventPoll,
  type EventPoll,
} from "@/services/polls";
import type { EventTemplateId } from "@/utils/eventPresets";
import { useHiddenContent } from "@/hooks/useModeration";
import { filterVisibleItems } from "@/services/moderation";
import {
  ContentModerationSheet,
  type ModerationTarget,
} from "@/components/features/moderation/ContentModerationSheet";

interface PollsModalProps {
  visible: boolean;
  onClose: () => void;
  eventId: string;
  currentUserId: string;
  canManageEvent: boolean;
  eventTemplate?: EventTemplateId | null;
  accentColor?: string;
}

const ZERO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
function useSafeInsets() {
  try {
    return useSafeAreaInsets?.() ?? ZERO_INSETS;
  } catch {
    return ZERO_INSETS;
  }
}

export function PollsModal({
  visible,
  onClose,
  eventId,
  currentUserId,
  canManageEvent,
  eventTemplate,
  accentColor,
}: PollsModalProps) {
  const insets = useSafeInsets();
  const resolvedAccent = accentColor || colors.primary;
  const pollPresets = useMemo(
    () => getPollPresets(eventTemplate),
    [eventTemplate],
  );
  const [polls, setPolls] = useState<EventPoll[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [closingPollId, setClosingPollId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [votingPollId, setVotingPollId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const formY = useRef(0);
  // Positions inside the form: "question" and the option indexes.
  const fieldY = useRef<Record<string, number>>({});
  const focusedField = useRef<string | null>(null);
  const showFocusedField = () => {
    if (focusedField.current === null) return;
    const y = formY.current + (fieldY.current[focusedField.current] ?? 0);
    scrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.lg) });
  };
  const trackField = (field: string) => ({
    onFocus: () => {
      const keyboardOpen = focusedField.current !== null;
      focusedField.current = field;
      if (keyboardOpen) showFocusedField();
    },
    onBlur: () => {
      if (focusedField.current === field) focusedField.current = null;
    },
  });
  const [moderationTarget, setModerationTarget] =
    useState<ModerationTarget | null>(null);
  const hiddenContent = useHiddenContent();
  const visiblePolls = useMemo(
    () =>
      filterVisibleItems(
        polls.map((p) => ({ ...p, user_id: p.created_by })),
        hiddenContent.blockedUserIds,
        hiddenContent.reportedPollIds,
      ),
    [polls, hiddenContent.blockedUserIds, hiddenContent.reportedPollIds],
  );

  const loadPolls = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getEventPolls(eventId);
      setPolls(data);
    } catch {
      setLoadError("Could not load polls. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (visible) {
      loadPolls();
    }
  }, [visible, loadPolls]);

  const applyPreset = (preset: { question: string; options: string[] }) => {
    Haptics.selectionAsync().catch(() => {});
    setQuestion(preset.question);
    setOptions([...preset.options]);
    setShowForm(true);
  };

  const handleOptionChange = (index: number, value: string) => {
    setOptions((prev) => prev.map((o, i) => (i === index ? value : o)));
  };

  const handleAddOption = () => {
    if (options.length < 6) {
      setOptions((prev) => [...prev, ""]);
    }
  };

  const handleRemoveOption = (index: number) => {
    setOptions((prev) =>
      prev.length > 2 ? prev.filter((_, i) => i !== index) : prev,
    );
  };

  const handleCreate = async () => {
    setCreating(true);
    const res = await createEventPoll({
      eventId,
      createdBy: currentUserId,
      question,
      options,
    });
    setCreating(false);
    if (res.error) {
      Alert.alert("Could not create poll", res.error);
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
    setQuestion("");
    setOptions(["", ""]);
    setShowForm(false);
    await loadPolls();
  };

  const handleVote = async (pollId: string, optionIndex: number) => {
    setVotingPollId(pollId);
    Haptics.selectionAsync().catch(() => {});
    const res = await voteEventPoll(pollId, currentUserId, optionIndex);
    setVotingPollId(null);
    if (!res.success) {
      Alert.alert("Vote failed", res.error || "Please try again.");
      return;
    }
    await loadPolls();
  };

  const handleClosePoll = (poll: EventPoll) => {
    if (closingPollId === poll.id) return;
    Alert.alert("Close Poll", `Close "${poll.question}" to new votes?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Close Poll",
        style: "destructive",
        onPress: async () => {
          setClosingPollId(poll.id);
          try {
            const res = await closeEventPoll(poll.id, currentUserId);
            if (!res.success) {
              Alert.alert("Error", res.error || "Could not close poll.");
              return;
            }
            await loadPolls();
          } catch {
            Alert.alert("Error", "Could not close poll.");
          } finally {
            setClosingPollId(null);
          }
        },
      },
    ]);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (moderationTarget) {
          setModerationTarget(null);
          return;
        }
        onClose();
      }}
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
              <Ionicons name="stats-chart" size={20} color={resolvedAccent} />
              <Text style={styles.title}>Group Polls</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close polls"
              testID="polls.close"
            >
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            // The keyboard makes the sheet smaller: keep the field in view.
            onLayout={showFocusedField}
          >
            <View style={styles.presetRow}>
              {pollPresets.map((preset) => (
                <Pressable
                  key={preset.question}
                  style={styles.presetChip}
                  onPress={() => applyPreset(preset)}
                  testID={`polls.preset.${preset.question}`}
                >
                  <Text style={[styles.presetText, { color: resolvedAccent }]}>
                    + {preset.question}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                style={styles.presetChip}
                onPress={() => {
                  setShowForm((v) => {
                    if (v) {
                      setQuestion("");
                      setOptions(["", ""]);
                    }
                    return !v;
                  });
                }}
                accessibilityRole="button"
                testID="polls.toggle_form"
              >
                <Text style={[styles.presetText, { color: resolvedAccent }]}>
                  {showForm ? "Cancel" : "+ Custom"}
                </Text>
              </Pressable>
            </View>

            {showForm && (
              <View
                style={styles.form}
                onLayout={(e) => {
                  formY.current = e.nativeEvent.layout.y;
                }}
              >
                <TextInput
                  style={styles.input}
                  placeholder="Ask the group (e.g. Next bar?)"
                  placeholderTextColor={colors.textMuted}
                  value={question}
                  onChangeText={setQuestion}
                  {...trackField("question")}
                  maxLength={120}
                  testID="polls.question_input"
                />
                {options.map((opt, idx) => (
                  <View
                    key={idx}
                    style={styles.optionInputRow}
                    onLayout={(e) => {
                      fieldY.current[idx] = e.nativeEvent.layout.y;
                    }}
                  >
                    <TextInput
                      style={[styles.input, styles.optionInput]}
                      placeholder={`Option ${idx + 1}`}
                      placeholderTextColor={colors.textMuted}
                      value={opt}
                      onChangeText={(val) => handleOptionChange(idx, val)}
                      {...trackField(String(idx))}
                      maxLength={60}
                      testID={`polls.option_input.${idx}`}
                    />
                    {options.length > 2 && (
                      <Pressable
                        onPress={() => handleRemoveOption(idx)}
                        hitSlop={8}
                        style={styles.removeOptionBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove option ${idx + 1}`}
                        testID={`polls.remove_option.${idx}`}
                      >
                        <Ionicons
                          name="close-circle-outline"
                          size={20}
                          color={colors.textMuted}
                        />
                      </Pressable>
                    )}
                  </View>
                ))}
                {options.length < 6 && (
                  <Pressable onPress={handleAddOption} style={styles.addOption}>
                    <Ionicons
                      name="add-circle-outline"
                      size={16}
                      color={resolvedAccent}
                    />
                    <Text
                      style={[styles.addOptionText, { color: resolvedAccent }]}
                    >
                      Add option
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {loading ? (
              <ActivityIndicator
                color={resolvedAccent}
                style={styles.loader}
              />
            ) : loadError ? (
              <View style={styles.errorBox}>
                <Text style={styles.emptyText}>{loadError}</Text>
                <Button
                  title="Retry"
                  variant="secondary"
                  onPress={loadPolls}
                  testID="polls.retry"
                />
              </View>
            ) : visiblePolls.length === 0 ? (
              <Text style={styles.emptyText}>
                No polls yet. Tap a preset above to ask the group!
              </Text>
            ) : (
              visiblePolls.map((poll) => {
                const { counts, total, myVoteIndex } = tallyPollVotes(
                  poll,
                  currentUserId,
                );
                const canClose =
                  !poll.is_closed &&
                  (canManageEvent || poll.created_by === currentUserId);
                const canReport = poll.created_by !== currentUserId;
                return (
                  <View key={poll.id} style={styles.pollCard}>
                    <View style={styles.pollHeader}>
                      <Text style={styles.pollQuestion}>{poll.question}</Text>
                      <View style={styles.pollHeaderActions}>
                        {poll.is_closed ? (
                          <Text style={styles.closedBadge}>Closed</Text>
                        ) : canClose ? (
                          <Pressable
                            onPress={() => handleClosePoll(poll)}
                            disabled={closingPollId === poll.id}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Close poll"
                            testID={`polls.close_poll.${poll.id}`}
                          >
                            <Text
                              style={[
                                styles.closePollText,
                                { color: resolvedAccent },
                              ]}
                            >
                              {closingPollId === poll.id ? "Closing..." : "Close"}
                            </Text>
                          </Pressable>
                        ) : null}
                        {canReport && (
                          <Pressable
                            onPress={() =>
                              setModerationTarget({
                                pollId: poll.id,
                                userId: poll.created_by,
                                userName: "this member",
                              })
                            }
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Report poll"
                            testID={`polls.report.${poll.id}`}
                          >
                            <Ionicons
                              name="flag-outline"
                              size={15}
                              color={colors.textMuted}
                            />
                          </Pressable>
                        )}
                      </View>
                    </View>

                    {poll.options.map((opt, idx) => {
                      const count = counts[idx] ?? 0;
                      const pct =
                        total > 0 ? Math.round((count / total) * 100) : 0;
                      const selected = myVoteIndex === idx;
                      return (
                        <Pressable
                          key={`${poll.id}-${idx}`}
                          style={[
                            styles.optionRow,
                            selected && [
                              styles.optionRowSelected,
                              { borderColor: resolvedAccent },
                            ],
                          ]}
                          disabled={
                            poll.is_closed || votingPollId === poll.id
                          }
                          onPress={() => handleVote(poll.id, idx)}
                          testID={`polls.vote.${poll.id}.${idx}`}
                        >
                          <View style={StyleSheet.absoluteFill}>
                            <View
                              style={[
                                styles.optionBar,
                                {
                                  width: `${pct}%`,
                                  backgroundColor: `${resolvedAccent}30`,
                                },
                              ]}
                            />
                          </View>
                          <Text style={styles.optionLabel} numberOfLines={1}>
                            {selected ? "✓ " : ""}
                            {opt}
                          </Text>
                          <Text style={styles.optionStat}>
                            {count} ({pct}%)
                          </Text>
                        </Pressable>
                      );
                    })}

                    <Text style={styles.totalVotes}>
                      {total} {total === 1 ? "vote" : "votes"}
                    </Text>
                  </View>
                );
              })
            )}
          </ScrollView>
          {showForm && (
            <View style={styles.formFooter}>
              <Button
                title={creating ? "Sending Poll..." : "Launch Poll & Notify"}
                onPress={handleCreate}
                disabled={creating}
                style={{ backgroundColor: resolvedAccent }}
                testID="polls.submit"
              />
            </View>
          )}
        </View>
      </KeyboardOverlay>
      <ContentModerationSheet
        target={moderationTarget}
        reporterId={currentUserId}
        inlineOverlay
        onClose={() => setModerationTarget(null)}
      />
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
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "85%",
    paddingBottom: spacing.xl,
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
    ...typography.title,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  formFooter: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.md,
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
    borderRadius: 16,
  },
  presetText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.primary,
  },
  form: {
    backgroundColor: colors.background,
    borderRadius: 14,
    padding: spacing.md,
    gap: spacing.sm,
  },
  input: {
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  optionInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  optionInput: {
    flex: 1,
  },
  removeOptionBtn: {
    padding: 4,
  },
  addOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  addOptionText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "600",
  },
  loader: {
    marginVertical: spacing.xl,
  },
  errorBox: {
    alignItems: "center",
    gap: spacing.sm,
    marginVertical: spacing.md,
  },
  emptyText: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginVertical: spacing.lg,
  },
  pollCard: {
    backgroundColor: colors.background,
    borderRadius: 14,
    padding: spacing.md,
    gap: spacing.xs,
  },
  pollHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  pollHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  pollQuestion: {
    ...typography.callout,
    color: colors.textPrimary,
    fontWeight: "700",
    flex: 1,
    marginRight: spacing.sm,
  },
  closedBadge: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  closePollText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: "600",
  },
  optionRow: {
    position: "relative",
    overflow: "hidden",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
    backgroundColor: colors.surface,
  },
  optionRowSelected: {
    borderColor: colors.primary,
  },
  optionBar: {
    height: "100%",
    backgroundColor: colors.primary + "30",
  },
  optionLabel: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "600",
    flex: 1,
    marginRight: spacing.sm,
  },
  optionStat: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  totalVotes: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
    textAlign: "right",
  },
});
