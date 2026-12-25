/** Sender cooldown between two "Prost!" broadcasts from the same device. */
export const PROST_COOLDOWN_MS = 15_000;
/** Minimum gap between two received clink audio/haptic triggers. */
export const PROST_RECEIVE_COOLDOWN_MS = 3_000;
/** How long the live "Prost!" banner stays visible before auto-dismissing. */
export const PROST_BANNER_DURATION_MS = 3_500;
/** Discard stale broadcasts older than this (protects against reconnect replays). */
export const PROST_MAX_AGE_MS = 30_000;

const MAX_SENDER_NAME_LENGTH = 40;

export type ProstSender = {
  id: string;
  name: string;
};

export type ProstPayload = {
  senderId: string;
  senderName: string;
  sentAt: number;
};

export const sanitizeSenderName = (name: unknown): string => {
  if (typeof name !== "string") return "Someone";
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed) return "Someone";
  const chars = Array.from(trimmed);
  return chars.length > MAX_SENDER_NAME_LENGTH
    ? `${chars.slice(0, MAX_SENDER_NAME_LENGTH - 1).join("")}…`
    : trimmed;
};

export const parseProstPayload = (
  raw: unknown,
  now: number = Date.now(),
): ProstPayload | null => {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.senderId !== "string" ||
    candidate.senderId.trim().length === 0
  ) {
    return null;
  }
  const sentAt =
    typeof candidate.sentAt === "number" && Number.isFinite(candidate.sentAt)
      ? candidate.sentAt
      : null;
  if (sentAt === null || Math.abs(now - sentAt) > PROST_MAX_AGE_MS) {
    return null;
  }
  return {
    senderId: candidate.senderId.trim(),
    senderName: sanitizeSenderName(candidate.senderName),
    sentAt,
  };
};

export const shouldAcceptProst = (
  payload: ProstPayload,
  opts: { selfId?: string | null; blockedUserIds?: string[] },
): boolean => {
  if (opts.selfId && payload.senderId === opts.selfId) return false;
  if (opts.blockedUserIds?.includes(payload.senderId)) return false;
  return true;
};

export const addProstSender = (
  current: ProstSender[],
  next: ProstSender,
): ProstSender[] => {
  if (current.some((s) => s.id === next.id)) {
    return current.map((s) => (s.id === next.id ? next : s));
  }
  return [...current, next];
};

export type FormatProstBannerOptions = {
  toastWord?: string;
  toastVerb?: string;
};

export const formatProstBannerText = (
  senders: ProstSender[],
  options?: FormatProstBannerOptions,
): string => {
  const [first, second] = senders;
  if (!first) return "";
  const toastWord = options?.toastWord || "Prost!";
  const toastVerb = options?.toastVerb || "raised a glass";
  if (!second) {
    return `${first.name} ${toastVerb} — ${toastWord}`;
  }
  if (senders.length === 2) {
    return `${first.name} & ${second.name} ${toastVerb} — ${toastWord}`;
  }
  const others = senders.length - 1;
  return `${first.name} + ${others} others — ${toastWord}`;
};

export const getCooldownRemainingMs = (
  lastSentAt: number | null,
  now: number = Date.now(),
): number => {
  if (lastSentAt === null) return 0;
  return Math.max(0, PROST_COOLDOWN_MS - (now - lastSentAt));
};
