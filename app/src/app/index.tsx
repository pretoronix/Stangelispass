import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Platform,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, type EventThemeId } from "@/lib/theme";
import {
  getEventAccent,
  type DrinkMode,
  type EventTemplateId,
} from "@/utils/eventPresets";
import { useHomeEventData } from "@/hooks/home/useHomeEventData";
import { useApp } from "@/providers/AppProvider";
import { useProst } from "@/providers/ProstProvider";
import { HomeModals } from "@/components/home/HomeModals";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

// Extracted hooks
import { useHomeActions } from "@/hooks/home/useHomeActions";
import { useScanHandler } from "@/hooks/home/useScanHandler";
import { useEventActions } from "@/hooks/home/useEventActions";
import { useExtendRound } from "@/hooks/home/useExtendRound";
import { useInviteLink } from "@/hooks/home/useInviteLink";
import { useExportData } from "@/hooks/home/useExportData";
import { useHomeStats } from "@/hooks/home/useHomeStats";
import { usePassPaywall } from "@/hooks/home/usePassPaywall";
import { useIapPurchases } from "@/hooks/iap/useIapPurchases";
import type { IapProductKey } from "@/services/iap";
import { reportError } from "@/utils/logger";

// Extracted components
import { HomeHeader } from "@/components/home/HomeHeader";

// Extracted utilities
import { selectRandomPayer } from "@/utils/home/homeHelpers";

// Extracted styles
import { homeScreenStyles as styles } from "@/styles/screens/homeScreenStyles";

// Safety & spotlight features
import { SafeRideCard } from "@/components/features/SafeRideCard";
import { MeetingPointCard } from "@/components/features/MeetingPointCard";
import { ResponsibleDrinkingNotice } from "@/components/features/ResponsibleDrinkingNotice";
import { VipSpotlightCard } from "@/components/features/vip/VipSpotlightCard";

const showNoActiveRound = (message: string) => {
  Alert.alert("No Active Round", message);
};

