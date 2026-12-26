import React, { useEffect, useCallback, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  Alert,
  ActivityIndicator,
  TouchableOpacity,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@/lib/theme";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase, Beer } from "@/services/supabase";
import { useApp } from "@/providers/AppProvider";
import * as Haptics from "expo-haptics";
import { BeerLogItemWithComments } from "@/components/features/BeerLogItemWithComments";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import { reportError } from "@/utils/logger";
import { useInputAboveKeyboard } from "@/hooks/useInputAboveKeyboard";
import { useLiveBeerLogPreference } from "@/hooks/settings";
import {
  useInfiniteBeersQuery,
  useRemoveBeer,
  BEER_QUERY_KEYS,
} from "@/hooks/query";
import {
  useEventReactions,
  useToggleReaction,
  REACTION_QUERY_KEYS,
} from "@/hooks/useReactionsQuery";
import { useBlockedUsers } from "@/hooks/useModeration";
import type { BeerReaction, ReactionEmoji } from "@/services/types";
import { useQueryClient } from "@tanstack/react-query";

export default function HistoryScreen() {
  const { activeEvent, activeEventLoading, eventPermissions, currentUser } =
    useApp();
  const liveBeerLogPreference = useLiveBeerLogPreference();
  const inputAboveKeyboard = useInputAboveKeyboard<Beer>();
  const queryClient = useQueryClient();
  const removeBeerMutation = useRemoveBeer();
  const beersQuery = useInfiniteBeersQuery(activeEvent?.id, 50);
  const { data: reactions = [] } = useEventReactions(activeEvent?.id);
  const toggleReaction = useToggleReaction(activeEvent?.id);
  const { data: blockedUsers = [] } = useBlockedUsers(
    !!activeEvent?.id,
    currentUser?.id,
  );
  const blockedUserIds = useMemo(
    () => blockedUsers.map((b) => b.userId),
    [blockedUsers],
  );
  const beers = useMemo<Beer[]>(
    () => (beersQuery.data?.pages ?? []).flat(),
    [beersQuery.data],
  );

  const shownRef = useRef<{ beers: Beer[]; reactions: BeerReaction[] }>({
    beers,
    reactions,
  });
  shownRef.current = { beers, reactions };

  useEffect(() => {
    if (!liveBeerLogPreference.enabled || !activeEvent?.id) return;

    const channel = supabase
      .channel(`beers_history_changes:${activeEvent.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "beers",
          filter: `event_id=eq.${activeEvent.id}`,
        },
        () => {
          queryClient.invalidateQueries({
            queryKey: BEER_QUERY_KEYS.beers(activeEvent.id),
          });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "beer_reactions",
          filter: `event_id=eq.${activeEvent.id}`,
        },
        () => {
          queryClient.invalidateQueries({
            queryKey: REACTION_QUERY_KEYS.byEvent(activeEvent.id),
          });
        },
      )
      // No filter: a DELETE only carries the id, so `event_id` never matches.
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "beers" },
        (payload) => {
          if (!shownRef.current.beers.some((b) => b.id === payload.old?.id)) {
            return;
          }
          queryClient.invalidateQueries({
            queryKey: BEER_QUERY_KEYS.beers(activeEvent.id),
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "beer_reactions" },
        (payload) => {
          if (
            !shownRef.current.reactions.some((r) => r.id === payload.old?.id)
          ) {
            return;
          }
          queryClient.invalidateQueries({
            queryKey: REACTION_QUERY_KEYS.byEvent(activeEvent.id),
          });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeEvent?.id, liveBeerLogPreference.enabled, queryClient]);

  const onRefresh = useCallback(() => {
    beersQuery.refetch().catch((e) => {
      reportError(new Error("Failed to refresh beers"), {
        scope: "history",
        action: "refresh_beers",
        metadata: { cause: e instanceof Error ? e.message : String(e) },
      });
    });
    if (activeEvent?.id) {
      queryClient
        .invalidateQueries({
          queryKey: REACTION_QUERY_KEYS.byEvent(activeEvent.id),
        })
        .catch(() => null);
    }
  }, [activeEvent?.id, beersQuery, queryClient]);

  const drink = getDrinkMode(activeEvent?.drink_mode);

  const removeBeer = async (beerId: string) => {
    try {
      await removeBeerMutation.mutateAsync(beerId);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => null,
      );
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
        () => null,
      );
      Alert.alert("Error", `Failed to remove ${drinkWord(drink)}.`);
    }
  };

  const handleRemove = (beerId: string) => {
    const beer = beers.find((b) => b.id === beerId);
    const isOwnBeer = !!currentUser?.id && beer?.user_id === currentUser.id;
    if (!isOwnBeer && !eventPermissions.canManageLogs) {
      Alert.alert(
        "Not Authorized",
        `You can only remove your own ${drinkWord(drink, 0)}.`,
      );
      return;
    }

    Alert.alert(
      `Remove ${drink.singular}`,
      `Are you sure you want to remove this ${drinkWord(drink)}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => void removeBeer(beerId),
        },
      ],
    );
  };

  const handleToggleReaction = useCallback(
    (beerId: string, emoji: ReactionEmoji, currentlyReacted: boolean) => {
      if (!currentUser?.id) return;
      toggleReaction.mutate({
        beerId,
        userId: currentUser.id,
        emoji,
        currentlyReacted,
      });
    },
    [currentUser?.id, toggleReaction],
  );

  const renderItem = ({ item }: { item: Beer }) => {
    return (
      <BeerLogItemWithComments
        beer={item}
        currentUserId={currentUser?.id}
        currentUserIsAdmin={eventPermissions.canManageLogs}
        onDelete={handleRemove}
        reactions={reactions}
        blockedUserIds={blockedUserIds}
        drinkMode={activeEvent?.drink_mode}
        onToggleReaction={handleToggleReaction}
      />
    );
  };

  if (beersQuery.isLoading && !beersQuery.isRefetching) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.container}>
        <FlatList
          {...inputAboveKeyboard}
          data={beers}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent as any}
          refreshControl={
            <RefreshControl
              refreshing={beersQuery.isRefetching}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.header}>
              <Text style={styles.largeTitle}>History</Text>
            </View>
          }
          ListEmptyComponent={
            beersQuery.isError ? (
              <View style={styles.emptyContainer}>
                <Ionicons
                  name="alert-circle-outline"
                  size={64}
                  color={colors.error}
                />
                <Text style={styles.emptyText}>Failed to load history.</Text>
                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={onRefresh}
                >
                  <Text style={styles.retryText}>Try Again</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.emptyContainer}>
                <Ionicons
                  name="time-outline"
                  size={64}
                  color={colors.surfaceLight}
                />
                <Text style={styles.emptyText}>
                  {activeEvent
                    ? "History is empty."
                    : activeEventLoading
                      ? "Loading your round..."
                      : "No active round."}
                </Text>
              </View>
            )
          }
          onEndReached={() => {
            if (beersQuery.hasNextPage && !beersQuery.isFetchingNextPage) {
              beersQuery.fetchNextPage().catch(() => null);
            }
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            beersQuery.isFetchingNextPage ? (
              <View style={styles.loadingMore}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : null
          }
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: "center",
    alignItems: "center",
  },
  header: {
    marginBottom: spacing.md,
    marginTop: spacing.sm,
  },
  largeTitle: {
    ...typography.largeTitle,
  },
  listContent: {
    padding: spacing.md,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.xxl,
  },
  emptyText: {
    ...typography.subtitle,
    marginTop: spacing.md,
    color: colors.textMuted,
  },
  retryButton: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  retryText: {
    ...typography.callout,
    color: colors.background,
    fontWeight: "600",
  },
  loadingMore: {
    paddingVertical: spacing.md,
    alignItems: "center",
  },
});
