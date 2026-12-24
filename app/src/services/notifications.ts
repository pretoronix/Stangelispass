import * as Device from "expo-device";
import { Platform } from "react-native";
import Constants from "expo-constants";
import { supabase } from "./supabase";
import { NotificationTemplates } from "./notificationTemplates";
import { getEventMembers } from "./events";
import { reportError, logExpected } from "@/utils/logger";

const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);

const isMissingTableError = (error: any) =>
  !!error?.code && MISSING_TABLE_CODES.has(error.code);

const loadExpoNotificationsModule = () => {
  const NotificationsImport: any = require("expo-notifications");
  return (
    NotificationsImport?.default?.default ??
    NotificationsImport?.default ??
    NotificationsImport
  );
};

const resolveExpoProjectId = () =>
  (Constants as any)?.expoConfig?.extra?.eas?.projectId ||
  (Constants as any)?.easConfig?.projectId;

const getExpoPushToken = async (Notifications: any, projectId?: string) => {
  const tokenData = projectId
    ? await Notifications.getExpoPushTokenAsync({ projectId })
    : await Notifications.getExpoPushTokenAsync();
  return tokenData?.data ?? null;
};

// `device_tokens` ist für den Anon-Key gesperrt (Migration 017): Push-Token
// aller Nutzer waren sonst öffentlich lesbar. Registrierung und Abmeldung
// laufen deshalb über SECURITY-DEFINER-RPCs, die genau eine Zeile berühren.
const upsertPushToken = async (userId: string, token: string) => {
  const { error } = await (supabase as any).rpc("register_device_token", {
    p_user_id: userId,
    p_token: token,
    p_platform: Platform.OS,
  });
  return error ?? null;
};

const validateBroadcastMessage = (message: string) => {
  if (!message || message.length === 0) {
    return "Message cannot be empty";
  }
  if (message.length > 100) {
    return "Message too long (max 100 characters)";
  }
  return null;
};

const fetchMembershipRole = async (eventId: string, userId: string) => {
  const { data: membership, error } = await (supabase.from("event_memberships") as any)
    .select("role")
    .eq("event_id", eventId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) {
    reportError(error, {
      scope: "notifications",
      action: "fetch_membership_role",
      userId,
      metadata: { eventId },
    });
    throw error;
  }
  return (membership as any)?.role ?? null;
};

const isAdminRole = (role: string | null) =>
  role === "owner" || role === "admin";

const fetchSenderInfo = async (senderId: string) => {
  const { data: sender, error } = await (supabase.from("users") as any)
    .select("name, is_admin")
    .eq("id", senderId)
    .single();
  if (error) {
    reportError(error, {
      scope: "notifications",
      action: "fetch_sender_info",
      userId: senderId,
    });
    throw error;
  }
  return sender
    ? {
        name: (sender as any)?.name ?? null,
        isAdmin: !!(sender as any)?.is_admin,
      }
    : { name: null, isAdmin: false };
};

const fetchBeerParticipantIds = async (eventId: string): Promise<string[]> => {
  try {
    const query = (supabase.from("beers") as any)?.select?.("user_id");
    if (!query || typeof query.eq !== "function") return [];
    const { data, error } = await query.eq("event_id", eventId);
    if (error || !Array.isArray(data)) return [];
    return Array.from(
      new Set(
        data
          .map((row: any) => row?.user_id as string | undefined)
          .filter((id): id is string => !!id),
      ),
    );
  } catch {
    return [];
  }
};

const MISSING_FUNCTION_CODES = new Set(["PGRST202", "42883"]);

const isMissingBackendError = (error: any) =>
  isMissingTableError(error) ||
  (!!error?.code && MISSING_FUNCTION_CODES.has(error.code));

// `notifications` is locked for clients (20261219000600_rls_owner_policies.sql),
// like `device_tokens`. The RPC verifies that this device owns the sender
// profile and that the sender may broadcast in this event. It also leaves out
// people who opted out or were removed from the event, and picks the recipients
// of a new round itself. `count` is the number of queued pushes.
const enqueueNotifications = async (
  type: "admin_broadcast" | "new_round",
  eventId: string,
  senderId: string,
  targetUserIds: string[] | null,
  payload: Record<string, unknown>,
) => {
  const { data, error } = await (supabase as any).rpc(
    "enqueue_event_notifications",
    {
      p_sender_id: senderId,
      p_event_id: eventId,
      p_type: type,
      p_target_user_ids: targetUserIds,
      p_payload: payload,
    },
  );
  return { count: Number(data ?? 0), error: error ?? null };
};

