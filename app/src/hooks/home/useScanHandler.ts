import { useRef } from "react";
import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { addBeer, joinEvent, redeemBeerStamp } from "@/services/supabase";
import { parseScanPayload } from "@/utils/scanPayload";
import { BADGES } from "@/services/achievements";
import { audioService } from "@/services/audio";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import { reportError, addBreadcrumb } from "@/utils/logger";
import { showJoinFailed } from "@/utils/joinFailed";
import { isRefusedByServer, showJoinFirst } from "@/utils/joinFirst";
import { refuseRemovedMember } from "@/utils/removedMember";
import { isRoundExpired, showRoundExpired } from "@/utils/roundExpiry";
import {
  UNCONFIRMED_BEER_MS,
  isUndecidedRequest,
} from "@/utils/unansweredRequest";
import { createUuid } from "@/utils/uuid";

interface User {
  id: string;
}

interface Event {
  id: string;
  expires_at?: string | null;
  drink_mode?: string | null;
}

interface EventPermissions {
  canManageLogs: boolean;
  canCloseEvent?: boolean;
}

const refreshSafely = async (refresh: () => void | Promise<unknown>) => {
  try {
    await refresh();
  } catch (refreshError) {
    reportError(refreshError as Error, {
      scope: "useScanHandler",
      action: "post_action_refresh",
    });
  }
};

const validateParticipantQr = (
  payloadEventId: string | undefined,
  activeEventId: string | undefined,
  canManageLogs: boolean,
) => {
  if (!payloadEventId) {
    return true;
  }
  if (!canManageLogs) {
    Alert.alert(
      "Not Authorized",
      "Only organizers can scan participant QR codes.",
    );
    return false;
  }
  if (!activeEventId) {
    Alert.alert(
      "No Active Round",
      "This QR code is not linked to an active round.",
    );
    return false;
  }
  if (payloadEventId !== activeEventId) {
    Alert.alert("Wrong Round", "This QR code belongs to a different event.");
    return false;
  }
  return true;
};

const notifyNewBadges = (badgeKeys: string[], drinkName: string) => {
  if (badgeKeys.length === 0) return;
  const badgeNames = badgeKeys
    .map((b) => BADGES[b as keyof typeof BADGES]?.name || "Unknown")
    .filter(Boolean)
    .join(", ");
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
    () => null,
  );
  Alert.alert(
    "🏆 Achievement Unlocked!",
    `You earned: ${badgeNames}\n\n${drinkName} logged via scan!`,
    [{ text: "Woohoo!" }],
  );
};

