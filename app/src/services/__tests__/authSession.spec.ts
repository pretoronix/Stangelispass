import {
  ensureAnonymousSession,
  startAuthSessionBootstrap,
} from "@/services/authSession";

/**
 * Every installation gets an anonymous Supabase session on start
 * (docs/architecture/adr-0001-anonymous-auth-profile-ownership.md). The server
 * authorizes RPCs and RLS writes via `auth.uid()`, so without a session the
 * app can only read. Bootstrapping must never crash the app and must retry
 * when the device is offline.
 */

const makeClient = (overrides: Partial<Record<string, jest.Mock>> = {}) => ({
  auth: {
    getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
    signInAnonymously: jest.fn().mockResolvedValue({
      data: { user: { id: "anon-1" }, session: { user: { id: "anon-1" } } },
      error: null,
    }),
    ...overrides,
  },
});

describe("ensureAnonymousSession", () => {
  test("reuses a persisted session instead of signing in again", async () => {
    const client = makeClient({
      getSession: jest.fn().mockResolvedValue({
        data: { session: { user: { id: "existing" } } },
        error: null,
      }),
    });

    await expect(ensureAnonymousSession({ client })).resolves.toEqual({
      ok: true,
      userId: "existing",
    });
    expect(client.auth.signInAnonymously).not.toHaveBeenCalled();
  });

  test("signs in anonymously when there is no session", async () => {
    const client = makeClient();

    await expect(ensureAnonymousSession({ client })).resolves.toEqual({
      ok: true,
      userId: "anon-1",
    });
    expect(client.auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  test("reports failure instead of throwing when sign-in returns an error", async () => {
    const client = makeClient({
      signInAnonymously: jest.fn().mockResolvedValue({
        data: { user: null, session: null },
        error: { message: "Anonymous sign-ins are disabled" },
      }),
    });

    await expect(ensureAnonymousSession({ client })).resolves.toEqual({
      ok: false,
      reason: "failed",
    });
  });

  test("reports failure instead of throwing when offline", async () => {
    const client = makeClient({
      getSession: jest.fn().mockRejectedValue(new TypeError("Network request failed")),
    });

    await expect(ensureAnonymousSession({ client })).resolves.toEqual({
      ok: false,
      reason: "failed",
    });
  });

  // A second identity would not own the profiles and rounds of the first.
  test("keeps the identity when the stored session cannot be refreshed", async () => {
    const client = makeClient({
      getSession: jest.fn().mockResolvedValue({
        data: { session: null },
        error: { name: "AuthRetryableFetchError", message: "Network request failed" },
      }),
    });

    await expect(ensureAnonymousSession({ client })).resolves.toEqual({
      ok: false,
      reason: "failed",
    });
    expect(client.auth.signInAnonymously).not.toHaveBeenCalled();
  });

  test("does nothing when Supabase is not configured (noop client)", async () => {
    const client = makeClient();

    await expect(
      ensureAnonymousSession({ client, configured: false }),
    ).resolves.toEqual({ ok: false, reason: "unconfigured" });
    expect(client.auth.getSession).not.toHaveBeenCalled();
  });

  test("concurrent callers share one sign-in", async () => {
    const client = makeClient();

    const [a, b] = await Promise.all([
      ensureAnonymousSession({ client }),
      ensureAnonymousSession({ client }),
    ]);

    expect(a).toEqual({ ok: true, userId: "anon-1" });
    expect(b).toEqual({ ok: true, userId: "anon-1" });
    expect(client.auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });
});

describe("startAuthSessionBootstrap", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const flush = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  test("retries after a failure and reports the session once ready", async () => {
    const signIn = jest
      .fn()
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({
        data: { user: { id: "anon-2" }, session: { user: { id: "anon-2" } } },
        error: null,
      });
    const client = makeClient({ signInAnonymously: signIn });
    const onReady = jest.fn();

    startAuthSessionBootstrap({ client, onReady, retryDelaysMs: [1000] });
    await flush();
    expect(onReady).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1000);
    await flush();

    expect(signIn).toHaveBeenCalledTimes(2);
    expect(onReady).toHaveBeenCalledWith("anon-2");
  });

  test("stop() cancels pending retries", async () => {
    const signIn = jest.fn().mockRejectedValue(new TypeError("offline"));
    const client = makeClient({ signInAnonymously: signIn });

    const stop = startAuthSessionBootstrap({ client, retryDelaysMs: [1000] });
    await flush();
    stop();
    jest.advanceTimersByTime(10_000);
    await flush();

    expect(signIn).toHaveBeenCalledTimes(1);
  });

  test("does not retry when Supabase is not configured", async () => {
    const client = makeClient();
    const onReady = jest.fn();

    startAuthSessionBootstrap({ client, configured: false, onReady });
    jest.advanceTimersByTime(120_000);
    await flush();

    expect(client.auth.getSession).not.toHaveBeenCalled();
    expect(onReady).not.toHaveBeenCalled();
  });
});
