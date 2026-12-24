import { NotificationTemplates } from "./notificationTemplates.ts";

export type FetchLike = (
  input: string,
  init?: any,
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<any>;
  text: () => Promise<string>;
}>;

// Only these types are ever delivered. Leader-change and milestone pushes were
// retired (App Store Guideline 1.4.3: no rewarding drinking quantity, see
// migration 20261219002100_retire_quantity_pushes.sql); any such row, or an
// unknown type, is marked processed without sending.
type NotificationType = "admin_broadcast" | "new_round" | "event_poll";

const DEFAULT_PREFS = {
  admin_broadcasts: true,
  new_round: true,
};

// Maximum number of delivery attempts before a notification is marked processed
// and given up on. Bounds retries so a permanently failing send cannot be
// retried forever.
const MAX_SEND_ATTEMPTS = 3;
const EXPO_BATCH_SIZE = 100;
const EXPO_TIMEOUT_MS = 10_000;

const fetchWithTimeout = async (
  fetchFn: FetchLike,
  url: string,
  init: any,
  timeoutMs = EXPO_TIMEOUT_MS,
) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const normalizePrefs = (
  raw: any,
): {
  admin_broadcasts: boolean;
  new_round: boolean;
} => {
  if (!raw || typeof raw !== "object") return DEFAULT_PREFS;
  const admin_broadcasts =
    typeof raw.admin_broadcasts === "boolean"
      ? raw.admin_broadcasts
      : DEFAULT_PREFS.admin_broadcasts;
  const new_round =
    typeof raw.new_round === "boolean"
      ? raw.new_round
      : DEFAULT_PREFS.new_round;
  return { admin_broadcasts, new_round };
};

const notificationTypeOf = (n: any): NotificationType | null => {
  const t = n?.payload?.type;
  if (t === "admin_broadcast" || t === "new_round" || t === "event_poll")
    return t;
  return null;
};

const isExpoPushFailure = (r: any): boolean => {
  if (!r || r.error || r.errors) return true;
  if (r.data?.status === "error") return true;
  if (
    Array.isArray(r.data) &&
    r.data.some((item: any) => item?.status === "error")
  ) {
    return true;
  }
  return false;
};

const isTicketFailure = (ticket: any): boolean => {
  if (!ticket || typeof ticket !== "object") return true;
  if (ticket.status === "error" || ticket.error || ticket.errors) return true;
  return false;
};

const isDeadTicket = (ticket: any): boolean =>
  ticket?.details?.error === "DeviceNotRegistered";

const recipientOf = (n: any) => n?.target_user || n?.payload?.user_id || null;

const buildPushMessage = (n: any, notificationType: NotificationType) => {
  const eventId = n?.event_id || n?.payload?.event_id;

  if (notificationType === "admin_broadcast") {
    const title = n?.payload?.title || "Admin broadcast";
    const body = n?.payload?.body || "";
    const data = {
      ...(n?.payload?.data || {}),
      type: "admin_broadcast",
      event_id: eventId,
    };
    const sound = n?.payload?.sound || "default";
    const priority = n?.payload?.priority || "high";
    return { title, body, data, sound, priority };
  }

  if (notificationType === "event_poll") {
    const title = n?.payload?.title || "New poll";
    const body = n?.payload?.body || "";
    const data = {
      ...(n?.payload?.data || {}),
      type: "event_poll",
      event_id: eventId,
      poll_id: n?.payload?.poll_id,
    };
    const sound = n?.payload?.sound || "default";
    const priority = n?.payload?.priority || "high";
    return { title, body, data, sound, priority };
  }

  const eventName = n?.payload?.event_name || "New round";
  const template = NotificationTemplates.newRound(eventName, eventId);
  return {
    title: template.title,
    body: template.body,
    data: { type: "new_round", event_id: eventId },
    sound: template.sound || "default",
    priority: template.priority || "normal",
  };
};

