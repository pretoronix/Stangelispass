import React from "react";
import { Alert } from "react-native";
import { colors } from "@/lib/theme";
import { normalizeNotificationPrefs } from "@/services/supabase";
import { useApp } from "@/providers/AppProvider";
import { SafeAreaView } from "react-native-safe-area-context";
import { reportError } from "@/utils/logger";
import {
  useUserManagement,
  useNotificationPreferences,
  useCacheManagement,
  useAnimationPreferences,
  useEventManagement,
  useEventPasses,
  useLifetimePasses,
  useLiveBeerLogPreference,
} from "@/hooks/settings";
import { StartEventModal } from "@/components/settings";
import { SettingsSections } from "@/screens/settings/SettingsSections";
import { getRoundPassStatus } from "@/utils/startRound";

export default function SettingsScreen() {
  const {
    currentUser,
    setCurrentUser,
    users,
    refreshUsers,
    isAdmin,
    startEvent,
    activeEvent,
    currentEventRole,
    eventPermissions,
    eventMembers,
    refreshEventMembers,
  } = useApp();

  const notificationPrefs = normalizeNotificationPrefs(
    currentUser?.notification_prefs,
  );

  const userManagement = useUserManagement({
    currentUser,
    setCurrentUser,
    refreshUsers,
  });
  const cacheManagement = useCacheManagement();
  const animationPreferences = useAnimationPreferences();
  const notificationPreferences = useNotificationPreferences({
    currentUser,
    setCurrentUser,
    notificationPrefs,
  });
  const liveBeerLogPreference = useLiveBeerLogPreference();
  const eventManagement = useEventManagement({
    currentUser,
    isAdmin,
    startEvent,
    activeEvent,
    eventPermissions,
    eventMembers,
    refreshEventMembers,
    users,
  });
  const eventPasses = useEventPasses({
    currentUser,
    setCurrentUser,
    refreshUsers,
  });
  const lifetimePasses = useLifetimePasses({
    currentUser,
    setCurrentUser,
    refreshUsers,
  });

  const handleManageUsers = React.useCallback(() => {
    const ownedNote = currentUser
      ? `Signed in as "${currentUser.name}".`
      : "No profile currently selected.";
    Alert.alert(
      "Manage Users",
      `${users.length} ${users.length === 1 ? "profile" : "profiles"} available.\n\n${ownedNote}\n\nEach profile is owned by the device that claimed it. Tap a profile below to switch, use Add Member to create a new profile, or use Delete Account to permanently remove the active profile.`,
    );
  }, [currentUser, users.length]);

  const handleUpdateWeight = async (weight: number) => {
    try {
      await userManagement.handleUpdateUserField({ weight_kg: weight });
    } catch (e) {
      reportError(new Error("Failed to update weight"), {
        scope: "settings",
        action: "update_weight",
        metadata: { cause: e instanceof Error ? e.message : String(e) },
      });
      Alert.alert("Error", "Failed to save weight. Please try again.");
    }
  };

  const handleUpdateGender = async (gender: "male" | "female" | "neutral") => {
    try {
      await userManagement.handleUpdateUserField({ gender });
    } catch (e) {
      reportError(new Error("Failed to update gender"), {
        scope: "settings",
        action: "update_gender",
        metadata: { cause: e instanceof Error ? e.message : String(e) },
      });
      Alert.alert("Error", "Failed to save gender. Please try again.");
    }
  };

  const handleBuyAndStartEvent = async (kind: "eventPass1" | "lifetime") => {
    if (
      typeof eventManagement.validateStartEventInputs === "function" &&
      !eventManagement.validateStartEventInputs()
    ) {
      return;
    }
    try {
      const outcome =
        kind === "eventPass1"
          ? await eventPasses.handleBuyEventPass({ silentSuccess: true })
          : await eventPasses.handleBuyLifetime({ silentSuccess: true });
      if (outcome?.status === "success") {
        eventManagement.setPassRequired?.(false);
        await eventManagement.handleStartEvent();
      }
    } catch (e) {
      reportError(e instanceof Error ? e : new Error(String(e)), {
        scope: "settings",
        action: "buy_pass_and_start",
      });
      Alert.alert(
        "Purchase Failed",
        "Could not complete the purchase. Please try again later.",
      );
    }
  };

  const startEventPassStatus = eventManagement.passRequired
    ? ({ kind: "needs_pass" } as const)
    : getRoundPassStatus(currentUser);

  const startEventPurchase = {
    purchasesAvailable: !!eventPasses.purchasesAvailable,
    eventPassPrice: eventPasses.eventPassPrice ?? null,
    lifetimePrice: eventPasses.lifetimePrice ?? null,
    productsLoading: !!eventPasses.productsLoading,
    purchasing: eventPasses.purchasing ?? null,
    restoring: !!eventPasses.restoring,
    onBuyEventPassAndStart: () => {
      void handleBuyAndStartEvent("eventPass1");
    },
    onBuyLifetimeAndStart: () => {
      void handleBuyAndStartEvent("lifetime");
    },
    onRestorePurchases: () => {
      void eventPasses.handleRestorePurchases?.();
    },
    onRetryProducts: eventPasses.retryProducts,
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top"]}
    >
      <SettingsSections
        currentUser={currentUser}
        isAdmin={isAdmin}
        currentEventRole={currentEventRole}
        eventPermissions={eventPermissions}
        activeEvent={activeEvent}
        eventMembers={eventMembers}
        users={users}
        notificationPrefs={notificationPrefs}
        userManagement={userManagement}
        cacheManagement={cacheManagement}
        animationPreferences={animationPreferences}
        notificationPreferences={notificationPreferences}
        liveBeerLogPreference={liveBeerLogPreference}
        eventManagement={eventManagement}
        lifetimePasses={lifetimePasses}
        eventPasses={eventPasses}
        onManageUsers={handleManageUsers}
        onUpdateWeight={handleUpdateWeight}
        onUpdateGender={handleUpdateGender}
      />

      <StartEventModal
        visible={eventManagement.showEventModal}
        eventName={eventManagement.newEventName}
        passType={eventManagement.newEventPassType}
        onChangeEventName={eventManagement.setNewEventName}
        onChangePassType={eventManagement.setNewEventPassType}
        beerPrice={eventManagement.newEventBeerPrice}
        onChangeBeerPrice={eventManagement.setNewEventBeerPrice}
        eventTemplate={eventManagement.newEventTemplate}
        onChangeEventTemplate={eventManagement.handleSelectEventTemplate}
        drinkMode={eventManagement.newEventDrinkMode}
        onChangeDrinkMode={eventManagement.handleSelectDrinkMode}
        accentTheme={eventManagement.newEventAccentTheme}
        onChangeAccentTheme={eventManagement.setNewEventAccentTheme}
        passStatus={startEventPassStatus}
        purchase={startEventPurchase}
        onCancel={() => {
          if (!eventManagement.isStarting) {
            eventManagement.setShowEventModal(false);
          }
        }}
        onStart={eventManagement.handleStartEvent}
        starting={eventManagement.isStarting}
      />
    </SafeAreaView>
  );
}