// Register the device for Expo push notifications and store the token in Supabase
export async function registerForPushNotificationsAsync(userId: string) {
  try {
    if (Platform.OS === "web") {
      logExpected("Push notifications not supported on web", "Notifications");
      return null;
    }
    if (!Device.isDevice) {
      logExpected(
        "Push notifications require physical device (simulator detected)",
        "Notifications",
      );
      return null;
    }

    // Load `expo-notifications` lazily to avoid web bundle-time initialization
    // (some builds access `localStorage` during module init).
    // Also: `require()` is easier to mock in Jest than dynamic `import()`.

    const Notifications: any = loadExpoNotificationsModule();

    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== "granted") {
      logExpected("Push notification permission not granted.", "notifications");
      return null;
    }

    const projectId = resolveExpoProjectId();
    if (
      Platform.OS === "android" &&
      typeof Notifications.setNotificationChannelAsync === "function"
    ) {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Default",
        importance: Notifications.AndroidImportance?.DEFAULT ?? 3,
      });
    }
    const token = await getExpoPushToken(Notifications, projectId);
    if (!token) return null;

    // Upsert token into Supabase `device_tokens` table
    const error = await upsertPushToken(userId, token);
    if (error) {
      if (isMissingTableError(error)) {
        logExpected(
          "table `device_tokens` not found. Push token not persisted.",
          "Notifications",
        );
      } else {
        reportError(new Error("Failed to save push token to Supabase"), {
          scope: "notifications",
          action: "register_push_token",
          userId,
          metadata: { cause: (error as any)?.message || String(error) },
        });
      }
      return null;
    }

    return token;
  } catch (err) {
    reportError(new Error("Error registering for push notifications"), {
      scope: "notifications",
      action: "register_push_token",
      userId,
      metadata: { cause: err instanceof Error ? err.message : String(err) },
    });
    return null;
  }
}

export async function unregisterPushToken(userId: string, token: string) {
  try {
    const { error } = await (supabase as any).rpc("unregister_device_token", {
      p_user_id: userId,
      p_token: token,
    });
    if (error) {
      reportError(new Error("Failed to remove push token"), {
        scope: "notifications",
        action: "unregister_push_token",
        userId,
        metadata: { cause: (error as any)?.message || String(error) },
      });
    }
    return !error;
  } catch (err) {
    reportError(new Error("Error removing push token"), {
      scope: "notifications",
      action: "unregister_push_token",
      userId,
      metadata: { cause: err instanceof Error ? err.message : String(err) },
    });
    return false;
  }
}

/**
 * Stop this device receiving a profile's pushes, e.g. after switching away from
 * it. Never prompts for permission and never throws.
 */
export async function unregisterDeviceForProfile(
  userId: string,
): Promise<boolean> {
  try {
    if (Platform.OS === "web" || !Device.isDevice) return false;
    const Notifications: any = loadExpoNotificationsModule();
    const { status } = await Notifications.getPermissionsAsync();
    // Without permission there is no token to read, and no push arrives.
    if (status !== "granted") return false;
    const token = await getExpoPushToken(Notifications, resolveExpoProjectId());
    if (!token) return false;
    return await unregisterPushToken(userId, token);
  } catch (err) {
    reportError(new Error("Error removing push token"), {
      scope: "notifications",
      action: "unregister_push_token",
      userId,
      metadata: { cause: err instanceof Error ? err.message : String(err) },
    });
    return false;
  }
}

/**
 * Send an admin broadcast notification to all active event members
 * @param eventId - The event to broadcast to
 * @param message - The message to send (1-100 characters)
 * @param senderId - The user ID of the sender (must be event admin)
 * @returns Result with success status and recipient count
 */
