const mockInvoke = jest.fn();

jest.mock("@/services/client", () => ({
  supabase: { functions: { invoke: (...args: any[]) => mockInvoke(...args) } },
}));

import { verifyPurchaseOnServer } from "@/services/iapVerifier";

const PROFILE = "a0000000-0000-4000-8000-0000000000a1";

const httpError = (status: number, body: unknown) => ({
  name: "FunctionsHttpError",
  message: "Edge Function returned a non-2xx status code",
  context: new Response(JSON.stringify(body), { status }),
});

describe("verifyPurchaseOnServer", () => {
  beforeEach(() => mockInvoke.mockReset());

  it("posts the signed transaction and profile to the edge function", async () => {
    mockInvoke.mockResolvedValue({ data: { ok: true, status: "granted" }, error: null });
    await expect(verifyPurchaseOnServer("jws", PROFILE)).resolves.toEqual({ ok: true, status: "granted" });
    expect(mockInvoke).toHaveBeenCalledWith("verify-iap-purchase", {
      body: { signedTransaction: "jws", profileId: PROFILE },
    });
  });

  it.each(["already_processed", "restored"])("treats %s as success", async (status) => {
    mockInvoke.mockResolvedValue({ data: { ok: true, status }, error: null });
    await expect(verifyPurchaseOnServer("jws", PROFILE)).resolves.toEqual({ ok: true, status });
  });

  it("returns a permanent refusal for 4xx answers", async () => {
    mockInvoke.mockResolvedValue({ data: null, error: httpError(422, { ok: false, reason: "invalid_signature" }) });
    await expect(verifyPurchaseOnServer("jws", PROFILE)).resolves.toEqual({
      ok: false,
      reason: "invalid_signature",
      retryable: false,
    });
  });

  it("marks server errors, request timeouts, rate limits and expired sessions as retryable", async () => {
    mockInvoke.mockResolvedValueOnce({ data: null, error: httpError(502, { ok: false, reason: "server_error" }) });
    await expect(verifyPurchaseOnServer("jws", PROFILE)).resolves.toMatchObject({ retryable: true });
    mockInvoke.mockResolvedValueOnce({ data: null, error: httpError(401, { ok: false, reason: "unauthenticated" }) });
    await expect(verifyPurchaseOnServer("jws", PROFILE)).resolves.toMatchObject({ retryable: true });
    mockInvoke.mockResolvedValueOnce({ data: null, error: httpError(408, { ok: false, reason: "timeout" }) });
    await expect(verifyPurchaseOnServer("jws", PROFILE)).resolves.toMatchObject({ retryable: true });
    mockInvoke.mockResolvedValueOnce({ data: null, error: httpError(429, { ok: false, reason: "rate_limited" }) });
    await expect(verifyPurchaseOnServer("jws", PROFILE)).resolves.toMatchObject({ retryable: true });
  });

  it("throws on network failures so the transaction stays unfinished", async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { name: "FunctionsFetchError", message: "Failed to send" } });
    await expect(verifyPurchaseOnServer("jws", PROFILE)).rejects.toThrow("Failed to send");
  });

  it("does not treat an unexpected 2xx body as success", async () => {
    mockInvoke.mockResolvedValue({ data: { hello: "world" }, error: null });
    await expect(verifyPurchaseOnServer("jws", PROFILE)).resolves.toMatchObject({ ok: false });
  });
});
