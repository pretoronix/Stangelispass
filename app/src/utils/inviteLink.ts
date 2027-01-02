import { LEGAL_BASE_URL } from "@/config/legal";

/**
 * Invite link of a round, shown as QR code. iOS opens the app with it; without
 * the app it opens web/legal/public/join.html with the store link.
 *
 * The address must match `associatedDomains` in app.json, and the page the file
 * web/legal/public/.well-known/apple-app-site-association.
 */
const INVITE_PAGE = `${LEGAL_BASE_URL}/join`;
const ROUND_ID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The round stands behind the #: browsers do not send that to the website. */
export const buildInviteLink = (eventId: string): string =>
  `${INVITE_PAGE}#${eventId}`;

/** Whether this is the address of the invite page, with a readable round or not. */
export const isInviteUrl = (url: string): boolean =>
  url.trim().split(/[?#]/)[0]?.replace(/\/$/, "") === INVITE_PAGE;

export const parseInviteLink = (url: string): { eventId: string } | null => {
  if (!isInviteUrl(url)) return null;
  const eventId = url.trim().split("#")[1] ?? "";
  return ROUND_ID_RE.test(eventId) ? { eventId } : null;
};
