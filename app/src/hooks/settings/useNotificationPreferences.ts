import { useCallback } from "react";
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
  const updateNotificationPrefs = useCallback(
    async (nextPrefs: NotificationPrefs) => {
      if (!currentUser) return;
      const previousUser = currentUser;
      const nextUser = { ...currentUser, notification_prefs: nextPrefs };
      setCurrentUser(nextUser);
      try {
        await updateUser(currentUser.id, {
          notification_prefs: nextPrefs,
        } as Partial<User>);
      } catch (e) {
        reportError(new Error("Failed to update notification prefs"), {
          scope: "useNotificationPreferences",
          action: "update_prefs",
          metadata: { cause: e instanceof Error ? e.message : String(e) },
        });
        setCurrentUser(previousUser);
        Alert.alert("Error", "Could not save notification settings.");
      }
    },
    [currentUser, setCurrentUser],
  );

  const toggleAdminBroadcasts = useCallback(
    (value: boolean) => {
      updateNotificationPrefs({
        ...notificationPrefs,
        admin_broadcasts: value,
      });
    },
    [notificationPrefs, updateNotificationPrefs],
  );

  const toggleNewRound = useCallback(
    (value: boolean) => {
      updateNotificationPrefs({
        ...notificationPrefs,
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
