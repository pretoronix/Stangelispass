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
import { useContentReports, useResolveReport } from "@/hooks/useModeration";
import {
  REPORT_REASONS,
  type ContentReport,
  type ResolveAction,
} from "@/services/moderation";

interface ContentReportsModalProps {
  visible: boolean;
  onClose: () => void;
}

const reasonLabel = (reason: string) =>
  REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason;

/**
 * Moderation queue for the admin identity (App Store Guideline 1.2): open
 * reports with "Delete comment" and "Dismiss". Authorization is enforced by
 * the admin_* RPCs, not by this screen.
 */
export const ContentReportsModal: React.FC<ContentReportsModalProps> = ({
  visible,
  onClose,
}) => {
  const reports = useContentReports(visible);
  const resolve = useResolveReport();

  const act = (report: ContentReport, action: ResolveAction) => {
    const run = () =>
      resolve.mutate(
        { reportId: report.id, action },
        {
          onError: () =>
            Alert.alert("Error", "Could not update the report. Please try again."),
        },
      );
    if (action === "delete_content") {
      Alert.alert(
        "Delete comment?",
        `This permanently deletes the comment by ${report.targetUserName || "this member"}.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Delete", style: "destructive", onPress: run },
        ],
      );
    } else {
      run();
    }
  };

  const renderItem = ({ item }: { item: ContentReport }) => (
    <View style={styles.item} testID={`report-${item.id}`}>
      <View style={styles.itemHeader}>
        <Text style={styles.itemType}>
          {item.targetType === "comment" ? "Comment" : "Member"} ·{" "}
          {reasonLabel(item.reason)}
        </Text>
        <Text style={styles.itemDate}>
          {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}
        </Text>
      </View>
      <Text style={styles.itemAuthor}>
        {item.targetType === "comment" ? "By " : ""}
        {item.targetUserName || "Deleted member"}
      </Text>
      {item.targetType === "comment" && !!item.targetText && (
        <Text style={styles.itemText}>“{item.targetText}”</Text>
      )}
      {!item.targetExists && (
        <Text style={styles.itemMuted}>Already deleted.</Text>
      )}
      {!!item.note && <Text style={styles.itemMuted}>Note: {item.note}</Text>}
      <Text style={styles.itemMuted}>
        Reported by {item.reporterName || "a member"}
      </Text>
      <View style={styles.actions}>
        {item.targetType === "comment" && item.targetExists && (
          <Button
            title="Delete comment"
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
          <Text style={styles.empty}>
            Reports could not be loaded. Only admins can review reports.
          </Text>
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
  item: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  itemHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  itemType: {
    ...typography.caption,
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