export async function processNotificationsBatch(opts: {
  fetchFn: FetchLike;
  supabaseUrl: string;
  serviceKey: string;
  expoEndpoint?: string;
  limit?: number;
}) {
  const {
    fetchFn,
    supabaseUrl,
    serviceKey,
    expoEndpoint = "https://exp.host/--/api/v2/push/send",
    limit = 20,
  } = opts;
  // New-style secret keys (sb_secret_...) are not JWTs: the gateway accepts
  // them in `apikey` only and rejects them as a Bearer token. Legacy
  // service_role JWTs still go in both headers.
  const authHeaders: Record<string, string> = { apikey: serviceKey };
  if (serviceKey.startsWith("eyJ")) {
    authHeaders.Authorization = `Bearer ${serviceKey}`;
  }

  // Helper to perform REST fetch with auth
  const restFetch = (path: string, init?: any) => {
    const url = `${supabaseUrl.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
    // Tables live in `public`; the project's default exposed schema may not be.
    const headers = {
      ...(init?.headers || {}),
      ...authHeaders,
      "Accept-Profile": "public",
      "Content-Profile": "public",
    };
    return fetchFn(url, { ...init, headers });
  };

  // Prefer atomic claiming RPC; fall back to plain SELECT when the RPC is not
  // deployed yet (404) so rollout order stays safe.
  let notifyRes = await restFetch("rest/v1/rpc/claim_pending_notifications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_limit: limit }),
  });
  if (notifyRes.status === 404) {
    notifyRes = await restFetch(
      `rest/v1/notifications?processed=eq.false&order=created_at.asc&limit=${limit}`,
    );
  }
  if (!notifyRes.ok) {
    const txt = await notifyRes.text();
    throw new Error(
      `Failed to fetch notifications: ${notifyRes.status} - ${txt}`,
    );
  }
  const notifications = await notifyRes.json();
  if (!Array.isArray(notifications))
    throw new Error("Unexpected notifications response");

  const results: any[] = [];

  for (const n of notifications) {
    const id = n.id;
    const notificationType = notificationTypeOf(n);
    const recipientUserId = recipientOf(n);

    const patchNotification = async (body: Record<string, any>) => {
      try {
        const res = await restFetch(
          `rest/v1/notifications?id=eq.${encodeURIComponent(id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );
        if (!res?.ok) {
          console.warn(
            `[notificationProcessor] PATCH failed for ${id}: status=${res?.status}`,
          );
        }
      } catch (err) {
        console.warn(
          `[notificationProcessor] PATCH error for ${id}:`,
          err instanceof Error ? err.message : String(err),
        );
      }
    };

    const markProcessed = async (extraBody: Record<string, any> = {}) => {
      await patchNotification({
        processed: true,
        processed_at: new Date().toISOString(),
        attempts: (n.attempts || 0) + 1,
        ...extraBody,
      });
    };

    if (!notificationType) {
      await markProcessed();
      results.push({ id, success: true, reason: "retired notification type" });
      continue;
    }

    if (!recipientUserId) {
      await markProcessed();
      results.push({ id, success: false, reason: "missing recipient" });
      continue;
    }

    // Leave the row queued for the next run, within the attempt budget.
    const retryLater = async (reason: string) => {
      const nextAttempts = (n.attempts || 0) + 1;
      if (nextAttempts >= MAX_SEND_ATTEMPTS) {
        await markProcessed();
        results.push({
          id,
          success: false,
          reason: `${reason} (retries exhausted)`,
        });
        return;
      }
      await patchNotification({ attempts: nextAttempts });
      results.push({ id, success: false, reason });
    };

    // Resolve user preferences. Without an answer nothing is sent: the user may
    // have opted out (Guideline 4.5.4).
    let prefs = DEFAULT_PREFS;
    const prefsRes = await restFetch(
      `rest/v1/users?id=eq.${encodeURIComponent(recipientUserId)}&select=notification_prefs&limit=1`,
    );
    const prefsBody = prefsRes.ok
      ? await prefsRes.json().catch(() => null)
      : null;
    if (prefsBody === null) {
      await retryLater("failed to fetch preferences");
      continue;
    }
    const row = Array.isArray(prefsBody) ? prefsBody[0] : null;
    prefs = normalizePrefs(row?.notification_prefs);

    const enabled =
      notificationType === "admin_broadcast" ||
      notificationType === "event_poll"
        ? prefs.admin_broadcasts
        : prefs.new_round;

    if (!enabled) {
      await markProcessed();
      results.push({ id, success: true, reason: "disabled by preference" });
      continue;
    }

    // Fetch tokens
    const tokensRes = await restFetch(
      `rest/v1/device_tokens?user_id=eq.${encodeURIComponent(recipientUserId)}&select=token`,
    );
    if (!tokensRes.ok) {
      await retryLater("failed to fetch tokens");
      continue;
    }

    const tokensBody = await tokensRes.json();
    let pushTokens: string[] = Array.isArray(tokensBody)
      ? tokensBody.map((t: any) => t.token).filter(Boolean)
      : [];
    // A retry only goes to the devices that failed last time. The list only ever
    // narrows the registered tokens, it cannot add a recipient.
    const retryTokens = n.payload?.retry_tokens;
    if (n.attempts > 0 && Array.isArray(retryTokens)) {
      pushTokens = pushTokens.filter((token) => retryTokens.includes(token));
    }

    if (pushTokens.length === 0) {
      // Mark as processed (nothing to send)
      await markProcessed();
      results.push({ id, success: true, reason: "no tokens" });
      continue;
    }

    const message = buildPushMessage(n, notificationType);

    // Send notifications in batches of up to EXPO_BATCH_SIZE messages.
    const sendResults: any[] = [];
    const failedTokens: string[] = [];
    const retryable: string[] = [];
    const deadTokens: string[] = [];

    for (let offset = 0; offset < pushTokens.length; offset += EXPO_BATCH_SIZE) {
      const chunk = pushTokens.slice(offset, offset + EXPO_BATCH_SIZE);
      const messages = chunk.map((token: string) => ({
        to: token,
        title: message.title,
        body: message.body,
        data: message.data,
        sound: message.sound || "default",
        priority: message.priority || "high",
      }));
      const requestBody = messages.length === 1 ? messages[0] : messages;

      let responseBody: any = null;
      let responseOk = false;
      try {
        const res = await fetchWithTimeout(fetchFn, expoEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        });
        responseOk = !!res?.ok;
        responseBody = await res.json().catch(() => null);
      } catch {
        responseBody = null;
      }

      if (!responseOk || isExpoPushFailure({ ...responseBody, data: undefined })) {
        // Whole batch failed at HTTP/network/top-level level -> retry every token.
        sendResults.push(responseBody);
        for (const token of chunk) {
          failedTokens.push(token);
          retryable.push(token);
        }
        continue;
      }

      sendResults.push(responseBody);
      const rawData = responseBody?.data;
      if (Array.isArray(rawData)) {
        if (chunk.length === 1) {
          const token = chunk[0]!;
          if (rawData.some(isTicketFailure)) {
            failedTokens.push(token);
            if (rawData.some(isDeadTicket)) {
              deadTokens.push(token);
            } else {
              retryable.push(token);
            }
          }
        } else {
          for (let i = 0; i < chunk.length; i++) {
            const token = chunk[i]!;
            const ticket = rawData[i];
            if (isTicketFailure(ticket)) {
              failedTokens.push(token);
              if (isDeadTicket(ticket)) {
                deadTokens.push(token);
              } else {
                retryable.push(token);
              }
            }
          }
        }
      } else if (rawData === "ok") {
        // Legacy mock/response format representing success for the request.
      } else if (isTicketFailure(rawData)) {
        for (const token of chunk) {
          failedTokens.push(token);
          if (isDeadTicket(rawData)) {
            deadTokens.push(token);
          } else {
            retryable.push(token);
          }
        }
      }
    }

    // Remove dead tokens so future notifications don't keep hitting them.
    for (const token of new Set(deadTokens)) {
      try {
        const delRes = await restFetch(
          `rest/v1/device_tokens?user_id=eq.${encodeURIComponent(recipientUserId)}&token=eq.${encodeURIComponent(token)}`,
          { method: "DELETE" },
        );
        if (!delRes?.ok) {
          console.warn(
            `[notificationProcessor] Failed to delete dead token: status=${delRes?.status}`,
          );
        }
      } catch (err) {
        console.warn(
          "[notificationProcessor] Dead token DELETE error:",
          err instanceof Error ? err.message : String(err),
        );
      }
    }

    const sendSuccess = failedTokens.length === 0;
    const nextAttempts = (n.attempts || 0) + 1;
    const exhaustedRetries = nextAttempts >= MAX_SEND_ATTEMPTS;

    if (retryable.length === 0 || exhaustedRetries) {
      // Only mark processed once we have delivered (or given up after the retry
      // budget is exhausted). Marking a transiently-failed send as processed
      // would drop it permanently, contradicting the attempts/retry design used
      // by the token-fetch failure path above.
      await markProcessed();
    } else {
      // Transient failure: bump attempts and leave `processed=false` so the next
      // run retries this notification. If some devices are done (delivered or
      // dead), remember the rest so they are not notified again.
      const narrowed = retryable.length < pushTokens.length;
      await patchNotification({
        attempts: nextAttempts,
        ...(narrowed && {
          payload: { ...n.payload, retry_tokens: retryable },
        }),
      });
    }

    results.push({
      id,
      success: sendSuccess,
      reason: sendSuccess
        ? undefined
        : retryable.length === 0
          ? "device not registered"
          : exhaustedRetries
            ? "send failures (retries exhausted)"
            : "send failures (will retry)",
      sendResults,
      failedCount: failedTokens.length,
    });
  }

  return { processed: notifications.length, results };
}
