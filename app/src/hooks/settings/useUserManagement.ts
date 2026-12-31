import { useState, useCallback, useContext, useEffect, useRef } from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClientContext, type Query } from "@tanstack/react-query";
import { User, addUser, updateUser } from "@/services/supabase";
import {
  queryClient as defaultQueryClient,
  QUERY_CACHE_KEY,
} from "@/providers/QueryProvider";
import { updateOfflineQueue } from "@/hooks/useOfflineMutations";
import {
  registerForPushNotificationsAsync,
  unregisterDeviceForProfile,
} from "@/services/notifications";
import { deleteAccount } from "@/services/account";
import { claimProfile, getOwnPrivateFields } from "@/services/profileOwnership";
import {
  playHapticSelection,
  playHapticSuccess,
  playHapticError,
  playHapticImpact,
} from "@/utils/settings/settingsHelpers";
import { reportError } from "@/utils/logger";
import { getNameErrorMessage } from "@/utils/userName";

interface UseUserManagementProps {
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  refreshUsers: () => Promise<void>;
}

export const useUserManagement = ({
  currentUser,
  setCurrentUser,
  refreshUsers,
}: UseUserManagementProps) => {
  const queryClient = useContext(QueryClientContext) ?? defaultQueryClient;
  const [newUserName, setNewUserName] = useState("");
  const [loading, setLoading] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const selectionGenRef = useRef(0);
  const addingRef = useRef(false);
  const latestUser = useRef(currentUser);
  useEffect(() => {
    latestUser.current = currentUser;
  }, [currentUser]);

  const handleSelectUser = useCallback(
    async (user: User) => {
      const gen = ++selectionGenRef.current;
      playHapticSelection();
      // Selecting a profile claims it for this installation. Profiles owned by
      // another device are refused by the server (ADR 0001, anonymous auth).
      // If ownership cannot be checked (offline, older backend) we still
      // select it: the server enforces ownership on every write anyway.
      const claim = await claimProfile(user.id);
      if (selectionGenRef.current !== gen) return;
      if (!claim.ok && claim.reason === "not_owner") {
        playHapticError();
        Alert.alert(
          "Profile In Use",
          `"${user.name}" belongs to another device. Ask its owner to hand it over, or create your own profile.`,
        );
        return;
      }
      if (!claim.ok && claim.reason === "invalid_user") {
        playHapticError();
        Alert.alert("Profile Not Found", "This profile no longer exists.");
        await refreshUsers();
        return;
      }
      // Not awaited: it never throws and must not delay the switch.
      if (currentUser && currentUser.id !== user.id) {
        void unregisterDeviceForProfile(currentUser.id);
      }
      // The list has no private fields. Without an answer the values of the
      // profile already in use stay.
      const own = claim.ok ? await getOwnPrivateFields(user.id) : null;
      if (selectionGenRef.current !== gen) return;
      const latest = latestUser.current;
      setCurrentUser({
        ...(latest?.id === user.id ? latest : null),
        ...user,
        ...own,
      });
      Alert.alert("User Selected", `You are now signed in as ${user.name}`);
      try {
        registerForPushNotificationsAsync(user.id).catch((e) =>
          reportError(new Error("Push register failed"), {
            scope: "useUserManagement",
            action: "push_register",
            metadata: { cause: e instanceof Error ? e.message : String(e) },
          }),
        );
      } catch (e) {
        reportError(new Error("Push registration error"), {
          scope: "useUserManagement",
          action: "push_register",
          metadata: { cause: e instanceof Error ? e.message : String(e) },
        });
      }
    },
    [currentUser, setCurrentUser, refreshUsers],
  );

  const handleAddUser = useCallback(async () => {
    if (addingRef.current) return;
    if (!newUserName.trim()) {
      Alert.alert("Error", "Please enter a name");
      return;
    }

    addingRef.current = true;
    setLoading(true);
    try {
      const user = await addUser(newUserName.trim());
      if (!user) {
        Alert.alert(
          "Error",
          "User could not be created. Check your database connection.",
        );
        return;
      }
      if (!currentUser) {
        await setCurrentUser(user);
        try {
          registerForPushNotificationsAsync(user.id).catch((e) =>
            reportError(new Error("Push register failed"), {
              scope: "useUserManagement",
              action: "push_register",
              metadata: { cause: e instanceof Error ? e.message : String(e) },
            }),
          );
        } catch (e) {
          reportError(new Error("Push registration error"), {
            scope: "useUserManagement",
            action: "push_register",
            metadata: { cause: e instanceof Error ? e.message : String(e) },
          });
        }
      }
      playHapticSuccess();
      await refreshUsers();
      setNewUserName("");
      Alert.alert("Success", `Added ${user.name}!`);
    } catch (e) {
      playHapticError();
      const nameError = getNameErrorMessage(e);
      Alert.alert(
        nameError ? "Name Not Available" : "Error",
        nameError ?? "Failed to add user. Please try again.",
      );
      if (nameError) return;
      reportError(e as Error, {
        scope: "useUserManagement",
        action: "add_user",
      });
    } finally {
      addingRef.current = false;
      setLoading(false);
    }
  }, [currentUser, newUserName, setCurrentUser, refreshUsers]);

  const handleLogout = useCallback(() => {
    // A selection still being checked must not sign in again.
    selectionGenRef.current++;
    playHapticImpact();
    if (currentUser) void unregisterDeviceForProfile(currentUser.id);
    setCurrentUser(null);
  }, [currentUser, setCurrentUser]);

  /**
   * Account-Löschung (Guideline 5.1.1(v)).
   *
   * Zwei Stufen: der erste Dialog zählt auf, was gelöscht wird, der zweite ist
   * die endgültige Bestätigung. Beides passiert in der App — kein Weblink, keine
   * Support-Mail, wie von Apple gefordert.
   */
  const handleDeleteAccount = useCallback(async () => {
    if (!currentUser) {
      Alert.alert("No Account", "Select a profile before deleting it.");
      return;
    }

    const runDeletion = async () => {
      selectionGenRef.current++;
      setDeletingAccount(true);
      try {
        const result = await deleteAccount(currentUser.id);
        if (!result.ok) {
          playHapticError();
          Alert.alert(
            "Deletion Failed",
            result.reason === "unavailable"
              ? "Account deletion is temporarily unavailable. Please try again later."
              : "We could not delete your account. Please try again.",
          );
          return;
        }

        const deletedUserId = currentUser.id;
        await updateOfflineQueue((queue) =>
          queue
            .filter((m) => m.data?.userId !== deletedUserId)
            // Drinks logged for others stay, as their own: the server refuses
            // those of a logger who no longer exists.
            .map((m) =>
              m.data?.addedBy === deletedUserId
                ? { ...m, data: { ...m.data, addedBy: m.data.userId } }
                : m,
            ),
        );
        // Rounds and lists contain the deleted profile too, so everything goes.
        // What is on display loads again; removing it would cut it off.
        const isLoadedData = (query: Query) =>
          query.queryKey[0] !== "currentUser";
        queryClient.removeQueries({
          predicate: (query) =>
            isLoadedData(query) && query.getObserversCount() === 0,
        });
        void queryClient.resetQueries({ predicate: isLoadedData });
        await AsyncStorage.removeItem(QUERY_CACHE_KEY).catch(() => undefined);

        // Lokalen Zustand zurücksetzen: `setCurrentUser(null)` löscht auch den
        // im SecureStore gespeicherten Profil-Eintrag (siehe useCurrentUser).
        await setCurrentUser(null);
        await refreshUsers();
        playHapticSuccess();
        Alert.alert(
          "Account Deleted",
          "Your profile and all related data have been permanently deleted.",
        );
      } catch (e) {
        playHapticError();
        Alert.alert("Deletion Failed", "We could not delete your account.");
        reportError(e as Error, {
          scope: "useUserManagement",
          action: "delete_account",
        });
      } finally {
        setDeletingAccount(false);
      }
    };

    const confirmFinally = () => {
      Alert.alert(
        "Delete permanently?",
        "This cannot be undone.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete Permanently",
            style: "destructive",
            onPress: () => {
              runDeletion();
            },
          },
        ],
        { cancelable: true },
      );
    };

    playHapticImpact();
    Alert.alert(
      "Delete Account",
      `This permanently deletes the profile "${currentUser.name}" and everything attached to it:\n\n• your profile, including weight and gender\n• all logged beers and beer stamps\n• achievements and Wall of Fame entries\n• comments, toasts, photos, polls and VIP quotes\n• event memberships and push tokens\n\nEvents you started stay available for the other participants, but are no longer linked to you.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          style: "destructive",
          onPress: confirmFinally,
        },
      ],
      { cancelable: true },
    );
  }, [currentUser, queryClient, refreshUsers, setCurrentUser]);

  const handleUpdateUserField = useCallback(
    async (field: Partial<User>) => {
      if (!currentUser) return;
      try {
        await updateUser(currentUser.id, field);
        // The profile may have been switched or changed during the save.
        const latest = latestUser.current;
        if (latest?.id === currentUser.id) {
          setCurrentUser({ ...latest, ...field });
        }
      } catch (e) {
        reportError(new Error("Failed to update user field"), {
          scope: "useUserManagement",
          action: "update_user_field",
          metadata: { cause: e instanceof Error ? e.message : String(e) },
        });
        throw e;
      }
    },
    [currentUser, setCurrentUser],
  );

  return {
    newUserName,
    setNewUserName,
    loading,
    deletingAccount,
    handleSelectUser,
    handleAddUser,
    handleLogout,
    handleDeleteAccount,
    handleUpdateUserField,
  };
};
