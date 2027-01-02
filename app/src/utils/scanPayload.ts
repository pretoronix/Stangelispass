import { QR_ACTIONS } from "@/constants/qr";
import { parseInviteLink } from "@/utils/inviteLink";

export type ParsedScanPayload =
  | {
      type: "join_event";
      eventId?: string;
      eventName?: string;
      version?: number;
    }
  | { type: "stamp_redeem"; stampId: string; version?: number }
  | { type: "beer_log"; userId: string; eventId?: string; version?: number }
  | { type: "unknown" };

const MAX_QR_PAYLOAD_LENGTH = 2048;
const MAX_EVENT_NAME_LENGTH = 80;
const LIKELY_ID_RE = /^[0-9a-fA-F-]{8,}$/;
const JOIN_EVENT_ID_RE = /^[0-9a-zA-Z_-]+$/;
const HAS_HEX_RE = /[0-9a-fA-F]/;
const HAS_ALNUM_RE = /[0-9a-zA-Z]/;

const isLikelyId = (value: string | undefined) => {
  if (!value) return false;
  return LIKELY_ID_RE.test(value) && HAS_HEX_RE.test(value);
};

const isValidJoinEventId = (value: string | undefined) => {
  if (!value) return false;
  return JOIN_EVENT_ID_RE.test(value) && HAS_ALNUM_RE.test(value);
};

const isLikelyStampId = (value: string | undefined) => {
  if (!value) return false;
  return LIKELY_ID_RE.test(value) && HAS_HEX_RE.test(value);
};

export function parseScanPayload(raw: string): ParsedScanPayload {
  if (!raw || typeof raw !== "string") {
    return { type: "unknown" };
  }
  if (raw.length > MAX_QR_PAYLOAD_LENGTH) {
    return { type: "unknown" };
  }

  const invite = parseInviteLink(raw);
  if (invite) return { type: "join_event", eventId: invite.eventId };

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { type: "unknown" };

    const version = typeof parsed.v === "number" ? parsed.v : undefined;

    // Invite code of app versions before the invite link.
    if (parsed.type === QR_ACTIONS.JOIN_EVENT) {
      if (parsed.expire !== undefined && parsed.expire !== null) {
        const expireMs =
          typeof parsed.expire === "number"
            ? parsed.expire
            : typeof parsed.expire === "string"
              ? Date.parse(parsed.expire)
              : NaN;
        if (!Number.isFinite(expireMs) || expireMs < Date.now()) {
          return { type: "unknown" };
        }
      }
      // "local" is the offline placeholder round, not one that can be joined.
      let eventId: string | undefined;
      if (parsed.eventId !== undefined && parsed.eventId !== null) {
        if (typeof parsed.eventId !== "string") {
          return { type: "unknown" };
        }
        const trimmedEventId = parsed.eventId.trim();
        if (
          !trimmedEventId ||
          trimmedEventId === "local" ||
          !isValidJoinEventId(trimmedEventId)
        ) {
          return { type: "unknown" };
        }
        eventId = trimmedEventId;
      }
      const eventName =
        typeof parsed.eventName === "string"
          ? parsed.eventName.trim().slice(0, MAX_EVENT_NAME_LENGTH) || undefined
          : undefined;
      return {
        type: "join_event",
        eventId,
        eventName,
        version,
      };
    }

    // Newer versioned or standard STAMP_BEER payload
    if (parsed.type === QR_ACTIONS.STAMP_BEER) {
      // Case 1: Pre-generated stamp for redemption
      if (typeof parsed.stampId === "string") {
        const stampId = parsed.stampId.trim();
        if (!isLikelyStampId(stampId)) return { type: "unknown" };
        return { type: "stamp_redeem", stampId, version };
      }

      // Case 2: Logging a beer for a user
      if (typeof parsed.userId === "string") {
        const userId = parsed.userId.trim();
        const eventId =
          typeof parsed.eventId === "string"
            ? parsed.eventId.trim()
            : undefined;
        if (!isLikelyId(userId)) return { type: "unknown" };
        if (eventId && !isLikelyId(eventId)) return { type: "unknown" };
        return { type: "beer_log", userId, eventId, version };
      }
    }

    if (parsed.type === QR_ACTIONS.PARTICIPANT_LOG) {
      if (
        typeof parsed.userId !== "string" ||
        typeof parsed.eventId !== "string"
      ) {
        return { type: "unknown" };
      }
      const userId = parsed.userId.trim();
      const eventId = parsed.eventId.trim();
      if (!isLikelyId(userId) || !isLikelyId(eventId)) {
        return { type: "unknown" };
      }
      return { type: "beer_log", userId, eventId, version };
    }

    if (typeof parsed.type === "string") {
      return { type: "unknown" };
    }

    // Legacy/Implicit beer log payload (no type field, just userId/eventId)
    if (typeof parsed.userId === "string") {
      const userId = parsed.userId.trim();
      const eventId =
        typeof parsed.eventId === "string" ? parsed.eventId.trim() : undefined;
      if (isLikelyId(userId)) {
        if (eventId && !isLikelyId(eventId)) return { type: "unknown" };
        return { type: "beer_log", userId, eventId, version };
      }
    }
  } catch (_err) {
    // Fall through to legacy pipe-separated payload parsing.
  }

  // Legacy format: userId|eventId
  if (raw.includes("|")) {
    const parts = raw.split("|");
    if (parts.length !== 2) return { type: "unknown" };
    const [userId, eventId] = parts;
    const trimmedUserId = userId?.trim();
    if (trimmedUserId && isLikelyId(trimmedUserId)) {
      const trimmedEventId = eventId?.trim();
      const safeEventId =
        trimmedEventId && trimmedEventId.length > 0
          ? trimmedEventId
          : undefined;
      if (safeEventId && !isLikelyId(safeEventId)) return { type: "unknown" };
      return {
        type: "beer_log",
        userId: trimmedUserId,
        eventId: safeEventId,
      };
    }
  }

  return { type: "unknown" };
}
