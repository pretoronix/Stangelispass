import { isInviteUrl, parseInviteLink } from "@/utils/inviteLink";
import { setPendingInvite } from "@/utils/pendingInvite";

/**
 * Called by Expo Router for every link that opens the app; returns the screen to
 * show. An invitation is kept for the Home screen (useInviteLink).
 */
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  if (!isInviteUrl(path)) return path;
  if (parseInviteLink(path)) setPendingInvite(path);
  return "/";
}
