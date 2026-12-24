import { useState, useCallback, useMemo, useRef } from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQueryClient } from "@tanstack/react-query";
import { OFFLINE_QUEUE_KEY } from "@/hooks/useOfflineMutations";
import {
  User,
  EventMembership,
  EventRole,
  resetEventData,
  upsertEventMemberRole,
  removeEventMember,
} from "@/services/supabase";
import { PassType } from "@/utils/settings/settingsConstants";
import { reportError } from "@/utils/logger";
import { isRefusedByServer, showJoinFirst } from "@/utils/joinFirst";
import { closeEventInSupabase } from "@/services/events";
import {
  DEFAULT_BEER_PRICE_INPUT,
  getStartFailureMessage,
  INVALID_BEER_PRICE_MESSAGE,
  parseBeerPrice,
} from "@/utils/startRound";
import { getNoEventCreditsMessage, isIapAvailable } from "@/services/iap";

interface UseEventManagementProps {
  currentUser: User | null;
  isAdmin: boolean;
  startEvent: (
    name: string,
    passType: PassType,
    beerPrice: number,
  ) => Promise<void>;
  activeEvent: any;
  eventPermissions: {
    canManageMembers: boolean;
    canCloseEvent: boolean;
  };
  eventMembers: EventMembership[];
  refreshEventMembers: () => Promise<void>;
  users: User[];
}

const RESET_QUERY_KEYS = [
  ["active-event"],
  ["beers"],
  ["beer-counts"],
  ["event-game-stats"],
  ["event-leader-state"],
  ["event-members"],
  ["wall-of-fame"],
  ["achievements"],
  ["comments"],
  ["currentUser"],
  ["moderation"],
  ["user-toasts"],
] as const;

