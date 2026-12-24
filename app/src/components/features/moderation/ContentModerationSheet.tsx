import React, { useEffect, useRef, useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, typography, borderRadius } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { KeyboardOverlay } from "@/components/ui/KeyboardOverlay";
import { useBlockUser, useReportContent } from "@/hooks/useModeration";
import {
  REPORT_REASONS,
  type ReportReason,
  type ReportTargetType,
} from "@/services/moderation";

export type ModerationTarget = {
  /** Set when the sheet was opened on a comment. */
  commentId?: string;
  /** Set when the sheet was opened on an event moment photo. */
  momentId?: string;
  /** Set when the sheet was opened on a group poll. */
  pollId?: string;
  /** Set when the sheet was opened on a VIP Spotlight quote. */
  vipQuoteId?: string;
  userId?: string | null;
  userName: string;
};

type Props = {
  target: ModerationTarget | null;
  /** The viewer's active profile, used as the reporter. */
  reporterId?: string;
  onClose: () => void;
  /** Optional hook after a report/block succeeds (e.g. close detail view). */
  onActioned?: () => void;
  /** Render as an absolute-positioned overlay instead of a native Modal (avoids nested Modal issues on iOS). */
  inlineOverlay?: boolean;
};

type Step = { kind: "menu" } | { kind: "report"; targetType: ReportTargetType };

const REPORT_LABEL: Record<ReportTargetType, string> = {
  comment: "Report comment",
  moment: "Report photo",
  poll: "Report poll",
  vip_quote: "Report quote",
  profile: "Report member",
};

const REPORT_DONE_MESSAGE: Record<ReportTargetType, string> = {
  comment: "The comment is now hidden for you. An admin will review it.",
  moment: "The photo is now hidden for you. An admin will review it.",
  poll: "The poll is now hidden for you. An admin will review it.",
  vip_quote: "The quote is now hidden for you. An admin will review it.",
  profile: "An admin will review this member. You can also block them.",
};

const REPORT_FAILED: Record<string, string> = {
  not_found: "This content no longer exists.",
  rate_limited: "You have sent a lot of reports. Please try again later.",
  unavailable: "Reporting is not available right now. Please try again later.",
  failed: "Your report could not be sent. Please try again.",
};

/**
 * Report / block actions for user-generated content and its author
 * (App Store Guideline 1.2).
 */
const ZERO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
function useSafeInsets() {
  try {
    return useSafeAreaInsets?.() ?? ZERO_INSETS;
  } catch {
    return ZERO_INSETS;
  }
}

