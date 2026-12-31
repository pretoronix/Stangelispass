import React, { useState, useCallback, useMemo, useRef } from "react";
import { View, Alert } from "react-native";

import {
  useComments,
  useAddComment,
  useDeleteComment,
} from "@/hooks/useCommentsQuery";
import { useRealtimeComments } from "@/hooks/useRealtimeComments";
import { useAdminDeleteComment, useHiddenContent } from "@/hooks/useModeration";
import type { Comment } from "@/services/types";
import { filterVisibleComments } from "@/services/moderation";
import { checkCommentText } from "@/services/contentFilter";
import {
  ContentModerationSheet,
  type ModerationTarget,
} from "@/components/features/moderation/ContentModerationSheet";
import { reportError } from "@/utils/logger";
import { isTimeoutError } from "@/utils/timeoutFetch";
import { createUuid } from "@/utils/uuid";
import { CommentItem } from "@/components/features/comments/CommentItem";
import { CommentComposer } from "@/components/features/comments/CommentComposer";
import { CommentsEmptyState } from "@/components/features/comments/CommentsEmptyState";
import { commentsStyles as styles } from "@/components/features/comments/commentsStyles";

interface CommentsListProps {
  beerId: string;
  currentUserId?: string;
  currentUserIsAdmin?: boolean;
}

export function CommentsList({
  beerId,
  currentUserId,
  currentUserIsAdmin = false,
}: CommentsListProps) {
  const { data: comments = [], isLoading, error, refetch } = useComments(beerId);
  const addCommentMutation = useAddComment();
  const deleteCommentMutation = useDeleteComment();
  const adminDeleteMutation = useAdminDeleteComment();

  // Comment whose saving was not confirmed. Sending it again uses the same id.
  const unconfirmed = useRef<{ text: string; id: string } | null>(null);
  const hiddenContent = useHiddenContent();
  const visibleComments = useMemo(
    () => filterVisibleComments(comments, hiddenContent),
    [comments, hiddenContent],
  );

  const [newCommentText, setNewCommentText] = useState("");
  const [moderationTarget, setModerationTarget] =
    useState<ModerationTarget | null>(null);

  // Real-time updates
  useRealtimeComments(beerId, true);

  const handleSubmit = useCallback(() => {
    if (!newCommentText.trim() || !currentUserId) return;

    const trimmedText = newCommentText.trim();

    if (trimmedText.length > 500) {
      Alert.alert(
        "Comment too long",
        "Comments must be 500 characters or less.",
      );
      return;
    }

    const contentCheck = checkCommentText(trimmedText);
    if (!contentCheck.ok) {
      Alert.alert("Please rephrase", contentCheck.message);
      return;
    }

    const id =
      unconfirmed.current?.text === trimmedText
        ? unconfirmed.current.id
        : createUuid();

    addCommentMutation.mutate(
      {
        id,
        beer_id: beerId,
        user_id: currentUserId,
        text: trimmedText,
      },
      {
        onSuccess: () => {
          unconfirmed.current = null;
          setNewCommentText("");
        },
        onError: (error) => {
          if (isTimeoutError(error)) {
            unconfirmed.current = { text: trimmedText, id };

            Alert.alert(
              "No Answer From the Server",
              "The comment may not have been saved. Please send it again; it will not appear twice.",
            );
          } else {
            Alert.alert("Error", "Failed to add comment. Please try again.");
          }
          reportError(new Error("[CommentsList] Error adding comment"), {
            scope: "CommentsList",
            action: "add_comment",
            metadata: {
              cause: error instanceof Error ? error.message : String(error),
            },
          });
        },
      },
    );
  }, [newCommentText, beerId, currentUserId, addCommentMutation]);

  const handleDelete = useCallback(
    (commentId: string, userName: string) => {
      Alert.alert(
        "Delete Comment",
        `Are you sure you want to delete this comment by ${userName}?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: () => {
              const comment = comments.find((c) => c.id === commentId);
              // Other members' comments go through the RPC, which lets in the
              // organizers of the round and app admins, and closes reports.
              const mutation =
                comment && comment.user_id !== currentUserId
                  ? adminDeleteMutation
                  : deleteCommentMutation;
              mutation.mutate(commentId, {
                onError: (error) => {
                  Alert.alert(
                    "Error",
                    "Failed to delete comment. Please try again.",
                  );
                  reportError(
                    new Error("[CommentsList] Error deleting comment"),
                    {
                      scope: "CommentsList",
                      action: "delete_comment",
                      metadata: {
                        cause:
                          error instanceof Error
                            ? error.message
                            : String(error),
                      },
                    },
                  );
                },
              });
            },
          },
        ],
      );
    },
    [comments, currentUserId, adminDeleteMutation, deleteCommentMutation],
  );

  const canDeleteComment = useCallback(
    (comment: Comment) => {
      if (!currentUserId || comment.id.startsWith("temp-")) return false;
      return comment.user_id === currentUserId || currentUserIsAdmin;
    },
    [currentUserId, currentUserIsAdmin],
  );

  const openActions = useCallback((comment: Comment) => {
    setModerationTarget({
      commentId: comment.id,
      userId: comment.user_id,
      userName: comment.user?.name || "this member",
    });
  }, []);

  const renderComment = useCallback(
    (item: Comment) => {
      const canDelete = canDeleteComment(item);
      const canModerate =
        !!currentUserId &&
        item.user_id !== currentUserId &&
        !item.id.startsWith("temp-");
      return (
        <CommentItem
          key={item.id}
          comment={item}
          canDelete={canDelete}
          onDelete={handleDelete}
          onOpenActions={canModerate ? openActions : undefined}
        />
      );
    },
    [currentUserId, canDeleteComment, handleDelete, openActions],
  );

  const characterCount = newCommentText.length;
  const isNearLimit = characterCount > 400;
  const isOverLimit = characterCount > 500;
  const canSubmit =
    newCommentText.trim().length > 0 && !isOverLimit && currentUserId;

  return (
    <View style={styles.container}>
      {/* As tall as its content: the history list around it scrolls. */}
      {visibleComments.length > 0 ? (
        visibleComments.map(renderComment)
      ) : (
        <CommentsEmptyState
          isLoading={isLoading}
          error={error}
          onRetry={refetch ? () => void refetch() : undefined}
        />
      )}

      {currentUserId && (
        <CommentComposer
          value={newCommentText}
          onChangeText={setNewCommentText}
          onSubmit={handleSubmit}
          canSubmit={!!canSubmit}
          isPending={addCommentMutation.isPending}
          isNearLimit={isNearLimit}
          isOverLimit={isOverLimit}
          characterCount={characterCount}
        />
      )}

      <ContentModerationSheet
        target={moderationTarget}
        reporterId={currentUserId}
        onClose={() => setModerationTarget(null)}
      />
    </View>
  );
}