export async function sendAdminBroadcast(
  eventId: string,
  message: string,
  senderId: string,
): Promise<{ success: boolean; count: number; error?: string }> {
  try {
    // 1. Validate message
    const trimmedMessage = message.trim();
    const validationError = validateBroadcastMessage(trimmedMessage);
    if (validationError) {
      return { success: false, count: 0, error: validationError };
    }

    // 2. Check sender is event admin (or global admin, matching the server RPC)
    const [role, senderInfo] = await Promise.all([
      fetchMembershipRole(eventId, senderId),
      fetchSenderInfo(senderId),
    ]);
    if ((!role || !isAdminRole(role)) && !senderInfo.isAdmin) {
      reportError(new Error("Unauthorized broadcast attempt"), {
        scope: "notifications",
        action: "sendAdminBroadcast",
        userId: senderId,
        metadata: { eventId },
      });
      return {
        success: false,
        count: 0,
        error: "Only event admins can send broadcasts",
      };
    }

    // 3. Get sender name
    const senderName = senderInfo.name;
    if (!senderName) {
      return { success: false, count: 0, error: "Sender not found" };
    }

    // 4. Get all active event members AND users who logged beers in this event (except sender)
    const [members, beerUserIds] = await Promise.all([
      getEventMembers(eventId),
      fetchBeerParticipantIds(eventId),
    ]);
    const recipientIds = Array.from(
      new Set([
        ...members.map((m) => m.user_id),
        ...beerUserIds,
      ]),
    ).filter((id) => !!id && id !== senderId);

    if (recipientIds.length === 0) {
      return { success: true, count: 0 };
    }

    // 5. Create notification template
    const template = NotificationTemplates.adminBroadcast(
      trimmedMessage,
      senderName,
      eventId,
    );

    // 6. Enqueue notifications in batches of <= 1000 recipients
    const BROADCAST_CHUNK_SIZE = 1000;
    const payload = {
      type: "admin_broadcast",
      title: template.title,
      body: template.body,
      data: template.data,
      priority: template.priority || "normal",
      sender_id: senderId,
    };
    let totalCount = 0;
    for (let i = 0; i < recipientIds.length; i += BROADCAST_CHUNK_SIZE) {
      const chunk = recipientIds.slice(i, i + BROADCAST_CHUNK_SIZE);
      const { count, error: insertError } = await enqueueNotifications(
        "admin_broadcast",
        eventId,
        senderId,
        chunk,
        payload,
      );
      if (insertError) {
        if (isMissingBackendError(insertError)) {
          reportError(
            new Error(
              "Cannot send broadcast: notifications backend (enqueue_event_notifications) is not available.",
            ),
            { scope: "notifications", action: "replace_console" },
          );
          return {
            success: false,
            count: 0,
            error: "Notifications are not available",
          };
        }
        throw insertError;
      }
      totalCount += count;
    }

    return { success: true, count: totalCount };
  } catch (err: any) {
    reportError(err, {
      scope: "notifications",
      action: "sendAdminBroadcast",
      userId: senderId,
      metadata: { eventId },
    });
    return {
      success: false,
      count: 0,
      error: err.message || "Failed to send broadcast",
    };
  }
}

/**
 * Enqueue "new round started" notifications. The server picks the recipients:
 * opted-in people who shared an earlier event with the host.
 */
export async function enqueueNewRoundNotifications(
  eventId: string,
  eventName: string,
  senderId: string,
): Promise<{ success: boolean; count: number; error?: string }> {
  try {
    const template = NotificationTemplates.newRound(eventName, eventId);
    const payload = {
      type: "new_round",
      title: template.title,
      body: template.body,
      data: template.data,
      event_name: eventName,
      priority: template.priority || "normal",
      sender_id: senderId,
    };

    const { count, error: insertError } = await enqueueNotifications(
      "new_round",
      eventId,
      senderId,
      null,
      payload,
    );

    if (insertError) {
      if (isMissingBackendError(insertError)) {
        reportError(
          new Error(
            "Cannot enqueue new round notifications: notifications backend (enqueue_event_notifications) is not available.",
          ),
          {
            scope: "notifications",
            action: "enqueue_new_round",
          },
        );
        return {
          success: false,
          count: 0,
          error: "Notifications are not available",
        };
      }
      throw insertError;
    }

    return { success: true, count };
  } catch (err: any) {
    reportError(err, {
      scope: "notifications",
      action: "enqueue_new_round",
      userId: senderId,
      metadata: { eventId },
    });
    return {
      success: false,
      count: 0,
      error: err.message || "Failed to enqueue new round notifications",
    };
  }
}
