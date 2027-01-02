import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  Event,
  EventRole,
  EventPermissions,
  EventMembership,
  getPermissionsForRole,
  User,
} from "@/services/supabase";
import { reportError } from "@/utils/logger";
import { assertSupabaseConfigured } from "@/utils/preflight";
import { useNotifications } from "@/hooks/useNotifications";
import { useUsers as useUsersQuery } from "@/hooks/useUsersQuery";
import {
  useActiveEventQuery,
  useEventMembers,
  useEventMembership,
  useStartEvent,
  useCloseEvent,
} from "@/hooks/useEventsQuery";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useAuthBootstrap } from "@/hooks/useAuthBootstrap";
import { useOfflineMutations } from "@/hooks/useOfflineMutations";
import { useOfflineQueueProcessor } from "@/hooks/useOfflineQueueProcessor";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { useAppSync } from "@/hooks/useAppSync";
import {
  createStartRequestId,
  getStartRejection,
} from "@/services/events/lifecycle";
import type { EventCreationOptions } from "@/utils/eventPresets";

import type { AppContextType } from "@/providers/appProviderTypes";

const buildPermissions = (
  user: User | null,
  activeEventId: string | undefined,
  currentRole: EventRole | null,
  missingTable: boolean,
) => {
  if (!user) return getPermissionsForRole(null, false);
  if (!activeEventId) return getPermissionsForRole(null, !!user.is_admin);
  if (missingTable) return getPermissionsForRole(null, !!user.is_admin);
  return getPermissionsForRole(currentRole, !!user.is_admin);
};

/** Everything that depends on who is in which round. */
const MEMBERSHIP_QUERY_KEYS = [
  ["active-event"],
  ["users"],
  ["event-membership"],
  ["event-members"],
];

type PendingStart = {
  userId: string;
  requestId: string;
  running?: Promise<void>;
};

