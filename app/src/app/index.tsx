import React, { useState } from "react";
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  Platform,
  Alert,
  Pressable,
  Modal,
  Dimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
import { useHomeEventData } from "@/hooks/home/useHomeEventData";
import { useHomeSubscriptions } from "@/hooks/home/useHomeSubscriptions";
import { LeaderboardItem } from "@/components/features/LeaderboardItem";
import { useApp } from "@/providers/AppProvider";
import { BlurView } from "expo-blur";
import { MVPModal } from "@/components/features/MVPModal";
import { QRScanner } from "@/components/features/QRScanner";
import { InviteModal } from "@/components/features/InviteModal";
import {
  ContentModerationSheet,
  type ModerationTarget,
} from "@/components/features/moderation/ContentModerationSheet";
import { BroadcastModal } from "@/components/notifications/BroadcastModal";
import { HomeModals } from "@/components/home/HomeModals";
import { HomeEmptyState } from "@/components/home/HomeEmptyState";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

// Extracted hooks
import { useHomeActions } from "@/hooks/home/useHomeActions";
import { useScanHandler } from "@/hooks/home/useScanHandler";
import { useEventActions } from "@/hooks/home/useEventActions";
import { useExportData } from "@/hooks/home/useExportData";
import { useHomeStats } from "@/hooks/home/useHomeStats";
import { usePassPaywall } from "@/hooks/home/usePassPaywall";

// Extracted components
import { StartRoundPrompt } from "@/components/home/StartRoundPrompt";
import { HomeHeader } from "@/components/home/HomeHeader";

// Extracted utilities
import {
  selectRandomPayer,
  calculateBill,
  getEventDurationLabel,
} from "@/utils/home/homeHelpers";
import { getLeaderboardLinks } from "@/utils/links";

// Extracted styles
import { homeScreenStyles as styles } from "@/styles/screens/homeScreenStyles";

// Safety & spotlight features
import { SafeRideCard } from "@/components/features/SafeRideCard";
import { ResponsibleDrinkingNotice } from "@/components/features/ResponsibleDrinkingNotice";
import { VipSpotlightCard } from "@/components/features/vip/VipSpotlightCard";

const showNoActiveRound = (message: string) => {
  Alert.alert("No Active Round", message);
};

const showAdminRequired = (message: string) => {
  Alert.alert("Admin Required", message);
};