export function ContentModerationSheet({
  target,
  reporterId,
  onClose,
  onActioned,
  inlineOverlay = false,
}: Props) {
  const insets = useSafeInsets();
  const [step, setStep] = useState<Step>({ kind: "menu" });
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const scrollRef = useRef<ScrollView>(null);
  const noteFocused = useRef(false);
  const reportMutation = useReportContent();
  const blockMutation = useBlockUser();

  useEffect(() => {
    if (target) {
      setStep({ kind: "menu" });
      setReason(null);
      setNote("");
    }
  }, [target]);

  if (!target) return null;

  const requireProfile = () => {
    if (reporterId) return true;
    Alert.alert("Select a profile", "Choose your profile in Settings first.");
    return false;
  };

  const confirmBlock = () => {
    if (!target.userId) return;
    const blockedUserId = target.userId;
    Alert.alert(
      `Block ${target.userName}?`,
      "Their content will be hidden on this device. You can unblock them in Settings.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: () => {
            blockMutation.mutate(
              { userId: blockedUserId, name: target.userName },
              {
                onError: () =>
                  Alert.alert("Error", "Could not block this member. Please try again."),
              },
            );
            onActioned?.();
            onClose();
          },
        },
      ],
    );
  };

  const resolveTargetId = (targetType: ReportTargetType): string | null => {
    switch (targetType) {
      case "comment":
        return target.commentId ?? null;
      case "moment":
        return target.momentId ?? null;
      case "poll":
        return target.pollId ?? null;
      case "vip_quote":
        return target.vipQuoteId ?? null;
      case "profile":
        return target.userId ?? null;
    }
  };

  const submitReport = (targetType: ReportTargetType) => {
    const targetId = resolveTargetId(targetType);
    if (!reason || !targetId || !requireProfile()) return;
    reportMutation.mutate(
      {
        reporterId: reporterId!,
        targetType,
        targetId,
        reason,
        note,
      },
      {
        onSuccess: (result) => {
          if (result.ok) {
            onActioned?.();
            onClose();
            Alert.alert("Thanks for reporting", REPORT_DONE_MESSAGE[targetType]);
          } else {
            Alert.alert("Report not sent", REPORT_FAILED[result.reason]);
          }
        },
        onError: () => {
          Alert.alert("Report not sent", REPORT_FAILED.failed);
        },
      },
    );
  };

  const sheetBody = (
    <KeyboardOverlay>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
      />
      <ScrollView
        ref={scrollRef}
        style={styles.sheet}
        contentContainerStyle={[
          styles.sheetContent,
          { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) },
        ]}
        keyboardShouldPersistTaps="handled"
        bounces={false}
        // The keyboard makes the sheet smaller: keep note and button in view.
        onLayout={() => {
          if (noteFocused.current) scrollRef.current?.scrollToEnd();
        }}
      >
        {step.kind === "menu" ? (
          <>
            <Text style={styles.title}>{target.userName}</Text>
            {target.commentId && (
              <MenuRow
                icon="flag-outline"
                label="Report comment"
                testID="moderation-report-comment"
                onPress={() =>
                  requireProfile() &&
                  setStep({ kind: "report", targetType: "comment" })
                }
              />
            )}
            {target.momentId && (
              <MenuRow
                icon="flag-outline"
                label="Report photo"
                testID="moderation-report-moment"
                onPress={() =>
                  requireProfile() &&
                  setStep({ kind: "report", targetType: "moment" })
                }
              />
            )}
            {target.pollId && (
              <MenuRow
                icon="flag-outline"
                label="Report poll"
                testID="moderation-report-poll"
                onPress={() =>
                  requireProfile() &&
                  setStep({ kind: "report", targetType: "poll" })
                }
              />
            )}
            {target.vipQuoteId && (
              <MenuRow
                icon="flag-outline"
                label="Report quote"
                testID="moderation-report-vip-quote"
                onPress={() =>
                  requireProfile() &&
                  setStep({ kind: "report", targetType: "vip_quote" })
                }
              />
            )}
            {!!target.userId && (
              <MenuRow
                icon="person-remove-outline"
                label={`Report ${target.userName}`}
                testID="moderation-report-profile"
                onPress={() =>
                  requireProfile() &&
                  setStep({ kind: "report", targetType: "profile" })
                }
              />
            )}
            {!!target.userId && (
              <MenuRow
                icon="ban-outline"
                label={`Block ${target.userName}`}
                destructive
                testID="moderation-block"
                onPress={confirmBlock}
              />
            )}
            <MenuRow icon="close" label="Cancel" onPress={onClose} />
          </>
        ) : (
          <>
            <Text style={styles.title}>
              {step.targetType === "profile"
                ? `Report ${target.userName}`
                : REPORT_LABEL[step.targetType]}
            </Text>
            <Text style={styles.subtitle}>Why are you reporting this?</Text>
            {REPORT_REASONS.map((r) => (
              <Pressable
                key={r.value}
                onPress={() => setReason(r.value)}
                style={styles.reasonRow}
                accessibilityRole="radio"
                accessibilityState={{ selected: reason === r.value }}
                testID={`moderation-reason-${r.value}`}
              >
                <Ionicons
                  name={reason === r.value ? "radio-button-on" : "radio-button-off"}
                  size={20}
                  color={reason === r.value ? colors.primary : colors.textMuted}
                />
                <Text style={styles.rowLabel}>{r.label}</Text>
              </Pressable>
            ))}
            <TextInput
              style={styles.note}
              placeholder="Add details (optional)"
              placeholderTextColor={colors.textMuted}
              value={note}
              onChangeText={setNote}
              onFocus={() => {
                noteFocused.current = true;
              }}
              onBlur={() => {
                noteFocused.current = false;
              }}
              maxLength={500}
              multiline
              testID="moderation-note"
            />
            <Button
              title={reportMutation.isPending ? "Sending…" : "Send report"}
              onPress={() => submitReport(step.targetType)}
              disabled={!reason || reportMutation.isPending}
              testID="moderation-submit"
            />
            <Button
              title="Back"
              variant="ghost"
              onPress={() => setStep({ kind: "menu" })}
            />
          </>
        )}
      </ScrollView>
    </KeyboardOverlay>
  );

  if (inlineOverlay) {
    return (
      <View
        style={[StyleSheet.absoluteFill, styles.inlineOverlay]}
        testID="moderation-sheet"
      >
        {sheetBody}
      </View>
    );
  }

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={onClose}
      testID="moderation-sheet"
    >
      {sheetBody}
    </Modal>
  );
}

function MenuRow({
  icon,
  label,
  onPress,
  destructive,
  testID,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  testID?: string;
}) {
  const color = destructive ? colors.error : colors.textPrimary;
  return (
    <Pressable
      onPress={onPress}
      style={styles.menuRow}
      accessibilityRole="button"
      testID={testID}
    >
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[styles.rowLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  inlineOverlay: {
    zIndex: 1000,
    elevation: 1000,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  sheet: {
    flexGrow: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.lg,
    borderTopRightRadius: borderRadius.lg,
  },
  sheetContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  title: {
    ...typography.headline,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  reasonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowLabel: {
    ...typography.body,
    color: colors.textPrimary,
  },
  note: {
    ...typography.body,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    minHeight: 72,
    textAlignVertical: "top",
  },
});
