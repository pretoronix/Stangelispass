import { useCallback, useEffect, useRef } from "react";
import { Alert } from "react-native";
import { User, updateUser, NotificationPrefs } from "@/services/supabase";
import { reportError } from "@/utils/logger";

interface UseNotificationPreferencesProps {
  currentUser: User | null;
  setCurrentUser: (user: User) => void;
  notificationPrefs: NotificationPrefs;
}

export const useNotificationPreferences = ({
  currentUser,
  setCurrentUser,
  notificationPrefs,
}: UseNotificationPreferencesProps) => {
  const latestUser = useRef(currentUser);
  useEffect(() => {
    latestUser.current = currentUser;
  }, [currentUser]);

  const updateNotificationPrefs = useCallback(
    async (nextPrefs: NotificationPrefs) => {
      const activeUser = latestUser.current ?? currentUser;
      if (!activeUser) return;
      // All settings are saved together. Without the stored ones, changing one
      // switch would reset the other to its default.
      if (activeUser.notification_prefs === undefined) {
        Alert.alert(
          "Settings Not Loaded",
          "Your notification settings could not be loaded yet. Check your connection and try again.",
        );
        return;
      }
      const previousPrefs = activeUser.notification_prefs;
      const nextUser = { ...activeUser, notification_prefs: nextPrefs };
      latestUser.current = nextUser;
      setCurrentUser(nextUser);
      try {
        await updateUser(activeUser.id, {
          notification_prefs: nextPrefs,
        } as Partial<User>);
      } catch (e) {
        reportError(new Error("Failed to update notification prefs"), {
          scope: "useNotificationPreferences",
          action: "update_prefs",
          metadata: { cause: e instanceof Error ? e.message : String(e) },
        });
        // The profile may have been switched or changed during the save.
        const latest = latestUser.current;
        if (latest?.id === activeUser.id) {
          const reverted = { ...latest, notification_prefs: previousPrefs };
          latestUser.current = reverted;
          setCurrentUser(reverted);
        }
        Alert.alert("Error", "Could not save notification settings.");
      }
    },
    [currentUser, setCurrentUser],
  );

  const toggleAdminBroadcasts = useCallback(
    (value: boolean) => {
      const base = latestUser.current?.notification_prefs ?? notificationPrefs;
      updateNotificationPrefs({
        ...notificationPrefs,
        ...base,
        admin_broadcasts: value,
      });
    },
    [notificationPrefs, updateNotificationPrefs],
  );

  const toggleNewRound = useCallback(
    (value: boolean) => {
      const base = latestUser.current?.notification_prefs ?? notificationPrefs;
      updateNotificationPrefs({
        ...notificationPrefs,
        ...base,
        new_round: value,
      });
    },
    [notificationPrefs, updateNotificationPrefs],
  );

  return {
    updateNotificationPrefs,
    toggleAdminBroadcasts,
    toggleNewRound,
  };
};
