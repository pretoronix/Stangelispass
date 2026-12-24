import React from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { labels } from "@/ui/labels";
import { isRoundExpired } from "@/utils/roundExpiry";
import type { Event, EventPermissions, User } from "@/services/supabase";
import type { UserBeerCount } from "@/hooks/useBeers";
import { homeScreenStyles as styles } from "@/styles/screens/homeScreenStyles";

type HomeHeaderProps = {
  activeEvent: Event | null;
  /** The round is still being looked up. */
  activeEventLoading?: boolean;
  currentUser: User | null;
  eventPermissions: EventPermissions;
  onStartRound: () => void;
  onWhoPays: () => void;
  onShareBill?: () => void;
  onExport: () => void;
  onScan: () => void;
  onEnd: () => void;
  onInvite: () => void;
  onBroadcast: () => void;
  onPolls?: () => void;
  onMoments?: () => void;
  /** Localized StoreKit price of one pass, or null (no price shown). */
  startRoundPriceLabel: string | null;
  activeEventDurationLabel: string;
  gameStatsAvailable: boolean;
  leaderInfo: UserBeerCount | null;
  leaderLead: number;
  totalBeers: number;
  totalBill: number;
};

export function HomeHeader({
  activeEvent,
  activeEventLoading,
  currentUser,
  eventPermissions,
  onStartRound,
  onWhoPays,
  onShareBill,
  onExport,
  onScan,
  onEnd,
  onInvite,
  onBroadcast,
  onPolls,
  onMoments,
  startRoundPriceLabel,
  activeEventDurationLabel,
  gameStatsAvailable,
  leaderInfo,
  leaderLead,
  totalBeers,
  totalBill,
}: HomeHeaderProps) {
  const startRoundButton = (
    <Button
      title={
        startRoundPriceLabel
          ? `Start a Round (${startRoundPriceLabel})`
          : "Start a Round"
      }
      testID={labels.home.startRound.testID}
      accessibilityLabel={labels.home.startRound.accessibilityLabel}
      onPress={onStartRound}
      style={styles.startButton}
    />
  );
  // Nobody can add beers any more and only the organizer can end the round, so
  // the other members would be stuck with it.
  const stuckInExpiredRound =
    isRoundExpired(activeEvent) && !eventPermissions.canCloseEvent;

  return (
    <View style={styles.header}>
      {!activeEvent && activeEventLoading ? (
        <View style={styles.startEventBanner}>
          <ActivityIndicator
            testID="home.round_loading"
            accessibilityLabel="Loading your round"
            color={colors.primary}
          />
        </View>
      ) : !activeEvent ? (
        <View style={styles.startEventBanner}>
          <Ionicons name="sparkles" size={24} color={colors.primary} />
          <Text style={styles.startEventText}>No active round</Text>
          <Text style={styles.startEventHint}>
            Start your own round, or scan the QR code of a friend to join theirs.
          </Text>
          {startRoundButton}
          <Button
            title="Scan QR to Join"
            testID={labels.home.joinRound.testID}
            accessibilityLabel={labels.home.joinRound.accessibilityLabel}
            onPress={onScan}
            icon="qr-code"
            variant="secondary"
            style={styles.joinButton}
          />
          {(currentUser?.free_event_credits ?? 1) > 0 && (
            <Text style={styles.trialText}>First round is always free!</Text>
          )}
        </View>
      ) : (
        <View style={styles.activeEventBanner}>
          <View style={styles.eventInfo}>
            <Text style={styles.activeEventName}>{activeEvent.name}</Text>
            <Text style={styles.activeEventTime}>
              {stuckInExpiredRound
                ? "The time of this round is over. You can start your own."
                : activeEventDurationLabel}
            </Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.bannerActionsRow}
            contentContainerStyle={styles.bannerActions}
          >
            <Button
              title="Scan"
              testID={labels.home.scan.testID}
              accessibilityLabel={labels.home.scan.accessibilityLabel}
              onPress={onScan}
              icon="qr-code"
              style={styles.scanButton}
            />
            <Button
              title="Who Pays?"
              testID={labels.home.whoPays.testID}
              accessibilityLabel={labels.home.whoPays.accessibilityLabel}
              onPress={onWhoPays}
              icon="cash-outline"
              variant="ghost"
              style={styles.whoPaysButton}
            />
            {onShareBill && (
              <Button
                title="Share Bill"
                testID={labels.home.shareBill.testID}
                accessibilityLabel={labels.home.shareBill.accessibilityLabel}
                onPress={onShareBill}
                icon="receipt-outline"
                variant="ghost"
                style={styles.exportButton}
              />
            )}
            <Button
              title="Export"
              testID={labels.home.export.testID}
              accessibilityLabel={labels.home.export.accessibilityLabel}
              onPress={onExport}
              icon="download-outline"
              variant="ghost"
              style={styles.exportButton}
            />
            <Button
              title="End"
              testID={labels.home.endRound.testID}
              accessibilityLabel={labels.home.endRound.accessibilityLabel}
              onPress={onEnd}
              variant="ghost"
              disabled={!eventPermissions.canCloseEvent}
              style={styles.endButton}
            />
            {eventPermissions.canInvite && (
              <Button
                title="Invite"
                testID={labels.home.invite.testID}
                accessibilityLabel={labels.home.invite.accessibilityLabel}
                onPress={onInvite}
                icon="person-add-outline"
                variant="ghost"
                style={styles.inviteButton}
              />
            )}
            {onPolls && currentUser && (
              <Button
                title="Polls"
                testID="home.polls"
                accessibilityLabel="Open group polls"
                onPress={onPolls}
                icon="stats-chart-outline"
                variant="ghost"
                style={styles.broadcastButton}
              />
            )}
            {onMoments && currentUser && (
              <Button
                title="Moments"
                testID="home.moments"
                accessibilityLabel="Open event photo moments"
                onPress={onMoments}
                icon="camera-outline"
                variant="ghost"
                style={styles.broadcastButton}
              />
            )}
            {eventPermissions.canManageEvent && currentUser && (
              <Button
                title="Notify All"
                testID="home.notify_all"
                accessibilityLabel="Broadcast notification to all members"
                onPress={onBroadcast}
                icon="megaphone-outline"
                variant="ghost"
                style={styles.broadcastButton}
              />
            )}
          </ScrollView>
          {stuckInExpiredRound && startRoundButton}
        </View>
      )}

      {gameStatsAvailable && leaderInfo && (
        <View style={styles.gameSummaryRow}>
          <View style={styles.gameChip}>
            <Ionicons name="trophy" size={14} color={colors.primary} />
            <Text style={styles.gameChipText}>
              Leader: {leaderInfo.name} (+{leaderLead} pts)
            </Text>
          </View>
        </View>
      )}

      <View style={styles.statsContainer}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Stängeli Total</Text>
          <Text style={styles.statValue}>{totalBeers}</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Total Bill</Text>
          <Text style={styles.statValue}>{totalBill.toFixed(2)} CHF</Text>
        </View>
      </View>
    </View>
  );
}
