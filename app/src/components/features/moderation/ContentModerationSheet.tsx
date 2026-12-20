import React, { useEffect, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography, borderRadius } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { useBlockUser, useReportContent } from "@/hooks/useModeration";
import {
  REPORT_REASONS,
  type ReportReason,
  type ReportTargetType,
} from "@/services/moderation";

export type ModerationTarget = {
  /** Set when the sheet was opened on a comment. */
  commentId?: string;
  userId: string;
  userName: string;
};

type Props = {
  target: ModerationTarget | null;
  /** The viewer's active profile, used as the reporter. */
  reporterId?: string;
  onClose: () => void;
};

type Step = { kind: "menu" } | { kind: "report"; targetType: ReportTargetType };

const REPORT_FAILED: Record<string, string> = {
  not_found: "This content no longer exists.",
  rate_limited: "You have sent a lot of reports. Please try again later.",
  unavailable: "Reporting is not available right now. Please try again later.",
  failed: "Your report could not be sent. Please try again.",
};

/**
 * Report / block actions for a comment and its author (App Store Guideline 1.2).
 * Opened by long-pressing a comment or tapping its "…" button.
 */
export function ContentModerationSheet({ target, reporterId, onClose }: Props) {
  const [step, setStep] = useState<Step>({ kind: "menu" });
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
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
    Alert.alert(
      `Block ${target.userName}?`,
      "Their comments will be hidden on this device. You can unblock them in Settings.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: () => {
            blockMutation.mutate(
              { userId: target.userId, name: target.userName },
              {
                onError: () =>
                  Alert.alert("Error", "Could not block this member. Please try again."),
              },
            );
            onClose();
          },
        },
      ],
    );
  };

  const submitReport = (targetType: ReportTargetType) => {
    if (!reason || !requireProfile()) return;
    reportMutation.mutate(
      {
        reporterId: reporterId!,
        targetType,
        targetId: targetType === "comment" ? target.commentId! : target.userId,
        reason,
        note,
      },
      {
        onSuccess: (result) => {
          if (result.ok) {
            onClose();
            Alert.alert(
              "Thanks for reporting",
              targetType === "comment"
                ? "The comment is now hidden for you. An admin will review it."
                : "An admin will review this member. You can also block them.",
            );
          } else {
            Alert.alert("Report not sent", REPORT_FAILED[result.reason]);
          }
        },
      },
    );
  };

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={onClose}
      testID="moderation-sheet"
    >
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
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
            <MenuRow
              icon="person-remove-outline"
              label={`Report ${target.userName}`}
              testID="moderation-report-profile"
              onPress={() =>
                requireProfile() &&
                setStep({ kind: "report", targetType: "profile" })
              }
            />
            <MenuRow
              icon="ban-outline"
              label={`Block ${target.userName}`}
              destructive
              testID="moderation-block"
              onPress={confirmBlock}
            />
            <MenuRow icon="close" label="Cancel" onPress={onClose} />
          </>
        ) : (
          <>
            <Text style={styles.title}>
              {step.targetType === "comment"
                ? "Report comment"
                : `Report ${target.userName}`}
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
      </View>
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
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  sheet: {
    backgroundColor: colors.surface,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    borderTopLeftRadius: borderRadius.lg,
    borderTopRightRadius: borderRadius.lg,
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
