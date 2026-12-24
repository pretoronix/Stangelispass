/**
 * @jest-environment node
 */
import { handleVerifyIapRequest, type VerifyIapDeps } from "../handler.ts";
import { verifyAppleSignedPayload } from "../appleJws.ts";
import { derOf, signTestJws } from "./helpers/signJws";

const AUTH_UID = "aaaaaaaa-0000-4000-8000-000000000001";
const PROFILE = "a0000000-0000-4000-8000-0000000000a1";
const OTHER_PROFILE = "b0000000-0000-4000-8000-0000000000b1";

const basePayload = {
  transactionId: "2000000123456789",
  originalTransactionId: "2000000123456789",
  bundleId: "com.stangelispass.app",
  productId: "com.stangelispass.app.eventpass.1",
  type: "Consumable",
  environment: "Sandbox",
  quantity: 1,
  purchaseDate: Date.parse("2027-01-01T10:00:00Z"),
  signedDate: Date.parse("2027-01-01T10:00:01Z"),
};

type RpcResult = { status: number; body: unknown };

function makeDeps(opts: { user?: { status: number; body: unknown }; rpc?: RpcResult } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchMock = jest.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    if (url.endsWith("/auth/v1/user")) {
      const u = opts.user ?? { status: 200, body: { id: AUTH_UID } };
      return new Response(JSON.stringify(u.body), { status: u.status });
    }
    if (url.endsWith("/rest/v1/rpc/process_iap_transaction")) {
      const r = opts.rpc ?? { status: 200, body: { ok: true, status: "granted" } };
      return new Response(JSON.stringify(r.body), { status: r.status });
    }
    return new Response("not found", { status: 404 });
  });
  const deps: VerifyIapDeps = {
    config: {
      supabaseUrl: "https://project.supabase.co",
      anonKey: "anon-key",
      serviceRoleKey: "service-key",
      bundleId: "com.stangelispass.app",
      allowedEnvironments: ["Production", "Sandbox"],
    },
    fetch: fetchMock as unknown as typeof fetch,
    verifyJws: (jws) => verifyAppleSignedPayload(jws, { trustedRoots: [derOf("root")] }),
  };
  const rpcBody = () => {
    const call = calls.find((c) => c.url.endsWith("/rpc/process_iap_transaction"));
    return call ? JSON.parse(String(call.init.body)) : undefined;
  };
  return { deps, calls, rpcBody, fetchMock };
}

