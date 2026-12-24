import React from "react";
import { Pressable, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { formatDistanceToNow } from "date-fns";
import type { Comment } from "@/services/types";
import { colors } from "@/lib/theme";
import { commentsStyles as styles } from "./commentsStyles";

type CommentItemProps = {
  comment: Comment;
  canDelete: boolean;
  onDelete: (commentId: string, userName: string) => void;
  /** Report / block menu; only passed for other members' comments. */
  onOpenActions?: (comment: Comment) => void;
};

const formatCommentTime = (raw: string) => {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "Recently";
  return formatDistanceToNow(parsed, { addSuffix: true });
};

export function CommentItem({
  comment,
  canDelete,
  onDelete,
  onOpenActions,
}: CommentItemProps) {
  return (
    <Pressable
      style={styles.commentItem}
      onLongPress={onOpenActions ? () => onOpenActions(comment) : undefined}
      delayLongPress={350}
      testID={`comment-item-${comment.id}`}
    >
      <View style={styles.commentHeader}>
        <View style={styles.commentUserInfo}>
          <Text style={styles.userName} numberOfLines={1}>
            {comment.user?.name || "Unknown User"}
          </Text>
          {comment.user?.is_admin && (
            <View style={styles.adminBadge}>
              <Text style={styles.adminBadgeText}>Admin</Text>
            </View>
          )}
        </View>
        <View style={styles.commentHeaderRight}>
          <Text style={styles.timestamp}>
            {formatCommentTime(comment.created_at)}
          </Text>
          {canDelete && (
            <TouchableOpacity
              onPress={() =>
                onDelete(comment.id, comment.user?.name || "this user")
              }
              style={styles.deleteButton}
              accessibilityRole="button"
              accessibilityLabel="Delete comment"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="trash-outline" size={16} color={colors.error} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <Text style={styles.commentText}>{comment.text}</Text>

      {onOpenActions && (
        <TouchableOpacity
          onPress={() => onOpenActions(comment)}
          style={styles.moreButton}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Report or block"
          testID={`comment-actions-${comment.id}`}
        >
          <Ionicons
            name="ellipsis-horizontal"
            size={16}
            color={colors.textMuted}
          />
        </TouchableOpacity>
      )}
    </Pressable>
  );
}