export const useEventManagement = ({
  currentUser,
  isAdmin,
  startEvent,
  activeEvent,
  eventPermissions,
  eventMembers,
  refreshEventMembers,
  users,
}: UseEventManagementProps) => {
  const queryClient = useQueryClient();
  const [showEventModal, setShowEventModal] = useState(false);
  const [newEventName, setNewEventName] = useState("");
  const [newEventPassType, setNewEventPassType] = useState<PassType>("day");
  const [newEventBeerPrice, setNewEventBeerPrice] = useState(
    DEFAULT_BEER_PRICE_INPUT,
  );
  const [isStarting, setIsStarting] = useState(false);
  const startingRef = useRef(false);

  const availableUsersForEvent = useMemo(() => {
    if (!activeEvent) return [];
    const currentMemberIds = new Set(
      eventMembers.map((member) => member.user_id),
    );
    return users.filter((user) => !currentMemberIds.has(user.id));
  }, [activeEvent, eventMembers, users]);

  const handleStartEvent = useCallback(async () => {
    if (startingRef.current) return;
    if (!currentUser) {
      Alert.alert("No User", "Select a user before starting a new event.");
      return;
    }
    if (!newEventName.trim()) {
      Alert.alert("Error", "Enter a name for the event.");
      return;
    }
    const beerPrice = parseBeerPrice(newEventBeerPrice);
    if (beerPrice === null) {
      Alert.alert("Invalid Price", INVALID_BEER_PRICE_MESSAGE);
      return;
    }

    startingRef.current = true;
    setIsStarting(true);
    try {
      // The offline placeholder round ("local") exists only on this phone.
      const previousEvent =
        activeEvent && activeEvent.id !== "local" ? activeEvent : null;
      // Only an organizer ends the round; other members leave it running.
      const endsPrevious = eventPermissions.canCloseEvent;
      if (previousEvent) {
        const confirmed = await new Promise<boolean>((resolve) =>
          Alert.alert(
            "Round Still Active",
            endsPrevious
              ? `"${previousEvent.name}" is still active. Starting a new round ends it for everyone.`
              : `"${previousEvent.name}" is not ended and goes on. You see your own round from now on, and "${previousEvent.name}" again once yours is over.`,
            [
              {
                text: "Cancel",
                style: "cancel",
                onPress: () => resolve(false),
              },
              {
                text: endsPrevious ? "End and Start" : "Start Own Round",
                style: endsPrevious ? "destructive" : "default",
                onPress: () => resolve(true),
              },
            ],
          ),
        );
        if (!confirmed) return;
      }

      await startEvent(newEventName.trim(), newEventPassType, beerPrice);
      setNewEventName("");
      setNewEventBeerPrice(DEFAULT_BEER_PRICE_INPUT);
      setShowEventModal(false);

      // Only after the new round exists: a declined start keeps the old one.
      if (previousEvent && endsPrevious) {
        try {
          await closeEventInSupabase(previousEvent);
          queryClient.invalidateQueries({ queryKey: ["wall-of-fame"] });
        } catch (closeError) {
          reportError(closeError as Error, {
            scope: "useEventManagement",
            action: "end_previous_event",
            userId: currentUser.id,
            metadata: { eventId: previousEvent.id },
          });
          Alert.alert(
            "Event Started",
            `The new event is active, but "${previousEvent.name}" could not be ended. It will show up again when you end the new one.`,
          );
          return;
        } finally {
          queryClient.invalidateQueries({ queryKey: ["active-event"] });
        }
      }
      Alert.alert("Event Started", "A new event is now active.");
    } catch (e) {
      if ((e as Error)?.message === "NO_EVENT_CREDITS") {
        Alert.alert(
          "Event Pass Required",
          isIapAvailable()
            ? "You have no event passes left. Buy one in the Current Tier card above to start a round."
            : getNoEventCreditsMessage(false),
        );
        return;
      }
      Alert.alert(
        "Error",
        getStartFailureMessage(e, "Failed to start event. Please try again."),
      );
      reportError(e as Error, {
        scope: "useEventManagement",
        action: "handleStartEvent",
        userId: currentUser?.id,
        metadata: { eventName: newEventName, passType: newEventPassType },
      });
    } finally {
      startingRef.current = false;
      setIsStarting(false);
    }
  }, [
    activeEvent,
    currentUser,
    eventPermissions,
    newEventName,
    newEventPassType,
    newEventBeerPrice,
    queryClient,
    startEvent,
  ]);

  const handleResetEventData = useCallback(() => {
    if (!isAdmin) {
      Alert.alert("Not Authorized", "Only admins can reset event data.");
      return;
    }
    Alert.alert(
      "Delete the Rounds of ALL Groups?",
      "This is not limited to your round: it deletes the events, beers, achievements, wall of fame, comments, polls, photos, VIP quotes and notifications of everybody who uses the app. Only the profiles are kept. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Everything",
          style: "destructive",
          onPress: async () => {
            try {
              const results = await resetEventData();
              const failed = results.filter((r) => !r.ok);
              if (failed.length > 0) {
                const firstError = failed[0]?.error;
                const errorDetail =
                  firstError instanceof Error
                    ? firstError.message
                    : typeof firstError?.message === "string"
                      ? firstError.message
                      : typeof firstError === "string"
                        ? firstError
                        : null;
                const isTotalFailure =
                  failed.length === 1 && failed[0]?.table === "all";
                Alert.alert(
                  isTotalFailure ? "Reset Failed" : "Partial Reset",
                  errorDetail ||
                    "Some tables could not be cleared. Check logs.",
                );
                reportError(new Error("Partial reset failure"), {
                  scope: "useEventManagement",
                  action: "handleResetEventData",
                  userId: currentUser?.id,
                  metadata: { results },
                });
              } else {
                await AsyncStorage.removeItem(OFFLINE_QUEUE_KEY).catch(
                  () => undefined,
                );
                await Promise.all([
                  ...RESET_QUERY_KEYS.map((queryKey) =>
                    queryClient.invalidateQueries({ queryKey }),
                  ),
                  refreshEventMembers(),
                ]);
                Alert.alert("Reset Complete", "Event data has been cleared.");
              }
            } catch (e) {
              const message =
                e instanceof Error && e.message
                  ? e.message
                  : "Failed to reset event data.";
              Alert.alert("Error", message);
              reportError(e as Error, {
                scope: "useEventManagement",
                action: "handleResetEventData",
                userId: currentUser?.id,
              });
            }
          },
        },
      ],
    );
  }, [isAdmin, currentUser?.id, queryClient, refreshEventMembers]);

  const handleEventRoleChange = useCallback(
    async (member: EventMembership, role: EventRole) => {
      if (!activeEvent || !currentUser) return;
      if (member.role === "owner" && role !== "owner") {
        Alert.alert("Not Allowed", "Owner role cannot be changed here.");
        return;
      }
      try {
        await upsertEventMemberRole(
          activeEvent.id,
          member.user_id,
          role,
          currentUser.id,
        );
        await refreshEventMembers();
      } catch (e) {
        reportError(e as Error, {
          scope: "useEventManagement",
          action: "handleEventRoleChange",
          userId: currentUser.id,
          metadata: {
            eventId: activeEvent.id,
            memberId: member.user_id,
            newRole: role,
          },
        });
        Alert.alert("Error", "Could not update event role.");
      }
    },
    [activeEvent, currentUser, refreshEventMembers],
  );

  const handleAddEventMember = useCallback(
    async (userId: string, role: EventRole) => {
      if (!activeEvent || !currentUser) return;
      try {
        await upsertEventMemberRole(
          activeEvent.id,
          userId,
          role,
          currentUser.id,
        );
        await refreshEventMembers();
        Alert.alert("Added", `Member added as ${role}.`);
      } catch (e) {
        reportError(e as Error, {
          scope: "useEventManagement",
          action: "handleAddEventMember",
          userId: currentUser.id,
          metadata: { eventId: activeEvent.id, newMemberId: userId, role },
        });
        if (isRefusedByServer(e)) {
          showJoinFirst(users.find((user) => user.id === userId)?.name);
        } else {
          Alert.alert("Error", "Could not add member to this event.");
        }
      }
    },
    [activeEvent, currentUser, refreshEventMembers, users],
  );

  const handleRemoveEventMember = useCallback(
    async (member: EventMembership) => {
      if (!activeEvent) return;
      if (member.role === "owner") {
        Alert.alert("Not Allowed", "Owner cannot be removed from the event.");
        return;
      }
      Alert.alert(
        "Remove Member",
        `Remove ${member.user?.name || "this user"} from the event?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Remove",
            style: "destructive",
            onPress: async () => {
              try {
                await removeEventMember(activeEvent.id, member.user_id);
                await Promise.all([
                  queryClient.invalidateQueries({
                    queryKey: [
                      "event-membership",
                      activeEvent.id,
                      member.user_id,
                    ],
                  }),
                  // Without the round, if it was the own membership.
                  queryClient.invalidateQueries({ queryKey: ["active-event"] }),
                  refreshEventMembers(),
                ]);
              } catch (e) {
                reportError(e as Error, {
                  scope: "useEventManagement",
                  action: "handleRemoveEventMember",
                  metadata: {
                    eventId: activeEvent.id,
                    memberId: member.user_id,
                  },
                });
                Alert.alert("Error", "Could not remove event member.");
              }
            },
          },
        ],
      );
    },
    [activeEvent, queryClient, refreshEventMembers],
  );

  return {
    showEventModal,
    setShowEventModal,
    newEventName,
    setNewEventName,
    newEventPassType,
    setNewEventPassType,
    newEventBeerPrice,
    setNewEventBeerPrice,
    isStarting,
    availableUsersForEvent,
    handleStartEvent,
    handleResetEventData,
    handleEventRoleChange,
    handleAddEventMember,
    handleRemoveEventMember,
  };
};
