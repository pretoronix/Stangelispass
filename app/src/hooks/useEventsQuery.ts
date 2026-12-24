import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getEventMembership,
  getEventGameStats,
  getEventLeaderState,
  getEventMembers,
  upsertEventMemberRole,
  removeEventMember,
  joinEvent,
  getWallOfFame,
  addToWallOfFame,
  EventRole,
  Event,
  startEventInSupabase,
  closeEventInSupabase,
} from "@/services/events";
import { getActiveRound } from "@/services/events/activeRound";
import { isMissingTableError } from "@/services/helpers";
import { enqueueNewRoundNotifications } from "@/services/notifications";

/**
 * React Query hooks for event operations
 */

export const QUERY_KEYS = {
  /** Prefix of `activeRound`, to invalidate it for every profile. */
  activeEvent: ["active-event"] as const,
  // Per profile, so that a cached round of another one is never shown.
  activeRound: (profileId: string | null) =>
    ["active-event", profileId] as const,
  eventMembership: (eventId: string, userId: string) =>
    ["event-membership", eventId, userId] as const,
  eventGameStats: (eventId: string) => ["event-game-stats", eventId] as const,
  eventLeaderState: (eventId: string) =>
    ["event-leader-state", eventId] as const,
  eventMembers: (eventId: string) => ["event-members", eventId] as const,
  wallOfFame: ["wall-of-fame"] as const,
};

type ActiveEventQueryResult = {
  event: Event | null;
  missingSchema: boolean;
};

/** The round the profile is in. Without a profile there is none. */
export function useActiveEventQuery(
  profileId: string | null | undefined,
  enabled = true,
) {
  return useQuery<ActiveEventQueryResult>({
    queryKey: QUERY_KEYS.activeRound(profileId ?? null),
    queryFn: async () => {
      // `refetch` also runs a disabled query.
      if (!profileId) return { event: null, missingSchema: false };
      try {
        return { event: await getActiveRound(profileId), missingSchema: false };
      } catch (error) {
        if (!isMissingTableError(error)) throw error;
        return { event: null, missingSchema: true };
      }
    },
    enabled: enabled && !!profileId,
    staleTime: 10 * 1000,
  });
}

export function useEventMembership(
  eventId: string,
  userId: string,
  enabled = true,
) {
  return useQuery({
    queryKey: QUERY_KEYS.eventMembership(eventId, userId),
    queryFn: () => getEventMembership(eventId, userId),
    enabled: enabled && !!eventId && !!userId,
    staleTime: 30 * 1000,
  });
}

export function useEventGameStats(eventId: string, enabled = true) {
  return useQuery({
    queryKey: QUERY_KEYS.eventGameStats(eventId),
    queryFn: () => getEventGameStats(eventId),
    enabled: enabled && !!eventId,
    staleTime: 10 * 1000,
  });
}

export function useEventLeaderState(eventId: string, enabled = true) {
  return useQuery({
    queryKey: QUERY_KEYS.eventLeaderState(eventId),
    queryFn: () => getEventLeaderState(eventId),
    enabled: enabled && !!eventId,
    staleTime: 5 * 1000, // Very fresh for leader changes
  });
}

export function useEventMembers(eventId: string, enabled = true) {
  return useQuery({
    queryKey: QUERY_KEYS.eventMembers(eventId),
    queryFn: () => getEventMembers(eventId),
    enabled: enabled && !!eventId,
    staleTime: 30 * 1000,
  });
}

export function useWallOfFame() {
  return useQuery({
    queryKey: QUERY_KEYS.wallOfFame,
    queryFn: getWallOfFame,
    staleTime: 60 * 1000, // Wall of fame changes rarely
  });
}

export function useUpsertEventMemberRole() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      eventId,
      userId,
      role,
      invitedBy,
    }: {
      eventId: string;
      userId: string;
      role: EventRole;
      invitedBy?: string | null;
    }) => upsertEventMemberRole(eventId, userId, role, invitedBy),
    onSuccess: (data, variables) => {
      // Invalidate relevant queries
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.eventMembers(variables.eventId),
      });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.eventMembership(
          variables.eventId,
          variables.userId,
        ),
      });
    },
  });
}

export function useRemoveEventMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ eventId, userId }: { eventId: string; userId: string }) =>
      removeEventMember(eventId, userId),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.eventMembers(variables.eventId),
      });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.eventMembership(
          variables.eventId,
          variables.userId,
        ),
      });
    },
  });
}

export function useJoinEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      eventId,
      userId,
      invitedBy,
    }: {
      eventId: string;
      userId: string;
      invitedBy?: string | null;
    }) => joinEvent(eventId, userId, invitedBy),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.eventMembers(variables.eventId),
      });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.eventMembership(
          variables.eventId,
          variables.userId,
        ),
      });
    },
  });
}

export function useAddToWallOfFame() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      eventId,
      winnerId,
      totalBeers,
    }: {
      eventId: string;
      winnerId: string;
      totalBeers: number;
    }) => addToWallOfFame(eventId, winnerId, totalBeers),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wallOfFame });
    },
  });
}

export function useStartEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: startEventInSupabase,
    // Fail at once when offline. A paused start would run by itself on
    // reconnect, possibly hours later, and spend a pass.
    networkMode: "always",
    // The request id makes repeating a start safe; a declined start is final.
    retry: (failures, error) => failures < 1 && !("startRejection" in error),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.activeEvent });
      enqueueNewRoundNotifications(data.id, data.name, data.created_by).catch(
        () => null,
      );
    },
  });
}

export function useCloseEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: closeEventInSupabase,
    networkMode: "always",
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.activeEvent });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wallOfFame });
    },
  });
}