const request = (body: unknown, headers: Record<string, string> = { Authorization: "Bearer user-jwt" }) =>
  new Request("https://project.supabase.co/functions/v1/verify-iap-purchase", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const call = async (body: unknown, deps: VerifyIapDeps, headers?: Record<string, string>) => {
  const res = await handleVerifyIapRequest(request(body, headers), deps);
  return { status: res.status, json: await res.json() };
};

describe("verify-iap-purchase handler", () => {
  it("verifies the transaction, resolves the caller and grants via the service role", async () => {
    const { deps, calls, rpcBody } = makeDeps();
    const signedTransaction = await signTestJws(basePayload);
    const res = await call({ signedTransaction, profileId: PROFILE }, deps);

    expect(res).toEqual({
      status: 200,
      json: {
        ok: true,
        status: "granted",
        transactionId: basePayload.transactionId,
        productId: basePayload.productId,
      },
    });
    // caller resolved from the user's JWT, not from the body
    const userCall = calls.find((c) => c.url.endsWith("/auth/v1/user"))!;
    expect((userCall.init.headers as Record<string, string>).Authorization).toBe("Bearer user-jwt");
    // grant performed with the service role
    const rpcCall = calls.find((c) => c.url.endsWith("/rpc/process_iap_transaction"))!;
    expect((rpcCall.init.headers as Record<string, string>).Authorization).toBe("Bearer service-key");
    // The API's default schema is `api` (views); the RPC lives in `public`.
    expect((rpcCall.init.headers as Record<string, string>)["Content-Profile"]).toBe("public");
    expect(rpcBody()).toEqual({
      p_auth_uid: AUTH_UID,
      p_profile_id: PROFILE,
      p_transaction_id: basePayload.transactionId,
      p_original_transaction_id: basePayload.originalTransactionId,
      p_product_id: basePayload.productId,
      p_product_kind: "consumable",
      p_credits: 1,
      p_environment: "Sandbox",
      p_purchased_at: new Date(basePayload.purchaseDate).toISOString(),
    });
  });

  it("passes idempotent replays through as success", async () => {
    const { deps } = makeDeps({ rpc: { status: 200, body: { ok: true, status: "already_processed" } } });
    const res = await call({ signedTransaction: await signTestJws(basePayload), profileId: PROFILE }, deps);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ ok: true, status: "already_processed" });
  });

  it("credits the profile named in appAccountToken (bound at purchase time)", async () => {
    const { deps, rpcBody } = makeDeps();
    const jws = await signTestJws({ ...basePayload, appAccountToken: OTHER_PROFILE.toUpperCase() });
    await call({ signedTransaction: jws, profileId: PROFILE }, deps);
    expect(rpcBody().p_profile_id).toBe(OTHER_PROFILE);
  });

  it("restores a lifetime pass onto the caller's profile when the original profile is gone", async () => {
    const bodies: any[] = [];
    const { deps } = makeDeps();
    const base = deps.fetch;
    deps.fetch = (async (url: string, init: RequestInit = {}) => {
      if (url.endsWith("/rpc/process_iap_transaction")) {
        const body = JSON.parse(String(init.body));
        bodies.push(body);
        const reason = body.p_profile_id === OTHER_PROFILE ? "not_owner" : undefined;
        return new Response(JSON.stringify(reason ? { ok: false, reason } : { ok: true, status: "restored" }));
      }
      return base(url, init);
    }) as typeof fetch;
    const jws = await signTestJws({
      ...basePayload,
      productId: "com.stangelispass.app.lifetime",
      type: "Non-Consumable",
      appAccountToken: OTHER_PROFILE,
    });
    const res = await call({ signedTransaction: jws, profileId: PROFILE }, deps);
    expect(res.json).toMatchObject({ ok: true, status: "restored" });
    expect(bodies.map((b) => b.p_profile_id)).toEqual([OTHER_PROFILE, PROFILE]);
  });

  it("never moves a consumable to another profile than the one it was bought for", async () => {
    const { deps, calls } = makeDeps({ rpc: { status: 200, body: { ok: false, reason: "not_owner" } } });
    const jws = await signTestJws({ ...basePayload, appAccountToken: OTHER_PROFILE });
    const res = await call({ signedTransaction: jws, profileId: PROFILE }, deps);
    expect(res.status).toBe(403);
    expect(calls.filter((c) => c.url.endsWith("/rpc/process_iap_transaction"))).toHaveLength(1);
  });

  it("multiplies credits by the purchased quantity", async () => {
    const { deps, rpcBody } = makeDeps();
    await call({ signedTransaction: await signTestJws({ ...basePayload, quantity: 3 }), profileId: PROFILE }, deps);
    expect(rpcBody().p_credits).toBe(3);
  });

  it("maps the lifetime product to a non-consumable grant", async () => {
    const { deps, rpcBody } = makeDeps();
    const jws = await signTestJws({
      ...basePayload,
      productId: "com.stangelispass.app.lifetime",
      type: "Non-Consumable",
    });
    await call({ signedTransaction: jws, profileId: PROFILE }, deps);
    expect(rpcBody()).toMatchObject({ p_product_kind: "non_consumable", p_credits: 0 });
  });

  it.each([
    ["wrong bundle id", { bundleId: "com.evil.app" }, "wrong_bundle"],
    ["unknown product", { productId: "com.stangelispass.app.eventpass.999" }, "unknown_product"],
    ["product type mismatch", { type: "Non-Consumable" }, "wrong_product_type"],
    ["disallowed environment", { environment: "Xcode" }, "wrong_environment"],
    ["revoked (refunded) transaction", { revocationDate: Date.parse("2027-01-02T00:00:00Z") }, "revoked"],
    ["missing transaction id", { transactionId: undefined }, "malformed_transaction"],
    ["non-positive quantity", { quantity: 0 }, "malformed_transaction"],
    ["non-integer quantity", { quantity: 1.5 }, "malformed_transaction"],
    ["invalid purchaseDate", { purchaseDate: 1e30 }, "malformed_transaction"],
    ["non-numeric purchaseDate", { purchaseDate: "2027-01-01" }, "malformed_transaction"],
  ])("rejects a %s without granting", async (_label, patch, reason) => {
    const { deps, rpcBody } = makeDeps();
    const res = await call({ signedTransaction: await signTestJws({ ...basePayload, ...patch }), profileId: PROFILE }, deps);
    expect(res.status).toBe(422);
    expect(res.json).toEqual({ ok: false, reason });
    expect(rpcBody()).toBeUndefined();
  });

  it("distinguishes Auth 5xx/network errors as retryable 502 from 401/403", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const serverFail = makeDeps({ user: { status: 503, body: { msg: "auth down" } } });
      const res503 = await call({ signedTransaction: await signTestJws(basePayload), profileId: PROFILE }, serverFail.deps);
      expect(res503).toEqual({ status: 502, json: { ok: false, reason: "server_error" } });

      const forbidden = makeDeps({ user: { status: 403, body: { msg: "forbidden" } } });
      const res403 = await call({ signedTransaction: await signTestJws(basePayload), profileId: PROFILE }, forbidden.deps);
      expect(res403).toEqual({ status: 401, json: { ok: false, reason: "unauthenticated" } });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("passes an AbortSignal timeout to upstream Auth and PostgREST fetches", async () => {
    const { deps, calls } = makeDeps();
    await call({ signedTransaction: await signTestJws(basePayload), profileId: PROFILE }, deps);
    expect(calls[0]!.init.signal).toBeInstanceOf(AbortSignal);
    expect(calls[1]!.init.signal).toBeInstanceOf(AbortSignal);
  });

  it("rejects a forged / unverifiable signature without granting", async () => {
    const { deps, rpcBody } = makeDeps();
    const jws = await signTestJws(basePayload, { key: "leafWithoutMarker" });
    const res = await call({ signedTransaction: jws, profileId: PROFILE }, deps);
    expect(res.status).toBe(422);
    expect(res.json).toEqual({ ok: false, reason: "invalid_signature" });
    expect(rpcBody()).toBeUndefined();
  });

  it("requires a Supabase session", async () => {
    const { deps, calls } = makeDeps();
    const res = await call({ signedTransaction: "x", profileId: PROFILE }, deps, {});
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("rejects an invalid / expired session", async () => {
    const { deps, rpcBody } = makeDeps({ user: { status: 401, body: { msg: "invalid JWT" } } });
    const res = await call({ signedTransaction: await signTestJws(basePayload), profileId: PROFILE }, deps);
    expect(res.status).toBe(401);
    expect(rpcBody()).toBeUndefined();
  });

  it.each([
    ["non-JSON body", "{nope"],
    ["missing signedTransaction", { profileId: PROFILE }],
    ["invalid profile id", { signedTransaction: "a.b.c", profileId: "not-a-uuid" }],
  ])("rejects a %s with 400", async (_label, body) => {
    const { deps } = makeDeps();
    const res = await call(body, deps);
    expect(res.status).toBe(400);
  });

  it("only accepts POST", async () => {
    const { deps } = makeDeps();
    const res = await handleVerifyIapRequest(
      new Request("https://project.supabase.co/functions/v1/verify-iap-purchase", { method: "GET" }),
      deps,
    );
    expect(res.status).toBe(405);
  });

  it.each([
    ["not_owner", 403],
    ["invalid_user", 404],
    ["revoked", 409],
  ])("maps the database refusal %s to HTTP %i", async (reason, status) => {
    const { deps } = makeDeps({ rpc: { status: 200, body: { ok: false, reason } } });
    const res = await call({ signedTransaction: await signTestJws(basePayload), profileId: PROFILE }, deps);
    expect(res).toEqual({ status, json: { ok: false, reason } });
  });

  it("reports database errors as retryable 502 without details", async () => {
    const { deps } = makeDeps({ rpc: { status: 500, body: { message: "secret internals" } } });
    const res = await call({ signedTransaction: await signTestJws(basePayload), profileId: PROFILE }, deps);
    expect(res).toEqual({ status: 502, json: { ok: false, reason: "server_error" } });
  });
});
