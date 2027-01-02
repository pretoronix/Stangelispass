import React from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { RoundLoadError } from "@/components/home/RoundLoadError";
import { labels } from "@/ui/labels";
import {
  getDrinkMode,
  getEventAccent,
  getEventTemplate,
  getEventToastConfig,
} from "@/utils/eventPresets";
import { getRoundPassStatus } from "@/utils/startRound";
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
  onProst?: () => void;
  prostCooldownSeconds?: number;
  onEnd: () => void;
  /** Only given when the round can be extended. */
  onExtend?: () => void;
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
  /** Set when the drinks could not be loaded and there are none to show. */
  onRetryLoad?: () => void;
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
  onProst,
  prostCooldownSeconds = 0,
  onEnd,
  onExtend,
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
  onRetryLoad,
}: HomeHeaderProps) {
  const eventTemplate = getEventTemplate(activeEvent?.event_template);
  const drinkMode = getDrinkMode(activeEvent?.drink_mode);
  const toastConfig = getEventToastConfig(
    activeEvent?.event_template,
    activeEvent?.drink_mode,
  );
  const eventAccent = getEventAccent(
    activeEvent?.accent_theme,
    activeEvent?.event_template,
  );
  const showTemplateBadge = !!activeEvent && eventTemplate.id !== "classic";
  const passStatus = getRoundPassStatus(currentUser);
  const bannerHint =
    passStatus.kind === "new_user" || passStatus.kind === "free"
      ? "First round is always free!"
      : passStatus.kind === "lifetime"
        ? "Lifetime Pass active"
        : passStatus.kind === "paid"
          ? passStatus.count === 1
            ? "1 event pass ready"
            : `${passStatus.count} event passes ready`
          : passStatus.kind === "needs_pass" && startRoundPriceLabel
            ? `Requires 1 event pass (${startRoundPriceLabel})`
            : null;
  const passHint = bannerHint && (
    <Text style={styles.trialText}>{bannerHint}</Text>
  );
  const startRoundButton = (
    <Button
      title="Start a Round"
      testID={labels.home.startRound.testID}
      accessibilityLabel={labels.home.startRound.accessibilityLabel}
      onPress={onStartRound}
      style={styles.startButton}
    />
  );
  const roundExpired = isRoundExpired(activeEvent);
  // Nobody can add beers any more and only the organizer can end the round, so
  // the other members would be stuck with it.
  const stuckInExpiredRound = roundExpired && !eventPermissions.canCloseEvent;
  const statusLabel = stuckInExpiredRound
    ? "The time of this round is over. You can start your own."
    : roundExpired && onExtend
      ? "The time of this round is over. You can extend it or end it."
      : activeEventDurationLabel;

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
            Start your own round, or scan the QR code of a friend to join
            theirs.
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
          {passHint}
        </View>
      ) : (
        <View
          style={[
            styles.activeEventBanner,
            { backgroundColor: `${eventAccent.primary}15` },
          ]}
        >
          <View style={styles.eventInfo}>
            <Text
              style={[styles.activeEventName, { color: eventAccent.primary }]}
            >
              {activeEvent.name}
            </Text>
            <View style={localStyles.eventMetaRow}>
              <Text
                style={[styles.activeEventTime, { color: eventAccent.primary }]}
              >
                {statusLabel}
              </Text>
              {showTemplateBadge && (
                <View
                  testID="event.template_badge"
                  style={[
                    localStyles.templateBadge,
                    {
                      backgroundColor: `${eventAccent.primary}22`,
                      borderColor: `${eventAccent.primary}55`,
                    },
                  ]}
                >
                  <Text
                    style={[
                      localStyles.templateBadgeText,
                      { color: eventAccent.primary },
                    ]}
                  >
                    {`${eventTemplate.emoji} ${eventTemplate.shortLabel} · ${drinkMode.emoji} ${drinkMode.shortLabel}`}
                  </Text>
                </View>
              )}
            </View>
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
              style={[
                styles.scanButton,
                { backgroundColor: eventAccent.primary },
              ]}
            />
            {onProst && (
              <Button
                title={
                  prostCooldownSeconds > 0
                    ? `${toastConfig.buttonLabel} (${prostCooldownSeconds}s)`
                    : toastConfig.buttonLabel
                }
                testID={labels.home.prost.testID}
                accessibilityLabel={labels.home.prost.accessibilityLabel}
                onPress={onProst}
                disabled={prostCooldownSeconds > 0}
                icon={toastConfig.icon}
                variant="ghost"
                tint={eventAccent.primary}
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
              tint={eventAccent.primary}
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
                tint={eventAccent.primary}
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
              tint={eventAccent.primary}
              style={styles.exportButton}
            />
            {onExtend && !roundExpired && (
              <Button
                title="Extend"
                testID={labels.home.extendRound.testID}
                accessibilityLabel={labels.home.extendRound.accessibilityLabel}
                onPress={onExtend}
                icon="time-outline"
                variant="ghost"
                tint={eventAccent.primary}
                style={styles.exportButton}
              />
            )}
            <Button
              title="End"
              testID={labels.home.endRound.testID}
              accessibilityLabel={labels.home.endRound.accessibilityLabel}
              onPress={onEnd}
              variant="ghost"
              tint={eventAccent.primary}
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
                tint={eventAccent.primary}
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
                tint={eventAccent.primary}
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
                tint={eventAccent.primary}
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
                tint={eventAccent.primary}
                style={styles.broadcastButton}
              />
            )}
          </ScrollView>
          {onExtend && roundExpired && (
            <Button
              title="Extend to 3 Days"
              testID={labels.home.extendRound.testID}
              accessibilityLabel={labels.home.extendRound.accessibilityLabel}
              onPress={onExtend}
              icon="time-outline"
              style={[
                styles.startButton,
                { backgroundColor: eventAccent.primary },
              ]}
            />
          )}
          {stuckInExpiredRound && (
            <>
              {startRoundButton}
              {passHint}
            </>
          )}
        </View>
      )}

      {gameStatsAvailable && leaderInfo && (
        <View style={styles.gameSummaryRow}>
          <View style={styles.gameChip}>
            <Ionicons name="trophy" size={14} color={eventAccent.primary} />
            <Text style={styles.gameChipText}>
              {`Leader: ${leaderInfo.name}${leaderLead > 0 ? ` (+${leaderLead} pts)` : ""}`}
            </Text>
          </View>
        </View>
      )}

      {onRetryLoad ? (
        <RoundLoadError
          drinkMode={activeEvent?.drink_mode}
          onRetry={onRetryLoad}
        />
      ) : (
        <View style={styles.statsContainer}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>{drinkMode.totalLabel}</Text>
            <Text style={[styles.statValue, { color: eventAccent.primary }]}>
              {totalBeers}
            </Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Total Bill</Text>
            <Text
              style={styles.statValue}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {totalBill.toFixed(2)} CHF
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const localStyles = StyleSheet.create({
  eventMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: 2,
  },
  templateBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  templateBadgeText: {
    ...typography.small,
    fontWeight: "600",
  },
});
