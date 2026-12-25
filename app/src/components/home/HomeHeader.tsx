import React from "react";
import { ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { labels } from "@/ui/labels";
import type { Event, EventPermissions, User } from "@/services/supabase";
import type { UserBeerCount } from "@/hooks/useBeers";
import { homeScreenStyles as styles } from "@/styles/screens/homeScreenStyles";

type HomeHeaderProps = {
  activeEvent: Event | null;
  currentUser: User | null;
  eventPermissions: EventPermissions;
  onStartRound: () => void;
  onWhoPays: () => void;
  onShareBill?: () => void;
  onExport: () => void;
  onScan: () => void;
  onProst?: () => void;
  prostCooldownSeconds?: number;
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
  currentUser,
  eventPermissions,
  onStartRound,
  onWhoPays,
  onShareBill,
  onExport,
  onScan,
  onProst,
  prostCooldownSeconds = 0,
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
  return (
    <View style={styles.header}>
      {!activeEvent ? (
        <View style={styles.startEventBanner}>
          <Ionicons name="sparkles" size={24} color={colors.primary} />
          <Text style={styles.startEventText}>No active round</Text>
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
          {(currentUser?.free_event_credits ?? 1) > 0 && (
            <Text style={styles.trialText}>First round is always free!</Text>
          )}
        </View>
      ) : (
        <View style={styles.activeEventBanner}>
          <View style={styles.eventInfo}>
            <Text style={styles.activeEventName}>{activeEvent.name}</Text>
            <Text style={styles.activeEventTime}>
              {activeEventDurationLabel}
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
            {onProst && (
              <Button
                title={
                  prostCooldownSeconds > 0
                    ? `Prost! (${prostCooldownSeconds}s)`
                    : "Prost!"
                }
                testID={labels.home.prost.testID}
                accessibilityLabel={labels.home.prost.accessibilityLabel}
                onPress={onProst}
                disabled={prostCooldownSeconds > 0}
                icon="beer-outline"
                variant="ghost"
                style={styles.whoPaysButton}
              />
            )}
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
