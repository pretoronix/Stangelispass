import React, { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
import { useApp } from "@/providers/AppProvider";
import { useHomeEventData } from "@/hooks/home/useHomeEventData";
import { useShareLeaderboard } from "@/hooks/home/useShareLeaderboard";
import { LeaderboardItem } from "@/components/features/LeaderboardItem";
import {
  ContentModerationSheet,
  type ModerationTarget,
} from "@/components/features/moderation/ContentModerationSheet";
import { ResponsibleDrinkingNotice } from "@/components/features/ResponsibleDrinkingNotice";
import { HomeEmptyState } from "@/components/home/HomeEmptyState";
import { RankingLead } from "@/components/ranking/RankingLead";
import { RankingSplit } from "@/components/ranking/RankingSplit";
import { RankingTimeline } from "@/components/ranking/RankingTimeline";
import {
  RankingViewSwitch,
  type RankingView,
} from "@/components/ranking/RankingViewSwitch";
import { Button } from "@/components/ui/Button";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { homeScreenStyles as styles } from "@/styles/screens/homeScreenStyles";
import { labels } from "@/ui/labels";
import {
  assignSlots,
  defaultTimelineIds,
  type TimelineSlots,
} from "@/utils/rankingCharts";

function NoActiveRound() {
  return (
    <View style={styles.emptyContainer}>
      <Ionicons name="trophy-outline" size={64} color={colors.textMuted} />
      <Text style={styles.emptyText}>No active round</Text>
      <Text style={styles.emptySubtext}>
        Start or join a round to see the ranking.
      </Text>
    </View>
  );
}

/** The number the list shows and sorts by. */
const rankingValue = (person: { points?: number; count: number }) =>
  person.points ?? person.count;

export default function RankingScreen() {
  const { activeEvent } = useApp();
  // Another round starts over: list view, no selected people.
  return <RankingContent key={activeEvent?.id ?? "none"} />;
}

function RankingContent() {
  const { currentUser, activeEvent } = useApp();
  // Live updates come through the shared query cache: the Home tab holds the
  // realtime subscription. Supabase channels are shared by name, so a second
  // subscription here would conflict with it.
  const { beerCounts, leaderInfo, loading, refreshing, pullToRefresh } =
    useHomeEventData(activeEvent?.id);
  const shareLeaderboard = useShareLeaderboard(activeEvent?.id);
  const [moderationTarget, setModerationTarget] =
    useState<ModerationTarget | null>(null);
  const [view, setView] = useState<RankingView>("list");
  // Lives here, not in the timeline, so colours survive switching views.
  const [slots, setSlots] = useState<TimelineSlots>([]);
  const [hasPickedPeople, setHasPickedPeople] = useState(false);

  const hasCharts = !!activeEvent && beerCounts.length > 0;
  const topValue = Math.max(0, ...beerCounts.map(rankingValue));
  const shownView = hasCharts ? view : "list";

  const changeView = (next: RankingView) => {
    if (next === "timeline" && !hasPickedPeople) {
      setSlots((current) =>
        assignSlots(current, defaultTimelineIds(beerCounts, currentUser?.id)),
      );
    }
    setView(next);
  };

  const togglePerson = (userId: string) => {
    setHasPickedPeople(true);
    setSlots((current) => {
      const shown = beerCounts
        .map((c) => c.userId)
        .filter((id) => current.includes(id));
      return assignSlots(
        current,
        shown.includes(userId)
          ? shown.filter((id) => id !== userId)
          : [...shown, userId],
      );
    });
  };

  if (loading && !refreshing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top"]}
    >
      <ContentModerationSheet
        target={moderationTarget}
        reporterId={currentUser?.id}
        onClose={() => setModerationTarget(null)}
      />
      <FlatList
        data={shownView === "list" ? beerCounts : []}
        keyExtractor={(item) => item.userId}
        renderItem={({ item, index }) => {
          const isSelf = item.userId === currentUser?.id;
          return (
            <Pressable
              testID={`leaderboard.member.${item.userId}`}
              onLongPress={
                isSelf
                  ? undefined
                  : () =>
                      setModerationTarget({
                        userId: item.userId,
                        userName: item.name,
                      })
              }
              delayLongPress={350}
              accessibilityHint={
                isSelf ? undefined : "Long press to report or block"
              }
              style={[
                styles.itemWrapper,
                isSelf && styles.currentUserHighlight,
              ]}
            >
              <ErrorBoundary name="leaderboard_item">
                <LeaderboardItem
                  item={item}
                  index={index}
                  isLeader={item.userId === leaderInfo?.userId}
                  barRatio={topValue > 0 ? rankingValue(item) / topValue : 0}
                />
              </ErrorBoundary>
            </Pressable>
          );
        }}
        contentContainerStyle={styles.listContent as any}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={pullToRefresh}
            tintColor={colors.primary}
            progressViewOffset={Platform.OS === "ios" ? 0 : 50}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.largeTitle}>Ranking</Text>
            {!!activeEvent && (
              <View style={styles.rankingSubheader}>
                <Text style={styles.rankingEventName} numberOfLines={1}>
                  {activeEvent.name}
                </Text>
                <Button
                  title="Share"
                  testID={labels.ranking.share.testID}
                  accessibilityLabel={labels.ranking.share.accessibilityLabel}
                  onPress={shareLeaderboard}
                  icon="share-social-outline"
                  variant="ghost"
                  style={styles.shareLeaderboardButton}
                />
              </View>
            )}
            {hasCharts && (
              <RankingViewSwitch value={shownView} onChange={changeView} />
            )}
            {!!activeEvent && !!leaderInfo && (
              <RankingLead eventId={activeEvent.id} leader={leaderInfo} />
            )}
          </View>
        }
        ListEmptyComponent={
          !activeEvent ? (
            <NoActiveRound />
          ) : shownView === "timeline" ? (
            <RankingTimeline
              eventId={activeEvent.id}
              counts={beerCounts}
              slots={slots}
              onToggle={togglePerson}
            />
          ) : shownView === "split" ? (
            <RankingSplit counts={beerCounts} />
          ) : (
            <HomeEmptyState />
          )
        }
        ListFooterComponent={<ResponsibleDrinkingNotice />}
      />
    </SafeAreaView>
  );
}
