import React from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatDistanceToNow } from "date-fns";
import { colors, spacing, typography, borderRadius } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { ReportedPhotoPreview } from "./ReportedPhotoPreview";
import { useContentReports, useResolveReport } from "@/hooks/useModeration";
import {
  REPORT_REASONS,
  type ContentReport,
  type ReportTargetType,
  type ResolveAction,
} from "@/services/moderation";

interface ContentReportsModalProps {
  visible: boolean;
  onClose: () => void;
}

const reasonLabel = (reason: string) =>
  REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason;

const TARGET_META: Record<
  ReportTargetType,
  { label: string; deleteTitle?: string; deleteButton?: string; noun?: string }
> = {
  comment: {
    label: "Comment",
    deleteTitle: "Delete comment?",
    deleteButton: "Delete comment",
    noun: "comment",
  },
  profile: {
    label: "Member",
  },
  moment: {
    label: "Moment",
    deleteTitle: "Delete moment?",
    deleteButton: "Delete moment",
    noun: "photo moment",
  },
  poll: {
    label: "Poll",
    deleteTitle: "Delete poll?",
    deleteButton: "Delete poll",
    noun: "poll",
  },
  vip_quote: {
    label: "Quote",
    deleteTitle: "Delete quote?",
    deleteButton: "Delete quote",
    noun: "VIP quote",
  },
};

/**
 * Moderation queue for the admin identity (App Store Guideline 1.2): open
 * reports with delete and dismiss actions. Authorization is enforced by
 * the admin_* RPCs, not by this screen.
 */
export const ContentReportsModal: React.FC<ContentReportsModalProps> = ({
  visible,
  onClose,
}) => {
  const reports = useContentReports(visible);
  const resolve = useResolveReport();

  const act = (report: ContentReport, action: ResolveAction) => {
    const meta = TARGET_META[report.targetType];
    const run = () =>
      resolve.mutate(
        { reportId: report.id, action },
        {
          onError: () =>
            Alert.alert("Error", "Could not update the report. Please try again."),
        },
      );
    if (action === "delete_content" && meta?.deleteTitle) {
      Alert.alert(
        meta.deleteTitle,
        `This permanently deletes the ${meta.noun ?? "content"} by ${report.targetUserName || "this member"}.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Delete", style: "destructive", onPress: run },
        ],
      );
    } else {
      run();
    }
  };

  const formatReportDate = (raw: string) => {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return "Recently";
    return formatDistanceToNow(parsed, { addSuffix: true });
  };

  const renderItem = ({ item }: { item: ContentReport }) => {
    const meta = TARGET_META[item.targetType] ?? { label: item.targetType };
    const isDeletable = item.targetType !== "profile" && !!meta.deleteButton;
    return (
      <View style={styles.item} testID={`report-${item.id}`}>
        <View style={styles.itemHeader}>
          <Text style={styles.itemType}>
            {meta.label} · {reasonLabel(item.reason)}
          </Text>
          <Text style={styles.itemDate}>{formatReportDate(item.createdAt)}</Text>
        </View>
        <Text style={styles.itemAuthor}>
          {item.targetType !== "profile" ? "By " : ""}
          {item.targetUserName || "Deleted member"}
        </Text>
        {item.targetType !== "profile" && !!item.targetText && (
          <Text style={styles.itemText}>“{item.targetText}”</Text>
        )}
        {item.targetType === "profile" &&
          !!item.targetText &&
          item.targetText !== item.targetUserName && (
            <Text style={styles.itemText}>Reported name: “{item.targetText}”</Text>
          )}
        {item.targetType === "moment" && item.targetExists && (
          <ReportedPhotoPreview momentId={item.targetId} />
        )}
        {!item.targetExists && (
          <Text style={styles.itemMuted}>Already deleted.</Text>
        )}
        {!!item.note && <Text style={styles.itemMuted}>Note: {item.note}</Text>}
        <Text style={styles.itemMuted}>
          Reported by {item.reporterName || "a member"}
        </Text>
        <View style={styles.actions}>
          {isDeletable && item.targetExists && (
            <Button
              title={meta.deleteButton!}
              variant="danger"
              icon="trash-outline"
              onPress={() => act(item, "delete_content")}
              disabled={resolve.isPending}
              style={styles.actionButton}
              testID={`report-delete-${item.id}`}
            />
          )}
          <Button
            title="Dismiss"
            variant="secondary"
            onPress={() => act(item, "dismiss")}
            disabled={resolve.isPending}
            style={styles.actionButton}
            testID={`report-dismiss-${item.id}`}
          />
        </View>
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} testID="content-reports-modal">
        <View style={styles.header}>
          <Text style={styles.title}>Reports</Text>
          <Button title="Done" variant="ghost" onPress={onClose} />
        </View>
        {reports.isLoading ? (
          <ActivityIndicator color={colors.primary} style={styles.center} />
        ) : reports.error ? (
          <View style={styles.errorBox}>
            <Text style={styles.empty}>
              Reports could not be loaded. Only admins can review reports.
            </Text>
            <Button
              title="Retry"
              variant="secondary"
              onPress={() => reports.refetch()}
              testID="content-reports-retry"
            />
          </View>
        ) : (
          <FlatList
            data={reports.data ?? []}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.list}
            refreshing={reports.isFetching}
            onRefresh={() => reports.refetch()}
            ListEmptyComponent={
              <Text style={styles.empty}>No open reports.</Text>
            }
          />
        )}
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  center: {
    marginTop: spacing.xl,
  },
  list: {
    padding: spacing.md,
    gap: spacing.md,
  },
  empty: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.xl,
    paddingHorizontal: spacing.md,
  },
  errorBox: {
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
  },
  item: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  itemHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  itemType: {
    ...typography.caption,
    flexShrink: 1,
    color: colors.primary,
    fontWeight: "600",
  },
  itemDate: {
    ...typography.caption,
    color: colors.textMuted,
  },
  itemAuthor: {
    ...typography.headline,
    color: colors.textPrimary,
  },
  itemText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  itemMuted: {
    ...typography.caption,
    color: colors.textMuted,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
});
