import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { supabase, isSupabaseConfigured } from "@/services/client";
import { audioService } from "@/services/audio";
import { useApp } from "@/providers/AppProvider";
import { useBlockedUsers } from "@/hooks/useModeration";
import {
  PROST_BANNER_DURATION_MS,
  PROST_COOLDOWN_MS,
  PROST_RECEIVE_COOLDOWN_MS,
  addProstSender,
  formatProstBannerText,
  getCooldownRemainingMs,
  parseProstPayload,
  sanitizeSenderName,
  shouldAcceptProst,
  type ProstSender,
} from "@/utils/liveProst";

export interface ProstContextValue {
  /** Active coalesced toast message, or null when hidden. */
  bannerText: string | null;
  /** True when the current banner came from someone else (enables "Prost back!"). */
  canProstBack: boolean;
  /** True when the user can trigger a "Prost!" toast right now. */
  canSendProst: boolean;
  /** True when the Prost! button should be shown (active online round + signed-in profile). */
  isProstAvailable: boolean;
  /** Whole seconds remaining on sender cooldown (0 when ready). */
  cooldownSeconds: number;
  sendProst: () => void;
  dismissBanner: () => void;
}

const DEFAULT_VALUE: ProstContextValue = {
  bannerText: null,
  canProstBack: false,
  canSendProst: false,
  isProstAvailable: false,
  cooldownSeconds: 0,
  sendProst: () => {},
  dismissBanner: () => {},
};

const ProstContext = createContext<ProstContextValue>(DEFAULT_VALUE);

export function ProstProvider({ children }: { children: React.ReactNode }) {
  const { activeEvent, currentUser } = useApp();
  const eventId =
    activeEvent?.id && activeEvent.id !== "local" ? activeEvent.id : undefined;
  const isProstAvailable = !!eventId && !!currentUser && isSupabaseConfigured;

  const { data: blockedUsers = [] } = useBlockedUsers(
    isProstAvailable,
    currentUser?.id,
  );
  const blockedIdsRef = useRef<string[]>([]);
  blockedIdsRef.current = blockedUsers.map((b) => b.userId);

  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;

  const channelRef = useRef<any>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSoundAtRef = useRef<number>(0);

  const [senders, setSenders] = useState<ProstSender[]>([]);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const dismissBanner = useCallback(() => {
    clearHideTimer();
    setSenders([]);
  }, [clearHideTimer]);

  const showToast = useCallback(
    (sender: ProstSender, forceAudio: boolean) => {
      setSenders((prev) => addProstSender(prev, sender));
      clearHideTimer();
      hideTimerRef.current = setTimeout(() => {
        setSenders([]);
        hideTimerRef.current = null;
      }, PROST_BANNER_DURATION_MS);

      const now = Date.now();
      if (
        forceAudio ||
        now - lastSoundAtRef.current >= PROST_RECEIVE_COOLDOWN_MS
      ) {
        lastSoundAtRef.current = now;
        audioService.playClink().catch(() => null);
      }
    },
    [clearHideTimer],
  );

  // Tick sender cooldown once per second while active.
  useEffect(() => {
    if (lastSentAt === null) {
      setCooldownSeconds(0);
      return;
    }
    const update = () => {
      const remaining = getCooldownRemainingMs(lastSentAt);
      const secs = Math.ceil(remaining / 1000);
      setCooldownSeconds(secs);
      if (remaining <= 0) {
        setLastSentAt(null);
      }
    };
    update();
    const interval = setInterval(update, 500);
    return () => clearInterval(interval);
  }, [lastSentAt]);

  // Subscribe to one dedicated broadcast channel for the active online round.
  useEffect(() => {
    dismissBanner();
    setLastSentAt(null);
    setCooldownSeconds(0);
    channelRef.current = null;

    if (!eventId || !isSupabaseConfigured) return;
    if (typeof (supabase as any)?.channel !== "function") return;

    const channel = (supabase as any)
      .channel(`round_prost_${eventId}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "prost" }, (message: any) => {
        const parsed = parseProstPayload(message?.payload ?? message);
        if (!parsed) return;
        if (
          !shouldAcceptProst(parsed, {
            selfId: currentUserRef.current?.id,
            blockedUserIds: blockedIdsRef.current,
          })
        ) {
          return;
        }
        showToast({ id: parsed.senderId, name: parsed.senderName }, false);
      })
      .subscribe();

    channelRef.current = channel;

    return () => {
      clearHideTimer();
      channelRef.current = null;
      if (typeof (supabase as any)?.removeChannel === "function") {
        (supabase as any).removeChannel(channel);
      }
    };
  }, [eventId, clearHideTimer, dismissBanner, showToast]);

  const sendProst = useCallback(() => {
    const user = currentUserRef.current;
    if (!eventId || !user || !isSupabaseConfigured) return;
    const now = Date.now();
    if (getCooldownRemainingMs(lastSentAt, now) > 0) return;

    const senderName = sanitizeSenderName(user.name);
    setLastSentAt(now);
    setCooldownSeconds(Math.ceil(PROST_COOLDOWN_MS / 1000));
    showToast({ id: user.id, name: senderName }, true);

    const channel = channelRef.current;
    if (channel && typeof channel.send === "function") {
      Promise.resolve(
        channel.send({
          type: "broadcast",
          event: "prost",
          payload: {
            senderId: user.id,
            senderName,
            sentAt: now,
          },
        }),
      ).catch(() => null);
    }
  }, [eventId, lastSentAt, showToast]);

  const bannerText = useMemo(
    () => (senders.length > 0 ? formatProstBannerText(senders) : null),
    [senders],
  );

  const canSendProst = isProstAvailable && cooldownSeconds === 0;
  const canProstBack =
    canSendProst &&
    senders.some((sender) => sender.id !== currentUser?.id);

  const value = useMemo<ProstContextValue>(
    () => ({
      bannerText,
      canProstBack,
      canSendProst,
      isProstAvailable,
      cooldownSeconds,
      sendProst,
      dismissBanner,
    }),
    [
      bannerText,
      canProstBack,
      canSendProst,
      isProstAvailable,
      cooldownSeconds,
      sendProst,
      dismissBanner,
    ],
  );

  return (
    <ProstContext.Provider value={value}>{children}</ProstContext.Provider>
  );
}

export function useProst(): ProstContextValue {
  return useContext(ProstContext);
}
