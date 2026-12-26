import { logWarn } from "@/utils/logger";

/**
 * Signing in anonymously, without a dependency on `./client`: the client itself
 * waits for this session (see `./sessionFetch`). App code uses `./authSession`.
 */

export type AuthSessionResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "unconfigured" | "failed" };

export type AuthClient = {
  auth: {
    getSession: () => Promise<any>;
    signInAnonymously?: () => Promise<any>;
  };
};

const inFlight = new WeakMap<object, Promise<AuthSessionResult>>();

const signInFailed = (error: string): AuthSessionResult => {
  logWarn("Anonymous sign-in failed", {
    scope: "auth",
    action: "sign_in_anonymously",
    metadata: { error },
  });
  return { ok: false, reason: "failed" };
};

const signInOrReuse = async (client: AuthClient): Promise<AuthSessionResult> => {
  try {
    const { data, error: sessionError } =
      (await client.auth.getSession()) ?? {};
    const existingId: string | undefined = data?.session?.user?.id;
    if (existingId) return { ok: true, userId: existingId };
    // There is an identity, it just could not be refreshed. A new one would
    // lose the profiles and rounds of this installation, so try again later.
    if (sessionError) return signInFailed(sessionError.message);

    const { data: signIn, error } =
      (await client.auth.signInAnonymously!()) ?? {};
    const userId: string | undefined =
      signIn?.user?.id ?? signIn?.session?.user?.id;
    if (error || !userId) {
      return signInFailed(error?.message ?? "no user returned");
    }
    return { ok: true, userId };
  } catch (e) {
    return signInFailed(e instanceof Error ? e.message : String(e));
  }
};

/** Never throws. Concurrent callers share one sign-in request per client. */
export const signInAnonymouslyOnce = async (
  client: AuthClient,
): Promise<AuthSessionResult> => {
  if (typeof client?.auth?.signInAnonymously !== "function") {
    return { ok: false, reason: "unconfigured" };
  }

  const pending = inFlight.get(client);
  if (pending) return pending;

  const attempt = signInOrReuse(client).finally(() => inFlight.delete(client));
  inFlight.set(client, attempt);
  return attempt;
};