export default function HomeScreen() {
  const {
    currentUser,
    setCurrentUser,
    activeEvent,
    activeEventLoading,
    startEvent,
    closeEvent,
    showRecap,
    setShowRecap,
    eventPermissions,
    eventMembers = [],
    refreshEventMembers,
    refreshUsers,
    refreshMemberships,
    loading: appLoading,
  } = useApp();
  const { isProstAvailable, cooldownSeconds, sendProst } = useProst();
  const showPassRequired = usePassPaywall({ currentUser, refreshUsers });
  const iap = useIapPurchases({ currentUser, refreshUsers });

  // Business logic & data hooks
  const {
    beerCounts,
    totalBeers,
    leaderInfo,
    leaderLead,
    gameStatsAvailable,
    loading,
    isError,
    refreshing,
    refresh,
    pullToRefresh,
  } = useHomeEventData(activeEvent?.id);

  // A scan or an invitation can put the profile into another round, and its
  // settings (VIP, meeting point) are part of the round itself.
  const refreshRound = useCallback(async () => {
    refresh();
    await refreshMemberships();
  }, [refresh, refreshMemberships]);

  const [pullCount, setPullCount] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [showPolls, setShowPolls] = useState(false);
  const [showMoments, setShowMoments] = useState(false);
  const [showRoundBill, setShowRoundBill] = useState(false);

  // "local" stands in while the server cannot be reached; the round is the same.
  const [roundId, setRoundId] = useState(activeEvent?.id);
  if (activeEvent?.id !== "local" && activeEvent?.id !== roundId) {
    setRoundId(activeEvent?.id);
  }

  // They belong to one round and must not open again for the next one.
  useEffect(() => {
    setShowInvite(false);
    setShowBroadcast(false);
    setShowPolls(false);
    setShowMoments(false);
    setShowRoundBill(false);
  }, [roundId]);

  const [recapSnapshot, setRecapSnapshot] = useState<{
    eventName?: string;
    vipName?: string | null;
    vipTitle?: string | null;
    eventTemplate?: EventTemplateId | null;
    drinkMode?: DrinkMode | null;
    accentTheme?: EventThemeId | null;
  } | null>(null);

  const eventAccent = getEventAccent(
    activeEvent?.accent_theme,
    activeEvent?.event_template,
  );
  const recapEventTemplate = recapSnapshot
    ? recapSnapshot.eventTemplate
    : activeEvent?.event_template;
  const recapDrinkMode = recapSnapshot
    ? recapSnapshot.drinkMode
    : activeEvent?.drink_mode;
  const recapAccentColor = recapSnapshot
    ? getEventAccent(recapSnapshot.accentTheme, recapSnapshot.eventTemplate)
        .primary
    : eventAccent.primary;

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
          onPress: async () => {
            setRecapSnapshot({
              eventName: activeEvent.name,
              vipName: vipMemberName,
              vipTitle: activeEvent.vip_title ?? null,
              eventTemplate: activeEvent.event_template ?? null,
              drinkMode: activeEvent.drink_mode ?? null,
              accentTheme: activeEvent.accent_theme ?? null,
            });
            try {
              await closeEvent();
            } catch {
              setRecapSnapshot(null);
              Alert.alert(
                "Error",
                "Could not end the round. Please try again.",
              );
            }
          },
        },
      ],
    );
  };

  const eventActions = useEventActions(
    setCurrentUser,
    startEvent as any,
    refreshRound,
    () => undefined,
  );

  const handleBuyPassAndStart = async (product: IapProductKey) => {
    if (
      typeof eventActions.validateStartInputs === "function" &&
      !eventActions.validateStartInputs()
    ) {
      return;
    }
    try {
      const outcome = await iap.buy(product, { silentSuccess: true });
      if (outcome?.status === "success") {
        eventActions.setPassRequiredInPrompt?.(false);
        await eventActions.submitNamePrompt();
      }
    } catch (e) {
      reportError(e instanceof Error ? e : new Error(String(e)), {
        scope: "home_screen",
        action: "buy_pass_and_start",
      });
      Alert.alert(
        "Purchase Failed",
        "Could not complete the purchase. Please try again later.",
      );
    }
  };

  const handleOpenPromoSettings = () => {
    eventActions.setShowStartRoundPrompt(false);
    require("expo-router").router.push("/settings");
  };

  const startRoundPurchase = {
    purchasesAvailable: iap.available,
    eventPassPrice: iap.products.eventPass1?.displayPrice ?? null,
    lifetimePrice: iap.products.lifetime?.displayPrice ?? null,
    productsLoading: iap.productsLoading,
    purchasing: iap.purchasing,
    restoring: iap.restoring,
    onBuyEventPassAndStart: () => {
      void handleBuyPassAndStart("eventPass1");
    },
    onBuyLifetimeAndStart: () => {
      void handleBuyPassAndStart("lifetime");
    },
    onRestorePurchases: () => {
      void iap.restore();
    },
    onRetryProducts: iap.retryProducts,
    onOpenPromoSettings: handleOpenPromoSettings,
  };
  const { handleExportData } = useExportData();
  const { handleScan } = useScanHandler(
    currentUser,
    activeEvent,
    eventPermissions,
    eventActions.openNamePrompt,
    setScanning,
    refreshRound,
  );
  useInviteLink({
    ready: !appLoading && !activeEventLoading,
    currentUser,
    activeEvent,
    onJoin: handleScan,
  });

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

  const handleExtendRound = useExtendRound({
    activeEvent,
    canCloseEvent: eventPermissions.canCloseEvent,
    onExtended: refreshRound,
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

  const safeHomeMembers =
    eventMembers.length > 0
      ? eventMembers.map((member) => ({
          userId: member.user_id,
          name:
            member.user?.name ||
            beerCounts.find((b) => b.userId === member.user_id)?.name ||
            "Member",
          safeHomeAt: member.safe_home_at ?? null,
        }))
      : beerCounts.map((b) => ({
          userId: b.userId,
          name: b.name,
          safeHomeAt: null,
        }));

  const handleOpenRoundBill = () => {
    if (!activeEvent) {
      showNoActiveRound("Start a round before sharing the bill.");
      return;
    }
    setShowRoundBill(true);
  };

  const { handleWhoPays, handleStartRound } = useHomeActions({
    currentUser,
    activeEvent,
    startEvent: startEvent as any,
    eventActions,
    beerCounts,
    selectRandomPayer,
    showNoActiveRound,
    showPassRequired,
  });

  if (loading && !refreshing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={eventAccent.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView
      edges={["top"]}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <HomeModals
        showRecap={showRecap}
        setShowRecap={handleSetShowRecap}
        scanning={scanning}
        setScanning={setScanning}
        handleScan={handleScan}
        eventActions={eventActions}
        activeEvent={activeEvent}
        currentUser={currentUser}
        startRoundPurchase={startRoundPurchase}
        showInvite={showInvite}
        setShowInvite={setShowInvite}
        showBroadcast={showBroadcast}
        setShowBroadcast={setShowBroadcast}
        showPolls={showPolls}
        setShowPolls={setShowPolls}
        showMoments={showMoments}
        setShowMoments={setShowMoments}
        showRoundBill={showRoundBill}
        setShowRoundBill={setShowRoundBill}
        billCounts={beerCounts}
        canManageEvent={eventPermissions.canManageEvent}
        recapEventName={recapSnapshot?.eventName ?? activeEvent?.name}
        recapEventTemplate={recapEventTemplate}
        recapDrinkMode={recapDrinkMode}
        recapAccentColor={recapAccentColor}
        accentColor={eventAccent.primary}
        vipName={recapSnapshot ? recapSnapshot.vipName : vipMemberName}
        vipTitle={
          recapSnapshot ? recapSnapshot.vipTitle : activeEvent?.vip_title
        }
      />

      <ScrollView
        testID="home.scroll"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent as any}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setPullCount((count) => count + 1);
              pullToRefresh(refreshMemberships());
            }}
            tintColor={eventAccent.primary}
            progressViewOffset={Platform.OS === "ios" ? 0 : 50}
          />
        }
      >
        <ErrorBoundary name="home_header">
          <HomeHeader
            activeEvent={activeEvent}
            activeEventLoading={activeEventLoading}
            currentUser={currentUser}
            eventPermissions={eventPermissions}
            onStartRound={handleStartRound}
            onWhoPays={handleWhoPays}
            onShareBill={handleOpenRoundBill}
            onExport={() => activeEvent && handleExportData(activeEvent)}
            onScan={() => setScanning(true)}
            onProst={isProstAvailable ? sendProst : undefined}
            prostCooldownSeconds={cooldownSeconds}
            onEnd={handleEndRound}
            onExtend={handleExtendRound}
            onInvite={handleInvite}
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
            onRetryLoad={
              activeEvent && isError && beerCounts.length === 0
                ? refresh
                : undefined
            }
          />
        </ErrorBoundary>
        {!!activeEvent && (
          <ErrorBoundary name="vip_spotlight">
            <VipSpotlightCard
              // The quotes and drafts of another round must not remain.
              key={roundId}
              eventId={activeEvent.id}
              currentUserId={currentUser?.id}
              canManageEvent={eventPermissions.canManageEvent}
              vipUserId={activeEvent.vip_user_id}
              vipTitle={activeEvent.vip_title}
              eventTemplate={activeEvent.event_template}
              accentColor={eventAccent.primary}
              members={beerCounts.map((b) => ({
                userId: b.userId,
                name: b.name,
              }))}
              refreshKey={pullCount}
              onVipUpdated={refreshRound}
            />
          </ErrorBoundary>
        )}
        {!!activeEvent && (
          <ErrorBoundary name="meeting_point">
            <MeetingPointCard
              eventId={activeEvent.id}
              currentUserId={currentUser?.id}
              canManageEvent={eventPermissions.canManageEvent}
              meetingPoint={activeEvent.meeting_point}
              meetingPointNote={activeEvent.meeting_point_note}
              meetingPointUpdatedAt={activeEvent.meeting_point_updated_at}
              accentColor={eventAccent.primary}
              onMeetingPointUpdated={refreshRound}
            />
          </ErrorBoundary>
        )}
        {!!activeEvent && (
          <ErrorBoundary name="safe_ride">
            <SafeRideCard
              stats={bacStats}
              roundHasBeers={roundHasBeers}
              eventId={activeEvent.id}
              currentUserId={currentUser?.id}
              members={safeHomeMembers}
              onSafeHomeUpdated={refreshEventMembers}
              accentColor={eventAccent.primary}
            />
          </ErrorBoundary>
        )}
        <ResponsibleDrinkingNotice />
      </ScrollView>
    </SafeAreaView>
  );
}