export default function HomeScreen() {
  const {
    currentUser,
    setCurrentUser,
    activeEvent,
    startEvent,
    closeEvent,
    showRecap,
    setShowRecap,
    eventPermissions,
    refreshUsers,
  } = useApp();
  const showPassRequired = usePassPaywall({ currentUser, refreshUsers });

  // Business logic & data hooks
  const {
    beerCounts,
    totalBeers,
    leaderInfo,
    leaderLead,
    gameStatsAvailable,
    loading,
    refreshing,
    refresh,
  } = useHomeEventData(activeEvent?.id);

  useHomeSubscriptions(activeEvent?.id, refresh);

  const [scanning, setScanning] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [moderationTarget, setModerationTarget] =
    useState<ModerationTarget | null>(null);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [showPolls, setShowPolls] = useState(false);
  const [showMoments, setShowMoments] = useState(false);
  const [recapSnapshot, setRecapSnapshot] = useState<{
    eventName?: string;
    vipName?: string | null;
    vipTitle?: string | null;
  } | null>(null);

  const vipMemberName = activeEvent?.vip_user_id
    ? (beerCounts.find((b) => b.userId === activeEvent.vip_user_id)?.name ??
      null)
    : null;

  const handleSetShowRecap = (val: boolean) => {
    setShowRecap(val);
    if (!val) {
      setRecapSnapshot(null);
    }
  };

  const handleEndRound = () => {
    if (!activeEvent) return;
    Alert.alert(
      "End Round?",
      "This will close the current round for everyone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "End Round",
          style: "destructive",
          onPress: () => {
            setRecapSnapshot({
              eventName: activeEvent.name,
              vipName: vipMemberName,
              vipTitle: activeEvent.vip_title ?? null,
            });
            closeEvent();
          },
        },
      ],
    );
  };

  const eventActions = useEventActions(
    setCurrentUser,
    startEvent as any,
    refresh,
  );
  const { handleExportData } = useExportData();
  const { handleScan } = useScanHandler(
    currentUser,
    activeEvent,
    eventPermissions,
    eventActions.openNamePrompt,
    setScanning,
    refresh,
  );

  // Derive all metrics and labels via hook
  const {
    totalBill,
    startRoundPriceLabel,
    activeEventDurationLabel,
    bacStats,
    roundHasBeers,
  } = useHomeStats({
    activeEvent,
    currentUser,
    totalBeers,
    beerCounts,
  });

  const handleInvite = () => {
    // The offline placeholder round exists only on this device.
    if (activeEvent?.id === "local") {
      Alert.alert(
        "You're Offline",
        "This round only exists on your phone. Invites need a connection.",
      );
      return;
    }
    setShowInvite(true);
  };

  const {
    handleWhoPays,
    handleShareLeaderboard,
    handleShareBill,
    handleStartRound,
  } = useHomeActions({
    currentUser,
    activeEvent,
    eventPermissions,
    startEvent: startEvent as any,
    eventActions,
    beerCounts,
    selectRandomPayer,
    showAdminRequired,
    showNoActiveRound,
    showPassRequired,
  });

  if (loading && !refreshing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <HomeModals
        showRecap={showRecap}
        setShowRecap={handleSetShowRecap}
        scanning={scanning}
        setScanning={setScanning}
        handleScan={handleScan}
        eventActions={eventActions}
        activeEvent={activeEvent}
        currentUser={currentUser}
        showInvite={showInvite}
        setShowInvite={setShowInvite}
        showBroadcast={showBroadcast}
        setShowBroadcast={setShowBroadcast}
        showPolls={showPolls}
        setShowPolls={setShowPolls}
        showMoments={showMoments}
        setShowMoments={setShowMoments}
        canManageEvent={eventPermissions.canManageEvent}
        recapEventName={recapSnapshot?.eventName ?? activeEvent?.name}
        vipName={recapSnapshot ? recapSnapshot.vipName : vipMemberName}
        vipTitle={
          recapSnapshot ? recapSnapshot.vipTitle : activeEvent?.vip_title
        }
      />

      <ContentModerationSheet
        target={moderationTarget}
        reporterId={currentUser?.id}
        onClose={() => setModerationTarget(null)}
      />

      {/* iOS Style Translucent Header Background */}
      {Platform.OS === "ios" && (
        <BlurView
          intensity={80}
          tint="dark"
          style={
            {
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
            } as any
          }
        />
      )}

      <FlatList
        data={beerCounts}
        keyExtractor={(item) => item.userId}
        renderItem={({ item, index }) => (
          <Pressable
            testID={`leaderboard.member.${item.userId}`}
            onLongPress={
              item.userId !== currentUser?.id
                ? () =>
                    setModerationTarget({
                      userId: item.userId,
                      userName: item.name,
                    })
                : undefined
            }
            delayLongPress={350}
            accessibilityHint={
              item.userId !== currentUser?.id
                ? "Long press to report or block"
                : undefined
            }
            style={[
              styles.itemWrapper,
              currentUser?.id === item.userId && styles.currentUserHighlight,
            ]}
          >
            <ErrorBoundary name="leaderboard_item">
              <LeaderboardItem
                item={item}
                index={index}
                isLeader={item.userId === leaderInfo?.userId}
              />
            </ErrorBoundary>
          </Pressable>
        )}
        contentContainerStyle={styles.listContent as any}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary}
            progressViewOffset={Platform.OS === "ios" ? 0 : 50}
          />
        }
        ListHeaderComponent={
          <View>
            <ErrorBoundary name="home_header">
              <HomeHeader
                activeEvent={activeEvent}
                currentUser={currentUser}
                eventPermissions={eventPermissions}
                onStartRound={handleStartRound}
                onWhoPays={handleWhoPays}
                onShareBill={handleShareBill}
                onExport={() => activeEvent && handleExportData(activeEvent)}
                onScan={() => setScanning(true)}
                onEnd={handleEndRound}
                onInvite={handleInvite}
                onShareLeaderboard={handleShareLeaderboard}
                onBroadcast={() => setShowBroadcast(true)}
                onPolls={() => setShowPolls(true)}
                onMoments={() => setShowMoments(true)}
                startRoundPriceLabel={startRoundPriceLabel}
                activeEventDurationLabel={activeEventDurationLabel}
                gameStatsAvailable={gameStatsAvailable}
                leaderInfo={leaderInfo}
                leaderLead={leaderLead}
                totalBeers={totalBeers}
                totalBill={totalBill}
              />
            </ErrorBoundary>
            {!!activeEvent && (
              <ErrorBoundary name="vip_spotlight">
                <VipSpotlightCard
                  eventId={activeEvent.id}
                  currentUserId={currentUser?.id}
                  canManageEvent={eventPermissions.canManageEvent}
                  vipUserId={activeEvent.vip_user_id}
                  vipTitle={activeEvent.vip_title}
                  members={beerCounts.map((b) => ({
                    userId: b.userId,
                    name: b.name,
                  }))}
                  onVipUpdated={refresh}
                />
              </ErrorBoundary>
            )}
            {!!activeEvent && (
              <ErrorBoundary name="safe_ride">
                <SafeRideCard stats={bacStats} roundHasBeers={roundHasBeers} />
              </ErrorBoundary>
            )}
          </View>
        }
        ListEmptyComponent={<HomeEmptyState />}
        ListFooterComponent={<ResponsibleDrinkingNotice />}
      />
    </SafeAreaView>
  );
}
