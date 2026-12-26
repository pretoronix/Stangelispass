import React from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import Constants from "expo-constants";
import { colors, spacing, typography } from "@/lib/theme";
import type {
  Event,
  EventMembership,
  EventPermissions,
  EventRole,
  NotificationPrefs,
  User,
} from "@/services/supabase";
import type {
  useUserManagement,
  useNotificationPreferences,
  useCacheManagement,
  useAnimationPreferences,
  useEventManagement,
  useLifetimePasses,
  useEventPasses,
  useLiveBeerLogPreference,
} from "@/hooks/settings";
import {
  CurrentUserCard,
  AddUserSection,
  EventAdminSection,
  DrinkCountsSection,
  PremiumTierCard,
  PhysiologySection,
  SensorySection,
  CacheManagementSection,
  LiveBeerLogSection,
  NotificationsSection,
  LifetimePassSection,
  PromoCodeSection,
  UserSelectionGrid,
  AccountSection,
  LegalSection,
  ModerationSection,
  BlockedMembersSection,
} from "@/components/settings";
import { ResponsibleDrinkingNotice } from "@/components/features/ResponsibleDrinkingNotice";
import { isCustomCodeRedemptionEnabled } from "@/config/payments";

// Die Versionsnummer kommt aus app.json, damit Footer und Store-Version nicht
// auseinanderlaufen (der Footer zeigte fest verdrahtet v1.5.0 bei App-Version 1.0.0).
const APP_VERSION =
  (Constants as any)?.expoConfig?.version ||
  (Constants as any)?.manifest?.version ||
  "1.0.0";

type UserManagement = ReturnType<typeof useUserManagement>;
type NotificationPreferences = ReturnType<typeof useNotificationPreferences>;
type CacheManagement = ReturnType<typeof useCacheManagement>;
type AnimationPreferences = ReturnType<typeof useAnimationPreferences>;
type EventManagement = ReturnType<typeof useEventManagement>;
type LifetimePasses = ReturnType<typeof useLifetimePasses>;
type EventPasses = ReturnType<typeof useEventPasses>;
type LiveBeerLogPreference = ReturnType<typeof useLiveBeerLogPreference>;

interface SettingsSectionsProps {
  currentUser: User | null;
  isAdmin: boolean;
  currentEventRole: EventRole | null;
  eventPermissions: EventPermissions;
  activeEvent: Event | null;
  eventMembers: EventMembership[];
  users: User[];
  notificationPrefs: NotificationPrefs;
  userManagement: UserManagement;
  cacheManagement: CacheManagement;
  animationPreferences: AnimationPreferences;
  notificationPreferences: NotificationPreferences;
  liveBeerLogPreference: LiveBeerLogPreference;
  eventManagement: EventManagement;
  lifetimePasses: LifetimePasses;
  eventPasses: EventPasses;
  onManageUsers: () => void;
  onUpdateWeight: (weight: number) => Promise<void>;
  onUpdateGender: (gender: "male" | "female" | "neutral") => Promise<void>;
}

