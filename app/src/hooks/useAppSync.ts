import { useEffect, useRef, useState, useCallback } from "react";
import { Alert, AppState } from "react-native";
import { supabase } from "@/services/supabase";
import { reportError } from "@/utils/logger";
import { assertSupabaseConfigured } from "@/utils/preflight";
import {
  subscribeUsersAndEvents,
  subscribeEventMemberships,
  subscribeOwnMemberships,
} from "@/providers/appProviderLifecycle";
import { buildLocalEvent } from "@/providers/appProviderUtils";
import { Event } from "@/services/supabase";

const RECONNECT_INTERVAL_MS = 15_000;

// Lightweight health check; throws while the database is unreachable. The client
// sends it with the session, so signing in is part of being reachable.
const checkDatabase = async () => {
  const { error } = await (supabase as any)
    .from("users")
    .select("id", { head: true, count: "exact" });
  if (error) throw error;
};

interface UseAppSyncParams {
  refreshUsers: () => Promise<void>;
  refreshActiveEvent: () => Promise<void>;
  refreshEventMembers: () => Promise<void>;
  refreshEventAccess: () => Promise<void>;
  /** Loads again which round the profile is in, and who is in it. */
  refreshMemberships?: () => Promise<void>;
  activeEventId?: string;
  currentUserId?: string;
  isOnline?: boolean;
  /** Without a session the server shows and reports nothing. */
  sessionReady?: boolean;
}

export function useAppSync({
  refreshUsers,
  refreshActiveEvent,
  refreshEventMembers,
  refreshEventAccess,
  refreshMemberships,
  activeEventId,
  currentUserId,
  isOnline = true,
  sessionReady = true,
}: UseAppSyncParams) {
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);
  const [remoteAvailable, setRemoteAvailable] = useState(true);
  const [localActiveEventOverride, setLocalActiveEventOverride] =
    useState<Event | null>(null);
  const configAlertShown = useRef(false);

  const markRemoteAvailable = useCallback(() => {
    setRemoteAvailable(true);
    // The placeholder round would hide the real active round.
    setLocalActiveEventOverride((prev) => (prev?.id === "local" ? null : prev));
  }, []);

  useEffect(() => {
    let mounted = true;
    let configured = false;
    try {
      configured = assertSupabaseConfigured();
    } catch (e) {
      reportError(e, { scope: "useAppSync", action: "supabase_config" });
    }
    setSupabaseConfigured(configured);

    if (!configured) {
      setRemoteAvailable(false);
      setLocalActiveEventOverride((prev) => prev || buildLocalEvent());
      if (!configAlertShown.current) {
        configAlertShown.current = true;
        Alert.alert(
          "Configuration Required",
          "Supabase is not configured. The app will run in offline mode.",
        );
      }
      return () => {
        mounted = false;
      };
    }

    void (async () => {
      try {
        await checkDatabase();
        if (!mounted) return;
        markRemoteAvailable();
      } catch (e) {
        if (!mounted) return;
        reportError(e, { scope: "useAppSync", action: "db_health_check" });
        setRemoteAvailable(false);
        setLocalActiveEventOverride((prev) => prev || buildLocalEvent());
      }
    })();

    // Load (again) once the session exists. Errors are handled inside the
    // callbacks.
    let unsubscribe: (() => void) | undefined;
    if (sessionReady) {
      void refreshUsers();
      void refreshActiveEvent();
      unsubscribe = subscribeUsersAndEvents(refreshUsers, refreshActiveEvent);
    }
    return () => {
      mounted = false;
      try {
        unsubscribe?.();
      } catch (e) {
        reportError(e, {
          scope: "useAppSync",
          action: "unsubscribe_cleanup_failure",
        });
      }
    };
  }, [refreshUsers, refreshActiveEvent, markRemoteAvailable, sessionReady]);

  // Sync remoteAvailable down when device connectivity drops.
  useEffect(() => {
    if (!supabaseConfigured) return;
    if (!isOnline) {
      setRemoteAvailable(false);
      setLocalActiveEventOverride((prev) => prev || buildLocalEvent());
    }
  }, [supabaseConfigured, isOnline]);

  // Keep checking while offline, so the app leaves the local round by itself.
  useEffect(() => {
    if (!supabaseConfigured || remoteAvailable) return;
    let active = true;
    let checking = false;
    const timer = setInterval(() => {
      if (checking) return;
      checking = true;
      checkDatabase()
        .then(
          () => {
            if (!active) return;
            markRemoteAvailable();
            void refreshUsers();
            void refreshActiveEvent();
          },
          () => undefined, // still offline; the first failure was reported
        )
        .finally(() => {
          checking = false;
        });
    }, RECONNECT_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [
    supabaseConfigured,
    remoteAvailable,
    markRemoteAvailable,
    refreshUsers,
    refreshActiveEvent,
  ]);

  // Handle membership subscriptions when event changes
  useEffect(() => {
    if (!activeEventId || !sessionReady) return;
    return subscribeEventMemberships(
      activeEventId,
      refreshEventMembers,
      refreshEventAccess,
    );
  }, [activeEventId, refreshEventMembers, refreshEventAccess, sessionReady]);

  // Joining, being added and being removed change which round is shown.
  useEffect(() => {
    if (!currentUserId || !refreshMemberships || !sessionReady) return;
    // The round saved by the last start counts as fresh for a few seconds, but
    // may have ended since. The load above can run before the profile is known.
    void refreshMemberships();
    const unsubscribe = subscribeOwnMemberships(
      currentUserId,
      refreshMemberships,
    );
    // Changes made while the app was in the background are not reported.
    let inBackground = false;
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "background") inBackground = true;
      if (state !== "active" || !inBackground) return;
      inBackground = false;
      void refreshMemberships();
    });
    return () => {
      unsubscribe();
      appState.remove();
    };
  }, [currentUserId, refreshMemberships, sessionReady]);

  return {
    supabaseConfigured,
    remoteAvailable,
    localActiveEventOverride,
    setLocalActiveEventOverride,
    setRemoteAvailable,
  };
}
