import { useEffect, useRef } from "react";
import {
  onlineManager,
  queryOptions,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { User } from "@/services/types";
import { getUsers } from "@/services/users";
import { claimProfile, getOwnPrivateFields } from "@/services/profileOwnership";
import { QUERY_KEYS } from "@/hooks/useUsersQuery";
import { reportError } from "@/utils/logger";

const CURRENT_USER_KEY = "stangelispass_current_user";
const QUERY_KEY = ["currentUser"] as const;

async function loadSavedUser(): Promise<User | null> {
  let saved: string | null = null;
  try {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        saved = window.localStorage.getItem(CURRENT_USER_KEY);
      }
    } else {
      saved = await SecureStore.getItemAsync(CURRENT_USER_KEY);
    }
  } catch (e) {
    // The keychain can be locked for a while (right after a reboot). Keep the
    // stored profile; React Query may retry.
    reportError(e, { scope: "useCurrentUser", action: "load_user" });
    throw e;
  }

  if (!saved) return null;
  try {
    return JSON.parse(saved);
  } catch (e) {
    reportError(e, { scope: "useCurrentUser", action: "load_user" });
    // Clean up corrupt data
    if (Platform.OS === "web") {
      window.localStorage.removeItem(CURRENT_USER_KEY);
    } else {
      await SecureStore.deleteItemAsync(CURRENT_USER_KEY).catch(() => {});
    }
  }
  return null;
}

async function saveUserToStorage(user: User | null): Promise<void> {
  try {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        if (user) {
          window.localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
        } else {
          window.localStorage.removeItem(CURRENT_USER_KEY);
        }
      }
      return;
    }
    if (user) {
      await SecureStore.setItemAsync(CURRENT_USER_KEY, JSON.stringify(user));
    } else {
      await SecureStore.deleteItemAsync(CURRENT_USER_KEY);
    }
  } catch (e) {
    reportError(e, { scope: "useCurrentUser", action: "save_user" });
    throw e;
  }
}

// Writes to the one storage key run one after the other, so that a slow write
// cannot bring back a profile that was signed out meanwhile.
let lastWrite: Promise<unknown> = Promise.resolve();
const enqueueWrite = (write: () => Promise<void>): Promise<void> => {
  const run = lastWrite.then(write);
  lastWrite = run.catch(() => undefined);
  return run;
};

const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The stored profile with the server's values, or null if nothing changed.
 * Fields the server did not send keep their stored value.
 */
function mergeServerFields(stored: User, server: Partial<User>): User | null {
  const changes = Object.fromEntries(
    Object.entries(server).filter(
      ([field, value]) =>
        value !== undefined && !sameValue(value, stored[field as keyof User]),
    ),
  );
  return Object.keys(changes).length > 0 ? { ...stored, ...changes } : null;
}

/**
 * The stored profile is a copy of a `users` row. Apply what the server changed
 * since (e.g. a purchased lifetime pass) whenever the user list is fetched. The
 * list has only public columns; the private fields of the own profile are
 * fetched along with it.
 */
function useSyncCurrentUserFromList(userId: string | undefined) {
  const queryClient = useQueryClient();
  const listReloadedFor = useRef<string | null>(null);
  // Only observes the list that others fetch.
  const {
    data: users,
    dataUpdatedAt,
    isFetchedAfterMount,
    isSuccess,
  } = useQuery({
    queryKey: QUERY_KEYS.users,
    queryFn: getUsers,
    enabled: false,
  });

  useEffect(() => {
    // A list restored from the offline cache may be older than the stored copy.
    if (!userId || !users || !isFetchedAfterMount) return;
    const readStored = () => {
      const stored = queryClient.getQueryData<User | null>(QUERY_KEY);
      return stored?.id === userId ? stored : null;
    };
    const row = users.find((user) => user.id === userId);
    if (!row) {
      // The list has only the people this device may see, and it can be older
      // than the profile. Sign out only if the server says the profile is gone.
      if (!isSuccess || !onlineManager.isOnline()) return;
      void claimProfile(userId)
        .then((claim) => {
          if (claim.ok) {
            // Just created or just claimed: the next list has it.
            if (listReloadedFor.current === userId) return;
            listReloadedFor.current = userId;
            return queryClient.invalidateQueries({
              queryKey: QUERY_KEYS.users,
            });
          }
          if (claim.reason !== "invalid_user") return;
          return enqueueWrite(async () => {
            if (!readStored()) return;
            await saveUserToStorage(null);
            queryClient.setQueryData(QUERY_KEY, null);
          });
        })
        .catch(() => undefined);
      return;
    }
    const apply = (server: Partial<User>) => {
      const stored = readStored();
      const merged = stored ? mergeServerFields(stored, server) : null;
      if (!merged) return;
      queryClient.setQueryData(QUERY_KEY, merged);
      // saveUserToStorage reports failures itself.
      void enqueueWrite(async () => {
        const latest = readStored();
        if (latest) await saveUserToStorage(latest);
      }).catch(() => undefined);
    };
    apply(row);

    let current = true;
    const before = readStored();
    void getOwnPrivateFields(userId).then((fields) => {
      const stored = readStored();
      if (!current || !fields || !before || !stored) return;
      // A value edited during the request is newer than the answer.
      const untouched = Object.entries(fields).filter(([field]) =>
        sameValue(before[field as keyof User], stored[field as keyof User]),
      );
      apply(Object.fromEntries(untouched));
    });
    return () => {
      current = false;
    };
  }, [
    userId,
    users,
    dataUpdatedAt,
    isFetchedAfterMount,
    isSuccess,
    queryClient,
  ]);
}

/** Every reader of ["currentUser"] needs these: the last one loads for all. */
export const currentUserQueryOptions = queryOptions({
  queryKey: QUERY_KEY,
  queryFn: loadSavedUser,
  networkMode: "always", // Local storage only
  staleTime: Infinity, // The current user selection is manual/stable
});

/**
 * Hook to manage current user persistence via React Query
 */
export function useCurrentUser() {
  const queryClient = useQueryClient();

  const userQuery = useQuery(currentUserQueryOptions);

  useSyncCurrentUserFromList(userQuery.data?.id);

  const setUserMutation = useMutation({
    // Local storage only: offline must not hold back a sign-out.
    networkMode: "always",
    mutationFn: (newUser: User | null) =>
      enqueueWrite(async () => {
        await saveUserToStorage(newUser);
        // Before the next queued write, which reads the cache.
        queryClient.setQueryData(QUERY_KEY, newUser);
      }),
  });

  return {
    currentUser: userQuery.data ?? null,
    setCurrentUser: setUserMutation.mutateAsync,
    // Also while the query cache is still being restored.
    loading: userQuery.isPending,
    isAdmin: userQuery.data?.is_admin || false,
  };
}