export const useAppProviderState = (): AppContextType => {
  const {
    currentUser,
    setCurrentUser,
    loading: userLoading,
  } = useCurrentUser();

  // Anonymous Supabase session for this installation + claim of the stored
  // profile (server authorizes writes via auth.uid()).
  const { isOnline } = useNetworkStatus();
  const { sessionReady, profileReady } = useAuthBootstrap(
    currentUser?.id ?? null,
    isOnline,
  );

  // Throws in production when the config is missing; rendering must survive
  // that (ADR 0006). useAppSync reports it and switches to offline mode.
  let initialSupabaseConfigured = false;
  try {
    initialSupabaseConfigured = assertSupabaseConfigured();
  } catch {
    initialSupabaseConfigured = false;
  }

  // Primary Data Queries
  const usersQuery = useUsersQuery();
  const activeEventQuery = useActiveEventQuery(
    currentUser?.id,
    initialSupabaseConfigured,
  );
  const queryClient = useQueryClient();

  // Queries fail until this installation is signed in; load them again then.
  useEffect(() => {
    if (!sessionReady) return;
    void queryClient.invalidateQueries({
      predicate: ({ state }) => state.status === "error",
    });
  }, [sessionReady, queryClient]);

  // Mutations
  const startEventMutation = useStartEvent();
  const closeEventMutation = useCloseEvent();

  // UI State
  const [showRecap, setShowRecap] = useState(false);

  // Sync / Refresh Callbacks
  // Depend on `refetch` (stable), not on the query result (new every render):
  // useAppSync resubscribes whenever these callbacks change identity.
  const { refetch: refetchUsers } = usersQuery;
  const { refetch: refetchActiveEvent } = activeEventQuery;

  const refreshUsers = useCallback(async () => {
    await refetchUsers().catch((e) =>
      reportError(e, { scope: "app_provider", action: "refresh_users" }),
    );
  }, [refetchUsers]);

  const refreshActiveEvent = useCallback(async () => {
    await refetchActiveEvent().catch((e) =>
      reportError(e, {
        scope: "app_provider",
        action: "refresh_active_event",
      }),
    );
  }, [refetchActiveEvent]);

  const refreshMemberships = useCallback(async () => {
    await Promise.all(
      MEMBERSHIP_QUERY_KEYS.map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  }, [queryClient]);

  // The membership queries are declared below (they need the sync result), so
  // the subscription callbacks reach them through a ref.
  const membershipRefetch = useRef<{
    members?: () => Promise<unknown>;
    access?: () => Promise<unknown>;
  }>({});

  // Somebody who joined is new in the list of people, too.
  const reloadEventMembers = useCallback(async () => {
    await Promise.all([
      membershipRefetch.current.members?.(),
      refreshUsers(),
    ]);
  }, [refreshUsers]);

  const reloadEventAccess = useCallback(async () => {
    await membershipRefetch.current.access?.();
  }, []);

  // Sync Logic Hook (Connectivity, Local Overrides, Subscriptions)
  const {
    supabaseConfigured,
    remoteAvailable,
    localActiveEventOverride,
    setLocalActiveEventOverride,
  } = useAppSync({
    refreshUsers,
    refreshActiveEvent,
    refreshEventMembers: reloadEventMembers,
    refreshEventAccess: reloadEventAccess,
    refreshMemberships,
    activeEventId: activeEventQuery.data?.event?.id, // Use remote ID initially
    currentUserId: currentUser?.id,
    isOnline,
    sessionReady,
  });

  // The round loaded last, also from the saved cache, stays while the server
  // cannot be reached. Only without one does the placeholder stand in.
  const effectiveActiveEvent =
    activeEventQuery.data?.event || localActiveEventOverride || null;
  const activeEventLoading =
    !effectiveActiveEvent &&
    (userLoading ||
      (initialSupabaseConfigured &&
        !!currentUser &&
        activeEventQuery.isPending));

  // Membership Queries dependent on active event
  const eventMembersQuery = useEventMembers(
    effectiveActiveEvent?.id || "",
    !!effectiveActiveEvent?.id,
  );

  const eventMembershipQuery = useEventMembership(
    effectiveActiveEvent?.id || "",
    currentUser?.id || "",
    !!effectiveActiveEvent?.id && !!currentUser?.id,
  );

  const { refetch: refetchEventMembers } = eventMembersQuery;
  const { refetch: refetchEventAccess } = eventMembershipQuery;

  useEffect(() => {
    membershipRefetch.current = {
      members: refetchEventMembers,
      access: refetchEventAccess,
    };
  }, [refetchEventMembers, refetchEventAccess]);

  const refreshEventMembers = useCallback(async () => {
    await refetchEventMembers().catch((e) =>
      reportError(e, { scope: "app_provider", action: "refresh_members" }),
    );
  }, [refetchEventMembers]);

  const currentEventRole: EventRole | null = React.useMemo(() => {
    if (!currentUser || !effectiveActiveEvent?.id) return null;
    if (eventMembershipQuery.data?.missingTable) return null;
    const membership = eventMembershipQuery.data?.membership;
    return membership?.status === "active" ? membership.role || null : null;
  }, [currentUser, effectiveActiveEvent?.id, eventMembershipQuery.data]);

  const eventPermissions: EventPermissions = React.useMemo(
    () =>
      buildPermissions(
        currentUser as any,
        effectiveActiveEvent?.id,
        currentEventRole,
        !!eventMembershipQuery.data?.missingTable,
      ),
    [
      currentUser,
      effectiveActiveEvent?.id,
      currentEventRole,
      eventMembershipQuery.data?.missingTable,
    ],
  );

  // Infrastructure Hooks
  const offlineMutations = useOfflineMutations();
  useOfflineQueueProcessor(offlineMutations, sessionReady);
  useNotifications(
    currentUser?.id || null,
    sessionReady && (profileReady ?? true),
  );

  // Actions
  const pendingStarts = useRef(new Map<string, PendingStart>());

  const startEvent = useCallback(
    async (
      name: string,
      passType: Event["pass_type"],
      beerPrice?: number,
      userOverride?: User,
      options?: EventCreationOptions,
    ) => {
      const actingUser = userOverride ?? currentUser;
      if (!actingUser) throw new Error("No current user selected");

      // A start stays pending until the server confirms it. Repeating it (lost
      // response, double tap) uses the same request id, so it cannot cost a
      // second pass.
      const starts = pendingStarts.current;
      // One start at a time, also from another screen with another name.
      for (const other of starts.values()) {
        if (other.userId === actingUser.id && other.running) {
          return other.running;
        }
      }
      const keyParts: unknown[] = [actingUser.id, name, passType, beerPrice];
      if (options) {
        keyParts.push(
          options.eventTemplate ?? null,
          options.drinkMode ?? null,
          options.accentTheme ?? null,
        );
      }
      const key = JSON.stringify(keyParts);
      const start: PendingStart = starts.get(key) ?? {
        userId: actingUser.id,
        requestId: createStartRequestId(),
      };
      starts.set(key, start);

      const run = async () => {
        const send = () =>
          startEventMutation.mutateAsync({
            name,
            userId: actingUser.id,
            passType,
            beerPrice,
            requestId: start.requestId,
            ...(options
              ? {
                  eventTemplate: options.eventTemplate,
                  drinkMode: options.drinkMode,
                  accentTheme: options.accentTheme,
                }
              : {}),
          });
        try {
          await send().catch((e) => {
            // An earlier try did start a round, but it is over by now.
            if (getStartRejection(e) !== "request_used") throw e;
            start.requestId = createStartRequestId();
            return send();
          });
          await refreshUsers();
          setLocalActiveEventOverride(null);
          queryClient.invalidateQueries({ queryKey: ["active-event"] });
          starts.delete(key);
        } catch (e) {
          reportError(e, { scope: "app_provider", action: "start_event" });
          throw e;
        } finally {
          start.running = undefined;
        }
      };
      start.running = run();
      return start.running;
    },
    [
      currentUser,
      refreshUsers,
      startEventMutation,
      queryClient,
      setLocalActiveEventOverride,
    ],
  );

  const closeEvent = useCallback(async () => {
    if (!effectiveActiveEvent) return;
    if (!eventPermissions.canCloseEvent) {
      reportError(new Error("Not authorized to close event"), {
        scope: "app_provider",
        action: "close_event",
      });
      return;
    }

    try {
      await closeEventMutation.mutateAsync(effectiveActiveEvent);
      setShowRecap(true);
      setLocalActiveEventOverride(null);
      queryClient.invalidateQueries({ queryKey: ["active-event"] });
    } catch (e) {
      reportError(e, { scope: "app_provider", action: "close_event" });
      Alert.alert("Error", "Could not close round. Please try again.");
    }
  }, [
    effectiveActiveEvent,
    eventPermissions.canCloseEvent,
    closeEventMutation,
    queryClient,
    setLocalActiveEventOverride,
  ]);

  return React.useMemo(
    () => ({
      currentUser: currentUser as any,
      isAdmin: (currentUser as any)?.is_admin || false,
      setCurrentUser,
      users: usersQuery.data || [],
      refreshUsers,
      loading:
        userLoading || usersQuery.isLoading || activeEventQuery.isLoading,
      activeEvent: effectiveActiveEvent,
      activeEventLoading,
      startEvent,
      closeEvent,
      showRecap,
      setShowRecap,
      remoteAvailable,
      supabaseConfigured,
      currentEventRole,
      eventPermissions,
      eventMembers: (eventMembersQuery.data as EventMembership[]) || [],
      refreshEventMembers,
      refreshMemberships,
      offlineQueue: offlineMutations.queue,
      addOfflineMutation: offlineMutations.addToQueue,
      offlineQueueProcessing: offlineMutations.isProcessing,
    }),
    [
      currentUser,
      setCurrentUser,
      refreshUsers,
      userLoading,
      effectiveActiveEvent,
      activeEventLoading,
      startEvent,
      closeEvent,
      showRecap,
      setShowRecap,
      remoteAvailable,
      supabaseConfigured,
      refreshEventMembers,
      refreshMemberships,
      offlineMutations.queue,
      offlineMutations.addToQueue,
      offlineMutations.isProcessing,
      usersQuery.data,
      usersQuery.isLoading,
      activeEventQuery.isLoading,
      eventMembersQuery.data,
      currentEventRole,
      eventPermissions,
    ],
  );
};