export function SettingsSections({
  currentUser,
  isAdmin,
  currentEventRole,
  eventPermissions,
  activeEvent,
  eventMembers,
  users,
  notificationPrefs,
  userManagement,
  cacheManagement,
  animationPreferences,
  notificationPreferences,
  liveBeerLogPreference,
  eventManagement,
  lifetimePasses,
  eventPasses,
  onManageUsers,
  onUpdateWeight,
  onUpdateGender,
}: SettingsSectionsProps) {
  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Text style={styles.largeTitle}>Settings</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Active Profiles</Text>
        <CurrentUserCard
          currentUser={currentUser}
          isAdmin={isAdmin}
          currentEventRole={currentEventRole}
          onSwitch={userManagement.handleLogout}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Rounds & Management</Text>
        <AddUserSection
          newUserName={userManagement.newUserName}
          setNewUserName={userManagement.setNewUserName}
          loading={userManagement.loading}
          onAddUser={userManagement.handleAddUser}
          onStartEvent={() => eventManagement.setShowEventModal(true)}
          onResetEvent={eventManagement.handleResetEventData}
          isAdmin={isAdmin}
          hasCurrentUser={!!currentUser}
        />
      </View>

      {isAdmin && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Admin Tools</Text>
          <ModerationSection />
        </View>
      )}

      {activeEvent && eventPermissions.canManageMembers && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Event Administration</Text>
          <EventAdminSection
            eventName={activeEvent.name}
            eventMembers={eventMembers}
            availableUsers={eventManagement.availableUsersForEvent}
            onRoleChange={eventManagement.handleEventRoleChange}
            onRemoveMember={eventManagement.handleRemoveEventMember}
            onAddMember={eventManagement.handleAddEventMember}
          />
        </View>
      )}

      {/* "local" stands in for the round while the server cannot be reached. */}
      {activeEvent && activeEvent.id !== "local" && currentUser && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Fix Drink Counts</Text>
          <DrinkCountsSection
            eventId={activeEvent.id}
            drinkMode={activeEvent.drink_mode}
            currentUserId={currentUser.id}
            canManageLogs={eventPermissions.canManageLogs}
          />
        </View>
      )}

      <View style={styles.section}>
        <PremiumTierCard
          subscriptionTier={currentUser?.subscription_tier}
          lifetimePass={currentUser?.lifetime_pass}
          freeCredits={currentUser?.free_event_credits || 0}
          dayCredits={currentUser?.paid_event_credits_day || 0}
          weekendCredits={currentUser?.paid_event_credits_weekend || 0}
          purchasesEnabled={eventPasses.purchasesAvailable}
          eventPassPrice={eventPasses.eventPassPrice}
          lifetimePrice={eventPasses.lifetimePrice}
          productsLoading={eventPasses.productsLoading}
          purchasing={eventPasses.purchasing}
          restoring={eventPasses.restoring}
          onBuyEventPass={eventPasses.handleBuyEventPass}
          onBuyLifetime={eventPasses.handleBuyLifetime}
          onRestorePurchases={eventPasses.handleRestorePurchases}
          onRetryProducts={eventPasses.retryProducts}
        />
      </View>

      {isCustomCodeRedemptionEnabled() && (
        <>
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Lifetime Pass</Text>
            <LifetimePassSection
              isAdmin={isAdmin}
              currentUser={currentUser}
              users={users}
              codes={lifetimePasses.codes}
              loading={lifetimePasses.loading}
              generating={lifetimePasses.generating}
              redeeming={lifetimePasses.redeeming}
              redeemCode={lifetimePasses.redeemCode}
              setRedeemCode={lifetimePasses.setRedeemCode}
              onGenerateCode={lifetimePasses.handleGenerateCode}
              onRedeemCode={lifetimePasses.handleRedeemCode}
              onRefresh={lifetimePasses.refreshCodes}
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Promo Codes</Text>
            <PromoCodeSection
              isAdmin={isAdmin}
              currentUser={currentUser}
              codes={eventPasses.promoCodes}
              loading={eventPasses.loadingCodes}
              generating={eventPasses.generating}
              redeeming={eventPasses.redeeming}
              redeemCode={eventPasses.redeemCode}
              setRedeemCode={eventPasses.setRedeemCode}
              onGenerateCode={eventPasses.handleGeneratePromoCode}
              onRedeemCode={eventPasses.handleRedeemPromoCode}
              onRefresh={eventPasses.refreshPromoCodes}
            />
          </View>
        </>
      )}

      {currentUser && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>
            Physiology (Alcohol Estimate)
          </Text>
          <PhysiologySection
            currentUser={currentUser}
            onUpdateWeight={onUpdateWeight}
            onUpdateGender={onUpdateGender}
          />
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Sensory Experience</Text>
        <SensorySection
          isAudioEnabled={animationPreferences.audioEnabled}
          onToggleAudio={animationPreferences.toggleAudioMuted}
          pourAnimationEnabled={animationPreferences.pourAnimationEnabled}
          onTogglePourAnimation={animationPreferences.togglePourAnimation}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Cache & Storage</Text>
        <CacheManagementSection
          cacheStats={cacheManagement.cacheStats}
          onClearCache={cacheManagement.handleClearCache}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Live Updates</Text>
        <LiveBeerLogSection
          enabled={liveBeerLogPreference.enabled}
          onToggle={liveBeerLogPreference.toggle}
        />
      </View>

      {currentUser && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Notifications</Text>
          <NotificationsSection
            notificationPrefs={notificationPrefs}
            onToggleAdminBroadcasts={
              notificationPreferences.toggleAdminBroadcasts
            }
            onToggleNewRound={notificationPreferences.toggleNewRound}
          />
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Switch Member</Text>
        <UserSelectionGrid
          users={users}
          currentUserId={currentUser?.id}
          onSelectUser={userManagement.handleSelectUser}
          onManageUsers={onManageUsers}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Blocked Members</Text>
        <BlockedMembersSection />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Account</Text>
        <AccountSection
          userName={currentUser?.name}
          deleting={userManagement.deletingAccount}
          onDeleteAccount={userManagement.handleDeleteAccount}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Legal</Text>
        <LegalSection />
      </View>

      <View style={styles.section}>
        <ResponsibleDrinkingNotice />
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Stängelispass v{APP_VERSION}</Text>
        <Text style={styles.footerSubtext}>Crafted for Beer Lovers 🍻</Text>
      </View>

      <View style={{ height: spacing.xxl }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  subCard: {
    marginTop: spacing.sm,
  },
  scrollContent: {
    paddingTop: spacing.sm,
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
  },
  largeTitle: {
    ...typography.largeTitle,
  },
  section: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  sectionLabel: {
    ...typography.small,
    color: colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  footer: {
    alignItems: "center",
    marginTop: spacing.xxl,
    padding: spacing.xl,
  },
  footerText: {
    ...typography.small,
    color: colors.textMuted,
  },
  footerSubtext: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 4,
  },
});
