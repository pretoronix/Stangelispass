import { supabase, isSupabaseConfigured } from "./client";
import {
  signInAnonymouslyOnce,
  type AuthClient,
  type AuthSessionResult,
} from "./anonymousSession";

export type { AuthSessionResult } from "./anonymousSession";

/**
 * Anonymous Supabase session per installation.
 *
 * The app has no login by design. To let the server tell installations apart,
 * every install signs in anonymously once (`supabase.auth.signInAnonymously()`);
 * supabase-js persists the session via the SecureStore adapter configured in
 * `./client` and refreshes it automatically. Profiles are owned by that
 * identity (`users.owner_auth_id`), and RPCs / RLS authorize via `auth.uid()`.
 * See docs/architecture/adr-0001-anonymous-auth-profile-ownership.md.
 *
 * Requires "Anonymous Sign-Ins" to be enabled in the Supabase Auth settings.
 */

type EnsureOptions = {
  client?: AuthClient;
  configured?: boolean;
};

/**
 * Resolves to the current auth user id, signing in anonymously if needed.
 * Never throws. Concurrent callers share one sign-in request.
 */
export const ensureAnonymousSession = async ({
  client = supabase as unknown as AuthClient,
  configured = isSupabaseConfigured,
}: EnsureOptions = {}): Promise<AuthSessionResult> => {
  if (!configured) return { ok: false, reason: "unconfigured" };
  return signInAnonymouslyOnce(client);
};

const DEFAULT_RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000, 60_000];

type BootstrapOptions = EnsureOptions & {
  /** Called once with the auth user id when a session is available. */
  onReady?: (userId: string) => void;
  /** Backoff between attempts; the last value repeats until success. */
  retryDelaysMs?: number[];
};

/**
 * Ensures a session on app start and keeps retrying (with backoff) while the
 * device is offline or Supabase is unreachable. Returns a `stop` function.
 */
export const startAuthSessionBootstrap = ({
  onReady,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  ...ensureOptions
}: BootstrapOptions = {}): (() => void) => {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;

  const run = async () => {
    const result = await ensureAnonymousSession(ensureOptions);
    if (stopped) return;
    if (result.ok) {
      onReady?.(result.userId);
      return;
    }
    if (result.reason === "unconfigured") return;

    const delays = retryDelaysMs.length > 0 ? retryDelaysMs : DEFAULT_RETRY_DELAYS_MS;
    const delay = delays[Math.min(failures, delays.length - 1)];
    failures += 1;
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, delay);
  };

  void run();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
  };
};
