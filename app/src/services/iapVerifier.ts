import { supabase } from "./client";
import type { VerifyResult } from "./iapService";

export const VERIFY_IAP_FUNCTION = "verify-iap-purchase";

const GRANT_STATUSES = new Set(["granted", "already_processed", "restored"]);

/**
 * Sends a StoreKit 2 signed transaction to the `verify-iap-purchase` edge
 * function. supabase-js attaches the session JWT (anonymous sign-in), from
 * which the server derives the caller. Throws only on network failures.
 */
export async function verifyPurchaseOnServer(
  signedTransaction: string,
  profileId: string,
): Promise<VerifyResult> {
  const functions = (supabase as any)?.functions;
  if (!functions?.invoke) {
    return { ok: false, reason: "not_configured", retryable: true };
  }

  const { data, error } = await functions.invoke(VERIFY_IAP_FUNCTION, {
    body: { signedTransaction, profileId },
  });

  if (!error) {
    if (data?.ok === true && GRANT_STATUSES.has(data.status)) {
      return { ok: true, status: data.status };
    }
    return { ok: false, reason: String(data?.reason ?? "invalid_response"), retryable: true };
  }

  // FunctionsHttpError carries the Response in `context`.
  const response: Response | undefined = (error as any)?.context;
  if (response && typeof response.status === "number") {
    let reason = "http_" + response.status;
    try {
      const body = await response.clone().json();
      if (body?.reason) reason = String(body.reason);
    } catch {
      // non-JSON error body
    }
    const retryable =
      response.status >= 500 ||
      response.status === 401 ||
      response.status === 408 ||
      response.status === 429;
    return { ok: false, reason, retryable };
  }

  // FunctionsFetchError / relay errors: network problem, try again later.
  throw error instanceof Error ? error : new Error(String((error as any)?.message ?? error));
}