export function useScanHandler(
  currentUser: User | null,
  activeEvent: Event | null,
  eventPermissions: EventPermissions,
  openNamePrompt: (
    action: "start_round" | "join_event",
    eventName?: string,
    eventId?: string,
  ) => void,
  setScanning: (value: boolean) => void,
  /** Loads the rounds of the profile and the current one again. */
  refresh: () => void | Promise<unknown>,
) {
  // Persist the de-dupe marker across renders. A plain `let` is re-initialised
  // on every render, so the 800ms duplicate-scan guard below would reset
  // whenever logging a beer triggers a re-render, allowing the same QR code to
  // be processed multiple times in quick succession.
  const lastScan = useRef<{ data: string; ts: number } | null>(null);
  const inFlightRef = useRef(false);
  // Beers whose saving was not confirmed, one per person: several people may be
  // scanned in a row. The next scan of the same person sends the same id.
  const unconfirmed = useRef(new Map<string, { id: string; at: number }>());
  const drink = getDrinkMode(activeEvent?.drink_mode);
  const one = drinkWord(drink);
  const handleUnknownPayload = (data: string) => {
    addBreadcrumb("handleScan_unknown_payload", { data });
    Alert.alert("Invalid QR", "This code is not recognized by Stangelispass.");
    setScanning(false);
  };

  const handleJoinEvent = async (payload: {
    eventId?: string;
    eventName?: string;
  }) => {
    if (currentUser) {
      if (payload.eventId) {
        try {
          await joinEvent(payload.eventId, currentUser.id);
          await refreshSafely(refresh);
          Alert.alert(
            "Joined!",
            `You are now part of ${payload.eventName || "the round"}.`,
          );
        } catch (e) {
          reportError(new Error("Failed to join event membership"), {
            scope: "useScanHandler",
            action: "join_event",
            // A refusal by the server is a plain object, not an Error.
            metadata: { cause: (e as Error | null)?.message ?? String(e) },
          });
          await showJoinFailed(e, payload.eventId, currentUser.id);
        }
      }
      setScanning(false);
      return;
    }

    openNamePrompt(
      "join_event",
      payload.eventName || "the round",
      payload.eventId,
    );
    setScanning(false);
  };

  const handleStampRedeem = async (payload: { stampId: string }) => {
    if (!currentUser) {
      Alert.alert(
        "Select User",
        "Please select a user in Settings before redeeming stamps.",
      );
      setScanning(false);
      return;
    }

    try {
      const redemption = await redeemBeerStamp(payload.stampId, currentUser.id);
      if (!redemption.ok) {
        const reasonMessage = {
          invalid_stamp: "This stamp is invalid.",
          already_redeemed: "This stamp has already been redeemed.",
          already_logged: `The ${one} for this stamp is already saved. It was not added again.`,
          expired_stamp: "This stamp has expired.",
          stamps_unavailable:
            "Stamp feature is not available in the database yet.",
        } as Record<string, string>;
        Alert.alert(
          "Stamp",
          reasonMessage[redemption.reason] || "Could not redeem stamp.",
        );
        setScanning(false);
        return;
      }

      audioService.playPsst();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => null);

      const badges = redemption.newBadges || [];
      if (badges.length > 0) {
        const badgeNames = badges
          .map((b) => BADGES[b as keyof typeof BADGES]?.name || "Unknown")
          .filter(Boolean)
          .join(", ");
        Alert.alert(
          "Stamp Redeemed",
          `+1 ${one} added.\nNew badges: ${badgeNames}`,
        );
      } else {
        Alert.alert("Stamp Redeemed", `+1 ${one} added successfully.`);
      }
    } catch (e) {
      reportError(e as Error, {
        scope: "useScanHandler",
        action: "redeem_stamp_catch",
      });
      if (isUndecidedRequest(e)) {
        Alert.alert(
          "No Answer From the Server",
          `The ${one} may not have been saved. Please scan the stamp again; it will not be counted twice.`,
        );
      } else {
        Alert.alert("Error", "An error occurred while redeeming the stamp.");
      }
    } finally {
      setScanning(false);
      // Not awaited: the next person can be scanned while the round loads.
      void refreshSafely(refresh);
    }
  };

  const handleBeerLog = async (payload: {
    userId: string;
    eventId?: string;
  }) => {
    if (!currentUser) {
      Alert.alert(
        "Select User",
        `Please select a user in Settings before scanning ${one} QR codes.`,
      );
      setScanning(false);
      return;
    }
    if (
      !validateParticipantQr(
        payload.eventId,
        activeEvent?.id,
        eventPermissions.canManageLogs,
      )
    ) {
      setScanning(false);
      return;
    }

    const effectiveEventId = payload.eventId || activeEvent?.id;
    if (!effectiveEventId) {
      Alert.alert(
        "No Active Round",
        "This QR code is not linked to an active round.",
      );
      setScanning(false);
      return;
    }

    if (effectiveEventId === "local") {
      Alert.alert(
        "You're Offline",
        `QR ${one} logging requires a live round connection.`,
      );
      setScanning(false);
      return;
    }

    if (!eventPermissions.canManageLogs && payload.userId !== currentUser.id) {
      Alert.alert(
        "Not Authorized",
        `Only admins can log ${drinkWord(drink, 0)} for other users.`,
      );
      setScanning(false);
      return;
    }

    if (
      await refuseRemovedMember(
        effectiveEventId,
        payload.userId,
        undefined,
        activeEvent?.drink_mode,
      )
    ) {
      setScanning(false);
      return;
    }

    const beerKey = JSON.stringify([
      payload.userId,
      currentUser.id,
      effectiveEventId,
    ]);
    const previous = unconfirmed.current.get(beerKey);
    const beerId =
      previous && Date.now() - previous.at < UNCONFIRMED_BEER_MS
        ? previous.id
        : createUuid();

    try {
      const result = await addBeer(
        payload.userId,
        currentUser.id,
        effectiveEventId,
        beerId,
      );
      unconfirmed.current.delete(beerKey);
      const newBadges = result?.newBadges || [];

      audioService.playPsst();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => null);

      if (result?.alreadySaved) {
        Alert.alert(
          "Already Saved",
          `The first try had already saved this ${one}. It was not added again.`,
        );
      }
      notifyNewBadges(newBadges, drink.singular);
    } catch (e) {
      reportError(e as Error, {
        scope: "useScanHandler",
        action: "scan_add_beer",
      });
      unconfirmed.current.delete(beerKey);
      if (isUndecidedRequest(e)) {
        unconfirmed.current.set(beerKey, { id: beerId, at: Date.now() });
        Alert.alert(
          "No Answer From the Server",
          `The ${one} may not have been saved. Please scan the code again; it will not be counted twice.`,
        );
      } else if (isRefusedByServer(e) && payload.userId !== currentUser.id) {
        showJoinFirst();
      } else {
        Alert.alert("Error", `Failed to log ${one}. Please try again.`);
      }
    } finally {
      setScanning(false);
      // Not awaited: the next person can be scanned while the round loads.
      void refreshSafely(refresh);
    }
  };

  const handleScan = async (data: string) => {
    if (inFlightRef.current) return;
    const now = Date.now();
    if (
      lastScan.current &&
      lastScan.current.data === data &&
      now - lastScan.current.ts < 800
    ) {
      return;
    }
    lastScan.current = { data, ts: now };
    inFlightRef.current = true;
    try {
      addBreadcrumb("handleScan_start", { dataLength: data?.length });
      const payload = parseScanPayload(data);
      if (payload.type === "unknown") {
        handleUnknownPayload(data);
        return;
      }

      addBreadcrumb(`handleScan_type_${payload.type}`, { payload });

      if (payload.type === "join_event") {
        await handleJoinEvent(payload);
        return;
      }

      if (isRoundExpired(activeEvent)) {
        showRoundExpired(activeEvent, !!eventPermissions.canCloseEvent);
        setScanning(false);
        return;
      }

      if (payload.type === "stamp_redeem") {
        await handleStampRedeem(payload);
        return;
      }

      if (payload.type === "beer_log") {
        await handleBeerLog(payload);
        return;
      }
    } catch (e) {
      addBreadcrumb(
        "handleScan_crash",
        { error: e instanceof Error ? e.message : String(e) },
        "error",
      );
      reportError(e as Error, {
        scope: "useScanHandler",
        action: "handleScan_outer_catch",
      });
      Alert.alert("Error", "Failed to process scan.");
      setScanning(false);
    } finally {
      inFlightRef.current = false;
      addBreadcrumb("handleScan_complete");
    }
  };

  return { handleScan };
}
