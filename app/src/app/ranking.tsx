import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
import { useApp } from "@/providers/AppProvider";
import { useProst } from "@/providers/ProstProvider";
import { getEventToastConfig } from "@/utils/eventPresets";
import { useHomeEventData } from "@/hooks/home/useHomeEventData";
import { useShareLeaderboard } from "@/hooks/home/useShareLeaderboard";
import { useBeersQuery } from "@/hooks/query";
import {
  ContentModerationSheet,
  type ModerationTarget,
} from "@/components/features/moderation/ContentModerationSheet";
import { ResponsibleDrinkingNotice } from "@/components/features/ResponsibleDrinkingNotice";
import { HomeEmptyState } from "@/components/home/HomeEmptyState";
import { RoundLoadError } from "@/components/home/RoundLoadError";
import { RankingLead } from "@/components/ranking/RankingLead";
import { RankingRow } from "@/components/ranking/RankingRow";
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
  MAX_LINES,
  assignSlots,
  computePersonDetails,
  computeTiedRanks,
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

export default function RankingScreen() {
  const { activeEvent } = useApp();
  // Another round starts over: list view, no selected people.
  return <RankingContent key={activeEvent?.id ?? "none"} />;
}

function RankingContent() {
  const { currentUser, activeEvent, activeEventLoading, refreshMemberships } =
    useApp();
  const { isProstAvailable, cooldownSeconds, sendProst } = useProst();
  // Live updates come through the shared query cache (useRoundLiveUpdates).
  const {
    beerCounts,
    leaderInfo,
    loading,
    isError,
    refreshing,
    refresh,
    pullToRefresh,
  } = useHomeEventData(activeEvent?.id);
  const { data: beers = [] } = useBeersQuery(activeEvent?.id);
  const isLargeText = useWindowDimensions().fontScale > 1.4;
  const toast = getEventToastConfig(
    activeEvent?.event_template,
    activeEvent?.drink_mode,
  );
  const shareLeaderboard = useShareLeaderboard(activeEvent, beerCounts);
  const [moderationTarget, setModerationTarget] =
    useState<ModerationTarget | null>(null);
  const [view, setView] = useState<RankingView>("list");
  // Lives here, not in the timeline, so colours survive switching views.
  const [slots, setSlots] = useState<TimelineSlots>([]);
  const [hasPickedPeople, setHasPickedPeople] = useState(false);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const hasCharts = !!activeEvent && beerCounts.length > 0;
  const topCount = Math.max(0, ...beerCounts.map((c) => c.count));
  const shownView = hasCharts ? view : "list";
  const tiedRanks = useMemo(() => computeTiedRanks(beerCounts), [beerCounts]);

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

  const resetTimelineSelection = () => {
    setHasPickedPeople(false);
    setSlots((current) =>
      assignSlots(current, defaultTimelineIds(beerCounts, currentUser?.id)),
    );
  };

  const showPersonInTimeline = (userId: string) => {
    setHasPickedPeople(true);
    setSlots((current) => {
      const base = current.some(Boolean)
        ? beerCounts.map((c) => c.userId).filter((id) => current.includes(id))
        : defaultTimelineIds(beerCounts, currentUser?.id);
      if (base.includes(userId)) {
        return assignSlots(current, base);
      }
      // Make room when already at MAX_LINES, keeping self visible if possible.
      let dropIndex = base.length - 1;
      for (let i = base.length - 1; i >= 0; i--) {
        if (base[i] !== currentUser?.id) {
          dropIndex = i;
          break;
        }
      }
      const trimmed =
        base.length >= MAX_LINES
          ? base.filter((_id, idx) => idx !== dropIndex)
          : base;
      return assignSlots(current, [...trimmed, userId]);
    });
    setView("timeline");
  };

  if (activeEventLoading || (loading && !refreshing)) {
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
          const isExpanded = expandedUserId === item.userId;
          const details = isExpanded
            ? computePersonDetails(beers, beerCounts, item.userId)
            : null;
          return (
            <View
              style={[
                styles.itemWrapper,
                isSelf && styles.currentUserHighlight,
              ]}
            >
              <ErrorBoundary name="leaderboard_item">
                <RankingRow
                  person={item}
                  index={index}
                  rank={tiedRanks[index]}
                  isLeader={item.userId === leaderInfo?.userId}
                  isSelf={isSelf}
                  topCount={topCount}
                  drinkMode={activeEvent?.drink_mode}
                  expanded={isExpanded}
                  details={details}
                  onPress={() =>
                    setExpandedUserId((prev) =>
                      prev === item.userId ? null : item.userId,
                    )
                  }
                  onLongPress={
                    isSelf
                      ? undefined
                      : () =>
                          setModerationTarget({
                            userId: item.userId,
                            userName: item.name,
                          })
                  }
                  onShowInTimeline={
                    hasCharts
                      ? () => showPersonInTimeline(item.userId)
                      : undefined
                  }
                />
              </ErrorBoundary>
            </View>
          );
        }}
        contentContainerStyle={styles.listContent as any}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => pullToRefresh(refreshMemberships())}
            tintColor={colors.primary}
            progressViewOffset={Platform.OS === "ios" ? 0 : 50}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.largeTitle}>Ranking</Text>
            {!!activeEvent && (
              <View
                style={[
                  styles.rankingSubheader,
                  isLargeText && styles.rankingSubheaderLargeText,
                ]}
              >
                <Text
                  style={[
                    styles.rankingEventName,
                    isLargeText && styles.rankingEventNameLargeText,
                  ]}
                  numberOfLines={1}
                >
                  {activeEvent.name}
                </Text>
                <View style={styles.rankingActions}>
                  {isProstAvailable && (
                    <Button
                      title={
                        cooldownSeconds > 0
                          ? `${toast.buttonLabel} (${cooldownSeconds}s)`
                          : toast.buttonLabel
                      }
                      testID={labels.ranking.prost.testID}
                      accessibilityLabel={
                        labels.ranking.prost.accessibilityLabel
                      }
                      onPress={sendProst}
                      disabled={cooldownSeconds > 0}
                      icon={toast.icon}
                      variant="ghost"
                      style={styles.shareLeaderboardButton}
                    />
                  )}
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
          ) : isError && beerCounts.length === 0 ? (
            <RoundLoadError
              drinkMode={activeEvent.drink_mode}
              onRetry={refresh}
            />
          ) : shownView === "timeline" ? (
            <RankingTimeline
              eventId={activeEvent.id}
              counts={beerCounts}
              slots={slots}
              drinkMode={activeEvent.drink_mode}
              onToggle={togglePerson}
              hasCustomSelection={hasPickedPeople}
              onResetSelection={resetTimelineSelection}
            />
          ) : shownView === "split" ? (
            <RankingSplit
              counts={beerCounts}
              beerPrice={activeEvent.beer_price}
              drinkMode={activeEvent.drink_mode}
            />
          ) : (
            <HomeEmptyState drinkMode={activeEvent.drink_mode} />
          )
        }
        ListFooterComponent={<ResponsibleDrinkingNotice />}
      />
    </SafeAreaView>
  );
}
