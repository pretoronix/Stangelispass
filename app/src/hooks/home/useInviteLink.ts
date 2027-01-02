import { useEffect } from "react";
import { Alert } from "react-native";
import { parseInviteLink } from "@/utils/inviteLink";
import { setPendingInvite, usePendingInvite } from "@/utils/pendingInvite";

interface UseInviteLinkParams {
  /** The profile of this phone and its round are loaded. */
  ready: boolean;
  currentUser: { id: string } | null;
  activeEvent: { id: string; name: string } | null;
  /** Joins like a code scanned in the app; asks for a name without a profile. */
  onJoin: (link: string) => void | Promise<void>;
}

/**
 * Joins the round of an invite link that opened the app. A link can be opened by
 * accident or come from a stranger, so a profile is asked first.
 */
export function useInviteLink({
  ready,
  currentUser,
  activeEvent,
  onJoin,
}: UseInviteLinkParams) {
  const link = usePendingInvite();

  useEffect(() => {
    if (!link || !ready) return;
    setPendingInvite(null);

    if (!currentUser) {
      void onJoin(link);
      return;
    }
    if (activeEvent && activeEvent.id === parseInviteLink(link)?.eventId) {
      return;
    }
    const current =
      activeEvent && activeEvent.id !== "local"
        ? ` "${activeEvent.name}" goes on, but you see the new round from now on.`
        : "";
    Alert.alert(
      "Join Round?",
      `You were invited to a round. Its members will see your name and your drinks in it.${current}`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Join", onPress: () => void onJoin(link) },
      ],
    );
  }, [activeEvent, currentUser, link, onJoin, ready]);
}
